#!/usr/bin/env node
// Integrasjonene: hva sandkassen, systemene og utstederne trenger, regnet ut av repoet og holdt mot det som finnes, og
// neste steg per system og utsteder. Bare lesing. Oppsettet gjør agenten og personen etter oppskriftene i pluginene;
// dette skriptet sier hvor de står.
//
// Skriptet kjenner bare begrepene (system, integrasjon, klient, utsteder; se manifester.mjs). Hvilke systemer og
// utstedere som finnes, hvilke typer de har, og hva hver trenger, står i manifestene til pluginene.
//
// Det skriptet leser:
//   - det som er i bruk, ett begrep (refsIn og iBruk i manifester.mjs), som tilstand.mjs og etablert.mjs også bruker:
//     pekerne i <oppsettDir> (`ref:integration:<type>/<navn>` og `ref:mailbox:<leverandør>/<adresse>`), stegene i
//     flytene som kaller med en integrasjon uten en peker til den (koblingen settes i organisasjonen,
//     `integrationId: org`; hvilken type et steg kaller med, står i lib/neo-typer.json), og det kunderepoet sier at det
//     bruker uten at noen fil viser det (`neo.iBruk` i config-fila). At typen er i bruk, sier ikke at steget er
//     koblet: det sier planen fra Neo, som etablert.mjs leser;
//   - integrasjonene og postboksene i sandkassen (`GET /api/config/environment`, med maskinklienten) når den finnes;
//   - planen for filene (`POST /api/config/plan-set`, som ikke lagrer), bare når en peker ikke finnes med navnet: den
//     sier om stegene får sandkassens egen i stedet;
//   - manifestene (`neo-plugin.json`) til pluginene, der de er installert, og i markedsplassen for resten;
//   - systemenes og utstedernes del av `.claude/neo.config.json`, holdt mot manifestene;
//   - navnene i hvelvet (bare navn, aldri verdier);
//   - oppgavene i `integrasjoner/<system>/hos-kunden.md`, med status, rekkefølge og bevis;
//   - personaene i `test/personaer/`: hvem som handler for organisasjonen en klient hører til, og om det finnes en
//     identitet for hvert system stegene logger inn i (`identiteter` i manifestet).
//
//   node integrasjoner.mjs [--json] [--uten-neo]
//
//   --uten-neo   les ikke sandkassen (uten maskinklient ennå, eller uten nett)
//
// Integrasjonene er per miljø i Neo. Skriptet måler ett miljø, det skriptene arbeider i (neo.defaultEnv, sandkassen):
// statusen og beviset til hvert steg i det miljøet, og verdiene i config-fila slik de gjelder der. En verdi uten et
// bevis som sier at den er lest tilbake fra systemet i miljøet (`bevis.verdier`, stien med fingeravtrykket av verdien),
// står som ikke verifisert. Endres verdien, gjelder beviset ikke lenger.
//
// Exit: 0 ingenting mangler · 1 noe mangler eller venter · 2 feil bruk eller config.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { get, iMiljoet, load, resolve } from "./lib/neo-config.mjs";
import { gyldigOrgnr } from "./lib/fnr.mjs";
import { iHvelvet, names } from "./lib/nokler.mjs";
import { apiSettings, neoApi } from "./lib/neo-api.mjs";
import { enabled, MARKET, rows } from "./check-setup.mjs";
import { bruken, erklart, erSystem, erUtsteder, finn, I_BRUK, iSandkassen, kilden, klienteneIBruk, manifestene, navnet, oppforinger } from "./manifester.mjs";
import { iMiljo, lesPersonaer, parseYaml, readKunde, tasks as readTasks, unnagjort } from "./sjekk.mjs";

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

// Stegene i en flyt, slik Neo har dem (kopien av Neos typer): `integrasjon` er typen integrasjon et steg kaller med.
export const STEG = JSON.parse(readFileSync(new URL("./lib/neo-typer.json", import.meta.url), "utf8")).steg;

// Stegene i en flyt som sier noe om en integrasjon uten en peker til den. Et steg med en peker teller gjennom pekeren.
//   steg          stegtypen kaller med en integrasjon, og koblingen settes i organisasjonen (`integrationId: org`).
//                 Typen er i bruk selv om ingen peker sier det.
//   steg-ugyldig  stegtypen kaller med en integrasjon, men steget har verken en peker eller `org`. Typen er i bruk, og
//                 Neo avviser steget i planen, både uten `integrationId` og med en id som ikke er en peker.
//   steg-ukjent   steget har `integrationId: org`, men stegtypen står ikke i kopien av Neos typer. Hvilken integrasjon
//                 som er i bruk, kan ikke avgjøres: kopien er eldre enn Neo.
function stegeneUtenPeker(doc, steg) {
  if (doc?.kind !== "workflow" || !Array.isArray(doc.spec?.definition?.nodes)) return [];
  const ut = [];
  for (const n of doc.spec.definition.nodes) {
    const data = n && typeof n === "object" && n.data && typeof n.data === "object" ? n.data : null;
    if (!data || typeof data.type !== "string") continue;
    // Et steg med valgfri integrasjon virker uten, og er bare i bruk når en er valgt.
    const valgfri = steg.valgfri?.[data.type];
    if (valgfri && !data.integrationId) continue;
    const type = steg.integrasjon?.[data.type] ?? valgfri;
    if (/^ref:integration:/.test(String(data.integrationId ?? ""))) continue;
    const org = data.integrationId === "org";
    if (type) ut.push({ kind: org ? "steg" : "steg-ugyldig", type, stegtype: data.type });
    else if (org) ut.push({ kind: "steg-ukjent", type: null, stegtype: data.type });
  }
  return ut;
}

const filene = (files) => (files.length > 3 ? `${files.slice(0, 3).join(", ")} og ${files.length - 3} til` : files.join(", "));
const stegene = (r) => `${r.stegtyper.length === 1 ? "steget" : "stegene"} ${r.stegtyper.join(", ")}`;
// Det en peker eller et steg viser til, og hvorfor det er i bruk. Én ordlyd, i oversikten og i tilstanden.
export const refHva = (r) =>
  r.kind === "integration" ? `${r.app} «${r.name}»` : r.kind === "steg" ? `${r.type}, koblet i organisasjonen` : r.kind === "steg-ugyldig" ? `${r.type}, uten gyldig integrationId` : r.kind === "steg-ukjent" ? `${stegene(r)} med integrationId: org` : `postboksen ${r.email} (${r.provider})`;
export const refHvorfor = (r) =>
  r.kind === "steg"
    ? `${filene(r.files)} har ${stegene(r)}, som kaller med typen. Ingen peker: koblingen til integrasjonen settes i organisasjonen (integrationId: org)`
    : r.kind === "steg-ugyldig"
      ? `${filene(r.files)} har ${stegene(r)}, som kaller med typen, uten en peker og uten org. Neo avviser steget i planen: integrationId er en peker eller org`
      : r.kind === "steg-ukjent"
        ? `${filene(r.files)}. Stegtypen står ikke blant stegene som kaller med en integrasjon i kopien av Neos typer, så typen kan ikke avgjøres`
        : `${filene(r.files)} peker på den`;
