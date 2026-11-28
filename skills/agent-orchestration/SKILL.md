---
name: agent-orchestration
description: Run the AgentOrchestration pipeline with Herdr and Agent Intercom. Use when the user asks to spawn coding workers, requests a worker count, harness, model, or approval mode, or wants workers to coordinate and review changes.
---

# Agent orchestration

Operate the local orchestration stack from the current coding agent. Herdr runs the workers. Agent Intercom carries peer requests and replies. Workers should launch more workers only when authorized to act as orchestrators.

## Locate the stack

Use the current project's checkout as the workers' project directory. The stack itself is installed separately. In shell examples below, set these variables first:

```sh
stack="${AGENT_ORCHESTRATION_HOME:-$HOME/.local/share/agent-orchestration}"
export PATH="$HOME/.opencode/bin:$HOME/.local/bin:/opt/homebrew/bin:$PATH"
scope="${INTERCOM_SCOPE:-agent-orchestration}"
```

Read the setup and recovery instructions in `$stack/README.md`. If the checkout or required binaries are unavailable, report the missing dependency.

## Decide what to launch

1. Read the request and inspect the target checkout before asking questions. Keep the worker count, harness, model, and permissions the user specified, including settings that differ by worker. Ask together only for decisions that block a useful assignment, such as the target repo or the first user-visible behavior of a new app. Use the host's question tool when available. When the goal and constraints are clear, continue without a separate approval step. Respect the host's plan or execution mode.
2. If no count is specified, use one worker for tightly coupled work and one per genuinely parallel assignment when the work splits cleanly. A separate review or test assignment can use an extra worker when it adds value. When the user gives a count, use that number and assign nonoverlapping implementation, testing, or review work. Do not silently add or substitute workers.
3. Default to OpenCode with the model set in `OPENCODE_WORKER_MODEL` or `opencode-go/deepseek-v4.1-flash`, and use the harness's normal permission rules. For an explicitly chosen different harness, use its configured default model unless the user names one. Check that the harness is installed, the model is selectable, and the requested permissions map to its native controls before starting the team. If a request cannot be honored, explain the specific incompatibility and ask only if choosing an alternative is necessary. Auto-approve applies only within the worker's existing permission and sandbox boundaries unless the user explicitly requests a supported broader mode.

When the user requests a local or remote model server, resolve its model against the selected harness's configured catalog. Use the provider's exact model ID and check for concurrency limits on shared inference servers.

## Start and delegate

1. Check `agentintercom status` and `"$stack/bin/herd" status server`. On an authorized live launch, start Agent Intercom with `agentintercom start` if stopped. Start a stopped Herdr session with `"$stack/bin/herd" server` using the shell tool's background option, then verify readiness. Use `agentintercom workspace list` to check the scope and `agentintercom workspace create "$scope"` if it does not exist.
2. Pick unique, lowercase worker names. Use separate files or worktrees where edits could overlap. For OpenCode, pass `interactive` to keep normal approvals, `auto` when requested, or `read-only` for file inspection and Intercom messaging. Pass the exact model ID or `default`:

   ```sh
   INTERCOM_WAKE=1 "$stack/bin/spawn-worker" --permissions "$approval" "$worker" "$model" "$project"
   ```

   For other harnesses, check the installed CLI's help and Herdr's supported kinds. Use the Herdr kind (for example `claude`, `codex`, `pi`, or `agy` for Antigravity) and pass exact, verified model and permission options after `--`:

   ```sh
   "$stack/bin/spawn-worker" --harness "$kind" "$worker" default "$project" -- <native options>
   ```

   For instance, a Codex worker requested with workspace writes and no approval prompts uses `-- --model "$model" --sandbox workspace-write --ask-for-approval never`. A Claude worker requested in Plan mode uses `-- --model "$model" --permission-mode plan`. Do not use an unrestricted bypass as a substitute for auto-approve.

   For an installed CLI without a Herdr integration, pass `--harness command`
   and give its executable and native flags after `--`. Read output by the
   returned `pane_id` using `"$stack/bin/herd" pane read "$pane_id"`. Supply
   tasks through its native CLI or scoped Intercom inbox. An already running
   IDE agent can join through its own Intercom connection.
3. Link teams using `agentintercom link --scope "$scope" "$worker_a" "$worker_b"`. OpenCode gets an MCP inbox with idle wake. A custom command launched with `--harness command` gets a scoped Intercom identity. For a different existing harness, use its configured Intercom connection or initialize its identity with `agentintercom agent run --scope "$scope" --id "$worker" --name "$worker" -- /usr/bin/true` where shell access is allowed. It can use the same prefix with `agentintercom inbox --json` or `agentintercom message send`. Verify peer registration before linking. CLI workers must explicitly check their inboxes.
4. Send each worker a brief with the agreed outcome, owned files or worktree, expected tests, and exact Intercom peer IDs. For native workers use `"$stack/bin/herd" agent prompt "$worker" "$brief"`. Ask teammates to report blockers and review requests through Intercom and to read and acknowledge replies. If a launch fails, report the actual worker count and inspect the affected pane before retrying.

## Monitor and integrate

- Inspect `"$stack/bin/herd" agent list` and `"$stack/bin/herd" agent read "$worker" --source visible`. If a turn stalls, inspect the worker before sending it another prompt. An Intercom message wakes an idle worker when `INTERCOM_WAKE=1` was enabled.
- For your own Intercom traffic, open a scoped identity with `agentintercom agent run --scope "$scope" --id "$orchestrator" --name "$orchestrator" --connect-to "$worker" -- agentintercom message send --to "$worker" --mode request --body "$message"`. Use the same orchestrator ID with `agentintercom inbox --json` as the child command to read replies.
- Review the actual diffs and run integration tests before reporting completion. Use `"$stack/bin/herd" pane close "$pane_id"` to close a finished worker when requested. Keep unrelated panes and services running.
- For a failed OpenCode turn, preserve the session ID and inspect any edits before retrying. If compatible with the user's model instructions, switch through `/models` or use `opencode run --session "$session_id" --model "$next_model"` for a noninteractive run. A pending turn may replay on resume.
