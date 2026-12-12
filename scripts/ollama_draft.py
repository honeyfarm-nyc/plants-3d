# SPDX-License-Identifier: GPL-3.0-or-later
"""Create an editable JSON draft using the local Ollama OpenAI-compatible API."""

import argparse
import http.client
import json
import math
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
LIMIT = 1024 * 1024


def api(payload=None):
    conn = http.client.HTTPConnection("127.0.0.1", 11434, timeout=5 if payload is None else 120)
    try:
        if payload is None:
            conn.request("GET", "/v1/models")
        else:
            conn.request("POST", "/v1/chat/completions", json.dumps(payload).encode(),
                         {"Content-Type": "application/json"})
        response = conn.getresponse()
        raw = response.read(LIMIT + 1)
        if response.status != 200 or len(raw) > LIMIT:
            raise ValueError(f"Ollama HTTP {response.status} or oversized reply. Check structured output support.")
        return json.loads(raw)
    except (OSError, http.client.HTTPException) as exc:
        raise ValueError(f"Local Ollama connection failed: {exc}") from exc
    finally:
        conn.close()


def number(low, high):
    return {"type": "number", "minimum": low, "maximum": high}


def choice(values):
    return {"type": "string", "enum": list(values)}


def validate(data, fields):
    if not isinstance(data, dict) or data.keys() != fields.keys():
        raise ValueError("Unexpected or missing draft fields")
    for name, field in fields.items():
        value = data[name]
        if "enum" in field:
            if value not in field["enum"]:
                raise ValueError(f"Unsupported {name}")
        elif (type(value) not in (int, float) or not math.isfinite(value)
              or not field["minimum"] <= value <= field["maximum"]):
            raise ValueError(f"Invalid {name}")
    return data


def suggest(brief, model, fields, instruction):
    schema = {"type": "object", "properties": fields, "required": list(fields), "additionalProperties": False}
    reply = api({
        "model": model, "stream": False, "temperature": 0, "max_tokens": 1024,
        "messages": [{"role": "system", "content": instruction + " Return one JSON object. " + json.dumps(fields)},
                     {"role": "user", "content": brief}],
        "response_format": {"type": "json_schema", "json_schema": {
            "name": "draft", "strict": True, "schema": schema}},
    })
    result = reply["choices"][0]
    if result["finish_reason"] != "stop":
        raise ValueError("Incomplete Ollama reply")
    return validate(json.loads(result["message"]["content"]), fields)


def catalogue(*args):
    return json.loads(subprocess.check_output(["node", "apps/cli/main.js", *args], cwd=ROOT))


def draft(brief, model):
    presets = catalogue("presets", "--json")["presets"]
    schema = catalogue("schema")["properties"]
    fields = {"preset": choice(p["id"] for p in presets)}
    for key in ("height", "age", "spread"):
        fields[key] = number(schema[key]["minimum"], schema[key]["maximum"])
    values = suggest(brief, model, fields, "Choose the closest plant preset and mature height in metres. "
                     "Age is maturity from 0 to 1. Default age and spread multiplier to 1.")
    return catalogue("project", "--preset", values["preset"], "--height", str(values["height"]),
                     "--age", str(values["age"]), "--spread", str(values["spread"]))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brief", nargs="?")
    parser.add_argument("--model", default="gemma3:4b")
    parser.add_argument("--models", action="store_true", help="List installed models and exit")
    parser.add_argument("--output", type=Path, help="New JSON file. Defaults to stdout.")
    args = parser.parse_args(argv)
    if not args.models and not (args.brief or "").strip():
        parser.error("Supply a design brief or --models")
    if args.output and (args.output.suffix.lower() != ".json" or args.output.exists()):
        parser.error("Choose a new .json file")
    try:
        models = [entry["id"] for entry in api()["data"]]
        if args.models:
            print(json.dumps(models))
            return
        if args.model not in models:
            raise ValueError("Model unavailable. Check --models and select an installed model.")
        data = draft(args.brief, args.model)
        text = json.dumps(data, indent=2, allow_nan=False) + "\n"
        if args.output:
            with args.output.open("x", encoding="utf-8") as file:
                file.write(text)
        else:
            print(text, end="")
    except (OSError, ValueError, TypeError, KeyError, IndexError, OverflowError, subprocess.SubprocessError) as exc:
        parser.exit(1, f"Draft failed: {exc}\n")


if __name__ == "__main__":
    main()
