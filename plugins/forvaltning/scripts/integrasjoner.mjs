#!/usr/bin/env node
// Integrasjonene: hva sandkassen, systemene og utstederne trenger, regnet ut av repoet og holdt mot det som finnes, og
// neste steg per system og utsteder. Bare lesing. Oppsettet gjør agenten og personen etter oppskriftene i pluginene;
// dette skriptet sier hvor de står.
//
// Skriptet kjenner bare begrepene (system, integrasjon, klient, utsteder; se manifester.mjs). Hvilke systemer og
// utstedere som finnes, hvilke typer de har, og hva hver trenger, står i manifestene til pluginene.
//
// Det skriptet leser:
//   - pekerne i <oppsettDir>: `ref:integration:<type>/<navn>` og `ref:mailbox:<leverandør>/<adresse>`;
//   - integrasjonene og postboksene i sandkassen (`GET /api/config/environment`, med maskinklienten) når den finnes;
//   - manifestene (`neo-plugin.json`) til pluginene i markedsplassen på maskinen;
//   - systemenes og utstedernes del av `.claude/neo.config.json`, holdt mot manifestene;
//   - navnene i hvelvet (bare navn, aldri verdier);
//   - oppgavene i `integrasjoner/<system>/hos-kunden.md`, med status, rekkefølge og bevis.
//
//   node integrasjoner.mjs [--json] [--uten-neo]
//
//   --uten-neo   les ikke sandkassen (uten maskinklient ennå, eller uten nett)
//
// Exit: 0 ingenting mangler · 1 noe mangler eller venter · 2 feil bruk eller config.
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { load, resolve } from "./lib/neo-config.mjs";
import { iHvelvet, names } from "./lib/nokler.mjs";
import { apiSettings, neoApi } from "./lib/neo-api.mjs";
import { enabled, MARKET, rows } from "./check-setup.mjs";
import { erSystem, erUtsteder, finn, iBruk, iSandkassen, kilden, manifestene, navnet, oppforinger, utstederen } from "./manifester.mjs";
import { parseYaml, tasks as readTasks } from "./sjekk.mjs";

export class Usage extends Error {}

// En verdi som fortsatt er malens plassholder (`<klient-id>`), er ikke satt.
const plassholder = (v) => v !== undefined && v !== null && /<[^<>]+>/.test(typeof v === "string" ? v : JSON.stringify(v));

const decode = (p) => p.replace(/%2F/gi, "/").replace(/%25/g, "%");

