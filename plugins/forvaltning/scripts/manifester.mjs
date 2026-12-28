// Manifestene: hva hver plugin er mot Neo, lest av `neo-plugin.json` i plugin-mappa. `forvaltning` kjenner bare
// begrepene (system, integrasjon, klient, utsteder, og «i bruk»), og leser resten herfra. Begrepene står ett sted:
// docs/modellen.md i denne pluginen.
//
// Hvor manifestene leses:
//   - en plugin som er installert for repoet eller personen, fra mappa den er installert i, så manifestet og
//     oppskriften er samme versjon;
//   - en plugin som ikke er installert, fra markedsplassen på maskinen (en klone av hele repoet), så `forvaltning`
//     kan si hvilken plugin som mangler;
//   - `forvaltning` selv, fra sin egen mappe.
// Et nytt system eller en ny type kommer derfor med `/forvaltning:oppdater`, uten en ny versjon av `forvaltning`.
// `NEO_FORVALTNING_MANIFESTER` peker på en mappe med plugins i stedet: for testene, og for den som prøver et nytt
// system før det er ute.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FORMAT, flat, get, klientene, oppforinger, repoRoot, SLAG } from "./lib/neo-config.mjs";
import { installasjoner, MARKET, rotene } from "./versjoner.mjs";

export { FORMAT, flat, klientene, oppforinger, SLAG };

export const MANIFEST = "neo-plugin.json";
const EGEN = join(dirname(fileURLToPath(import.meta.url)), "..");
const OPPDATER = "/forvaltning:oppdater";

const json = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};

const claudeDir = () => process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude");

// Mappa der Claude Code har markedsplassen: `installLocation` i known_marketplaces.json. Null når den ikke er lagt til.
export function markedsplassen(configDir = claudeDir()) {
  const sti = json(join(configDir, "plugins", "known_marketplaces.json"))?.[MARKET]?.installLocation;
  return sti && existsSync(join(sti, "plugins")) ? sti : null;
}

// Mappene pluginene fra markedsplassen er installert i, for repoet (project, local) og for personen (user, managed):
// { <plugin>: installPath }. Det som er installert for repoet, går foran.
export function installert(configDir = claudeDir(), roots = []) {
  const alle = Object.entries(json(join(configDir, "plugins", "installed_plugins.json"))?.plugins ?? {}).flatMap(([id, v]) => (Array.isArray(v) ? v : []).map((x) => ({ id, ...x })));
  const rang = (x) => (["project", "local"].includes(x.scope) ? 0 : 1);
  const ut = {};
  for (const x of installasjoner(alle, roots).sort((a, b) => rang(a) - rang(b))) {
    const navn = x.id.split("@")[0];
    if (!(navn in ut) && x.installPath && existsSync(x.installPath)) ut[navn] = x.installPath;
  }
  return ut;
}

// Manifestet i en plugin-mappe. { manifest } når det kan leses, { nyere } når formatet er nyere enn denne koden
// forstår, ellers null (ingen fil, eller ikke et manifest).
export function iPluginen(dir) {
  const m = json(join(dir, MANIFEST));
  if (!m?.plugin) return null;
  return Number(m.format ?? 1) > FORMAT ? { nyere: m.format, plugin: m.plugin } : { manifest: m };
}

// Manifestene i en mappe med plugins: { <plugin>: manifestet }. `nyere` får dem med et format koden ikke forstår.
export function iMappa(dir, nyere = []) {
  const ut = {};
  for (const d of readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
    const r = iPluginen(join(dir, d));
    if (r?.manifest) ut[r.manifest.plugin] = r.manifest;
    else if (r?.nyere) nyere.push(r.plugin);
  }
  return ut;
}

/**
 * Manifestene, hvor hvert kom fra, og det som bør rettes.
 *
 *   manifester   { <plugin>: manifestet }
 *   kilder       { <plugin>: "mappa" | "installert" | "markedsplassen" | "egen" }
 *   merknader    [{ tekst, handling }]: gule rader. Markedsplassen mangler eller er eldre enn manifestene, en plugin er
 *                installert i en versjon fra før manifestene, eller et manifest har et nyere format.
 *
 * `mappe` (NEO_FORVALTNING_MANIFESTER) leser alt fra én mappe med plugins. En mappe som ikke finnes, er en feil.
 */
