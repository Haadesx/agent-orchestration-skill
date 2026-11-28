# Agent Orchestration

This skill lets a coding agent delegate work to named Herdr workers, assign
separate files or worktrees, and coordinate peer reviews through Agent Intercom.
It honors the requested worker count, harness, model, and permission mode.

## Prerequisites

- macOS or Linux with Git, Bash, and `jq`.
- [Herdr](https://herdr.dev/tui/docs/install/) and
  [Agent Intercom](https://github.com/october-dev/agentintercom). Install Intercom
  with `npm install -g agentintercom-cli@0.2.0` using Node.js 20 or later.
- [OpenCode 2.x](https://opencode.ai/docs/cli/) for OpenCode workers, with a
  provider connected through `/connect`. Run
  `herdr integration install opencode` once to install the
  [Herdr integration](https://herdr.dev/tui/docs/integrations/#opencode).
- Python 3 for OpenCode's optional Intercom wake bridge. Install any additional
  worker harness you plan to launch.

Make sure the tools are on your shell's `PATH`.

## Install the skill

After you have access to the repository, clone it and link its skill folder:

```sh
stack="$HOME/.local/share/agent-orchestration"
mkdir -p "$HOME/.local/share" "$HOME/.agents/skills" "$HOME/.claude/skills"
git clone https://github.com/Haadesx/agent-orchestration-skill.git "$stack"
ln -s "$stack/skills/agent-orchestration" "$HOME/.agents/skills/"
ln -s "$stack/skills/agent-orchestration" "$HOME/.claude/skills/"
```

The shared skill directory is used by Codex and compatible agents.
`~/.claude/skills` is for Claude Code. For another host, link the same skill
folder into its configured personal skills directory. Reopen the coding
session after installing. For a different clone location, set
`AGENT_ORCHESTRATION_HOME` to that checkout in the host's environment.

## Use it

From a local coding session in your project, ask:

> Use Agent Orchestration to spawn two OpenCode workers with normal approvals.
> Give them separate files and have them review each other's changes over Intercom.

The skill can start the local Herdr and Intercom services when you ask it to
launch workers. Use `HERDR_SESSION` and `INTERCOM_SCOPE` to select named
environments. Both default to `agent-orchestration`.

Run `opencode models --standalone` to see your available models. Set
`OPENCODE_WORKER_MODEL` in the host environment to change the default from
`opencode-go/deepseek-v4.1-flash`, or name the model in your request.
For example, ask for a model from your local inference server after configuring
that provider in the worker harness.

For a worker in Claude Code, Codex, Pi, or Antigravity CLI, name the harness in
your request. The launcher forwards supported native options. Worker messaging
uses the host's Intercom connection or the scoped Intercom CLI; OpenCode
workers get the MCP inbox through the launcher.

The [skill instructions](skills/agent-orchestration/SKILL.md) include the
underlying commands for starting workers, linking peers, and recovering a
failed turn.

## Verify the launchers

```sh
python3 -m unittest discover -s tests -v
python3 -m unittest discover -s intercom -v
```

The tests use local fixtures for launch arguments and Intercom wake behavior.
