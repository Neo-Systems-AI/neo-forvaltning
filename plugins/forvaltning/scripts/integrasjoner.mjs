#!/usr/bin/env node
// Integrasjonene: hva sandkassen og systemene trenger, regnet ut av repoet og holdt mot det som finnes, og neste steg
// per system. Bare lesing. Oppsettet i systemene gjør agenten og personen etter oppskriftene i pluginene; dette skriptet
// sier hvor de står.
//
// Det skriptet leser:
//   - pekerne i <oppsettDir>: `ref:integration:<app>/<navn>` og `ref:mailbox:<leverandør>/<adresse>`;
//   - integrasjonene og postboksene i sandkassen (`GET /api/config/environment`, med maskinklienten) når den finnes;
//   - systemenes del av `.claude/neo.config.json`, holdt mot det pluginene sier at de leser (`nokler.json`);
//   - navnene i hvelvet (bare navn, aldri verdier);
//   - oppgavene i `integrasjoner/<system>/hos-kunden.md`, med status, rekkefølge og bevis.
//
//   node integrasjoner.mjs [--json] [--uten-neo]
//
//   --uten-neo   les ikke sandkassen (uten maskinklient ennå, eller uten nett)
//
// Exit: 0 ingenting mangler · 1 noe mangler eller venter · 2 feil bruk eller config.
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { load, resolve } from "./lib/neo-config.mjs";
import { iHvelvet, names } from "./lib/nokler.mjs";
import { apiSettings, neoApi } from "./lib/neo-api.mjs";
import { enabled, MARKET, rows } from "./check-setup.mjs";
import { parseYaml, tasks as readTasks } from "./sjekk.mjs";

export class Usage extends Error {}

const KEYS = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "nokler.json"), "utf8"));

// Typen integrasjon i Neo (appName) → systemet: pluginen og oppskriften. Altinn er to typer i Neo (mottaker og
// tjenesteeier), SvarInn er en egen type ved siden av KS Fiks. eSignering har oppskriften i solution, ikke en plugin.
export const SYSTEM = {
  ALTINN: "altinn",
  ALTINN_APPS: "altinn",
  KS_FIKS: "fiks",
  SVARINN: "fiks",
  KRR: "krr",
  DOCUMASTER: "documaster",
  MICROSOFT: "entra",
  ESIGNERING: "esignering",
};
// Postboksene: leverandøren → systemet.
export const MAILBOX = { MICROSOFT: "entra" };
// Systemene som henter tokenet sitt fra en Maskinporten-klient. Klientene lages i Samarbeidsportalen først.
export const MASKINPORTEN = ["altinn", "fiks", "krr"];
// Pluginene som ikke er et system Neo kobles til hos kunden.
const IKKE_SYSTEM = ["forvaltning", "solution", "monitoring", "data", "enhetsregisteret"];

// En verdi som fortsatt er malens plassholder (`<klient-id>`), er ikke satt.
const plassholder = (v) => v !== undefined && v !== null && /<[^<>]+>/.test(typeof v === "string" ? v : JSON.stringify(v));

const decode = (p) => p.replace(/%2F/gi, "/").replace(/%25/g, "%");

// En peker slik Neo skriver den: `ref:<slag>:<del>/<del>`, med `/` og `%` i en del kodet.
export function parseRef(token) {
  const m = /^ref:(integration|mailbox):([^/]+)\/(.+)$/.exec(String(token));
  if (!m) return null;
  const [, kind, a, b] = m;
  if (kind === "integration") return { kind, ref: token, app: decode(a), name: decode(b), system: SYSTEM[decode(a)] ?? null };
  return { kind, ref: token, provider: decode(a), email: decode(b), system: MAILBOX[decode(a)] ?? null };
}

const yamlFiles = (dir) => {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const n of readdirSync(dir).sort()) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...yamlFiles(p));
    else if (/\.ya?ml$/.test(n)) out.push(p);
  }
  return out;
};