export function les({ configDir = claudeDir(), roots, mappe = process.env.NEO_FORVALTNING_MANIFESTER, egen = EGEN } = {}) {
  const merknader = [];
  const nyere = [];
  const forNytt = () => {
    for (const p of [...new Set(nyere)].sort()) merknader.push({ tekst: `Manifestet til ${p} har et nyere format enn forvaltning forstår (${FORMAT}), og er ikke lest`, handling: OPPDATER });
  };
  if (mappe) {
    if (!existsSync(mappe)) throw new Error(`NEO_FORVALTNING_MANIFESTER peker på ${mappe}, som ikke finnes. Sett den til en mappe med plugins (for eksempel <repoet>/plugins), eller ta den bort`);
    const manifester = iMappa(mappe, nyere);
    forNytt();
    return { manifester, kilder: Object.fromEntries(Object.keys(manifester).map((p) => [p, "mappa"])), merknader, sti: mappe };
  }
  if (!roots) {
    try {
      roots = rotene(repoRoot());
    } catch {
      roots = [];
    }
  }
  const manifester = {};
  const kilder = {};
  const ta = (r, kilde) => {
    if (r?.manifest && !(r.manifest.plugin in manifester)) {
      manifester[r.manifest.plugin] = r.manifest;
      kilder[r.manifest.plugin] = kilde;
    } else if (r?.nyere) nyere.push(r.plugin);
  };
  ta(iPluginen(egen), "egen");
  const gamle = [];
  for (const [p, dir] of Object.entries(installert(configDir, roots))) {
    const r = iPluginen(dir);
    if (r) ta(r, "installert");
    else if (p !== "forvaltning") gamle.push(p);
  }
  const sti = markedsplassen(configDir);
  if (!sti) merknader.push({ tekst: `Markedsplassen ${MARKET} er ikke lagt til på maskinen, så pluginene som ikke er installert, er ukjente`, handling: `claude plugin marketplace add Neo-Systems-AI/${MARKET}` });
  else if (!iPluginen(join(sti, "plugins", "forvaltning"))) merknader.push({ tekst: `Markedsplassen ${MARKET} på maskinen er eldre enn manifestene, så pluginene som ikke er installert, er ukjente`, handling: `claude plugin marketplace update ${MARKET}, og så ${OPPDATER}` });
  else for (const [p, m] of Object.entries(iMappa(join(sti, "plugins"), nyere))) ta({ manifest: m }, "markedsplassen");
  for (const p of gamle.sort()) merknader.push({ tekst: `${p} er installert i en versjon fra før manifestene${kilder[p] ? ", så manifestet er lest fra markedsplassen" : ""}`, handling: OPPDATER });
  forNytt();
  return { manifester, kilder, merknader, sti };
}

let lest = null;
// Manifestene for denne kjøringen, lest én gang.
export const kilden = () => (lest ??= les());
export const manifestene = () => kilden().manifester;

export const erSystem = (m) => typeof m?.system === "string";
export const erUtsteder = (m) => !!m?.utsteder && typeof m.utsteder === "object";
// Navnet en person kjenner parten på, i rollen den har: systemets navn for et system, utstederens navn for en utsteder.
export const navnet = (m, rolle = erSystem(m) ? "system" : "utsteder") => (rolle === "utsteder" && erUtsteder(m) ? m.utsteder.navn : erSystem(m) ? m.system : erUtsteder(m) ? m.utsteder.navn : m?.plugin);

// Pluginen som kjenner en type av et slag, med oppføringen. Null når ingen plugin kjenner typen.
export function finn(manifester, slag, type) {
  for (const m of Object.values(manifester)) {
    const o = (m[slag] ?? []).find((x) => x.type === type);
    if (o) return { plugin: m.plugin, oppforing: { slag, ...o } };
  }
  return null;
}

const blank = (v) => v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length);

// Slaget og typen i sandkassen, slik `GET /api/config/environment` gir dem. Sandkassen sier hva som finnes, ikke hva
// kunden bruker.
export const iSandkassen = (environment) =>
  !environment || environment.feil
    ? []
    : [...(environment.integrations ?? []).map((x) => ({ slag: "integrasjoner", type: x.appName, ref: x.ref })), ...(environment.mailboxes ?? []).map((x) => ({ slag: "postbokser", type: x.provider, ref: x.ref }))];