// Finnes det pekeren eller steget viser til, i sandkassen? `environment` er svaret fra `GET /api/config/environment`.
// For et steg uten peker står ikke navnet i fila: svaret er om sandkassen har en integrasjon av typen. Null når typen
// ikke kan avgjøres.
// Organisasjonen i Neo svaret gjelder, slik et bevis fører den (`bevis.org`): id-en, og kloningen en sandkasse er laget
// av. En sandkasse som er laget på nytt, har samme navn, men en annen id og en annen kloning.
export const orgen = (environment) => {
  const id = environment?.organization?.id;
  if (typeof id !== "string" || !id) return null;
  return environment.clone?.runId ? `${id}/${environment.clone.runId}` : id;
};
export const avTypen = (type, environment) => (environment.integrations ?? []).filter((x) => x.appName === type);

// Integrasjonene og postboksene sandkassen har, og dem av samme slag og type som en peker.
const alleIMiljoet = (environment) => [...(environment?.integrations ?? []), ...(environment?.mailboxes ?? [])];
export const liknende = (r, environment) =>
  r.kind === "integration" ? avTypen(r.type, environment) : r.kind === "mailbox" ? (environment?.mailboxes ?? []).filter((x) => x.provider === r.provider) : [];
// «Fiks test» (KS_FIKS), av pekeren.
export const pekernavn = (ref) => {
  const r = parseRef(ref, {});
  return !r ? ref : r.kind === "integration" ? `«${r.name}» (${r.app})` : `${r.email} (${r.provider})`;
};
// Neo godtar `%2f` og `%2F` i en peker, og skriver den med stor F.
const fast = (ref) => String(ref).replace(/%2f/g, "%2F");
const navngir = (r) => r.kind === "integration" || r.kind === "mailbox";

// Fila har navnene på integrasjonene i produksjonen, og sandkassen kan ha sine egne («Fiks» og «Fiks test»). Hvilken
// som svarer til hvilken, vet bare Neo: planen sier det per steg (`sandboxBindings`, med `wanted` og `binding`). Navnet
// alene avgjør derfor ikke. Planen trengs når en peker ikke finnes med navnet, og sandkassen har en
// annen av typen. Miljøet har bare postboksene som kan sende, så for en postboks trengs den uansett.
export const trengerPlanen = (refs, environment) =>
  !!environment && !environment.feil && refs.some((r) => navngir(r) && !alleIMiljoet(environment).some((x) => x.ref === fast(r.ref)) && (r.kind === "mailbox" || liknende(r, environment).length > 0));

// Det planen gir stegene i fila i stedet for pekeren. En avvist fil gir ingenting.
const iPlanen = (plan, dir, file, ref) => (plan.find((p) => `${dir}/${p?.path}` === file && p.action !== "rejected")?.sandboxBindings ?? []).filter((b) => fast(b?.wanted) === fast(ref)).map((b) => b.binding);

// Pekeren → pekerne til dem sandkassen har i stedet. Bare når planen sier det for hver fil som har pekeren, og det
// den viser til, finnes i sandkassen. `plan` er filene i svaret fra Neo, med stien under `dir`.
export function sandkassensEgne({ refs, plan, dir, environment }) {
  const ut = new Map();
  if (!Array.isArray(plan) || !environment || environment.feil) return ut;
  const finnes = new Set(alleIMiljoet(environment).map((x) => x.ref));
  for (const r of refs.filter((x) => navngir(x) && !finnes.has(fast(x.ref)))) {
    const perFil = r.files.map((f) => iPlanen(plan, dir, f, r.ref));
    if (perFil.length && perFil.every((b) => b.length && b.every((x) => finnes.has(x)))) ut.set(r.ref, [...new Set(perFil.flat())]);
  }
  return ut;
}

// Planen for alle filene, samlet. Bare lesing: Neo prøver dem uten å lagre. Feiler kallet, er svaret grunnen.
export async function lesPlanen(api, files) {
  try {
    const svar = await api.post("/api/config/plan-set", { files });
    return Array.isArray(svar?.files) ? svar.files : { feil: "Neo svarte ikke med en plan for filene" };
  } catch (e) {
    return { feil: String(e?.message ?? e).split("\n")[0] };
  }
}
export const oppsettfilene = (root, dir) => yamlFiles(join(root, dir)).filter((p) => p.endsWith(".yaml")).map((p) => ({ path: relative(join(root, dir), p).split(sep).join("/"), text: readFileSync(p, "utf8") }));

export const refFinnes = (r, environment, egne = new Map()) =>
  egne.has(r.ref) ? true : r.kind === "steg-ukjent" ? null : r.kind === "steg" || r.kind === "steg-ugyldig" ? avTypen(r.type, environment).length > 0 : [...(environment.integrations ?? []), ...(environment.mailboxes ?? [])].some((x) => x.ref === fast(r.ref));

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

// Det filene i oppsettet viser er i bruk, hver ting én gang, med filene: pekerne, og det stegene i flytene sier uten
// en peker (stegeneUtenPeker, med stegtypene). En fil som ikke kan leses, sier sjekken fra om.
export function refsIn(root, dir, manifester = manifestene(), steg = STEG) {
  const seen = new Map();
  for (const file of yamlFiles(join(root, dir))) {
    let doc;
    try {
      doc = parseYaml(readFileSync(file, "utf8"));
    } catch {
      continue;
    }
    const rel = relative(root, file).split(sep).join("/");
    for (const t of tokens(doc)) {
      const r = parseRef(t, manifester);
      if (!r) continue;
      if (seen.has(t)) seen.get(t).files.includes(rel) || seen.get(t).files.push(rel);
      else seen.set(t, { ...r, files: [rel] });
    }
    for (const u of stegeneUtenPeker(doc, steg)) {
      const key = `${u.kind}:${u.type ?? u.stegtype}`;
      if (!seen.has(key)) seen.set(key, { kind: u.kind, ref: key, slag: "integrasjoner", type: u.type, app: u.type, system: u.type ? (finn(manifester, "integrasjoner", u.type)?.plugin ?? null) : null, stegtyper: [], files: [] });
      const r = seen.get(key);
      if (!r.files.includes(rel)) r.files.push(rel);
      if (!r.stegtyper.includes(u.stegtype)) r.stegtyper.push(u.stegtype);
    }
  }
  for (const r of seen.values()) r.stegtyper?.sort();
  return [...seen.values()];
}

export const OK = "ok";
export const MANGLER = "mangler";
export const VENTER = "venter";
export const UKJENT = "ukjent";
// Ferdig uten bevis: gult, men det er fortsatt neste steg.
export const BEVIS = "bevis";
// Til informasjon: en hemmelighet som bare er til feilsøking (`formal: "feilsoking"` i manifestet), eller som hører til
// en type kunden ikke bruker, og som ikke står i hvelvet; og en type som finnes i sandkassen uten å være i bruk. Det
// mangler ikke, og teller ikke i statusen.
export const INFO = "info";
// Ført som ferdig med et bevis som sier at steget ikke kan verifiseres (`hvordan: kan-ikke`). Det stopper ikke
// statusen, men er aldri grønt uten forbehold: raden har sitt eget merke, og sier hvorfor.
export const FORBEHOLD = "forbehold";

