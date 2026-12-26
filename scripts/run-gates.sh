#!/bin/sh
# Roda dentro do container: as três checagens ao mesmo tempo, com a saída de cada uma em bloco.
out=$(mktemp -d)
npm run -s typecheck >"$out/tipos" 2>&1 & types=$!
npm test -s >"$out/testes" 2>&1 & tests=$!
npm run -s check-docs >"$out/artefatos" 2>&1 & docs=$!
status=0
report() {
  if wait "$2"; then echo "== $1: ok"; else echo "== $1: FALHOU"; status=1; fi
  cat "$out/$1"
}
report tipos $types
report artefatos $docs
report testes $tests
[ $status -eq 0 ] && echo "GATES: ok" || echo "GATES: FALHARAM"
exit $status
