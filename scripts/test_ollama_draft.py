"""Run from the checkout with python scripts/test_ollama_draft.py."""

import contextlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ollama_draft as tool  # noqa: E402


class DraftTest(unittest.TestCase):
    def test_routes(self):
        with patch.object(tool.http.client, "HTTPConnection") as connect:
            conn = connect.return_value
            response = conn.getresponse.return_value
            response.status = 200
            response.read.return_value = b"{}"
            tool.api()
            tool.api({"model": "example"})
            self.assertEqual([call.args[:2] for call in conn.request.call_args_list],
                             [("GET", "/v1/models"), ("POST", "/v1/chat/completions")])
            for call in connect.call_args_list:
                self.assertEqual(call.args, ("127.0.0.1", 11434))
            response.status = 302
            with self.assertRaises(ValueError):
                tool.api()

    def test_invalid_or_truncated_reply(self):
        for content, reason in [('{"x":1}', "length"), ('{"x":true}', "stop"), ("{", "stop"),
                                ('{"x":1,"extra":0}', "stop"), ('{"x":2}', "stop")]:
            reply = {"choices": [{"finish_reason": reason, "message": {"content": content}}]}
            with patch.object(tool, "api", return_value=reply), self.assertRaises(ValueError):
                tool.suggest("example", "test", {"x": tool.number(0, 1)}, "test")

    def test_bad_choice(self):
        with self.assertRaises(ValueError):
            tool.validate({"pick": "../file"}, {"pick": tool.choice(["valid"])})

    def test_no_fallback_or_overwrite(self):
        with tempfile.TemporaryDirectory() as folder, contextlib.redirect_stderr(io.StringIO()):
            path = Path(folder) / "draft.json"
            with patch.object(tool, "api", return_value={"data": []}) as api:
                with self.assertRaises(SystemExit):
                    tool.main(["test", "--output", str(path)])
                self.assertFalse(path.exists())
                path.write_text("original")
                with self.assertRaises(SystemExit):
                    tool.main(["test", "--output", str(path)])
                self.assertEqual(path.read_text(), "original")
                api.assert_called_once_with()

    def test_native_output(self):
        def fake(payload=None):
            if payload is None:
                return {"data": [{"id": "fixture"}]}
            self.assertEqual(payload["model"], "fixture")
            self.assertEqual(payload["messages"][-1]["content"], "test brief")
            schema = payload["response_format"]["json_schema"]["schema"]
            values = {key: field["enum"][0] if "enum" in field else (field["minimum"] + field["maximum"]) / 2
                      for key, field in schema["properties"].items()}
            return {"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(values)}}]}

        with patch.object(tool, "api", side_effect=fake), contextlib.redirect_stdout(io.StringIO()) as out:
            tool.main(["--model", "fixture", "test brief"])
            data = json.loads(out.getvalue())
            self.assertEqual(data["height"], 75.005)


if __name__ == "__main__":
    unittest.main()
