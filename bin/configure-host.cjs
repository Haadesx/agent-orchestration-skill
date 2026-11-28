const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createHash } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { isDeepStrictEqual } = require("node:util");

const [stackArg, ...argv] = process.argv.slice(2);
const stack = path.resolve(stackArg || ".");
const home = os.homedir();
const shared = path.join(home, ".agents", "skills");
const skills = {
  codex: shared,
  claude: path.join(process.env.CLAUDE_CONFIG_DIR || path.join(home, ".claude"), "skills"),
  opencode: path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), "opencode", "skills"),
  pi: process.env.PI_CODING_AGENT_DIR ? path.join(process.env.PI_CODING_AGENT_DIR, "skills") : shared,
  gemini: shared,
  antigravity: path.join(home, ".gemini", "config", "skills"),
  cursor: path.join(home, ".cursor", "skills"),
  vscode: shared,
};

function options(args) {
  const result = { host: "auto" };
  const flags = {
    "--host": "host",
    "--project": "project",
    "--mcp-config": "mcpConfig",
    "--skills-dir": "skillsDir",
  };
  for (let i = 0; i < args.length; i++) {
    const key = flags[args[i]];
    if (!Object.hasOwn(flags, args[i]) || !args[i + 1] || args[i + 1].startsWith("--")) {
      throw new Error(`Expected a supported option and value near ${args[i]}`);
    }
    result[key] = args[++i];
  }
  const supported = ["auto", "mcp", "terminal", ...Object.keys(skills)];
  if (!supported.includes(result.host)) throw new Error(`Choose a host from ${supported.join(", ")}.`);
  return result;
}