// Neste oppgave i hos-kunden.md: den første som ikke er ferdig i miljøet (eller ikke gjelder der), og som ikke venter
// på noe annet.
function nesteOppgave(mine, status) {
  const open = mine.filter((t) => !unnagjort(t.m.status));
  const venter = (t) => t.etter.filter((e) => !unnagjort(status.get(e)));
  return { open, klar: open.find((t) => !venter(t).length), venter: open.map((t) => ({ t, paa: venter(t) })).filter((x) => x.paa.length) };
}

// Venter et steg på seg selv, gjennom stegene det venter på (`etter`) som ikke er gjort? Da kan ingen av dem starte.
function iRing(t, alle) {
  const sett = new Set();
  const ko = [...t.etter];
  while (ko.length) {
    const ref = ko.pop();
    if (ref === t.ref) return true;
    if (sett.has(ref)) continue;
    sett.add(ref);
    const steg = alle.find((x) => x.ref === ref && !x.error);
    if (steg && !unnagjort(steg.m.status)) ko.push(...steg.etter);
  }
  return false;
}

const ROLLE = { service: "Tjenesteklienten", user: "Brukerklienten", supplementary: "Tilleggsklienten" };

// Filene som peker på noe, kort: de tre første, og hvor mange til.

// Dekker et bevis en verdi? Stien i beviset er verdien selv, eller noe over den: beviset for klienten
// `maskinporten.klienter.fiks` dekker klient-ID-en. Et bevis for ett felt dekker ikke de andre feltene.
const dekker = (bevist, sti) => bevist === sti || sti.startsWith(`${bevist}.`);

// Verdien i et bevis: stien, og fingeravtrykket av verdien slik den var da den ble lest tilbake (`<sti>@<avtrykk>`).
const sortert = (v) => (Array.isArray(v) ? v.map(sortert) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortert(v[k])])) : v);
export const verdiavtrykk = (v) => createHash("sha256").update(JSON.stringify(sortert(v)) ?? "").digest("hex").slice(0, 12);
const lesVerdi = (x) => {
  const m = /^(.*)@([0-9a-f]{12})$/.exec(String(x));
  return m ? { sti: m[1], avtrykk: m[2] } : { sti: String(x), avtrykk: null };
};

// Personaene som handler for en organisasjon, med systemet og innloggingen: «oppsett (samarbeidsportalen, testid)».
export function handlerFor(personaer, org) {
  const ut = [];
  for (const p of personaer) for (const [sys, v] of Object.entries(p.data?.identiteter ?? {})) if (v && typeof v === "object" && String(v["handler-for"] ?? "").replace(/\s/g, "") === org) ut.push(`${p.id} (${sys}${v.innlogging ? `, ${v.innlogging}` : ""})`);
  return ut;
}

// Identitetene som handler for en annen organisasjon: «oppsett (samarbeidsportalen) for 363086381».
export function handlerForAndre(personaer, org) {
  const ut = [];
  for (const p of personaer) for (const [sys, v] of Object.entries(p.data?.identiteter ?? {})) {
    const annen = v && typeof v === "object" ? String(v["handler-for"] ?? "").replace(/\s/g, "") : "";
    if (annen && annen !== org) ut.push(`${p.id} (${sys}) for ${annen}`);
  }
  return ut;
}

// Identitetene stegene til en part logger inn med, fra manifestet: hvert krav er ett system, eller flere som kan brukes
// om hverandre (`["samarbeidsportalen", "ansattporten"]`). Alltid en liste av lister.
export const identitetene = (spec) => (Array.isArray(spec?.identiteter) ? spec.identiteter.map((k) => [].concat(k).map(String)).filter((k) => k.length) : []);

// Personaene med en identitet i ett av systemene, for organisasjonen: `treff` er dem som handler for den, eller som
// ikke
// sier noen organisasjon (en konto i en tenant handler ikke for et organisasjonsnummer). `andre` handler for en annen.
export function identiteterFor(personaer, systemer, org) {
  const treff = [];
  const andre = [];
  for (const p of personaer) for (const sys of systemer) {
    const v = p.data?.identiteter?.[sys];
    if (!v || typeof v !== "object") continue;
    const for_ = String(v["handler-for"] ?? "").replace(/\s/g, "");
    if (!for_ || for_ === org) treff.push(`${p.id} (${sys}${v.innlogging ? `, ${v.innlogging}` : ""})`);
    else andre.push(`${p.id} (${sys}) for ${for_}`);
  }
  return { treff, andre };
}

// Organisasjonen en klient i bruk hører til: `organisasjon` på klienten i utstederens del av config-fila, ellers
// kundens.
// Null for en klient som ikke står med navn hos en utsteder: den sier ingen organisasjon.
function klientOrg(manifester, data, k, kundeOrg) {
  const register = k.utsteder && manifester[k.utsteder]?.utsteder?.klienter;
  const navn = (k.k.verdier ?? []).filter((v) => v.klient).map((v) => get(data, `${k.plugin}.${v.path}`)).find((n) => typeof n === "string" && n);
  if (!register || !navn) return null;
  const sagt = get(data, `${k.utsteder}.${register}.${navn}.organisasjon`);
  return sagt === undefined ? kundeOrg : String(sagt).replace(/\s/g, "");
}

/**
 * Hva som mangler per system og utsteder, og neste steg. Ren: alt den trenger, kommer inn.
 *
 * - `refs`: det filene i oppsettet viser er i bruk, pekerne og stegene (refsIn);
 * - `environment`: svaret fra Neo ({ integrations, mailboxes }), eller `{ feil }` når det ikke kunne leses;
 * - `keyNames`: navnene i hvelvet som et sett, eller `{ feil }`;
 * - `plugins`: pluginene som er på; `systemDirs`: mappene i integrasjoner/; `tasks`: oppgavene hos kunden;
 * - `manifester`: manifestene til pluginene (manifester.mjs);
 * - `miljo`: miljøet i Neo som måles (standard: neo.defaultEnv). `data` er config-fila slik den gjelder der;
 * - `kundeOrg`: kundens organisasjonsnummer (kunde.yaml); `personaer`: personaene (lesPersonaer);
 * - `plan`: filene i planen fra Neo, `{ feil }`, eller null når den ikke er lest; `dir`: mappa filene i den ligger i.
 */
