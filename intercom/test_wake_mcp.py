import runpy
import threading
import unittest
from pathlib import Path
from subprocess import CompletedProcess
from unittest.mock import patch

bridge = runpy.run_path(str(Path(__file__).with_name("wake-mcp")))


class WakeTest(unittest.TestCase):
    def test_new_message_wakes_the_named_idle_pane_once(self):
        inbox = [
            "invalid JSON",
            '{"id":"message-1","preview":"untrusted content"}',
            '{"id":"message-1","preview":"duplicate"}',
        ]
        with patch("subprocess.run", return_value=CompletedProcess([], 0)) as run:
            bridge["wake"](inbox, "w2:p1", "project", threading.Event())

        prefix = ["herdr", "--session", "project", "agent"]
        self.assertEqual([call.args[0] for call in run.call_args_list], [
            prefix + ["wait", "w2:p1", "--until", "idle", "--until", "done",
                      "--timeout", "1000"],
            prefix + ["prompt", "w2:p1", bridge["WAKE_PROMPT"]],
        ])