function stat(file) {
  try {
    return fs.lstatSync(file);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function installed(program) {
  return (process.env.PATH || "").split(path.delimiter).some((directory) => {
    try {
      fs.accessSync(path.join(directory, program), fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}

function linkSkill(directory) {
  const source = path.join(stack, "skills", "agent-orchestration");
  const target = path.join(directory, "agent-orchestration");
  fs.mkdirSync(directory, { recursive: true });
  const prior = stat(target);
  if (prior) {
    const matched = prior.isSymbolicLink() &&
      path.resolve(directory, fs.readlinkSync(target)) === source;
    if (!matched && !stat(path.join(target, "SKILL.md"))) {
      throw new Error(`Existing skill path ${target} needs a SKILL.md. Choose another --skills-dir.`);
    }
    console.log(`${matched ? "Skill linked" : "Using existing skill"} at ${target}`);
    return;
  }
  fs.symlinkSync(source, target, "dir");
  console.log(`Skill linked at ${target}`);
}

function writeConfig(file, project, schema) {
  const jsonc = require(path.join(stack, ".runtime", "node_modules", "jsonc-parser"));
  let existing = stat(file);
  if (existing?.isSymbolicLink()) {
    file = fs.realpathSync(file);
    existing = stat(file);
  }
  if (existing && !existing.isFile()) throw new Error(`Expected a config file at ${file}`);
  const before = existing ? fs.readFileSync(file, "utf8") : "{}\n";
  const errors = [];
  const document = jsonc.parse(before, errors, { allowTrailingComma: true });
  if (errors.length || !document || Array.isArray(document) || typeof document !== "object") {
    throw new Error(`Fix the JSON or JSONC in ${file} before installing MCP.`);
  }
  const key = schema || (Object.hasOwn(document, "servers") ? "servers" : "mcpServers");
  if (Object.hasOwn(document, key) &&
      (!document[key] || Array.isArray(document[key]) || typeof document[key] !== "object")) {
    throw new Error(`Expected ${key} to be an object in ${file}`);
  }
  const command = path.join(stack, "bin", "start-mcp");
  const server = (role) => ({
    ...(key === "servers" ? { type: "stdio" } : {}),
    command,
    args: [role, project],
  });
  const entries = {
    "agent-orchestration": server("orchestration"),
    "agent-orchestration-intercom": server("intercom"),
  };
  let text = before;
  for (const [id, config] of Object.entries(entries)) {
    if (isDeepStrictEqual(document[key]?.[id], config)) continue;
    if (Object.hasOwn(document[key] || {}, id)) {
      const prior = document[key][id];
      const legacy = id === "agent-orchestration" &&
        prior?.args?.includes(path.join(stack, "bin", "orchestration-mcp"));
      if (!legacy && prior?.command !== command) {
        throw new Error(`${file} already defines ${id}. Use --host mcp for a separate config.`);
      }
    }
    const formattingOptions = { insertSpaces: true, tabSize: 2, eol: before.includes("\r\n") ? "\r\n" : "\n" };
    text = jsonc.applyEdits(text, jsonc.modify(text, [key, id], config, { formattingOptions }));
  }
  if (text !== before) {
    const directory = path.dirname(file);
    fs.mkdirSync(directory, { recursive: true });
    const temporary = fs.mkdtempSync(path.join(directory, ".agent-orchestration-"));
    const draft = path.join(temporary, "mcp.json");
    try {
      if (existing) {
        const copied = spawnSync("cp", ["-p", file, draft], { encoding: "utf8" });
        if (copied.status !== 0) throw new Error(`Could not preserve permissions for ${file}.`);
      }
      fs.writeFileSync(draft, text, { mode: 0o600 });
      if ((existing && fs.readFileSync(file, "utf8") !== before) || (!existing && stat(file))) {
        throw new Error(`${file} changed during installation. Run the installer again.`);
      }
      fs.renameSync(draft, file);
    } finally {
      fs.rmSync(draft, { force: true });
      fs.rmdirSync(temporary);
    }
  }
  console.log(`MCP configured at ${file}`);
}

function main() {
  const args = options(argv);
  const git = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" });
  const gitRoot = git.status === 0 ? git.stdout.trim() : "";
  const project = fs.realpathSync(args.project || gitRoot || process.cwd());
  if (!fs.statSync(project).isDirectory()) throw new Error(`Expected a project directory at ${project}`);
  const links = new Set();
  const hosts = new Set([args.host]);
  if (args.host === "auto") {
    links.add(shared);
    if (installed("claude") || stat(path.dirname(skills.claude))) hosts.add("claude");
    if (installed("opencode") || stat(path.dirname(skills.opencode)) || stat(path.join(home, ".opencode"))) hosts.add("opencode");
    if (installed("agy") || stat(path.join(home, ".gemini", "config"))) hosts.add("antigravity");
    if (installed("pi") && process.env.PI_CODING_AGENT_DIR) hosts.add("pi");
    const ideDetected = (name, cli, app) => {
      if (stat(path.join(project, `.${name}`))) return true;
      if (!args.project && !gitRoot && (project === home || project === path.parse(project).root)) return false;
      return installed(cli) || ["/Applications", path.join(home, "Applications")]
        .some((directory) => stat(path.join(directory, app)));
    };
    if (ideDetected("vscode", "code", "Visual Studio Code.app")) hosts.add("vscode");
    if (ideDetected("cursor", "cursor", "Cursor.app")) hosts.add("cursor");
  }
  if (args.skillsDir) links.add(path.resolve(args.skillsDir));
  for (const host of hosts) if (skills[host]) links.add(skills[host]);
  for (const directory of links) linkSkill(directory);

  if (hosts.has("vscode")) writeConfig(path.join(project, ".vscode", "mcp.json"), project, "servers");
  if (hosts.has("cursor")) writeConfig(path.join(project, ".cursor", "mcp.json"), project, "mcpServers");
  if (hosts.has("mcp") || args.mcpConfig) {
    const id = createHash("sha256").update(project).digest("hex").slice(0, 16);
    const file = args.mcpConfig || path.join(stack, ".runtime", "mcp", `${id}.json`);
    writeConfig(path.resolve(file), project);
    if (!args.mcpConfig) console.log("Import that config using your host's MCP settings.");
  }
  console.log(`Agent Orchestration installed at ${stack}`);
  if (hosts.has("terminal")) console.log(`Worker launcher: ${path.join(stack, "bin", "spawn-worker")}`);
  else console.log("Reload your coding agent and ask it to use Agent Orchestration.");
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