export function analyse({ data, refs = [], environment = null, keyNames = null, plugins = [], systemDirs = [], tasks: alleSteg = [], manifester = manifestene(), miljo = get(data, "neo.defaultEnv") ?? "sandkasse", kundeOrg = null, personaer = [], plan = null, dir = "oppsett" }) {
  // Hvert steg med statusen og beviset i miljøet som måles. Et bevis fra en annen organisasjon i Neo gjelder ikke.
  const org = orgen(environment);
  const orgFelt = org ? `, org: ${org}` : "";
  // Er Neo ikke spurt (--uten-neo), holdes bevisene ikke mot noen organisasjon. Er Neo spurt uten at svaret sier
  // organisasjonen, er det ukjent om de gjelder.
  const orgUlest = environment !== null && !org;
  const tasks = alleSteg.map((t) => (t.error ? t : { ...t, m: iMiljo(t.fields, miljo, environment === null ? undefined : org) }));
  // Et bevis dekker en verdi når steget er ferdig, og verdien er den samme som da den ble lest tilbake. Et bevis som sier
  // at steget ikke kan verifiseres, dekker den bare med forbehold.
  const bevist = tasks.filter((t) => !t.error && t.m.status === "ferdig").flatMap((t) => (Array.isArray(t.m.bevis?.verdier) ? t.m.bevis.verdier.map((x) => ({ ...lesVerdi(x), forbehold: t.m.bevis.hvordan === "kan-ikke" })) : []));
  const gjelder = (b) => b.avtrykk === verdiavtrykk(get(data, b.sti));
  const verifisert = (sti) => bevist.some((b) => dekker(b.sti, sti) && gjelder(b) && !b.forbehold);
  // Verdiene et bevis fører, når det er ukjent om beviset gjelder organisasjonen.
  const kanskje = orgUlest ? alleSteg.filter((t) => !t.error).flatMap((t) => iMiljo(t.fields, miljo).bevis?.verdier ?? []).map((x) => lesVerdi(x).sti) : [];
  const lesOrg = environment?.feil ? `Kunne ikke lese sandkassen: ${environment.feil}. Kjør på nytt når Neo svarer` : "Si det til forvalteren: svaret fra GET /api/config/environment mangler organisasjonen";
  const part = (p) => manifester[p] && (erSystem(manifester[p]) || erUtsteder(manifester[p]));
  // Det kunden bruker: typene oppsettet peker på, typene stegene i flytene kaller med, eller det kunderepoet sier
  // (neo.iBruk), og klientene deres med utstederen.
  // En utsteder kommer med fordi en integrasjon i bruk trenger en klient derfra, og står før systemet av samme grunn.
  const bruk = bruken(manifester, { data, refs });
  const klienter = klienteneIBruk(manifester, { data, bruk });
  const sagt = erklart(data);
  const set = new Set([...refs.map((r) => r.system).filter(Boolean), ...sagt.map((x) => finn(manifester, x.slag, x.type)?.plugin).filter(Boolean), ...systemDirs, ...plugins.filter(part), ...klienter.map((k) => k.utsteder).filter(Boolean)]);
  const forAndre = new Set(klienter.filter((k) => k.utsteder && k.utsteder !== k.plugin).map((k) => k.utsteder));
  const order = (s) => (forAndre.has(s) ? 0 : 1);
  const systems = [...set].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
  const status = new Map(tasks.filter((t) => !t.error).map((t) => [t.ref, t.m.status]));
  const envRefs = environment && !environment.feil ? new Set([...(environment.integrations ?? []), ...(environment.mailboxes ?? [])].map((x) => x.ref)) : null;
  const finnes = iSandkassen(environment);
  const egne = sandkassensEgne({ refs, plan, dir, environment });
  // Filene med pekeren som planen avviste (med et annet av typen i sandkassen), og det planen gir som miljøet ikke har.
  const avvist = (r) => (Array.isArray(plan) && liknende(r, environment).length ? r.files.filter((f) => plan.some((p) => p?.action === "rejected" && `${dir}/${p.path}` === f)) : []);
  const utenfor = (r) => (Array.isArray(plan) ? [...new Set(r.files.flatMap((f) => iPlanen(plan, dir, f, r.ref)))].filter((x) => !envRefs.has(x)) : []);

  const out = [];
  for (const system of systems) {
    const rader = [];
    const add = (hva, st, neste, mer = {}) => rader.push({ hva, status: st, ...(neste ? { neste } : {}), ...mer });
    const spec = manifester[system];
    const brukt = bruk.get(system) ?? new Set();
    const iBrukHer = spec ? oppforinger(spec).filter((o) => brukt.has(`${o.slag}:${o.type}`)) : [];
    // Rollen parten har hos denne kunden: utsteder når en klient i bruk er utstedt der, system når kunden bruker noe
    // av det Neo har mot systemet (eller parten ikke er utsteder for noe her).
    const somUtsteder = brukt.has("utsteder") && erUtsteder(spec);
    const somSystem = erSystem(spec) && (iBrukHer.length > 0 || !somUtsteder);
    const rolle = !spec ? "ukjent" : somSystem && somUtsteder ? "system og utsteder" : somUtsteder ? "utsteder" : "system";
    const oppskrifter = [...new Set([...(somUtsteder ? [spec.utsteder.oppskrift] : []), ...iBrukHer.map((o) => o.oppskrift)].filter(Boolean))];
    const mine = tasks.filter((t) => t.system === system);
    const ikkeIBruk = spec && !iBrukHer.length && !somUtsteder;

    // Hvorfor parten er med: flytene og filene i oppsettet som peker hit, det kunderepoet sier, og klientene den utsteder.
    const hvorfor = [
      ...refs.filter((r) => r.system === system).map((r) => `${refHva(r)}: ${refHvorfor(r)}`),
      ...sagt.filter((x) => finn(manifester, x.slag, x.type)?.plugin === system).map((x) => `${x.type}: ${I_BRUK}.${x.slag} i .claude/neo.config.json sier det`),
      ...(somUtsteder ? [...new Set(klienter.filter((k) => k.utsteder === system && k.plugin !== system).map((k) => `utsteder ${(ROLLE[k.k.rolle] ?? "klienten").toLowerCase()} til ${k.o.type} (${k.plugin})`))] : []),
    ];

    // Pluginen. En mappe i integrasjoner/ som ingen plugin kjenner, er kundens eget system: bare oppgavene følges.
    if (!spec) add(`Ingen plugin i ${MARKET} kjenner «${system}»: bare oppgavene hos kunden følges`, INFO);
    else if (!plugins.includes(system)) add(`Pluginen ${system}`, MANGLER, `claude plugin install ${system}@${MARKET} --scope project (installerer pluginen og slår den på i .claude/settings.json)`);
    else add(`Pluginen ${system}`, OK);

    // Ikke i bruk: ingen peker og ingen steg i oppsettet viser hit, og kunderepoet sier det ikke. Da kreves ingenting.
    if (ikkeIBruk && erSystem(spec)) add(`Ingen type er i bruk (${oppforinger(spec).map((o) => `${o.type} under ${o.slag}`).join(", ")}): ingen peker og ingen steg i oppsettet viser hit, og ${I_BRUK} i .claude/neo.config.json sier det ikke. Brukes en type uten en peker, legg den under ${I_BRUK}.<slag>`, INFO);
    else if (ikkeIBruk) add("Ingen klient i bruk er utstedt her", INFO);

    // Oppgavene hos kunden.
    if (!mine.length) {
      if (!ikkeIBruk) add(`integrasjoner/${system}/hos-kunden.md`, MANGLER, spec ? `Skriv stegene fra oppskriften i pluginen ${system}${oppskrifter.length ? ` (${oppskrifter.join(", ")})` : ""} inn i integrasjoner/${system}/hos-kunden.md, med tilgangen først` : `Skriv stegene hos kunden inn i integrasjoner/${system}/hos-kunden.md, med tilgangen først`);
    } else {
      for (const t of mine.filter((x) => x.error)) add(`${t.ref}`, MANGLER, `Rett yaml-blokken i ${t.file}: ${t.error}`);
      const uten = [...new Set(mine.filter((x) => !x.error && x.m.utenMiljo).map((x) => x.file))];
      if (uten.length) add(`${uten.join(", ")} sier ikke hvilket miljø statusen gjelder: den er lest som den står. Flytt status og bevis på hvert steg under miljo.${miljo}, eller under miljøet de gjelder`, INFO);
      for (const t of mine.filter((x) => !x.error && x.m.status === "ferdig" && !x.m.bevis)) if (orgUlest && t.m.utgatt) add(`${t.ref} er ferdig i ${miljo}, men ${t.m.utgatt}`, UKJENT, lesOrg);
      else add(t.m.utgatt ? `${t.ref} er ferdig i ${miljo}, men beviset gjelder ikke: ${t.m.utgatt}` : `${t.ref} er ferdig i ${miljo} uten bevis`, BEVIS, `Verifiser «${t.title || t.id}» slik oppskriften sier, og før bevis under miljo.${miljo}: { dato, hvordan, hva${orgFelt} }`);
      for (const t of mine.filter((x) => !x.error && x.m.status === "ferdig" && x.m.bevis?.hvordan === "kan-ikke")) add(`${t.ref} er ført som ferdig i ${miljo}, men kan ikke verifiseres: ${t.m.bevis.hva ?? "beviset sier ikke hvorfor"}`, FORBEHOLD);
      const n = nesteOppgave(mine.filter((x) => !x.error), status);
      if (n.klar) add(`${n.klar.ref} ${n.klar.title}`.trim(), MANGLER, `Gjør «${n.klar.title || n.klar.id}» i ${miljo} (${n.klar.fields.hvem ?? "hvem mangler"}), og verifiser det rett etterpå`);
      for (const { t, paa } of n.venter) if (iRing(t, tasks)) add(`${t.ref} ${t.title}: steget venter på seg selv, gjennom ${paa.join(", ")}`, MANGLER, `Rett etter på stegene i ${t.file}: ingen av dem kan starte før ett av dem slutter å vente`);
      else add(`${t.ref} ${t.title}`.trim(), VENTER, `Venter på ${paa.join(", ")}`);
      const gjelder = mine.filter((t) => !t.error && t.m.status !== "gjelder-ikke");
      const ferdig = gjelder.filter((t) => t.m.status === "ferdig").length;
      if (!n.open.length) add(`Oppgavene hos kunden i ${miljo} (${ferdig} av ${gjelder.length}${gjelder.length < mine.length ? `; ${mine.length - gjelder.length} gjelder ikke her` : ""})`, OK);
    }

    // Klientene til hver type kunden bruker: utstederen må være sagt, og ha en plugin med oppskriften. Kan flere
    // klienter ha samme valg av utsteder, sies det én gang.
    const valg = new Set();
    for (const k of klienter.filter((x) => x.plugin === system)) {
      const hva = `${ROLLE[k.k.rolle] ?? "Klienten"} til ${k.o.type}`;
      if (k.utenfor) add(`${hva}: kunden har den med. ${k.utenfor}`, INFO);
      else if (k.velg) {
        if (valg.has(k.sti)) continue;
        valg.add(k.sti);
        if (k.ugyldig === undefined) add(`Klientene til ${k.o.type}: utstederen er ikke sagt`, MANGLER, `Sett ${k.sti} i .claude/neo.config.json til utstederen av klientene: ${k.velg.join(" eller ")}`);
        else add(`Klientene til ${k.o.type}: «${k.ugyldig}» er ikke en utsteder ${k.o.type} kan bruke`, MANGLER, `Sett ${k.sti} i .claude/neo.config.json til ${k.velg.join(" eller ")}`);
      } else if (!erUtsteder(manifester[k.utsteder])) add(`${hva}: ingen plugin kjenner utstederen «${k.utsteder}»`, UKJENT, "Kjør /forvaltning:oppdater");
    }

    // Verdiene i config-fila som ikke er hemmelige, og scopene klienten skal ha. Det som ikke er i bruk, krever ingenting.
    const alle = spec ? rows(data, system, manifester, { bruk: brukt }) : [];
    // En verdi som er satt, men som ingen bevis i miljøet sier er lest tilbake fra systemet, er ikke verifisert der: den
    // kan komme fra et tidligere oppsett eller et annet miljø, og brukes ikke før den er lest tilbake. Kundens valg
    // (miljøet hos systemet, utstederen, navnet på klienten) leses ikke tilbake.
    const register = spec?.utsteder?.klienter ? `${system}.${spec.utsteder.klienter}` : null;
    const ikkeVerifisert = (sti) => {
      if (kanskje.some((b) => dekker(b, sti))) return add(`${sti}: organisasjonen i Neo er ikke lest, så det er ukjent om beviset gjelder`, UKJENT, lesOrg);
      const b = bevist.filter((x) => dekker(x.sti, sti));
      if (b.some((x) => x.forbehold && gjelder(x))) return add(`${sti} er ført i ${miljo} uten at den kan verifiseres`, FORBEHOLD);
      const grunn = !b.length ? "" : b.some((x) => x.avtrykk) ? ": den er endret etter at beviset ble ført" : ": beviset har ikke fingeravtrykket av verdien";
      add(`${sti}${iMiljoet(data, sti, miljo) ? "" : " (står uten miljø)"} er ikke verifisert i ${miljo}${grunn}`, BEVIS, `Les ${sti} tilbake fra systemet slik oppskriften sier, rett den i .claude/neo.config.json om den ikke stemmer, og før den i beviset på steget, i bevis.verdier under miljo.${miljo}: ${sti}@${verdiavtrykk(get(data, sti))} (fingeravtrykket gjelder verdien slik den står nå; er den rettet, kjør på nytt). Verdien brukes ikke før den er lest tilbake`);
    };
    for (const r of ikkeIBruk ? [] : alle.filter((x) => !x.nokkel && !x.path.startsWith("neo.") && !valg.has(x.path))) {
      if (r.scopes) add(r.path, MANGLER, r.doc);
      else if (!r.ok || plassholder(r.value)) add(r.path, MANGLER, `Les verdien av i systemet, og skriv den i .claude/neo.config.json${r.klientRad || r.path === register ? "" : `, under ${system}.byEnv.${miljo} når den er ulik i miljøene`}: ${r.doc}`);
      else if (r.source === "config" && !r.valg && !r.klientRad && r.path !== register && !verifisert(r.path)) ikkeVerifisert(r.path);
    }

    // Klientene i bruk som er utstedt her, og står med navn i utstederens del av config-fila: organisasjonen som eier
    // hver klient, og personaen som handler for den. Står ingen organisasjon på klienten, er det kundens.
    for (const navn of register ? [...new Set(klienter.filter((k) => k.utsteder === system).flatMap((k) => (k.k.verdier ?? []).filter((v) => v.klient).map((v) => ({ navn: get(data, `${k.plugin}.${v.path}`), type: k.o.type }))).filter((x) => typeof x.navn === "string" && x.navn).map((x) => JSON.stringify(x)))].map((x) => JSON.parse(x)) : []) {
      const sti = `${register}.${navn.navn}`;
      const klient = get(data, sti);
      if (!klient || typeof klient !== "object") continue;
      const sagtOrg = klient.organisasjon === undefined ? null : String(klient.organisasjon).replace(/\s/g, "");
      const org = sagtOrg ?? kundeOrg;
      const hva = `Klienten «${navn.navn}» (til ${navn.type})`;
      if (!org) add(`${hva}: organisasjonen som eier den, er ikke sagt`, MANGLER, `Sett ${sti}.organisasjon i .claude/neo.config.json til organisasjonsnummeret som eier klienten hos ${spec.utsteder.navn}, eller fyll ut kunde.organisasjonsnummer i kunde.yaml når det er kundens`);
      else if (plassholder(org) || !gyldigOrgnr(org)) add(`${hva}: «${org}» er ikke et organisasjonsnummer`, MANGLER, `Sett ${sagtOrg ? `${sti}.organisasjon i .claude/neo.config.json` : "kunde.organisasjonsnummer i kunde.yaml"} til organisasjonsnummeret som eier klienten: 9 sifre`);
      else {
        const hvem = handlerFor(personaer, org);
        const andre = handlerForAndre(personaer, org);
        const om = `${hva}: organisasjonen ${org}${sagtOrg ? "" : " (kunden, fra kunde.yaml)"}`;
        if (hvem.length) add(`${om}. Logg inn som ${hvem.join(" eller ")}`, OK);
        // Uten en persona for organisasjonen kan ingen logge inn for klienten, så dette kommer før stegene hos kunden.
        else add(`${om}. Ingen persona i test/personaer/ handler for den (handler-for: "${org}")${andre.length ? `. Personaene som finnes: ${andre.join(", ")}` : ""}`, BEVIS, `Avklar organisasjonen klienten «${navn.navn}» hører til, før noe steg gjøres. ${andre.length ? `Hører den til en organisasjon en persona alt handler for (${andre.join(", ")}), sett ${sti}.organisasjon i .claude/neo.config.json til den` : `Hører den til en annen organisasjon enn ${org}, sett ${sti}.organisasjon i .claude/neo.config.json`}. Er ${org} riktig, finn identiteten slik «Innloggingen i et system» i docs/oppsettet.md i pluginen forvaltning sier, og skriv personaen med handler-for: "${org}"`, { forst: true });
      }
      if (klient.clientId && !plassholder(klient.clientId) && !verifisert(`${sti}.clientId`)) ikkeVerifisert(`${sti}.clientId`);
    }

    // Identitetene stegene logger inn med (`identiteter` i manifestet): for hvert system stegene gjøres i, en persona
    // med identiteten der, for organisasjonen klientene hører til. Sies før steget starter, så økta ikke stopper midt
    // i det. Identiteten er kundens å oppgi. Bare mens parten har steg som ikke er gjort.
    const gjenstaar = !mine.length || mine.some((t) => !t.error && !unnagjort(t.m.status));
    if (spec && !ikkeIBruk && gjenstaar) {
      const orger = [...new Set(klienter.filter((k) => k.plugin === system || k.utsteder === system).map((k) => klientOrg(manifester, data, k, kundeOrg)).filter(Boolean))];
      const gyldige = (orger.length ? orger : [kundeOrg]).filter((o) => o && !plassholder(o) && gyldigOrgnr(o));
      // Et manifest uten feltet er fra før feltet fantes: det sier ikke «ingen», så det kan ikke avgjøres.
      if (spec.identiteter === undefined) add(`Innloggingen i systemene stegene gjøres i, kan ikke avgjøres: pluginen ${system} sier ikke identitetene sine`, UKJENT, `Oppdater pluginen ${system} (/forvaltning:oppdater), og kjør på nytt`);
      for (const krav of identitetene(spec)) {
        const navn = krav.join(" eller ");
        for (const org of gyldige) {
          const har = identiteterFor(personaer, krav, org);
          if (har.treff.length) add(`Innloggingen i ${navn} for organisasjonen ${org}: ${har.treff.join(" eller ")}`, OK);
          else add(`Innloggingen i ${navn}: ingen persona i test/personaer/ har identiteten for organisasjonen ${org}${har.andre.length ? `. Identitetene som finnes: ${har.andre.join(", ")}` : ""}`, BEVIS, `Kunden oppgir identiteten for ${navn} før stegene starter: spør hvem hos kunden som har rettigheten der for organisasjonen ${org}, ikke om et nummer. Skriv svaret i en persona i test/personaer/, under identiteter.${krav[0]} med handler-for: "${org}", slik «Innloggingen i et system» i docs/oppsettet.md i pluginen forvaltning sier`, { forst: true });
        }
      }
    }

    // Hemmelighetene i hvelvet: bare navnene. En hemmelighet på en type kunden ikke bruker, mangler ikke.
    const nokler = alle.filter((x) => x.nokkel);
    if (nokler.length) {
      const paakrevd = nokler.some((k) => !k.valgfri);
      if (!data?.hvelv || /</.test(String(data.hvelv))) {
        if (paakrevd) add("Hvelvet", MANGLER, "Sett hvelv i .claude/neo.config.json");
      } else if (!keyNames || keyNames.feil) {
        if (paakrevd) add("Nøklene i hvelvet", UKJENT, `Kunne ikke lese navnene${keyNames?.feil ? `: ${keyNames.feil}` : ""}. Logg inn med az login i tenanten til hvelvet`);
      } else
        for (const k of nokler) {
          const type = k.del?.includes(":") ? k.del.split(":")[1] : null;
          if (keyNames.has(k.nokkel)) add(`nøkkel ${iHvelvet(data, k.nokkel)}`, OK);
          else if (k.formal === "feilsoking") add(`nøkkel ${iHvelvet(data, k.nokkel)} står ikke i hvelvet (bare til feilsøking med systemets eget svar; valgfri)`, INFO);
          else if (k.ikkeIBruk) add(`nøkkel ${iHvelvet(data, k.nokkel)} står ikke i hvelvet (${type ? `hører til ${type}, som ikke er i bruk` : "utstederen er ikke i bruk"})`, INFO);
          else if (k.valgfri) add(`nøkkel ${iHvelvet(data, k.nokkel)} står ikke i hvelvet (valgfri)`, INFO);
          else add(`nøkkel ${iHvelvet(data, k.nokkel)}`, MANGLER, "Personen limer den inn, slik hvelvet.md sier (Når et system viser en hemmelighet)");
        }
    }

    // Integrasjonene og postboksene sandkassen trenger, fra pekerne og stegene i oppsettet.
    // En type med både en peker og et steg uten peker har én rad: pekeren sier navnet. Begge grunnene står i «Hvorfor».
    const medPeker = new Set(refs.filter((x) => x.kind === "integration").map((x) => x.type));
    const lesSandkassen = `Kunne ikke lese sandkassen${environment?.feil ? `: ${environment.feil}` : ""}. Se etter den i Neo-UI, eller kjør på nytt med maskinklienten`;
    for (const r of refs.filter((x) => x.system === system)) {
      if (r.kind === "steg-ugyldig") {
        add(`${stegene(r)[0].toUpperCase()}${stegene(r).slice(1)} i ${r.files.join(", ")} har ikke en gyldig integrationId`, MANGLER, `Sett integrationId på ${r.stegtyper.length === 1 ? "steget" : "stegene"} i fila: en peker (ref:integration:${r.type}/<navn>), eller org når koblingen settes i organisasjonen. Neo avviser steget i planen slik det står`);
        continue;
      }
      if (r.kind === "steg") {
        if (medPeker.has(r.type)) continue;
        // Raden sier at typen finnes. Om hvert steg er koblet, sier planen fra Neo: det måler etablert.mjs.
        const hva = `En integrasjon av typen ${r.type} i sandkassen`;
        const har = envRefs ? avTypen(r.type, environment) : [];
        if (!envRefs) add(hva, UKJENT, lesSandkassen);
        else if (har.length) add(`${har.length === 1 ? "Én integrasjon" : `${har.length} integrasjoner`} av typen ${r.type} finnes i sandkassen: ${har.map((x) => `«${x.name}»`).join(", ")}. Om stegene er koblet til den, måler etablert.mjs`, OK);
        else add(hva, MANGLER, `Lag integrasjonen i sandkassen i Neo-UI, med typen ${r.type}, og kjør «Verifiser». Koble så stegene til den i Neo-UI (${r.files.join(", ")}: ${r.stegtyper.join(", ")})`);
        continue;
      }
      const hva = r.kind === "integration" ? `Integrasjonen «${r.name}» (${r.app}) i sandkassen` : `Postboksen ${r.email} (${r.provider}) i sandkassen`;
      if (!envRefs) add(hva, UKJENT, lesSandkassen);
      else if (envRefs.has(fast(r.ref))) add(hva, OK);
      else if (egne.has(r.ref)) add(`${hva}: Neo gir stegene sandkassens egen, ${egne.get(r.ref).map(pekernavn).join(" og ")}`, OK);
      else if (avvist(r).length) add(`${hva}: finnes ikke med det navnet, og ${filene(avvist(r))} er avvist i planen, så det er ikke avgjort hvilken stegene får`, MANGLER, `Rett først det planen sier om ${filene(avvist(r))} (/forvaltning:plan), og kjør på nytt. Mangler integrasjonen, sier planen det`);
      else if (utenfor(r).length) add(`${hva}: Neo gir stegene ${utenfor(r).map(pekernavn).join(" og ")}, som en flyt ikke kan bruke i sandkassen`, MANGLER, r.kind === "mailbox" ? `Slå på «Kan sende» på postboksen i Neo-UI i sandkassen` : "Kjør på nytt. Står det likt, si det til forvalteren: planen og miljøet fra Neo er ikke enige");
      else if (liknende(r, environment).length && !Array.isArray(plan)) add(`${hva}: finnes ikke med det navnet, men sandkassen har ${liknende(r, environment).map((x) => pekernavn(x.ref)).join(", ")}. Planen fra Neo sier om den brukes i stedet, og er ikke lest${plan?.feil ? `: ${plan.feil}` : ""}`, UKJENT, "Se at trappa er grønn (check-setup.mjs), og kjør på nytt");
      else if (liknende(r, environment).length) add(`${hva}: finnes ikke med det navnet, og planen fra Neo gir ikke hvert steg sandkassens egen (${liknende(r, environment).map((x) => pekernavn(x.ref)).join(", ")})`, MANGLER, `Les hva planen sier om ${filene(r.files)} (/forvaltning:plan). Er det en av dem som skal brukes i sandkassen, velger kundens org-admin i promoteringen i Neo hvilken i produksjonen den svarer til. Ellers ${r.kind === "integration" ? `lag integrasjonen i sandkassen i Neo-UI, med typen ${r.app} og navnet «${r.name}» nøyaktig slik, og kjør «Verifiser»` : `koble postboksen ${r.email} til sandkassen i Neo-UI, delt og med «Kan sende»`}`);
      else add(hva, MANGLER, r.kind === "integration" ? `Lag integrasjonen i sandkassen i Neo-UI, med typen ${r.app} og navnet «${r.name}» nøyaktig slik (${r.files.join(", ")} peker på den), og kjør «Verifiser»` : `Koble postboksen ${r.email} til sandkassen i Neo-UI, delt og med «Kan sende» (${r.files.join(", ")} sender fra den)`);
    }
    // Det kunderepoet sier at det bruker (neo.iBruk) uten at en fil viser det: typen skal finnes i sandkassen. Svaret
    // fra Neo har bare integrasjonene og postboksene; innlogging og provisjonering måles ikke her.
    for (const x of sagt.filter((y) => ["integrasjoner", "postbokser"].includes(y.slag) && finn(manifester, y.slag, y.type)?.plugin === system && !refs.some((r) => r.slag === y.slag && r.type === y.type))) {
      const hva = `${x.slag === "postbokser" ? "En postboks" : "En integrasjon"} av typen ${x.type} i sandkassen (${I_BRUK}.${x.slag})`;
      if (!envRefs) add(hva, UKJENT, lesSandkassen);
      else if (finnes.some((y) => y.slag === x.slag && y.type === x.type)) add(hva, OK);
      else add(hva, MANGLER, `${x.slag === "postbokser" ? "Koble postboksen til sandkassen" : "Lag integrasjonen i sandkassen"} i Neo-UI, med typen ${x.type}, og kjør «Verifiser». Brukes den ikke, ta den ut av ${I_BRUK}.${x.slag}`);
    }
    // Sandkassen sier hva som finnes, ikke hva som er i bruk: en type som finnes der uten å være i bruk, er til
    // informasjon.
    for (const o of spec ? oppforinger(spec).filter((o) => !brukt.has(`${o.slag}:${o.type}`) && finnes.some((x) => x.slag === o.slag && x.type === o.type)) : []) add(`${o.type} (${o.slag}) finnes i sandkassen, men er ikke i bruk: ingen peker og ingen steg i oppsettet viser til den, og ${I_BRUK}.${o.slag} sier det ikke`, INFO);

    // Neste steg er først det som må avklares før noe annet (en klient uten persona for organisasjonen), så det første
    // som mangler eller mangler beviset, i rekkefølgen over; så det som ikke kunne leses, så det
    // som venter. Statusen er det verste: mangler, bevis, ukjent, venter.
    const forste = rader.find((r) => r.forst) ?? rader.find((r) => r.status === MANGLER || r.status === BEVIS) ?? rader.find((r) => r.status === UKJENT) ?? rader.find((r) => r.status === VENTER);
    const verst = [MANGLER, BEVIS, UKJENT, VENTER].find((st) => rader.some((r) => r.status === st)) ?? OK;
    const ferdig = ikkeIBruk ? "Ingenting å gjøre: ikke i bruk" : rolle !== "utsteder" ? "Alt over er på plass: kjør «Verifiser» på integrasjonen i Neo, og før beviset" : spec.utsteder.klienter ? "Alt over er på plass: «Hent status» på hver klientregistrering i Neo, og før beviset" : "Alt over er på plass: klienten prøves med «Verifiser» på integrasjonen som bruker den";
    const utstederNavn = somUtsteder ? spec.utsteder.navn : null;
    out.push({ system, navn: spec ? navnet(spec, rolle === "utsteder" ? "utsteder" : "system") : system, rolle, ...(rolle === "system og utsteder" && utstederNavn !== spec.system ? { utstederNavn } : {}), status: verst, neste: forste?.neste ?? ferdig, hvorfor, ikkeIBruk: !!ikkeIBruk, rader });
  }
  // Typer ingen plugin kjenner: i en peker i oppsettet, i neo.iBruk, eller i sandkassen. Pluginene på maskinen er eldre
  // enn Neo, eller typen har ingen plugin ennå.
  // En type som står flere steder (en peker og et steg), står én gang, med alle filene. Et steg med `org` på en
  // stegtype kopien av Neos typer ikke har, kan ikke avgjøres (`avgjores: false`): det er aldri grønt.
  const ukjente = [];
  for (const r of refs.filter((x) => !x.system)) {
    const u = r.kind === "steg-ukjent" ? { ref: r.ref, hva: refHva(r), avgjores: false } : { ref: r.ref, hva: `${r.type} (${r.slag})` };
    const lik = ukjente.find((x) => x.hva === u.hva);
    if (lik) lik.files = [...new Set([...lik.files, ...r.files])];
    else ukjente.push({ ...u, files: [...r.files] });
  }
  for (const u of ukjente) u.hvor = u.files.join(", ");
  const sett = new Set(ukjente.map((u) => u.hva));
  for (const x of [...sagt.map((y) => ({ ...y, hvor: `${I_BRUK}.${y.slag} i .claude/neo.config.json` })), ...finnes.map((y) => ({ ...y, hvor: "i sandkassen" }))]) {
    const hva = `${x.type} (${x.slag})`;
    if (finn(manifester, x.slag, x.type) || sett.has(hva)) continue;
    sett.add(hva);
    ukjente.push({ ref: x.ref ?? null, hva, hvor: x.hvor, files: [] });
  }
  return { miljo, org, systems: out, ukjente };
}

