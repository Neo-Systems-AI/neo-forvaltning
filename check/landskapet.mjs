// Landskapet i felles/landskapet/: målene i malene.md og én fil per område, med en valgfri innledning (Overlappet,
// Sakstypene) og kandidatene. Hver påstand viser til en kilde i registeret i felles/kilder/, slik påstandene i
// forståelsen gjør. Hver kandidat er et item («## <id> <tittel>» med en yaml-blokk) som sier hva den blir (`blir`), og
// løsningen den er blitt (`losning`) når den er valgt. En annen «##» i en områdefil er rød. Rekkefølgen i malene.md
// viser til kandidatene med id. Hullene står under «Hullene» og er ikke påstander. Om en vurdering er god, avgjør ingen
// sjekk.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { citations, claims, dirs, entries, headings, items, text } from "./les.mjs";
import { registry } from "./kilder.mjs";

export const CHECKS = [
  { name: "landskapet", about: "Landskapet står i felles/landskapet/ med malene.md og én fil per område, hver påstand viser til en kilde i felles/kilder/, og hver kandidat sier hva den blir" },
];

export const DIR = "felles/landskapet";
const NAVN = /^[a-z0-9]+(-[a-z0-9]+)*\.md$/;
// Innledningen i en områdefil, før kandidatene: seksjonene formen har i tillegg til kandidatene.
const INNLEDNING = /^(overlappet|sakstypene)$/i;
// Hullene og spørsmålene står under disse overskriftene, og er ikke påstander.
const HULL = /^(hullene|det kildene ikke svarer på)/i;

export function checkLandskapet(root) {
  const f = [];
  const red = (file, message, line) => f.push({ check: "landskapet", file, ...(line ? { line } : {}), message });
  if (!existsSync(join(root, DIR))) return f;

  const files = [];
  for (const n of entries(root, DIR)) {
    if (n.startsWith(".") || n === "README.md") continue;
    const rel = `${DIR}/${n}`;
    if (dirs(root, DIR).includes(n) || !NAVN.test(n)) red(rel, `${DIR}/ har README.md, malene.md og én fil per område (<omrade>.md, små bokstaver og bindestrek), uten mapper. Det som ikke har en form, finnes ikke. Flytt innholdet inn i en av dem, og ta bort ${n}`);
    else files.push(rel);
  }

  const ids = registry(root, "felles");
  const regFile = "felles/kilder/kilder.md";
  const kandidater = new Map();
  for (const rel of files) {
    const md = readFileSync(join(root, rel), "utf8");
    for (const c of claims(md)) {
      if (HULL.test(c.section)) continue;
      const cited = citations(c.text);
      if (!cited.length && /`[\w-]+\.md`/.test(c.text)) continue;
      if (!cited.length) red(rel, `Påstanden viser ikke til en kilde: «${c.text.split("\n")[0].slice(2, 80)}». Vis til kilden i ${regFile} ([K1], [E1]), eller flytt den til «Hullene»`, c.line);
      for (const id of cited) {
        if (!ids.has(id)) red(rel, `${id} står ikke i registeret (${regFile}). Rett id-en, eller legg kilden inn i registeret`, c.line);
        else if (ids.get(id).trukket) red(rel, `${id} er trukket tilbake (${ids.get(id).grunn || "uten grunn"}). Skriv påstanden fra en annen kilde, eller ta den bort`, c.line);
      }
    }
    if (rel.endsWith("/malene.md")) continue;
    const its = items(md);
    const kandidatLinjer = new Set(its.map((it) => it.line));
    const forste = its.length ? Math.min(...its.map((it) => it.line)) : Infinity;
    for (const h of headings(md)) {
      if (kandidatLinjer.has(h.line)) continue;
      if (!INNLEDNING.test(h.text)) red(rel, `«## ${h.text}» er verken en kandidat eller en seksjon i formen. En kandidat er «## <id> <tittel>» med en yaml-blokk rett under; før kandidatene kan «## Overlappet» og «## Sakstypene» stå. Gjør den til en kandidat, eller flytt innholdet dit det hører hjemme`, h.line);
      else if (h.line > forste) red(rel, `«## ${h.text}» står etter kandidatene. Innledningen (Overlappet, Sakstypene) står før den første kandidaten. Flytt den opp`, h.line);
    }
    for (const it of its) {
      if (it.error) {
        red(rel, `${it.id}: yaml-blokken kan ikke leses (${it.error}). Rett YAML-en der feilen sier`, it.line);
        continue;
      }
      if (kandidater.has(it.id)) red(rel, `Kandidaten ${it.id} står også i ${kandidater.get(it.id)}. En kandidat står ett sted; gi den ene en ny id`, it.line);
      kandidater.set(it.id, rel);
      if (!text(it.fields.blir)) red(rel, `${it.id}: blir mangler: hvilken sakstype eller familie kandidaten blir. Legg det inn i yaml-blokken (blir: <sakstypen eller familien>)`, it.line);
      if (it.fields.losning !== undefined && !existsSync(join(root, "losninger", String(it.fields.losning), "losning.yaml"))) red(rel, `${it.id}: løsningen ${it.fields.losning} finnes ikke (losninger/${it.fields.losning}/losning.yaml). Rett navnet, eller ta bort losning til løsningen er laget`, it.line);
    }
  }

  // Rekkefølgen i malene.md: «1. `<id>` …», hver id en kandidat i en områdefil.
  const malene = `${DIR}/malene.md`;
  if (existsSync(join(root, malene))) {
    let under = false;
    readFileSync(join(root, malene), "utf8").split("\n").forEach((line, i) => {
      const h = /^#{1,6}\s+(.*)$/.exec(line);
      if (h) under = /^rekkefølgen/i.test(h[1].trim());
      const m = under && /^\d+\.\s+`([^`]+)`/.exec(line);
      if (m && !kandidater.has(m[1])) red(malene, `Rekkefølgen viser til ${m[1]}, som ikke er en kandidat i en områdefil. Rett id-en, eller skriv kandidaten`, i + 1);
    });
  }
  return f;
}
