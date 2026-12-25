#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
echo "[validate] BrighterScript (validação de sintaxe, componentes XML e tipos)"
bunx --bun brighterscript --create-package false
echo "[validate] OK - sem erros de compilação/validação"
