import base64
import json
import os
import shlex
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path


class SpawnWorkerTest(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name)
        source = Path(__file__).resolve().parents[1] / "bin" / "spawn-worker"
        (self.root / "bin").mkdir()
        shutil.copy(source, self.root / "bin/spawn-worker")
        shutil.copy(source.with_name("runtime-env"), self.root / "bin/runtime-env")
        self.stub("opencode", "printf '%s\\n' opencode-go/deepseek-v4.1-flash\n")
        self.stub("agentintercom", 'if [ "$1" = harness ]; then echo \'{"mcp":{"agent_intercom":{}}}\'; fi\n')
        self.stub("bin/herd", '''case "$1 $2" in
  'agent get') exit 1 ;;
  'workspace list') echo '{"result":{"workspaces":[]}}'; exit 0 ;;
  'agent start')
    if [ "${3:-}" = --help ]; then
      echo '  [possible values: pi, claude, codex, opencode, agy]'
      exit 0
    fi ;;
  'workspace create') echo '{"result":{"root_pane":{"pane_id":"w1:p1"}}}' ;;
esac
printf '%s\\0' "$@" >> calls
''')
        self.env = dict(os.environ, HOME=scratch.name, PATH=f"{scratch.name}:{os.environ['PATH']}")
        self.env.pop("OPENCODE_WORKER_MODEL", None)
        self.env.pop("INTERCOM_WAKE", None)

    def stub(self, name, content):
        path = self.root / name
        path.write_text("#!/bin/bash\n" + content)
        path.chmod(0o755)

    def launch(self, *args):
        (self.root / "calls").unlink(missing_ok=True)
        result = subprocess.run([self.root / "bin/spawn-worker", *args], cwd=self.root,
                                env=self.env, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        return (self.root / "calls").read_text().split("\0")[:-1]

    def test_opencode_permission_modes(self):
        self.assertIn("--auto", self.launch("worker"))
        self.assertNotIn("--auto", self.launch("--permissions", "interactive", "worker"))
        calls = self.launch("--permissions", "read-only", "worker")
        self.assertNotIn("--auto", calls)
        config = json.loads(next(arg.split("=", 1)[1] for arg in calls
                                 if arg.startswith("OPENCODE_CONFIG_CONTENT=")))
        self.assertEqual(config["model"], "opencode-go/deepseek-v4.1-flash")
        self.assertEqual(config["policies"][0], {"action": "tool.use", "resource": "*", "effect": "deny"})
        self.assertIn("read:*", {rule["resource"] for rule in config["policies"][1:]})

    def test_native_arguments_reach_the_selected_harness(self):
        args = ["--model", "chosen-model", "--sandbox", "read-only", "--ask-for-approval", "never"]
        calls = self.launch("--harness", "codex", "reviewer", "default", ".", "--", *args)
        self.assertIn("codex", calls)
        self.assertEqual(calls[-len(args):], args)
        calls = self.launch("--harness", "pi", "reviewer")
        self.assertIn("pi", calls)
        self.assertNotIn("--", calls)

    def test_custom_worker_preserves_argument_boundaries(self):
        self.stub("custom-agent", "exit 0\n")
        self.env["INTERCOM_SCOPE"] = "my-scope"
        args = ["custom-agent", "--model", "a model's name", "$(literal)", "multi\nline", ""]
        calls = self.launch("--harness", "command", "reviewer", "default", ".", "--", *args)
        self.assertEqual(calls[-4:-1], ["pane", "run", "w1:p1"])
        launcher = shlex.split(calls[-1])
        self.assertEqual(launcher[:2], ["python3", "-c"])
        self.assertEqual(
            json.loads(base64.urlsafe_b64decode(launcher[-1])),
            ["agentintercom", "agent", "run", "--scope", "my-scope", "--id", "reviewer",
             "--name", "reviewer", "--", *args],
        )