// Alle strengene i et YAML-dokument som er en peker til en integrasjon eller en postboks.
const tokens = (x, out = []) => {
  if (typeof x === "string") {
    if (/^ref:(integration|mailbox):/.test(x)) out.push(x);
  } else if (x && typeof x === "object") for (const v of Object.values(x)) tokens(v, out);
  return out;
};

// Mappa med oppsettet: `oppsettDir` i config-fila, ellers standarden (oppsett). Trappa og skriptet slår opp likt.
export const oppsettDir = (data) => resolve(data, "oppsettDir").value;

// Pekerne i oppsettet, hver én gang, med filene de står i. En fil som ikke kan leses, sier sjekken fra om.
export function refsIn(root, dir) {
  const seen = new Map();
  for (const file of yamlFiles(join(root, dir))) {
    let doc;
    try {
      doc = parseYaml(readFileSync(file, "utf8"));
    } catch {
      continue;
    }
    for (const t of tokens(doc)) {
      const r = parseRef(t);
      if (!r) continue;
      const rel = relative(root, file).split(sep).join("/");
      if (seen.has(t)) seen.get(t).files.push(rel);
      else seen.set(t, { ...r, files: [rel] });
    }
  }
  return [...seen.values()];
}

const OK = "ok";
const MANGLER = "mangler";
const VENTER = "venter";
const UKJENT = "ukjent";
// Ferdig uten bevis: gult, men det er fortsatt neste steg.
const BEVIS = "bevis";
// Til informasjon: en nøkkel som bare er til feilsøking (`formal: "feilsoking"` i nøkkelfila), og som ikke står i hvelvet.
// Den mangler ikke; den teller ikke i statusen.
const INFO = "info";

// Neste oppgave i hos-kunden.md: den første som ikke er ferdig, og som ikke venter på noe annet.
function nesteOppgave(mine, status) {
  const open = mine.filter((t) => t.fields.status !== "ferdig");
  const venter = (t) => t.etter.filter((e) => status.get(e) !== "ferdig");
  return { open, klar: open.find((t) => !venter(t).length), venter: open.map((t) => ({ t, paa: venter(t) })).filter((x) => x.paa.length) };
}

/**
 * Hva som mangler per system, og neste steg. Ren: alt den trenger, kommer inn.
 *
 * - `refs`: pekerne i oppsettet (refsIn);
 * - `environment`: svaret fra Neo ({ integrations, mailboxes }), eller `{ feil }` når det ikke kunne leses;
 * - `keyNames`: navnene i hvelvet som et sett, eller `{ feil }`;
 * - `plugins`: pluginene som er på; `systemDirs`: mappene i integrasjoner/; `tasks`: oppgavene hos kunden.
 */
