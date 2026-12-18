"""Optional Python transport for the Node.js demo's GigaChat contract.

The caller must use sanitized backend facts and apply its consistency policy
to the returned candidate before showing it to the applicant.
"""
from __future__ import annotations

import base64
import json
import os
import ssl
import time
import uuid
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, HTTPSHandler, Request, build_opener


ROOT = Path(__file__).resolve().parent
OAUTH = "https://ngw.devices.sberbank.ru:9443/api/v2/oauth"
CHAT = "https://api.giga.chat/v1/chat/completions"
FACTOR_KEYS = frozenset({
    "income", "tenure", "amount", "payment", "goods_price", "amount_income",
    "payment_income", "payment_amount", "amount_goods",
})


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def _text(value, limit=350):
    return isinstance(value, str) and 1 <= len(value.strip()) <= limit


def _validate_input(mode, payload):
    if not isinstance(payload, dict) or not payload:
        raise ValueError("Expected a non-empty JSON object")
    if mode == "explanation":
        cards = payload.get("explanations")
        if (
            set(payload) - {"summary", "explanations"}
            or ("summary" in payload and not _text(payload["summary"]))
            or ("explanations" in payload and not (
                isinstance(cards, dict) and 1 <= len(cards) <= 3
                and all(key in FACTOR_KEYS and _text(value) for key, value in cards.items())
            ))
        ):
            raise ValueError("Invalid sanitized explanation input")
    elif mode == "recommendation":
        options = payload.get("options")
        if (
            set(payload) != {"factor", "options"}
            or not _text(payload["factor"], 120)
            or not isinstance(options, list) or len(options) != 2
            or not all(_text(option) for option in options)
            or options[0] == options[1]
        ):
            raise ValueError("Expected a factor and exactly two vetted options")
    else:
        raise ValueError("Unsupported GigaChat mode")


def _schema(value):
    if isinstance(value, dict):
        return {
            "type": "object", "additionalProperties": False,
            "required": list(value),
            "properties": {key: _schema(entry) for key, entry in value.items()},
        }
    return {"type": "string"}


def _validate_reply(mode, payload, answer):
    if not isinstance(answer, dict):
        raise ValueError("Expected a JSON object")
    if mode == "recommendation":
        if set(answer) != {"index"} or type(answer["index"]) is not int or answer["index"] not in (0, 1):
            raise ValueError("Invalid recommendation index")
    elif set(answer) != set(payload) or (
        "summary" in answer and not _text(answer["summary"])
    ) or (
        "explanations" in answer and not (
            isinstance(answer["explanations"], dict)
            and set(answer["explanations"]) == set(payload["explanations"])
            and all(_text(text) for text in answer["explanations"].values())
        )
    ):
        raise ValueError("Explanation fields do not match sent facts")


class GigaChatClient:
    def __init__(self, timeout: float = 8.0):
        self._key = (os.environ.get("GIGACHAT_AUTH_KEY") or
                     os.environ.get("GIGACHAT_CREDENTIALS") or "").strip()
        if not self._key:
            raise ValueError("Set GIGACHAT_AUTH_KEY in the process environment")
        if not 0 < timeout <= 30:
            raise ValueError("timeout must be in (0, 30] seconds")
        self._timeout = timeout
        self._model = os.environ.get("GIGACHAT_MODEL", "GigaChat-2")
        self._scope = os.environ.get("GIGACHAT_SCOPE", "GIGACHAT_API_PERS")
        tls = ssl.create_default_context()
        if ca := os.environ.get("GIGACHAT_CA_BUNDLE_FILE"):
            tls.load_verify_locations(cafile=ca)
        self._open = build_opener(_NoRedirect, HTTPSHandler(context=tls)).open
        self._token = ""
        self._expires = 0.0

    def _post(self, url, data, headers, deadline):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError("GigaChat request budget exhausted")
        request = Request(url, data=data, headers=headers, method="POST")
        with self._open(request, timeout=remaining) as reply:
            body = reply.read(65_537)
        if len(body) > 65_536:
            raise ValueError("Oversized GigaChat response")
        result = json.loads(body)
        if not isinstance(result, dict):
            raise ValueError("Invalid GigaChat envelope")
        return result

    def _get_token(self, deadline):
        if self._token and time.time() + 30 < self._expires:
            return self._token
        basic = (base64.b64encode(self._key.encode()).decode("ascii")
                 if ":" in self._key else self._key)
        result = self._post(
            OAUTH, urlencode({"scope": self._scope}).encode(),
            {"Authorization": f"Basic {basic}", "RqUID": str(uuid.uuid4()),
             "Content-Type": "application/x-www-form-urlencoded"}, deadline,
        )
        expires = float(result["expires_at"])
        if expires >= 1e11:
            expires /= 1000
        token = result.get("access_token")
        if not isinstance(token, str) or not token.strip() or not time.time() < expires < float("inf"):
            raise ValueError("Invalid OAuth response")
        self._token, self._expires = token, expires
        return token

    def complete(self, mode, payload):
        """Return a structurally valid but not yet semantically verified candidate."""
        _validate_input(mode, payload)
        prompt_file = "explanation_prompt.txt" if mode == "explanation" else "recommendation_prompt.txt"
        instruction = (ROOT / prompt_file).read_text(encoding="utf-8").strip()
        if mode == "explanation":
            instruction = (ROOT / "system_prompt.txt").read_text(encoding="utf-8").strip() + "\n\n" + instruction
        request = {
            "model": self._model,
            "temperature": 0.4 if mode == "explanation" else 0,
            "max_tokens": 600 if mode == "explanation" else 20,
            "messages": [
                {"role": "system", "content": instruction},
                {"role": "user", "content": json.dumps(payload, ensure_ascii=False)},
            ],
        }
        structured = mode == "explanation"
        refreshed = False
        deadline = time.monotonic() + self._timeout
        while True:
            body = dict(request)
            if structured:
                body["response_format"] = {"type": "json_schema", "schema": _schema(payload), "strict": True}
            token = self._get_token(deadline)
            try:
                reply = self._post(CHAT, json.dumps(body, ensure_ascii=False).encode(), {
                    "Authorization": f"Bearer {token}", "Content-Type": "application/json",
                }, deadline)
                break
            except HTTPError as exc:
                if structured and exc.code in (400, 422):
                    structured = False
                elif not refreshed and exc.code == 401:
                    refreshed, self._token = True, ""
                else:
                    raise
        choices = reply.get("choices")
        if not isinstance(choices, list) or not choices or choices[0].get("finish_reason") != "stop":
            raise ValueError("Incomplete GigaChat response")
        raw = choices[0]["message"]["content"]
        answer = json.loads(raw)
        _validate_reply(mode, payload, answer)
        return answer
