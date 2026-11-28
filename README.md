# Agent Orchestration

This private skill lets a coding agent delegate work to named Herdr workers and coordinate them through Agent Intercom. The skill is host-independent: install it in a compatible agent's skills directory, use the stdio MCP server where the host supports MCP, or run the terminal commands directly.

## Install the skill

From your project root on macOS or Linux (including WSL), run this with Git and an authenticated GitHub CLI account that can access the repository:

```sh
installer="$(gh api -H 'Accept: application/vnd.github.raw+json' repos/Haadesx/agent-orchestration-skill/contents/install.sh)" && bash -c "$installer" --
```

Run the same line to update. The installer keeps the checkout at `~/.local/share/agent-orchestration`, installs the shared skill, and configures detected IDEs for the current project. Skill links follow the checkout. Existing skill copies and other MCP entries stay in place.

Append options after `--` when needed:

| Option | What it does |
| --- | --- |
| `--host vscode` or `--host cursor` | Configure that IDE in this project. |
| `--host codex`, `claude`, `opencode`, `pi`, `gemini`, or `antigravity` | Install the skill for that coding agent. |
| `--host mcp` | Generate a config you can import into another MCP host. |
| `--mcp-config PATH` | Merge the servers into a config at the given path. |
| `--skills-dir PATH` | Link the skill into another host's skill directory. |
| `--project PATH` | Configure a project other than the current one. |
| `--host terminal` | Install the command-line tools. |

The installer adds missing runtime dependencies under its own checkout,
including [Herdr](https://herdr.dev/tui/docs/install/),
[uv](https://docs.astral.sh/uv/), and
[Agent Intercom](https://github.com/october-dev/agentintercom).
Use your preferred installed worker harness and sign in to its model provider
as usual. With OpenCode installed, the installer also checks its Herdr integration.

Open your project in the coding agent and ask it to use Agent Orchestration to assign workers, link them in Intercom, and review their changes.

The installed MCP launcher starts Herdr and Intercom services on demand.
Reload your IDE and approve its normal workspace and MCP trust prompts.

## Use with an MCP-capable host

If you need to configure MCP manually, use the host's stdio MCP format. For example, the generic `mcpServers` shape is:

```json
{
  "mcpServers": {
    "agent-orchestration": {
      "command": "/absolute/path/to/agent-orchestration/bin/start-mcp",
      "args": ["orchestration", "/absolute/path/to/project"],
      "env": {
        "HERDR_SESSION": "agent-orchestration",
        "INTERCOM_SCOPE": "agent-orchestration"
      }
    },
    "agent-intercom": {
      "command": "/absolute/path/to/agent-orchestration/bin/start-mcp",
      "args": ["intercom", "/absolute/path/to/project"]
    }
  }
}
```

Use the host's MCP configuration format. In VS Code's `.vscode/mcp.json`, put both entries under `servers` and set their `type` to `stdio`. [VS Code MCP setup](https://code.visualstudio.com/docs/agent-customization/mcp-servers) · [MCP stdio transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports#stdio)

The orchestration server provides `list_workers`, `spawn_worker`, `prompt_worker`, `read_worker`, and `link_workers`. The Intercom server provides inbox and messaging tools. Keep the scope names in both entries consistent. To add an existing IDE agent as a worker, give its Intercom connection a unique `--agent` ID in that scope and link that ID to its teammates.

## Use from a terminal

From the installed checkout, start the services and launch a worker. Pass the
worker's own CLI flags after `--`:

```sh
bin/start-mcp services /path/to/project
bin/spawn-worker --harness command worker default /path/to/project -- my-cli --native-flag value
```

In MCP, pass `harness: "command"` and `native_args: ["my-cli", "--native-flag", "value"]` to `spawn_worker`. The launcher submits the command in a Herdr pane under a scoped Intercom identity and returns the `pane_id`. Pass tasks as CLI arguments or through Intercom. Use the pane ID to inspect output. [Skill instructions](skills/agent-orchestration/SKILL.md)

Native lifecycle and prompt control depend on the worker's Herdr integration. A custom CLI can poll its scoped inbox using `agentintercom inbox --json`. A cloud or GUI-only host needs an authorized connection such as a workspace terminal or MCP bridge.
