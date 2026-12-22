// Versjonene et kunderepo er på, og dem pluginen er laget for. Lett og uten avhengigheter: hooken ved starten av økta,
// trappa og /forvaltning:oppdater leser det samme herfra. Ingen nett, og ingen kall til claude.
//
// Repoet:  `verktoy` i kunde.yaml (malen og forvaltning), og sjekken som er låst i .claude/method.json.
// Pluginen: malen.json i pluginens mappe, med versjonen av malen og sjekken pluginen er laget for.
// Pluginene: det `claude plugin list --json` gir, holdt mot markedsplassen; den som kaller, gir lista.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const MALEN_JSON = join(dirname(fileURLToPath(import.meta.url)), "..", "malen.json");

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

export const gyldig = (v) => SEMVER.test(String(v ?? ""));

// -1, 0 eller 1. En versjon som ikke er x.y.z, kan ikke sammenlignes, og gir en feil.
export function sammenlign(a, b) {
  const [x, y] = [SEMVER.exec(String(a)), SEMVER.exec(String(b))];
  if (!x || !y) throw new Error(`Kan ikke sammenligne versjonene «${a}» og «${b}»: venter x.y.z`);
  for (let i = 1; i <= 3; i++) if (Number(x[i]) !== Number(y[i])) return Number(x[i]) < Number(y[i]) ? -1 : 1;
  return 0;
}

export const nyeste = (versjoner) => [...versjoner].filter(gyldig).sort(sammenlign).at(-1);

// `verktoy` i kunde.yaml, i blokkform eller som { mal: …, forvaltning: … }. Uten YAML-leser: bare de to verdiene.
export function verktoy(tekst) {
  const m = /^verktoy:[ \t]*(\{[^}\n]*\}|(?:\n(?:[ \t]+.*|[ \t]*))*)/m.exec(String(tekst ?? ""));
  if (!m) return null;
  const verdi = (k) => new RegExp(`(?:^|[\\s{,])${k}:[ \\t]*["']?([^"',}\\s]+)`, "m").exec(m[1])?.[1];
  return { mal: verdi("mal"), forvaltning: verdi("forvaltning") };
}

// Setter verdiene under `verktoy` i teksten, og lar resten stå som det er.
export function settVerktoy(tekst, nye) {
  const m = /^verktoy:[ \t]*(\{[^}\n]*\}|(?:\n(?:[ \t]+.*|[ \t]*))*)/m.exec(tekst);
  if (!m) throw new Error("kunde.yaml har ingen verktoy");
  let blokk = m[1];
  for (const [k, v] of Object.entries(nye)) {
    const re = new RegExp(`((?:^|[\\s{,])${k}:[ \\t]*)(["']?)[^"',}\\s]+(["']?)`, "m");
    if (!re.test(blokk)) throw new Error(`verktoy.${k} mangler i kunde.yaml`);
    blokk = blokk.replace(re, `$1$2${v}$3`);
  }
  const slutt = m.index + m[0].length;
  return tekst.slice(0, slutt - m[1].length) + blokk + tekst.slice(slutt);
}

// Sjekken som er låst: taggen sjekk-v<versjon> i en tekst (.claude/method.json eller CI).
export const sjekkLas = (tekst) => /sjekk-v(\d+\.\d+\.\d+)/.exec(String(tekst ?? ""))?.[1] ?? null;

const les = (p) => (existsSync(p) ? readFileSync(p, "utf8") : null);

// Repoet: mappa med kunde.yaml, fra cwd og oppover til roten av git-repoet.
export function finnRepo(cwd) {
  let dir = cwd;
  for (;;) {
    if (existsSync(join(dir, "kunde.yaml"))) return dir;
    if (existsSync(join(dir, ".git"))) return null;
    const opp = dirname(dir);
    if (opp === dir) return null;
    dir = opp;
  }
}

export function repoet(root) {
  const v = verktoy(les(join(root, "kunde.yaml")));
  return { mal: v?.mal ?? null, forvaltning: v?.forvaltning ?? null, sjekk: sjekkLas(les(join(root, ".claude", "method.json"))) };
}

export const pluginen = (fil = MALEN_JSON) => JSON.parse(readFileSync(fil, "utf8"));

