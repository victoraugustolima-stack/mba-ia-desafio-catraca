#!/usr/bin/env bash
# Derruba tudo que o up.sh iniciou. Os dados ficam no volume; use --volumes para apagá-los.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose down --remove-orphans "$@"