// Der kunderepoet sier hva det bruker i Neo uten at noen fil i oppsettet viser det: `neo.iBruk` i config-fila, per
// slag.
//   "neo": { "iBruk": { "innlogging": ["ENTRA_ID"], "provisjonering": ["SCIM"] } }
export const I_BRUK = "neo.iBruk";
export const erklart = (data) => SLAG.flatMap((slag) => [].concat(get(data, `${I_BRUK}.${slag}`) ?? []).map((type) => ({ slag, type: String(type) })));

// «I bruk»: en type er i bruk når oppsettet viser det (en peker i `oppsett/`, eller et steg i en flyt som kaller med
// typen uten en peker: `refs`, fra refsIn i integrasjoner.mjs), eller når kunderepoet sier det (`neo.iBruk`, for det
// ingen fil viser). Ingenting annet. En postboks i bruk trenger integrasjonen den kobles til gjennom, så den er også i
// bruk. Svaret er oppføringene som «<slag>:<type>».
export function iBruk(manifest, { data = {}, refs = [] } = {}) {
  const sett = [...refs.map((r) => ({ slag: r.slag, type: r.type })), ...erklart(data)];
  const bruk = new Set(oppforinger(manifest).filter((o) => sett.some((x) => x.slag === o.slag && x.type === o.type)).map((o) => `${o.slag}:${o.type}`));
  for (const o of oppforinger(manifest)) if (o.integrasjon && bruk.has(`${o.slag}:${o.type}`)) bruk.add(`integrasjoner:${o.integrasjon}`);
  return bruk;
}

// Utstederen av én klient hos denne kunden. Med én tillatt utsteder er det den. Med flere sier kunderepoet hvilken, i
// verdien som er merket `utsteder` på oppføringen. En klient kunden har med seg (et virksomhetssertifikat), har en
// utsteder utenfor modellen.
//   { utsteder }                  avgjort
//   { utenfor }                   utstederen er utenfor modellen: teksten fra manifestet
//   { velg: [..], sti }           ikke sagt ennå: stien i config-fila, og de tillatte
//   { ugyldig, velg: [..], sti }  sagt, men ikke en av de tillatte
export function utstederen(manifest, oppforing, klient, data) {
  if (klient.utstederUtenfor) return { utenfor: klient.utstederUtenfor };
  const tillatt = klient.utstedere ?? [];
  if (tillatt.length === 1) return { utsteder: tillatt[0] };
  const valget = [...(oppforing.verdier ?? []), ...klientene(oppforing).flatMap((k) => k.verdier ?? [])].find((v) => v.utsteder);
  const sti = `${manifest.plugin}.${valget?.path}`;
  const sagt = valget ? get(data, sti) : undefined;
  if (blank(sagt)) return { velg: tillatt, sti };
  return tillatt.includes(sagt) ? { utsteder: sagt } : { ugyldig: sagt, velg: tillatt, sti };
}

// Det kunden bruker, per plugin: oppføringene i bruk («<slag>:<type>»), og «utsteder» når en klient til en oppføring
// i bruk (i en hvilken som helst plugin) er utstedt der. En valgfri klient teller når en av verdiene dens er satt.
export function bruken(manifester, { data = {}, refs = [] } = {}) {
  const ut = new Map(Object.keys(manifester).map((p) => [p, iBruk(manifester[p], { data, refs })]));
  for (const k of klienteneIBruk(manifester, { data, bruk: ut })) if (k.utsteder && ut.has(k.utsteder)) ut.get(k.utsteder).add("utsteder");
  return ut;
}

// Klientene til oppføringene i bruk, hver med pluginen, oppføringen og utstederen hos denne kunden.
export function klienteneIBruk(manifester, { data = {}, bruk }) {
  const ut = [];
  for (const [p, m] of Object.entries(manifester))
    for (const o of oppforinger(m).filter((o) => bruk.get(p)?.has(`${o.slag}:${o.type}`)))
      for (const k of klientene(o)) {
        if (k.valgfri && !(k.verdier ?? []).some((v) => !blank(get(data, `${p}.${v.path}`)))) continue;
        ut.push({ plugin: p, o, k, ...utstederen(m, o, k, data) });
      }
  return ut;
}
