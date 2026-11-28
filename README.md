# Agent Orchestration

This private skill lets a coding agent delegate work to named Herdr workers and coordinate them through Agent Intercom. The skill is host-independent: install it in a compatible agent's skills directory, use the stdio MCP server where the host supports MCP, or run the terminal commands directly.

## Requirements and setup

- macOS or Linux with Git, Bash, `jq`, and Python 3.10 or later. Install [`uv`](https://docs.astral.sh/uv/) for the MCP setup below.
- [Herdr](https://herdr.dev/tui/docs/install/) and [Agent Intercom](https://github.com/october-dev/agentintercom). Install Intercom with `npm install -g agentintercom-cli@0.2.0` using Node.js 20 or later.
- Install the CLI for each worker harness you plan to launch. For OpenCode workers, connect a provider and run `herdr integration install opencode`. [Herdr OpenCode integration](https://herdr.dev/tui/docs/integrations/#opencode)

## Install the skill

Clone this repository, then link `skills/agent-orchestration` into your host's personal skills directory. For Codex-compatible hosts and Claude Code:

```sh
stack="$HOME/.local/share/agent-orchestration"
mkdir -p "$HOME/.local/share" "$HOME/.agents/skills" "$HOME/.claude/skills"
git clone https://github.com/Haadesx/agent-orchestration-skill.git "$stack"
ln -s "$stack/skills/agent-orchestration" "$HOME/.agents/skills/"
ln -s "$stack/skills/agent-orchestration" "$HOME/.claude/skills/"
```

For other hosts, link the same skill folder into that host's configured skills directory and reopen its session. Set `AGENT_ORCHESTRATION_HOME` if you cloned elsewhere.

Open your project in the coding agent and ask it to use Agent Orchestration to assign workers, link them in Intercom, and review their changes.

Start Herdr and Intercom before using MCP or the terminal launcher. With the default clone path, run `"$HOME/.local/share/agent-orchestration/bin/herd" server` in one terminal and `agentintercom start` in another. If the Intercom workspace is absent, run `agentintercom workspace create agent-orchestration`. Set `HERDR_SESSION` and `INTERCOM_SCOPE` in the host environment to select other names. Both default to `agent-orchestration`.

## Use with an MCP-capable host

Configure a stdio MCP server using the host's MCP server format. For example, the generic `mcpServers` shape is:

```json
{
  "mcpServers": {
    "agent-orchestration": {
      "command": "uv",
      "args": ["run", "--script", "/absolute/path/to/agent-orchestration/bin/orchestration-mcp", "--project", "/absolute/path/to/project"],
      "env": {
        "HERDR_SESSION": "agent-orchestration",
        "INTERCOM_SCOPE": "agent-orchestration"
      }
    },
    "agent-intercom": {
      "command": "agentintercom",
      "args": ["mcp", "stdio", "--scope", "agent-orchestration", "--new-session"]
    }
  }
}
```

Use the host's MCP configuration format. In VS Code's `.vscode/mcp.json`, put both entries under `servers` and set their `type` to `stdio`. Make sure the host can find `uv`, `herdr`, and `agentintercom` on its `PATH`. [VS Code MCP setup](https://code.visualstudio.com/docs/agent-customization/mcp-servers) · [MCP stdio transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports#stdio)

The orchestration server provides `list_workers`, `spawn_worker`, `prompt_worker`, `read_worker`, and `link_workers`. The Intercom server provides inbox and messaging tools. Keep the scope names in both entries consistent. To add an existing IDE agent as a worker, give its Intercom connection a unique `--agent` ID in that scope and link that ID to its teammates.

## Use from a terminal

The launcher accepts a selected Herdr harness and forwards native CLI arguments after `--`:

```sh
bin/spawn-worker --harness command worker default /path/to/project -- my-cli --native-flag value
```

In MCP, pass `harness: "command"` and `native_args: ["my-cli", "--native-flag", "value"]` to `spawn_worker`. The launcher submits the command in a Herdr pane under a scoped Intercom identity and returns the `pane_id`. Pass tasks as CLI arguments or through Intercom. Use the pane ID to inspect output. [Skill instructions](skills/agent-orchestration/SKILL.md)

Native lifecycle and prompt control depend on the worker's Herdr integration. A custom CLI can poll its scoped inbox using `agentintercom inbox --json`. A cloud or GUI-only host needs an authorized connection such as a workspace terminal or MCP bridge.
