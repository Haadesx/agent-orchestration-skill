import asyncio
import importlib.util
import runpy
import tempfile
import unittest
from pathlib import Path


@unittest.skipUnless(importlib.util.find_spec("mcp"), "requires the MCP Python SDK")
class McpToolsTest(unittest.TestCase):
    def test_worker_tools_publish_schemas(self):
        entrypoint = Path(__file__).resolve().parents[1] / "bin" / "orchestration-mcp"
        with tempfile.TemporaryDirectory() as project:
            server = runpy.run_path(str(entrypoint))["create_server"](Path(project))
            tools = {tool.name: tool for tool in asyncio.run(server.list_tools())}
        self.assertEqual(
            set(tools), {"list_workers", "spawn_worker", "prompt_worker", "read_worker", "link_workers"}
        )
        self.assertEqual(tools["list_workers"].outputSchema["type"], "object")
        self.assertEqual(tools["spawn_worker"].outputSchema["type"], "object")
        self.assertIn("native_args", tools["spawn_worker"].inputSchema["properties"])
