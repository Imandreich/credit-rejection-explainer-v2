"""Optional Python entry point for the final project's native GigaChat adapter."""

import json
from pathlib import Path
import subprocess

_NODE_ENTRY = """
import {readFileSync} from 'node:fs';
const {explainResult} = await import('./backend/adapters/explanation.mjs');
const {answers, model} = JSON.parse(readFileSync(0, 'utf8'));
console.info = (...values) => console.error(...values);
process.stdout.write(JSON.stringify(await explainResult(answers, model)));
"""


def explain(answers: dict, model: dict, *, project_root: str | Path) -> dict:
    """Return the same report as the project; use a trusted checkout as project_root."""
    root = Path(project_root).resolve(strict=True)
    for name in ("explanation.mjs", "gigachat.mjs", "advice.mjs"):
        if not (root / "backend" / "adapters" / name).is_file():
            raise FileNotFoundError(f"Missing final project adapter: {name}")
    try:
        result = subprocess.run(
            ["node", "--input-type=module", "--eval", _NODE_ENTRY],
            cwd=root,
            input=json.dumps({"answers": answers, "model": model}, ensure_ascii=False),
            encoding="utf-8",
            capture_output=True,
            timeout=15,
            check=True,
        )
        return json.loads(result.stdout)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
        raise RuntimeError("The project's Node.js explanation adapter failed") from exc
