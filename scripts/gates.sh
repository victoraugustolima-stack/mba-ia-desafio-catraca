#!/usr/bin/env bash
# Tipos, testes automatizados (com PostgreSQL real) e consistência dos artefatos.
# Uso: ./scripts/gates.sh [comando alternativo dentro do container]
set -euo pipefail
cd "$(dirname "$0")/.."
project="${COMPOSE_PROJECT_NAME:-catraca}-gates"
compose() { docker compose -p "$project" -f compose.gates.yaml "$@"; }
cleanup() { compose down --volumes --remove-orphans --rmi local >/dev/null 2>&1 || true; }
trap cleanup EXIT
compose build gates
compose run --rm gates "$@"