const MERKE = { [OK]: "✅", [MANGLER]: "❌", [BEVIS]: "⚠️", [VENTER]: "⏳", [UKJENT]: "◻️", [INFO]: "ℹ️", [FORBEHOLD]: "❔" };
// Et steg med `integrationId: org` på en stegtype kopien av Neos typer ikke har.
export const UAVGJORT = "kan ikke avgjøres hvilken integrasjon steget bruker: stegtypen står ikke i kopien av Neos typer i pluginen forvaltning";
export const UAVGJORT_NESTE = "Oppdater pluginen forvaltning (/forvaltning:oppdater), og kjør på nytt";

// Navnet på en part slik overskriften og trappa viser det: navnet i rollen, pluginen, og rollen når den er utsteder.
export const tittel = (s) => `${s.navn === s.system ? s.system : `${s.navn} (${s.system})`}${s.rolle === "utsteder" ? ": utsteder" : s.rolle === "system og utsteder" ? (s.utstederNavn ? `: system, og utstederen ${s.utstederNavn}` : ": system og utsteder") : ""}`;

export function render({ systems, ukjente, merknader = [], miljo, org }, { kilde } = {}) {
  const out = [`# Integrasjonene${miljo ? ` i ${miljo}` : ""}`, ""];
  if (miljo) out.push(`Integrasjonene er per miljø i Neo. Dette er ${miljo}: stegene, bevisene og verdiene slik de står for det miljøet.${org ? ` Et bevis føres med org: ${org}` : ""}`, "");
  if (kilde) out.push(kilde, "");
  if (!systems.length) out.push("Ingen integrasjoner ennå: oppsettet bruker ingen, og ingen plugin for et system eller en utsteder er på.", "");
  for (const s of systems) {
    out.push(`## ${MERKE[s.status]} ${tittel(s)}`, "");
    if (s.hvorfor?.length) out.push(`Hvorfor: ${s.hvorfor.join("; ")}.`, "");
    for (const r of s.rader) out.push(`- ${MERKE[r.status]} ${r.hva}${r.status === VENTER ? `: ${r.neste}` : ""}`);
    out.push("", `→ Neste: ${s.neste}`, "");
  }
  for (const u of ukjente)
    out.push(u.avgjores === false ? `◻️ ${u.hva[0].toUpperCase()}${u.hva.slice(1)}, ${u.hvor}: ${UAVGJORT}. ${UAVGJORT_NESTE}.` : `⚠️ ${u.hva}, ${u.hvor}: ingen plugin kjenner typen. Kjør /forvaltning:oppdater; kjenner ingen plugin den etter det, har typen ingen oppskrift ennå.`);
  for (const m of merknader) out.push(`⚠️ ${m.tekst}. ${m.handling.startsWith("/") ? "Kjør " : ""}${m.handling}`);
  return out.join("\n");
}

