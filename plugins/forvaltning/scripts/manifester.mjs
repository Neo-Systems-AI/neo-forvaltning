// Manifestene: hva hver plugin er mot Neo, lest av `neo-plugin.json` i plugin-mappa. `forvaltning` kjenner bare
// begrepene, og leser resten herfra:
//
//   Systemet       den eksterne parten (KS Fiks, Altinn, Documaster …). En plugin med `system` i manifestet.
//   Integrasjonen  Neos kobling til et system, med typen Neo har (KS_FIKS, SVARINN …). Et system kan ha flere typer,
//                  og ved siden av integrasjonene de andre slagene Neo har: postbokser, innlogging og provisjonering.
//   Klienten       identiteten integrasjonen logger inn med. Den har en utsteder, eller integrasjonen har ingen klient
//                  (sertifikat eller passord direkte).
//   Utstederen     den som utsteder klienten (Maskinporten, kundens Entra ID, systemets egen pålogging). En plugin
//                  med `utsteder` i manifestet. Klienten lages før integrasjonen, fordi integrasjonen trenger den.
//
// Manifestene leses der markedsplassen ligger på maskinen (alle pluginene, også dem som ikke er installert), så et nytt
// system eller en ny type kommer med `/forvaltning:oppdater`, uten en ny versjon av `forvaltning`. Finnes ikke
// markedsplassen på maskinen (i CI, eller når pluginen kjøres fra en mappe), brukes kopien pluginen ble bygget med
// (`manifester.json`), og `kilde` sier hvilken.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { flat, get, oppforinger, SLAG } from "./lib/neo-config.mjs";
import { MARKET } from "./versjoner.mjs";

export { flat, oppforinger, SLAG };

export const MANIFEST = "neo-plugin.json";
const KOPI = join(dirname(fileURLToPath(import.meta.url)), "manifester.json");

const json = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};

// Mappa der Claude Code har markedsplassen: `installLocation` i known_marketplaces.json.
export function markedsplassen(configDir = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude")) {
  const sti = json(join(configDir, "plugins", "known_marketplaces.json"))?.[MARKET]?.installLocation;
  return sti && existsSync(join(sti, "plugins")) ? sti : null;
}

// Manifestene i en mappe med plugins: { <plugin>: manifestet }.
export function iMappa(dir) {
  const ut = {};
  for (const d of readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
    const m = json(join(dir, d, MANIFEST));
    if (m?.plugin) ut[m.plugin] = m;
  }
  return ut;
}

// Manifestene, og hvor de kom fra. Markedsplassen på maskinen først; den må ha manifestet til forvaltning selv, ellers
// er den eldre enn denne pluginen, og kopien brukes. NEO_FORVALTNING_MANIFESTER peker på en annen mappe med plugins: for
// testene her, og for den som prøver et nytt system før det er ute.
export function les({ configDir, kopi = KOPI, mappe = process.env.NEO_FORVALTNING_MANIFESTER } = {}) {
  if (mappe) return { manifester: iMappa(mappe), kilde: "mappa", sti: mappe };
  const sti = markedsplassen(configDir);
  const fra = sti ? iMappa(join(sti, "plugins")) : null;
  if (fra?.forvaltning) return { manifester: fra, kilde: "markedsplassen", sti };
  return { manifester: JSON.parse(readFileSync(kopi, "utf8")), kilde: "pluginen", sti: kopi };
}

let lest = null;
// Manifestene for denne kjøringen, lest én gang.
export const manifestene = () => (lest ??= les()).manifester;
export const kilden = () => (lest ??= les());

export const erSystem = (m) => typeof m?.system === "string";
export const erUtsteder = (m) => !!m?.utsteder && typeof m.utsteder === "object";
// Navnet en person kjenner parten på: systemet, ellers utstederen, ellers pluginen.
export const navnet = (m) => (erSystem(m) ? m.system : erUtsteder(m) ? m.utsteder.navn : m?.plugin);

// Pluginen som kjenner en type av et slag, med oppføringen. Null når ingen plugin kjenner typen.
export function finn(manifester, slag, type) {
  for (const m of Object.values(manifester)) {
    const o = (m[slag] ?? []).find((x) => x.type === type);
    if (o) return { plugin: m.plugin, oppforing: { slag, ...o } };
  }
  return null;
}

const blank = (v) => v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length);

// Slaget og typen i sandkassen, slik `GET /api/config/environment` gir dem.
export const iSandkassen = (environment) =>
  !environment || environment.feil
    ? []
    : [...(environment.integrations ?? []).map((x) => ({ slag: "integrasjoner", type: x.appName, ref: x.ref })), ...(environment.mailboxes ?? []).map((x) => ({ slag: "postbokser", type: x.provider, ref: x.ref }))];

// Oppføringene kunden bruker, som «<slag>:<type>»: en peker i oppsettet viser til typen, sandkassen har en av typen,
// eller en av oppføringens egne verdier er satt i config-fila. Har systemet bare én oppføring, er det den kunden bruker.
// En postboks som er i bruk, tar med integrasjonen den kobles til gjennom.
export function iBruk(manifest, { data = {}, refs = [], environment = null } = {}) {
  const bruk = new Set();
  const sett = [...refs.map((r) => ({ slag: r.slag, type: r.type })), ...iSandkassen(environment)];
  const alle = oppforinger(manifest);
  if (alle.length === 1) bruk.add(`${alle[0].slag}:${alle[0].type}`);
  for (const o of alle) {
    const egne = [...(o.verdier ?? []), ...(o.klient?.verdier ?? [])];
    if (sett.some((x) => x.slag === o.slag && x.type === o.type) || egne.some((v) => !blank(get(data, `${manifest.plugin}.${v.path}`)))) bruk.add(`${o.slag}:${o.type}`);
  }
  for (const o of oppforinger(manifest)) if (o.integrasjon && bruk.has(`${o.slag}:${o.type}`)) bruk.add(`integrasjoner:${o.integrasjon}`);
  return bruk;
}

// Utstederen av klienten til en oppføring hos denne kunden. Med én tillatt utsteder er det den. Med flere sier
// kunderepoet hvilken, i verdien som er merket `utsteder` på klienten.
//   { utsteder }                  avgjort
//   { velg: [..], sti }           ikke sagt ennå: stien i config-fila, og de tillatte
//   { ugyldig, velg: [..], sti }  sagt, men ikke en av de tillatte
export function utstederen(manifest, oppforing, data) {
  const tillatt = oppforing.klient?.utstedere ?? [];
  if (!oppforing.klient) return { utsteder: null };
  if (tillatt.length === 1) return { utsteder: tillatt[0] };
  const valget = (oppforing.klient.verdier ?? []).find((v) => v.utsteder);
  const sti = `${manifest.plugin}.${valget?.path}`;
  const sagt = valget ? get(data, sti) : undefined;
  if (blank(sagt)) return { velg: tillatt, sti };
  return tillatt.includes(sagt) ? { utsteder: sagt } : { ugyldig: sagt, velg: tillatt, sti };
}
