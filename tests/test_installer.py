import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
JSONC = ROOT / ".runtime" / "node_modules" / "jsonc-parser"


@unittest.skipUnless(shutil.which("node") and JSONC.is_dir(), "run install.sh to load installer dependencies")
class InstallerTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.home = Path(temporary.name).resolve()
        self.project = self.home / "project with spaces"
        self.config = self.project / ".vscode" / "mcp.json"
        self.config.parent.mkdir(parents=True)

    def configure(self, *args):
        return subprocess.run(
            ["node", ROOT / "bin/configure-host.cjs", ROOT, *args],
            cwd=self.project, env=dict(os.environ, HOME=str(self.home)),
            capture_output=True, text=True, timeout=15,
        )

    def test_vscode_merge_keeps_settings_and_is_idempotent(self):
        self.config.write_text(
            '{\n  // preserve this comment\n  "servers": {"existing": {"command": "keep"},},\n}\n'
        )
        installed = self.configure("--host", "vscode")
        self.assertEqual(installed.returncode, 0, installed.stderr)
        text = self.config.read_text()
        self.assertIn("// preserve this comment", text)
        self.assertIn('"command": "keep"', text)
        self.assertIn('"agent-orchestration-intercom"', text)
        self.assertIn(str(self.project), text)

        repeated = self.configure("--host", "vscode")
        self.assertEqual(repeated.returncode, 0, repeated.stderr)
        self.assertEqual(self.config.read_text(), text)

    def test_unknown_host_config_and_conflicting_entries(self):
        config = self.project / "any-mcp.json"
        installed = self.configure("--host", "mcp", "--mcp-config", str(config))
        self.assertEqual(installed.returncode, 0, installed.stderr)
        servers = json.loads(config.read_text())["mcpServers"]
        self.assertEqual(servers["agent-orchestration"]["args"], ["orchestration", str(self.project)])

        conflicting = '{"mcpServers":{"agent-orchestration":{"command":"mine"}}}\n'
        config.write_text(conflicting)
        refused = self.configure("--host", "mcp", "--mcp-config", str(config))
        self.assertNotEqual(refused.returncode, 0)
        self.assertEqual(config.read_text(), conflicting)