/**
 * Oversikten, lest: repoet, manifestene, hvelvet og sandkassen, og analysen av dem. `etablert.mjs` bruker den samme.
 * `environment` kan komme ferdig lest (probe.environment), så sandkassen leses én gang.
 */
export async function oversikt({ probe = {}, utenNeo = false } = {}) {
  let root, data, miljo;
  try {
    ({ root, data, miljo } = load());
  } catch (e) {
    throw new Usage(e.message);
  }
  const manifester = probe.manifester ?? manifestene();
  const refs = refsIn(root, oppsettDir(data), manifester);
  let environment = probe.environment ?? null;
  let kilde = "Sandkassen er ikke lest (--uten-neo).";
  if (!utenNeo) {
    try {
      if (!environment) environment = await (probe.api ?? neoApi(apiSettings(data))).get("/api/config/environment");
      if (environment.feil) throw new Error(environment.feil);
      kilde = `Neo er lest (${miljo}): ${environment.integrations?.length ?? 0} integrasjoner og ${environment.mailboxes?.length ?? 0} postbokser.`;
    } catch (e) {
      environment = { feil: e.message.split("\n")[0] };
      kilde = `Sandkassen kunne ikke leses: ${environment.feil}`;
    }
  }
  const dir = oppsettDir(data);
  const plan = probe.plan ?? (!utenNeo && trengerPlanen(refs, environment) ? await lesPlanen(probe.api ?? neoApi(apiSettings(data)), oppsettfilene(root, dir)) : null);
  let keyNames = null;
  if (data?.hvelv && !/</.test(String(data.hvelv))) {
    try {
      keyNames = (probe.keyNames ?? names)(data);
    } catch (e) {
      keyNames = { feil: e.message.split("\n")[0] };
    }
  }
  const systemDirs = existsSync(join(root, "integrasjoner")) ? readdirSync(join(root, "integrasjoner")).filter((n) => statSync(join(root, "integrasjoner", n)).isDirectory()).sort() : [];
  const fra = probe.manifester ? null : kilden();
  if (fra) {
    const antall = (k) => Object.values(fra.kilder).filter((x) => x === k).length;
    kilde += antall("mappa") ? ` Manifestene er lest fra mappa ${fra.sti}.` : ` Manifestene er lest fra pluginene som er installert (${antall("installert") + antall("egen")}), og fra markedsplassen for resten (${antall("markedsplassen")}).`;
  }
  const kundeOrg = String(readKunde(root).data?.kunde?.organisasjonsnummer ?? "").replace(/\s/g, "") || null;
  const alleSteg = readTasks(root);
  const r = { ...analyse({ data, refs, environment, keyNames, plugins: probe.plugins ?? enabled(root), systemDirs, tasks: alleSteg, manifester, miljo, kundeOrg, personaer: lesPersonaer(root), plan, dir }), merknader: fra?.merknader ?? [] };
  return { root, data, miljo, manifester, refs, environment, kilde, fra, tasks: alleSteg, r };
}

// Er oversikten grønn: ingenting mangler, venter eller er ukjent.
export const groenn = (r) => !(r.systems.some((s) => s.status !== OK) || r.ukjente.length || r.merknader.length);

export async function main(argv, { log = console.log, probe = {} } = {}) {
  const json = argv.includes("--json");
  const { refs, environment, kilde, fra, r } = await oversikt({ probe, utenNeo: argv.includes("--uten-neo") });
  if (json) log(JSON.stringify({ refs, environment, manifester: fra ? { kilder: fra.kilder } : null, ...r }, null, 2));
  else log(render(r, { kilde }));
  return groenn(r) ? 0 : 1;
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
