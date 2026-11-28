#!/usr/bin/env bash
set -euo pipefail

if [[ ${1:-} == --help || ${1:-} == -h ]]; then
  cat <<'EOF'
Usage: install.sh [configure-host options]

Options: --host HOST, --project DIR, --mcp-config FILE, --skills-dir DIR
Set AGENT_ORCHESTRATION_HOME to choose a different install directory.
EOF
  exit 0
fi

invocation_dir=$PWD
source_dir=
if [[ -n ${BASH_SOURCE[0]:-} ]]; then
  source_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
fi
stack=${AGENT_ORCHESTRATION_HOME:-"$HOME/.local/share/agent-orchestration"}
[[ $stack == /* ]] || stack="$invocation_dir/$stack"
if [[ -d "$stack" ]]; then
  stack=$(cd -- "$stack" && pwd -P)
fi

if [[ "$source_dir" == "$stack" && -f "$source_dir/bin/configure-host.cjs" ]]; then
  :
elif [[ -d "$stack/.git" ]]; then
  origin=$(git -C "$stack" remote get-url origin 2>/dev/null || true)
  case "$origin" in
    https://github.com/Haadesx/agent-orchestration-skill.git|git@github.com:Haadesx/agent-orchestration-skill.git) ;;
    *) echo "Refusing to update $stack: origin is not the Agent Orchestration repository." >&2; exit 1 ;;
  esac
  if [[ $(git -C "$stack" branch --show-current) != main ]]; then
    echo "Switch the checkout at $stack to main to update it." >&2
    exit 1
  fi
  git -C "$stack" -c credential.helper= -c 'credential.helper=!gh auth git-credential' pull --ff-only origin main
elif [[ -e "$stack" || -L "$stack" ]]; then
  echo "Refusing to replace existing non-repository path: $stack" >&2
  exit 1
else
  mkdir -p "$(dirname -- "$stack")"
  if ! command -v gh >/dev/null 2>&1; then
    echo "GitHub CLI (gh) is required to clone the private repository." >&2
    exit 1
  fi
  git -c credential.helper= -c 'credential.helper=!gh auth git-credential' clone \
    https://github.com/Haadesx/agent-orchestration-skill.git "$stack"
fi

stack=$(cd -- "$stack" && pwd -P)
runtime="$stack/.runtime"
mkdir -p "$runtime/bin"
. "$stack/bin/runtime-env" "$stack"
scratch=$(mktemp -d "$runtime/install.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT

case "$(uname -s)" in
  Darwin) os=darwin; jq_os=macos ;;
  Linux) os=linux; jq_os=linux ;;
  *) echo "Run the installer on macOS or Linux, including WSL." >&2; exit 1 ;;
esac
case "$(uname -m)" in
  x86_64|amd64) node_arch=x64; jq_arch=amd64 ;;
  arm64|aarch64) node_arch=arm64; jq_arch=arm64 ;;
  *) echo "The installer targets x86-64 and ARM64." >&2; exit 1 ;;
esac

if ! command -v uv >/dev/null; then
  curl -fsSL --retry 2 https://astral.sh/uv/install.sh |
    env UV_UNMANAGED_INSTALL="$runtime/bin" sh
fi
if ! python3 -c 'import sys; sys.exit(sys.version_info < (3, 10))' >/dev/null 2>&1; then
  export UV_PYTHON_INSTALL_DIR="$runtime/python"
  uv python install --no-bin 3.12
  ln -sfn -- "$(uv python find --managed-python 3.12)" "$runtime/bin/python3"
fi
if ! command -v herdr >/dev/null; then
  curl -fsSL --retry 2 https://herdr.dev/install.sh |
    env HERDR_INSTALL_DIR="$runtime/bin" sh
fi

download_checked() {
  local base=$1 archive=$2 checksums=$3 expected
  expected=$(awk -v asset="$archive" '$2 == asset || $2 == "*" asset { print $1; exit }' "$checksums")
  [[ $expected =~ ^[0-9a-fA-F]{64}$ ]] || { echo "Missing checksum for $archive." >&2; exit 1; }
  curl -fsSL --retry 2 "$base/$archive" -o "$scratch/$archive"
  python3 - "$scratch/$archive" "$expected" <<'PY'
import hashlib
import sys
from pathlib import Path

if hashlib.sha256(Path(sys.argv[1]).read_bytes()).hexdigest() != sys.argv[2].lower():
    sys.exit(f"Checksum failed for {Path(sys.argv[1]).name}")
PY
}

if ! command -v jq >/dev/null; then
  jq_base=https://github.com/jqlang/jq/releases/download/jq-1.8.1
  jq_asset="jq-$jq_os-$jq_arch"
  curl -fsSL --retry 2 "$jq_base/sha256sum.txt" -o "$scratch/jq-checksums"
  download_checked "$jq_base" "$jq_asset" "$scratch/jq-checksums"
  install -m 755 "$scratch/$jq_asset" "$runtime/bin/jq"
fi
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 20)' >/dev/null 2>&1 ||
   ! command -v npm >/dev/null; then
  node_base=https://nodejs.org/dist/latest-v22.x
  curl -fsSL --retry 2 "$node_base/SHASUMS256.txt" -o "$scratch/node-checksums"
  node_suffix="-$os-$node_arch.tar.gz"
  node_asset=$(awk -v suffix="$node_suffix" '$2 ~ /^node-v22[.]/ && substr($2, length($2)-length(suffix)+1) == suffix { print $2; exit }' "$scratch/node-checksums")
  [[ $node_asset =~ ^node-v22[.][0-9]+[.][0-9]+-$os-$node_arch[.]tar[.]gz$ ]] ||
    { echo "No supported Node.js 22 archive was found." >&2; exit 1; }
  download_checked "$node_base" "$node_asset" "$scratch/node-checksums"
  mkdir "$scratch/node"
  tar -xzf "$scratch/$node_asset" -C "$scratch/node" --strip-components 1
  mv "$scratch/node" "$runtime/node"
fi
hash -r
npm install --prefix "$runtime" --no-save --no-package-lock --no-audit --no-fund \
  jsonc-parser@3.3.1 agentintercom-cli@0.2.0
uv run --script "$stack/bin/orchestration-mcp" --help >/dev/null

if command -v opencode >/dev/null; then
  if ! herdr integration status | grep -E '^opencode: current' >/dev/null; then
    mkdir -p "${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
    herdr integration install opencode
  fi
fi
cd "$invocation_dir"
node "$stack/bin/configure-host.cjs" "$stack" "$@"
