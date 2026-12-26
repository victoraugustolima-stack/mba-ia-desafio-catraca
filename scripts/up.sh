#!/usr/bin/env bash
# Sobe o produto com a seed carregada. Só retorna quando ele responde.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose up -d --build --wait
echo "Catraca no ar: http://localhost:${CATRACA_PORT:-8787}"