// Det som skiller repoet fra pluginen: malen først, så sjekken. Null når de er i takt, eller når noe ikke kan leses.
export function avvik(repo, plugin) {
  if (gyldig(repo.mal) && gyldig(plugin.mal)) {
    const s = sammenlign(repo.mal, plugin.mal);
    if (s < 0) return { hva: "mal", retning: "repoet", repo: repo.mal, plugin: plugin.mal };
    if (s > 0) return { hva: "mal", retning: "pluginen", repo: repo.mal, plugin: plugin.mal };
  }
  if (gyldig(repo.sjekk) && gyldig(plugin.sjekk)) {
    const s = sammenlign(repo.sjekk, plugin.sjekk);
    if (s < 0) return { hva: "sjekk", retning: "repoet", repo: repo.sjekk, plugin: plugin.sjekk };
    if (s > 0) return { hva: "sjekk", retning: "pluginen", repo: repo.sjekk, plugin: plugin.sjekk };
  }
  return null;
}

// Linja personen ser.
export function linje(a) {
  if (!a) return null;
  const hva = a.hva === "mal" ? "malen" : "sjekken";
  return a.retning === "repoet"
    ? `Repoet er på ${hva} ${a.repo}, pluginen er laget for ${a.plugin}. Kjør \`/forvaltning:oppdater\``
    : `Pluginen er laget for ${hva} ${a.plugin}, repoet er på ${a.repo}. Kjør \`/forvaltning:oppdater\` for å oppdatere pluginene`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Pluginene: det `claude plugin list --json` gir, holdt mot markedsplassen og pluginene som er på i repoet.

export const MARKET = "neo-forvaltning";

const ekte = (p) => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};

// Installasjonene som gjelder repoet: for personen (user, managed), og for akkurat dette repoet (project, local).
export function installasjoner(liste, root) {
  return (liste ?? []).filter((x) => String(x.id).endsWith(`@${MARKET}`) && (["user", "managed"].includes(x.scope) || (["project", "local"].includes(x.scope) && x.projectPath && ekte(x.projectPath) === ekte(root))));
}

// Funnene for pluginene: en installasjon som er bak markedsplassen, en plugin som er på uten å være installert, og en
// plugin som er installert flere steder med ulike versjoner. Kommandoene oppdaterer alt, etter personens ja.
export function pluginFunn({ liste, root, paa = [], marked = {} }) {
  const inst = installasjoner(liste, root);
  const navn = (x) => x.id.split("@")[0];
  const rader = inst.map((x) => {
    const ny = marked[navn(x)];
    const status = !ny ? "ukjent" : gyldig(x.version) && gyldig(ny) && sammenlign(x.version, ny) < 0 ? "bak" : "ok";
    return { id: x.id, plugin: navn(x), scope: x.scope, versjon: x.version, nyeste: ny ?? null, status };
  });
  const funn = [];
  const kommandoer = [];
  for (const r of rader.filter((r) => r.status === "bak")) {
    funn.push(`${r.id} er ${r.versjon} (${r.scope}), markedsplassen har ${r.nyeste}`);
    kommandoer.push(`claude plugin update ${r.id} --scope ${r.scope}`);
  }
  for (const r of rader.filter((r) => r.status === "ukjent")) funn.push(`${r.id} (${r.scope}) finnes ikke i markedsplassen. Fjern den: claude plugin uninstall ${r.id} --scope ${r.scope}`);
  for (const p of paa) {
    if (rader.some((r) => r.plugin === p)) continue;
    funn.push(`${p}@${MARKET} er på i .claude/settings.json, men er ikke installert`);
    kommandoer.push(`claude plugin install ${p}@${MARKET} --scope project`);
  }
  for (const p of [...new Set(rader.map((r) => r.plugin))]) {
    const her = rader.filter((r) => r.plugin === p);
    if (new Set(her.map((r) => r.versjon)).size > 1) funn.push(`${p}@${MARKET} er installert flere steder med ulike versjoner: ${her.map((r) => `${r.versjon} (${r.scope})`).join(", ")}`);
  }
  if (kommandoer.length) kommandoer.unshift(`claude plugin marketplace update ${MARKET}`);
  return { rader, funn, kommandoer };
}
