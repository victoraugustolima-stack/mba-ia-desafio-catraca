/** Gate dos artefatos: rastreabilidade entre PRD e contratos, e estado do projeto batendo com os arquivos. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');
const matches = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((m) => m[1]!);
const problems: string[] = [];
const check = (ok: unknown, message: string) => void (ok || problems.push(message));

type Feature = { id: string; status: string; pasta: string; relatorio: string | null };
const { features } = JSON.parse(read('docs/state.json')) as { features: Feature[] };
const prd = read('docs/PRD.md');

const featureIds = matches(prd, /^\| (F\d\d) \|/gm);
const criteria = matches(prd, /^- \*\*(F\d\d-C\d+)\*\*/gm);
const crossRows = [...prd.matchAll(/^\| (X-\d\d) \| (F\d\d) → (F\d\d).*\| (F\d\d) \|$/gm)];
const criteriaText = prd.split('\n').filter((line) => /^(- \*\*F\d\d-C|\| X-)/.test(line)).join('\n');

check(featureIds.length >= 5, 'PRD: menos de 5 features');
check(featureIds.join() === features.map((f) => f.id).join(), 'state.json e PRD listam features diferentes');

for (let n = 1; n <= 13; n++) {
  const rule = `R${String(n).padStart(2, '0')}`;
  check(new RegExp(`\\b${rule}\\b`).test(criteriaText), `PRD: ${rule} não é citada em nenhum critério`);
}
for (const [, from, to] of prd.matchAll(/^ {2}(F\d\d) --> (F\d\d)$/gm)) {
  check(crossRows.some((row) => row[2] === from && row[3] === to), `PRD: dependência ${from} → ${to} sem critério cross-feature`);
}

for (const feature of features) {
  for (const file of ['spec.md', 'plano.md', 'contrato.md']) {
    check(existsSync(`${feature.pasta}/${file}`), `${feature.id}: falta ${file}`);
  }
  const contract = read(`${feature.pasta}/contrato.md`);
  const items = matches(contract, /^\| (CT-\d\d) \|/gm);
  const mapping = new Map([...contract.matchAll(/^\| ((?:F\d\d-C\d+)|(?:X-\d\d)) \| (.+) \|$/gm)].map((m) => [m[1]!, m[2]!.split(', ')]));
  const expected = [
    ...criteria.filter((c) => c.startsWith(feature.id)),
    ...crossRows.filter((row) => row[4] === feature.id).map((row) => row[1]!),
  ];
  for (const id of expected) check(mapping.has(id), `${feature.id}: contrato não mapeia ${id}`);
  for (const [id, targets] of mapping) {
    for (const item of targets) check(items.includes(item), `${feature.id}: ${id} aponta para ${item}, que não existe`);
  }

  check(['pendente', 'em andamento', 'concluída'].includes(feature.status), `${feature.id}: status desconhecido`);
  if (feature.status !== 'concluída') continue;
  if (!feature.relatorio || !existsSync(feature.relatorio)) {
    problems.push(`${feature.id}: concluída sem relatório existente`);
    continue;
  }
  const latest = readdirSync(`${feature.pasta}/avaliacoes`).sort().at(-1);
  check(feature.relatorio === `${feature.pasta}/avaliacoes/${latest}`, `${feature.id}: relatório não é o mais recente`);
  const report = read(feature.relatorio);
  check(/^- Veredito: APROVADO$/m.test(report), `${feature.id}: relatório mais recente não aprova a feature`);
  const verdicts = new Map([...report.matchAll(/^### (CT-\d\d): (.+)$/gm)].map((m) => [m[1]!, m[2]!.trim()]));
  for (const item of items) check(verdicts.get(item) === 'APROVADO', `${feature.id}: ${item} sem APROVADO no relatório`);
}

if (problems.length) {
  console.error(`Artefatos inconsistentes:\n${problems.map((p) => `- ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(`Artefatos consistentes: ${features.length} features, ${criteria.length} critérios, ${crossRows.length} cross-feature.`);