export function analyse({ data, refs = [], environment = null, keyNames = null, plugins = [], systemDirs = [], tasks = [], keys = KEYS }) {
  const fraPekerne = refs.map((r) => r.system).filter(Boolean);
  const set = new Set([...fraPekerne, ...systemDirs, ...plugins.filter((p) => keys[p] && !IKKE_SYSTEM.includes(p))]);
  if ([...set].some((s) => MASKINPORTEN.includes(s))) set.add("maskinporten");
  const order = (s) => (s === "maskinporten" ? 0 : 1);
  const systems = [...set].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
  const status = new Map(tasks.filter((t) => !t.error).map((t) => [t.ref, t.fields.status]));
  const envRefs = environment && !environment.feil ? new Set([...(environment.integrations ?? []), ...(environment.mailboxes ?? [])].map((x) => x.ref)) : null;

  const out = [];
  for (const system of systems) {
    const rader = [];
    const add = (hva, st, neste) => rader.push({ hva, status: st, ...(neste ? { neste } : {}) });
    const spec = keys[system];

    // Pluginen.
    if (!spec) add("Pluginen", OK, null);
    else if (!plugins.includes(system)) add(`Pluginen ${system}`, MANGLER, `Legg "${system}@${MARKET}": true under enabledPlugins i .claude/settings.json, og start Claude Code på nytt`);
    else add(`Pluginen ${system}`, OK);

    // Oppgavene hos kunden.
    const mine = tasks.filter((t) => t.system === system);
    if (!mine.length) add(`integrasjoner/${system}/hos-kunden.md`, MANGLER, `Skriv stegene fra oppskriften i pluginen ${spec ? system : "solution"} inn i integrasjoner/${system}/hos-kunden.md, med tilgangen først`);
    else {
      for (const t of mine.filter((x) => x.error)) add(`${t.ref}`, MANGLER, `Rett yaml-blokken i ${t.file}: ${t.error}`);
      for (const t of mine.filter((x) => !x.error && x.fields.status === "ferdig" && !x.fields.bevis)) add(`${t.ref} er ferdig uten bevis`, BEVIS, `Verifiser «${t.title || t.id}» slik oppskriften sier, og før bevis: { dato, hvordan, hva }`);
      const n = nesteOppgave(mine.filter((x) => !x.error), status);
      if (n.klar) add(`${n.klar.ref} ${n.klar.title}`.trim(), MANGLER, `Gjør «${n.klar.title || n.klar.id}» (${n.klar.fields.hvem ?? "hvem mangler"}), og verifiser det rett etterpå`);
      for (const { t, paa } of n.venter) add(`${t.ref} ${t.title}`.trim(), VENTER, `Venter på ${paa.join(", ")}`);
      const ferdig = mine.filter((t) => t.fields.status === "ferdig").length;
      if (!n.open.length) add(`Oppgavene hos kunden (${ferdig} av ${mine.length})`, OK);
    }

    // Verdiene i config-fila som ikke er hemmelige.
    if (spec) for (const r of rows(data, system, keys).filter((x) => !x.nokkel && !x.path.startsWith("neo."))) {
      if (!r.ok || plassholder(r.value)) add(r.path, MANGLER, `Les verdien av i systemet, og skriv den i .claude/neo.config.json: ${r.doc}`);
    }

    // Hemmelighetene i hvelvet: bare navnene.
    const nokler = spec ? rows(data, system, keys).filter((x) => x.nokkel) : [];
    if (nokler.length) {
      if (!data?.hvelv || /</.test(String(data.hvelv))) add("Hvelvet", MANGLER, "Sett hvelv i .claude/neo.config.json");
      else if (!keyNames || keyNames.feil) add("Nøklene i hvelvet", UKJENT, `Kunne ikke lese navnene${keyNames?.feil ? `: ${keyNames.feil}` : ""}. Logg inn med az login i tenanten til hvelvet`);
      else
        for (const k of nokler) {
          if (keyNames.has(k.nokkel)) add(`nøkkel ${iHvelvet(data, k.nokkel)}`, OK);
          else if (k.formal === "feilsoking") add(`nøkkel ${iHvelvet(data, k.nokkel)} står ikke i hvelvet (bare til feilsøking med systemets eget svar; valgfri)`, INFO);
          else add(`nøkkel ${iHvelvet(data, k.nokkel)}`, MANGLER, "Personen legger den inn i en egen terminal, slik hvelvet.md sier (Når et system viser en hemmelighet)");
        }
    }

    // Integrasjonene og postboksene sandkassen trenger, fra pekerne i oppsettet.
    for (const r of refs.filter((x) => x.system === system)) {
      const hva = r.kind === "integration" ? `Integrasjonen «${r.name}» (${r.app}) i sandkassen` : `Postboksen ${r.email} (${r.provider}) i sandkassen`;
      if (!envRefs) add(hva, UKJENT, `Kunne ikke lese sandkassen${environment?.feil ? `: ${environment.feil}` : ""}. Se etter den i Neo-UI, eller kjør på nytt med maskinklienten`);
      else if (envRefs.has(r.ref)) add(hva, OK);
      else add(hva, MANGLER, r.kind === "integration" ? `Lag integrasjonen i sandkassen i Neo-UI, med typen ${r.app} og navnet «${r.name}» nøyaktig slik (${r.files.join(", ")} peker på den), og kjør «Verifiser»` : `Koble postboksen ${r.email} til sandkassen i Neo-UI, delt og med «Kan sende» (${r.files.join(", ")} sender fra den)`);
    }

    // Neste steg er det første som mangler eller mangler beviset, i rekkefølgen over; så det som ikke kunne leses, så det
    // som venter. Statusen er det verste: mangler, bevis, ukjent, venter.
    const forste = rader.find((r) => r.status === MANGLER || r.status === BEVIS) ?? rader.find((r) => r.status === UKJENT) ?? rader.find((r) => r.status === VENTER);
    const verst = [MANGLER, BEVIS, UKJENT, VENTER].find((st) => rader.some((r) => r.status === st)) ?? OK;
    const neste = forste?.neste ?? (system === "maskinporten" ? "Alt over er på plass: «Hent status» på hver klientregistrering i Neo, og før beviset" : "Alt over er på plass: kjør «Verifiser» på integrasjonen i Neo, og før beviset");
    out.push({ system, status: verst, neste, rader });
  }
  // Pekere til en type Neo har, men ingen oppskrift for.
  const ukjente = refs.filter((r) => !r.system).map((r) => ({ ref: r.ref, files: r.files }));
  return { systems: out, ukjente };
}

