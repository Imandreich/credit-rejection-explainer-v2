"""Optional Python transport for the GigaChat v1 contract used by this project."""
from base64 import b64encode
import json
import math
import os
from pathlib import Path
import ssl
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, HTTPSHandler, Request, build_opener
from uuid import uuid4

OAUTH_URL = "https://ngw.devices.sberbank.ru:9443/api/v2/oauth"
CHAT_URL = "https://api.giga.chat/v1/chat/completions"
PROMPT = Path(__file__).with_name("recommendation_prompt.txt")
LIMIT = 65536

# For each factor: a conservative local fallback, followed by another approved action.
ADVICE = {
    "income": ("Проверьте, что месячный доход указан без ошибок.",
               "Уточните, какие источники дохода можно подтвердить."),
    "tenure": ("Сверьте даты работы на последнем месте с документами.",
               "Проверьте, что в анкете указан стаж именно на текущем месте."),
    "amount": ("Проверьте, правильно ли указана запрошенная сумма.",
               "Сравните условия для той суммы, которая нужна для покупки."),
    "payment": ("Сверьте ежемесячный платёж с графиком выплат.",
                "Проверьте, укладывается ли платёж в ваш обычный бюджет."),
    "goods_price": ("Сверьте стоимость товара с предложением продавца.",
                    "Проверьте, какие услуги включены в стоимость товара."),
    "amount_income": ("Сверьте запрошенную сумму и месячный доход в анкете.",
                      "Сравните запрошенную сумму с доступным бюджетом."),
    "payment_income": ("Сверьте указанный доход и ежемесячный платёж.",
                       "Проверьте, сколько остаётся на обычные расходы после платежа."),
    "payment_amount": ("Сверьте сумму кредита и платёж по графику.",
                       "Сравните, как меняется платёж при разных условиях для этой суммы."),
    "amount_goods": ("Сверьте запрошенную сумму и стоимость товара.",
                     "Проверьте, что входит в разницу между суммой кредита и ценой товара."),
}


class ProviderError(RuntimeError):
    """Provider response is unusable; do not expose its body to applicants."""


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class GigaChatClient:
    def __init__(self, *, auth_key=None, model=None, scope=None, ca_bundle=None):
        auth_key = auth_key if auth_key is not None else (
            os.getenv("GIGACHAT_AUTH_KEY") or os.getenv("GIGACHAT_CREDENTIALS", "")
        )
        self.auth_key = auth_key.strip()
        if ":" in self.auth_key:
            self.auth_key = b64encode(self.auth_key.encode()).decode("ascii")
        self.model = model or os.getenv("GIGACHAT_MODEL") or "GigaChat-2"
        self.scope = scope or os.getenv("GIGACHAT_SCOPE") or "GIGACHAT_API_PERS"
        ca_bundle = ca_bundle or os.getenv("GIGACHAT_CA_BUNDLE_FILE") or None
        context = ssl.create_default_context()
        if ca_bundle:
            context.load_verify_locations(cafile=ca_bundle)
        self._opener = build_opener(_NoRedirect(), HTTPSHandler(context=context))
        self._token = ""
        self._expires = 0.0

    def _post(self, url, headers, body, timeout):
        request = Request(url, data=body, headers=headers, method="POST")
        with self._opener.open(request, timeout=timeout) as response:
            data = response.read(LIMIT + 1)
        if len(data) > LIMIT:
            raise ProviderError("Oversized response")
        value = json.loads(data)
        if not isinstance(value, dict):
            raise ProviderError("Expected a JSON object")
        return value

    def _get_token(self):
        if self._token and time.time() < self._expires - 30:
            return self._token
        if not self.auth_key:
            raise ProviderError("GIGACHAT_AUTH_KEY is not set")
        response = self._post(OAUTH_URL, {
            "Authorization": "Basic " + self.auth_key,
            "RqUID": str(uuid4()),
            "Content-Type": "application/x-www-form-urlencoded",
        }, urlencode({"scope": self.scope}).encode(), 4)
        token = response.get("access_token")
        expires = float(response.get("expires_at", 0))
        if expires >= 1e11:
            expires /= 1000
        if (not isinstance(token, str) or not token.strip()
                or not math.isfinite(expires) or expires <= time.time()):
            raise ProviderError("Invalid OAuth response")
        self._token, self._expires = token, expires
        return token

    def complete_json(self, prompt, data, *, schema=None):
        """Return untrusted JSON; the caller must apply its business validation."""
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": prompt},
                {"role": "user", "content": json.dumps(data, ensure_ascii=False)},
            ],
            "temperature": 0.1,
            "max_tokens": 600,
        }
        if schema is not None:
            payload["response_format"] = {
                "type": "json_schema", "schema": schema, "strict": True,
            }
        refreshed = False
        while True:
            token = self._get_token()
            try:
                response = self._post(CHAT_URL, {
                    "Authorization": "Bearer " + token,
                    "Content-Type": "application/json",
                }, json.dumps(payload, ensure_ascii=False).encode(), 10)
            except HTTPError as error:
                if error.code == 401 and not refreshed:
                    self._token, self._expires = "", 0
                    refreshed = True
                    continue
                if error.code in (400, 422) and "response_format" in payload:
                    del payload["response_format"]
                    continue
                raise
            break
        choices = response.get("choices")
        if not isinstance(choices, list) or not choices or not isinstance(choices[0], dict):
            raise ProviderError("Missing completion")
        choice = choices[0]
        message = choice.get("message")
        if choice.get("finish_reason") != "stop" or not isinstance(message, dict):
            raise ProviderError("Incomplete completion")
        content = message.get("content")
        if not isinstance(content, str):
            raise ProviderError("Missing completion text")
        value = json.loads(content)
        if not isinstance(value, dict):
            raise ProviderError("Expected a JSON object")
        return value


def recommendation_input(factors):
    """Project factor keys and up/down directions only; no raw applicant data."""
    selected = {}
    seen = set()
    for factor in factors:
        if not isinstance(factor, dict):
            continue
        key = factor.get("key")
        if not isinstance(key, str) or key not in ADVICE:
            continue
        if key in seen:
            selected.pop(key, None)  # Ambiguous duplicates are not actionable.
            continue
        seen.add(key)
        if factor.get("direction") == "up":
            first, second = ADVICE[key]
            selected[key] = {"check": first, "compare": second}
    return {"factors": [{"key": key, "direction": "up", "options": options}
                        for key, options in selected.items()]}


def recommendations(factors, client=None):
    """Choose one approved action per risk-raising factor, or use local defaults."""
    data = recommendation_input(factors)
    options = {item["key"]: item["options"] for item in data["factors"]}
    if not options:
        return []
    chosen = {key: "check" for key in options}
    if client is not None:
        try:
            schema = {
                "type": "object", "required": ["selections"], "additionalProperties": False,
                "properties": {"selections": {
                    "type": "object", "required": list(options), "additionalProperties": False,
                    "properties": {key: {"type": "string", "enum": list(items)}
                                   for key, items in options.items()},
                }},
            }
            reply = client.complete_json(PROMPT.read_text(encoding="utf-8"), data, schema=schema)
            selection = reply.get("selections")
            if (reply.keys() == {"selections"} and isinstance(selection, dict)
                    and selection.keys() == options.keys()
                    and all(isinstance(value, str) and value in options[key]
                            for key, value in selection.items())):
                chosen = selection
        except (OSError, ValueError, TypeError, ProviderError):
            pass  # The approved local alternative works even when the API fails.
    return [{"key": key, "text": items[chosen[key]]} for key, items in options.items()]