// En peker slik Neo skriver den: `ref:<slag>:<del>/<del>`, med `/` og `%` i en del kodet. Slaget og typen er Neos;
// hvilken plugin som kjenner typen, sier manifestene (`system` er pluginen, null når ingen kjenner den).
const SLAGET = { integration: "integrasjoner", mailbox: "postbokser" };
export function parseRef(token, manifester = manifestene()) {
  const m = /^ref:(integration|mailbox):([^/]+)\/(.+)$/.exec(String(token));
  if (!m) return null;
  const [, kind, a, b] = m;
  const type = decode(a);
  const system = finn(manifester, SLAGET[kind], type)?.plugin ?? null;
  if (kind === "integration") return { kind, ref: token, slag: SLAGET[kind], type, app: type, name: decode(b), system };
  return { kind, ref: token, slag: SLAGET[kind], type, provider: type, email: decode(b), system };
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
export function refsIn(root, dir, manifester = manifestene()) {
  const seen = new Map();
  for (const file of yamlFiles(join(root, dir))) {
    let doc;
    try {
      doc = parseYaml(readFileSync(file, "utf8"));
    } catch {
      continue;
    }
    for (const t of tokens(doc)) {
      const r = parseRef(t, manifester);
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
// Til informasjon: en hemmelighet som bare er til feilsøking (`formal: "feilsoking"` i manifestet), eller som hører til
// en integrasjon kunden ikke bruker, og som ikke står i hvelvet. Den mangler ikke; den teller ikke i statusen.
const INFO = "info";

// Neste oppgave i hos-kunden.md: den første som ikke er ferdig, og som ikke venter på noe annet.
function nesteOppgave(mine, status) {
  const open = mine.filter((t) => t.fields.status !== "ferdig");
  const venter = (t) => t.etter.filter((e) => status.get(e) !== "ferdig");
  return { open, klar: open.find((t) => !venter(t).length), venter: open.map((t) => ({ t, paa: venter(t) })).filter((x) => x.paa.length) };
}

/**
 * Hva som mangler per system og utsteder, og neste steg. Ren: alt den trenger, kommer inn.
 *
 * - `refs`: pekerne i oppsettet (refsIn);
 * - `environment`: svaret fra Neo ({ integrations, mailboxes }), eller `{ feil }` når det ikke kunne leses;
 * - `keyNames`: navnene i hvelvet som et sett, eller `{ feil }`;
 * - `plugins`: pluginene som er på; `systemDirs`: mappene i integrasjoner/; `tasks`: oppgavene hos kunden;
 * - `manifester`: manifestene til pluginene (manifester.mjs).
 */
export function analyse({ data, refs = [], environment = null, keyNames = null, plugins = [], systemDirs = [], tasks = [], manifester = manifestene() }) {
  const part = (p) => manifester[p] && (erSystem(manifester[p]) || erUtsteder(manifester[p]));
  const set = new Set([...refs.map((r) => r.system).filter(Boolean), ...systemDirs, ...plugins.filter(part)]);
  // Det kunden bruker hos hvert system, og utstederen av klienten til hver integrasjon. En utsteder kommer med fordi en
  // integrasjon trenger en klient derfra, og står før systemet av samme grunn.
  const bruk = new Map();
  const klienter = new Map();
  const utsteder = new Set();
  for (const s of [...set]) {
    const m = manifester[s];
    if (!m) continue;
    bruk.set(s, iBruk(m, { data, refs, environment }));
    klienter.set(s, oppforinger(m).filter((o) => o.klient && bruk.get(s).has(`${o.slag}:${o.type}`)).map((o) => ({ o, ...utstederen(m, o, data) })));
    for (const k of klienter.get(s)) if (k.utsteder) utsteder.add(k.utsteder);
  }
  for (const u of utsteder) set.add(u);
  for (const s of set) if (manifester[s] && !erSystem(manifester[s])) utsteder.add(s);
  const order = (s) => (utsteder.has(s) ? 0 : 1);
  const systems = [...set].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
  const status = new Map(tasks.filter((t) => !t.error).map((t) => [t.ref, t.fields.status]));
  const envRefs = environment && !environment.feil ? new Set([...(environment.integrations ?? []), ...(environment.mailboxes ?? [])].map((x) => x.ref)) : null;

  const out = [];
  for (const system of systems) {
    const rader = [];
    const add = (hva, st, neste) => rader.push({ hva, status: st, ...(neste ? { neste } : {}) });
    const spec = manifester[system];
    const brukt = bruk.get(system) ?? (spec ? iBruk(spec, { data, refs, environment }) : new Set());
    const iBrukHer = spec ? oppforinger(spec).filter((o) => brukt.has(`${o.slag}:${o.type}`)) : [];
    const oppskrifter = [...new Set([...(spec?.utsteder && utsteder.has(system) ? [spec.utsteder.oppskrift] : []), ...iBrukHer.map((o) => o.oppskrift)].filter(Boolean))];

    // Pluginen. En mappe i integrasjoner/ som ingen plugin kjenner, er kundens eget system: bare oppgavene følges.
    if (!spec) add(`Ingen plugin i ${MARKET} kjenner «${system}»: bare oppgavene hos kunden følges`, INFO);
    else if (!plugins.includes(system)) add(`Pluginen ${system}`, MANGLER, `Legg "${system}@${MARKET}": true under enabledPlugins i .claude/settings.json, og start Claude Code på nytt`);
    else add(`Pluginen ${system}`, OK);

    // Oppgavene hos kunden.
    const mine = tasks.filter((t) => t.system === system);
    if (!mine.length) add(`integrasjoner/${system}/hos-kunden.md`, MANGLER, spec ? `Skriv stegene fra oppskriften i pluginen ${system}${oppskrifter.length ? ` (${oppskrifter.join(", ")})` : ""} inn i integrasjoner/${system}/hos-kunden.md, med tilgangen først` : `Skriv stegene hos kunden inn i integrasjoner/${system}/hos-kunden.md, med tilgangen først`);
    else {
      for (const t of mine.filter((x) => x.error)) add(`${t.ref}`, MANGLER, `Rett yaml-blokken i ${t.file}: ${t.error}`);
      for (const t of mine.filter((x) => !x.error && x.fields.status === "ferdig" && !x.fields.bevis)) add(`${t.ref} er ferdig uten bevis`, BEVIS, `Verifiser «${t.title || t.id}» slik oppskriften sier, og før bevis: { dato, hvordan, hva }`);
      const n = nesteOppgave(mine.filter((x) => !x.error), status);
      if (n.klar) add(`${n.klar.ref} ${n.klar.title}`.trim(), MANGLER, `Gjør «${n.klar.title || n.klar.id}» (${n.klar.fields.hvem ?? "hvem mangler"}), og verifiser det rett etterpå`);
      for (const { t, paa } of n.venter) add(`${t.ref} ${t.title}`.trim(), VENTER, `Venter på ${paa.join(", ")}`);
      const ferdig = mine.filter((t) => t.fields.status === "ferdig").length;
      if (!n.open.length) add(`Oppgavene hos kunden (${ferdig} av ${mine.length})`, OK);
    }

    // Klienten til hver integrasjon kunden bruker: utstederen må være sagt, og ha en plugin med oppskriften.
    for (const k of klienter.get(system) ?? []) {
      const hva = `Klienten til ${k.o.type}`;
      if (k.velg && k.ugyldig === undefined) add(`${hva}: utstederen er ikke sagt`, MANGLER, `Sett ${k.sti} i .claude/neo.config.json til utstederen av klienten: ${k.velg.join(" eller ")}`);
      else if (k.velg) add(`${hva}: «${k.ugyldig}» er ikke en utsteder ${k.o.type} kan bruke`, MANGLER, `Sett ${k.sti} i .claude/neo.config.json til ${k.velg.join(" eller ")}`);
      else if (!erUtsteder(manifester[k.utsteder])) add(`${hva}: ingen plugin kjenner utstederen «${k.utsteder}»`, UKJENT, "Kjør /forvaltning:oppdater");
    }

    // Verdiene i config-fila som ikke er hemmelige.
    const alle = spec ? rows(data, system, manifester, { bruk: brukt }) : [];
    const valg = new Set((klienter.get(system) ?? []).filter((k) => k.velg).map((k) => k.sti));
    for (const r of alle.filter((x) => !x.nokkel && !x.path.startsWith("neo.") && !valg.has(x.path))) {
      if (!r.ok || plassholder(r.value)) add(r.path, MANGLER, `Les verdien av i systemet, og skriv den i .claude/neo.config.json: ${r.doc}`);
    }

    // Hemmelighetene i hvelvet: bare navnene. En hemmelighet på en integrasjon kunden ikke bruker, mangler ikke.
    const nokler = alle.filter((x) => x.nokkel);
    if (nokler.length) {
      if (!data?.hvelv || /</.test(String(data.hvelv))) add("Hvelvet", MANGLER, "Sett hvelv i .claude/neo.config.json");
      else if (!keyNames || keyNames.feil) add("Nøklene i hvelvet", UKJENT, `Kunne ikke lese navnene${keyNames?.feil ? `: ${keyNames.feil}` : ""}. Logg inn med az login i tenanten til hvelvet`);
      else
        for (const k of nokler) {
          if (keyNames.has(k.nokkel)) add(`nøkkel ${iHvelvet(data, k.nokkel)}`, OK);
          else if (k.formal === "feilsoking") add(`nøkkel ${iHvelvet(data, k.nokkel)} står ikke i hvelvet (bare til feilsøking med systemets eget svar; valgfri)`, INFO);
          else if (k.valgfri) add(`nøkkel ${iHvelvet(data, k.nokkel)} står ikke i hvelvet (valgfri)`, INFO);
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
    // Rollen parten har hos denne kunden: utsteder når en klient kommer derfra, system når kunden bruker noe av det
    // Neo har mot systemet (eller parten ikke er utsteder for noe her).
    const somUtsteder = utsteder.has(system) && erUtsteder(spec);
    const somSystem = erSystem(spec) && (iBrukHer.length > 0 || !somUtsteder);
    const rolle = !spec ? "ukjent" : somSystem && somUtsteder ? "system og utsteder" : somUtsteder ? "utsteder" : "system";
    const neste = forste?.neste ?? (rolle !== "utsteder" ? "Alt over er på plass: kjør «Verifiser» på integrasjonen i Neo, og før beviset" : spec.utsteder.klienter ? "Alt over er på plass: «Hent status» på hver klientregistrering i Neo, og før beviset" : "Alt over er på plass: klienten prøves med «Verifiser» på integrasjonen som bruker den");
    out.push({ system, navn: spec ? navnet(spec) : system, rolle, status: verst, neste, rader });
  }
  // Typer ingen plugin kjenner: i en peker i oppsettet, eller i sandkassen. Pluginene på maskinen er eldre enn Neo, eller
  // typen har ingen plugin ennå.
  const ukjente = refs.filter((r) => !r.system).map((r) => ({ ref: r.ref, hva: `${r.type} (${r.slag})`, hvor: r.files.join(", "), files: r.files }));
  const sett = new Set(ukjente.map((u) => u.hva));
  for (const x of iSandkassen(environment)) {
    const hva = `${x.type} (${x.slag})`;
    if (finn(manifester, x.slag, x.type) || sett.has(hva)) continue;
    sett.add(hva);
    ukjente.push({ ref: x.ref, hva, hvor: "i sandkassen", files: [] });
  }
  return { systems: out, ukjente };
}

const MERKE = { [OK]: "✅", [MANGLER]: "❌", [BEVIS]: "⚠️", [VENTER]: "⏳", [UKJENT]: "◻️", [INFO]: "ℹ️" };

export function render({ systems, ukjente }, { kilde } = {}) {
  const out = ["# Integrasjonene", ""];
  if (kilde) out.push(kilde, "");
  if (!systems.length) out.push("Ingen integrasjoner ennå: oppsettet peker ikke på noen, og ingen plugin for et system eller en utsteder er på.", "");
  for (const s of systems) {
    out.push(`## ${MERKE[s.status]} ${s.navn === s.system ? s.system : `${s.navn} (${s.system})`}${s.rolle === "utsteder" || s.rolle === "system og utsteder" ? `: ${s.rolle}` : ""}`, "");
    for (const r of s.rader) out.push(`- ${MERKE[r.status]} ${r.hva}${r.status === VENTER ? `: ${r.neste}` : ""}`);
    out.push("", `→ Neste: ${s.neste}`, "");
  }
  for (const u of ukjente) out.push(`⚠️ ${u.hva}, ${u.hvor}: ingen plugin kjenner typen. Kjør /forvaltning:oppdater; kjenner ingen plugin den etter det, har typen ingen oppskrift ennå.`);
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
  const manifester = probe.manifester ?? manifestene();
  const refs = refsIn(root, oppsettDir(data), manifester);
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
  const r = analyse({ data, refs, environment, keyNames, plugins: probe.plugins ?? enabled(root), systemDirs, tasks: readTasks(root), manifester });
  const fra = probe.manifester ? null : kilden();
  if (fra) kilde += fra.kilde === "pluginen" ? " Manifestene er kopien i pluginen forvaltning: markedsplassen ble ikke funnet på maskinen." : ` Manifestene er lest fra ${fra.kilde}.`;
  if (json) log(JSON.stringify({ refs, environment, manifester: fra ? { kilde: fra.kilde, sti: fra.sti } : null, ...r }, null, 2));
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