const MERKE = { [OK]: "✅", [MANGLER]: "❌", [BEVIS]: "⚠️", [VENTER]: "⏳", [UKJENT]: "◻️", [INFO]: "ℹ️" };

export function render({ systems, ukjente }, { kilde } = {}) {
  const out = ["# Integrasjonene", ""];
  if (kilde) out.push(kilde, "");
  if (!systems.length) out.push("Ingen integrasjoner ennå: oppsettet peker ikke på noen, og ingen system-plugin er på.", "");
  for (const s of systems) {
    out.push(`## ${MERKE[s.status]} ${s.system}`, "");
    for (const r of s.rader) out.push(`- ${MERKE[r.status]} ${r.hva}${r.status === VENTER ? `: ${r.neste}` : ""}`);
    out.push("", `→ Neste: ${s.neste}`, "");
  }
  for (const u of ukjente) out.push(`◻️ ${u.ref} (${u.files.join(", ")}): ingen oppskrift for denne typen. Sjekk den i Neo-UI.`);
  return out.join("\n");
}

export async function main(argv, { log = console.log, probe = {} } = {}) {
  const json = argv.includes("--json");
  const utenNeo = argv.includes("--uten-neo");
  let root, data;
  try {
    ({ root, data } = load());
  } catch (e) {
    throw new Usage(e.message);
  }
  const refs = refsIn(root, oppsettDir(data));
  let environment = null;
  let kilde = "Sandkassen er ikke lest (--uten-neo).";
  if (!utenNeo) {
    try {
      const api = probe.api ?? neoApi(apiSettings(data));
      environment = await api.get("/api/config/environment");
      kilde = `Sandkassen er lest: ${environment.integrations?.length ?? 0} integrasjoner og ${environment.mailboxes?.length ?? 0} postbokser.`;
    } catch (e) {
      environment = { feil: e.message.split("\n")[0] };
      kilde = `Sandkassen kunne ikke leses: ${environment.feil}`;
    }
  }
  let keyNames = null;
  if (data?.hvelv && !/</.test(String(data.hvelv))) {
    try {
      keyNames = (probe.keyNames ?? names)(data);
    } catch (e) {
      keyNames = { feil: e.message.split("\n")[0] };
    }
  }
  const systemDirs = existsSync(join(root, "integrasjoner")) ? readdirSync(join(root, "integrasjoner")).filter((n) => statSync(join(root, "integrasjoner", n)).isDirectory()).sort() : [];
  const r = analyse({ data, refs, environment, keyNames, plugins: probe.plugins ?? enabled(root), systemDirs, tasks: readTasks(root) });
  if (json) log(JSON.stringify({ refs, environment, ...r }, null, 2));
  else log(render(r, { kilde }));
  return r.systems.some((s) => s.status !== OK) || r.ukjente.length ? 1 : 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e) => {
      console.error(e.message);
      process.exit(e instanceof Usage ? 2 : 1);
    },
  );
}
