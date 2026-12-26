#!/usr/bin/env bash
# Fluxo do avaliador, passos 2 a 16, contra o produto no ar e no modo padrão. Leva cerca de 1 minuto.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose exec -T web node scripts/flow.ts
