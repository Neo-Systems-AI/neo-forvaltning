#!/usr/bin/env node
// Er sandkassen etablert? Etablert er: alt repoet sier sandkassen skal ha, er på plass og virker teknisk. Målt, ikke
// antatt. Tilstanden er den samme for alle løsninger, og sier ingenting om at løsningen er riktig eller prøvd: det
// viser testrunden. Definisjonen står i «Etablert» i docs/oppsettet.md.
// Bare lesing. Skriptet svarer «Sandkassen er etablert», eller lister det som mangler, med ett neste steg.
//
// Skriptet har ingen liste per løsning. Det regner ut hva sandkassen trenger av det filene i <oppsettDir> peker på, og
// holder det mot sandkassen. Ulike løsninger gir derfor ulike lister, fra samme regel. Hver rad har en nøkkel
// (`<slag>:<navn>`), som et bevis kan dekke og et steg kan følge:
//
//   Integrasjonene   integrasjon:<plugin>   oversikten over integrasjonene (integrasjoner.mjs): hver part er grønn
//   Strømmene        strom:<navn>           hver strøm en flyt peker på (`ref:stream:<navn>`) og hver strøm i filene,
//                                           finnes og er på (`GET /api/streams`, scopet stream:read)
//   Filene                                  planen for alle filene samlet (`POST /api/config/plan-set`, som ikke
//                                           lagrer) sier «uendret» for hver fil som ble sendt, uten funn, og med de
//                                           samme tilgangsgruppene på sakstypen
//   Koblingene                              hvert steg med koblingen satt i organisasjonen (`integrationId: org`) er
//                                           koblet til en integrasjon: planen sier det per fil (`orgBindings`, med
//                                           `nodeId` og `binding`, som er null når steget står ukoblet)
//   Kartkildene      kartkilde:<nøkkel>     hver kartkilde et kartsteg eller et kartlag på en sakstype peker på, er
//                    kartkilder:<fil>       organisasjonens egen og slått på (`GET /api/geo-sources`, scopet
//                                           geo_source:read). En global kilde, eller en annens, er ikke nok
//   Evnene           evne:<TYPE>/<navn>/<id>  en integrasjon kan være klar for én bruk og ikke for en annen. Manifestet
//                                           til systemet sier hvilke steg som bruker en evne (`evner`), og Neo sier om
//                                           evnen er klar, med den siste målingen (`capabilities` i miljøet). Heter
//                                           integrasjonen noe annet i sandkassen, sier planen hvilken steget får
//                                           (`sandboxBindings`)
//   Flytene          flyt:<navn>            hver flyt i filene er slått på, kjører versjonen i fila, og får hendelsene
//                                           sine (`GET /api/workflows`, scopet workflow:read)
//   Veiviserne       veiviser:<sakstype>    hver veiviser i filene er publisert, uten endringer som ikke er publisert
//                                           (`GET /api/case-wizards`, scopet case_wizard:read)
//   Stegene                                 hvert steg på et krav (blir: steg) følger en rad over (`folger`), er gjort
//                                           i miljøet med bevis, eller gjelder ikke der
//
// Ingen rad er grønn uten at den er målt, eller ført med et bevis som gjelder. Ett slag kan ikke måles: kartkildene en
// flyt regner ut mens den kjører (`kartkilder:<fil>`). Den raden står som «kan ikke leses» til agenten har funnet
// nøklene, sett at kildene er klare, og ført beviset på steget det hører til, med nøkkelen raden viser i
// `bevis.dekker`. Nøkkelen bærer fingeravtrykket av fila: er fila endret, gjelder beviset ikke lenger. En rad står også
// som «kan ikke leses» når maskinklienten mangler et scope; raden sier hvilket.
//
// Et bevis gjelder bare organisasjonen det ble ført i (`bevis.org`: id-en, og kloningen sandkassen er laget av). Er
// sandkassen laget på nytt, er begge andre, og steget må verifiseres igjen. Et steg som er ført som ferdig med et bevis
// som sier at det ikke kan verifiseres (`hvordan: kan-ikke`), stopper ikke tilstanden, men har sitt eget merke og telles
// i oppsummeringen.
//
// Stegtypene som kaller med en integrasjon, og dem som slår opp i en kartkilde, er Neos, og står i kopien av Neos typer
// (lib/neo-typer.json, fra neo-typer.json i roten av neo-forvaltning).
//
//   node etablert.mjs [--json]
//
// Exit: 0 etablert · 1 noe mangler eller kan ikke leses · 2 feil bruk eller config.
import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NeoApiError } from "./lib/neo-api.mjs";
import { BEVIS, FORBEHOLD, groenn, INFO, lesPlanen, liknende, MANGLER, OK, orgen, oversikt, STEG, tittel, UAVGJORT, UAVGJORT_NESTE, UKJENT, Usage as IntegrasjonerUsage } from "./integrasjoner.mjs";
import { yamlFiles } from "./konfig.mjs";
import { erklart, I_BRUK, oppforinger } from "./manifester.mjs";
import { iMiljo, kravSteg, parseYaml, solutionStatus } from "./sjekk.mjs";
import { les as lesTilstanden, Usage as TilstandUsage } from "./tilstand.mjs";
import { avvik, pluginen, repoet } from "./versjoner.mjs";

export class Usage extends Error {}

// Kan ikke leses, og ingen bevis dekker det: verken rødt eller grønt.
export const ULEST = "ulest";

// Stegene i en flyt, slik Neo har dem: `integrasjon` er typen integrasjon et steg kaller med, og `kartkilde` feltet i
// inputs som bærer nøkkelen til kartkilden (`sourceKey`, en ren streng som er lik på tvers av miljøene).
export { STEG };

// Fingeravtrykket av en fil: de tolv første tegnene i sha256 av innholdet.
export const avtrykk = (text) => createHash("sha256").update(text).digest("hex").slice(0, 12);

const encode = (p) => p.replace(/%/g, "%25").replace(/\//g, "%2F");
const decode = (p) => p.replace(/%2F/gi, "/").replace(/%25/g, "%");
const liste = (x) => (Array.isArray(x) ? x : []);
const kart = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const dato = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d ?? "").slice(0, 10));
const filene = (files) => (files.length > 3 ? `${files.slice(0, 3).join(", ")} og ${files.length - 3} til` : files.join(", "));
const antall = (n, en, flere) => `${n} ${n === 1 ? en : flere}`;
// Verdien slik den føres i yaml: i anførselstegn, så et navn med komma eller kolon ikke deles.
const fores = (felt, nokler) => `${felt}: [${nokler.map((n) => JSON.stringify(n)).join(", ")}]`;

// Alle strengene i et dokument som er en peker til en strøm, slik Neo skriver den (`ref:stream:<navn>`).
const strommer = (x, out = []) => {
  if (typeof x === "string") {
    const m = /^ref:stream:(.+)$/.exec(x);
    if (m) out.push(decode(m[1]));
  } else if (x && typeof x === "object") for (const v of Object.values(x)) strommer(v, out);
  return out;
};

const nodene = (doc) => liste(doc?.spec?.definition?.nodes).filter((n) => kart(n?.data));

/**
 * Det filene i oppsettet trenger av sandkassen, utledet av filene, manifestene og Neos stegtyper. Ren.
 *
 * - `docs`: filene i oppsettet, lest: [{ path, doc, text }], med stien fra roten av repoet;
 * - `manifester`: manifestene til pluginene. `evner` på en type sier hvilke steg som bruker en evne, og `strom` at den
 *   bare trengs når flyten starter på en strøm;
 * - `steg`: Neos stegtyper ({ integrasjon, kartkilde }).
 */
export function behovene({ docs = [], manifester = {}, steg = STEG }) {
  const flyter = [];
  const veivisere = [];
  const strom = new Map();
  const sakstyper = new Map(docs.filter((d) => d.doc?.kind === "caseType").map((d) => [d.doc.spec?.slug, d.doc.spec?.name]));
  const kilder = new Map();
  const uttrykk = new Map();
  const evner = new Map();
  const typer = new Map();
  // Typen → oppføringen i manifestet, og stegtypen → evnene. En evne med `strom` trengs bare når flyten starter på en
  // strøm: uten den kommer ikke hendelsene steget leser.
  const oppforing = new Map();
  const evneFor = new Map();
  for (const m of Object.values(manifester)) {
    for (const o of oppforinger(m).filter((x) => x.slag === "integrasjoner")) {
      oppforing.set(o.type, { plugin: m.plugin, sier: Array.isArray(o.evner) });
      for (const e of liste(o.evner)) for (const s of liste(e.steg)) evneFor.set(s, [...(evneFor.get(s) ?? []), { type: o.type, plugin: m.plugin, evne: e }]);
    }
  }
  const legg = (map, key, file, mer = {}) => {
    if (!map.has(key)) map.set(key, { ...mer, files: [] });
    if (!map.get(key).files.includes(file)) map.get(key).files.push(file);
  };
  for (const { path, doc, text = "" } of docs) {
    if (doc?.kind === "workflow") {
      const navn = typeof doc.spec?.name === "string" ? doc.spec.name : null;
      const ubundet = [];
      const org = [];
      const paaStrom = nodene(doc).some((n) => n.data.type === "EventReceived" && strommer(n).length);
      for (const n of nodene(doc)) {
        const type = n.data.type;
        if (n.data.integrationId === "org") {
          ubundet.push(type);
          org.push({ id: n.id ?? null, stegtype: type, type: steg.integrasjon?.[type] ?? steg.valgfri?.[type] ?? null });
        }
        // Et HTTP-steg kan kalle uten en integrasjon (valgfri): bare et steg som har valgt en, bruker typen.
        const kaller = steg.integrasjon?.[type] ?? (n.data.integrationId ? steg.valgfri?.[type] : undefined);
        if (kaller) legg(typer, kaller, path);
        const felt = steg.kartkilde?.[type];
        const kilde = felt ? n.data.inputs?.[felt] : undefined;
        if (typeof kilde === "string" && kilde.trim()) {
          if (kilde.includes("{{")) legg(uttrykk, path, n.id, { avtrykk: avtrykk(text) });
          else legg(kilder, kilde.trim(), path);
        }
        for (const e of (evneFor.get(type) ?? []).filter((x) => !x.evne.strom || paaStrom)) {
          const ref = /^ref:integration:[^/]+\/(.+)$/.exec(String(n.data.integrationId ?? ""));
          const integrasjon = ref ? decode(ref[1]) : null;
          const nokkel = `evne:${e.type}/${integrasjon ?? "org"}/${e.evne.id}`;
          legg(evner, nokkel, path, { type: e.type, plugin: e.plugin, integrasjon, evne: e.evne, noder: [] });
          evner.get(nokkel).noder.push({ file: path, id: n.id ?? null, ...(ref ? { peker: ref[0] } : {}) });
        }
      }
      for (const s of strommer(doc)) legg(strom, s, path);
      flyter.push({ file: path, navn, ubundet: [...new Set(ubundet)].sort(), org });
    } else if (doc?.kind === "caseWizard") {
      veivisere.push({ file: path, sakstype: typeof doc.spec?.caseType === "string" ? doc.spec.caseType : null, sakstypenavn: sakstyper.get(doc.spec?.caseType) ?? null, navn: typeof doc.spec?.name === "string" ? doc.spec.name : null });
    } else if (doc?.kind === "stream" && typeof doc.spec?.name === "string") {
      legg(strom, doc.spec.name, path);
      Object.assign(strom.get(doc.spec.name), { fil: path, av: doc.spec.active === "INACTIVE" });
    } else if (doc?.kind === "caseType") for (const l of liste(doc.spec?.geoLayers)) if (typeof l?.sourceKey === "string" && l.sourceKey.trim()) legg(kilder, l.sourceKey.trim(), path);
  }
  const ut = (map, navn) => [...map].map(([k, v]) => ({ [navn]: k, ...v })).sort((a, b) => String(a[navn]).localeCompare(String(b[navn])));
  // Typene flytene kaller med, der manifestet ikke sier evnene: en plugin fra før feltet fantes, eller ingen plugin.
  // Et manifest uten feltet sier ikke «ingen evner», så det kan ikke avgjøres.
  const uavklart = ut(typer, "type").filter((t) => !oppforing.get(t.type)?.sier).map((t) => ({ ...t, plugin: oppforing.get(t.type)?.plugin ?? null }));
  return { flyter, veivisere, strommer: ut(strom, "navn"), kartkilder: ut(kilder, "nokkel"), kartuttrykk: [...uttrykk].map(([file, v]) => ({ file, noder: v.files, avtrykk: v.avtrykk })), evner: ut(evner, "nokkel"), uavklart };
}

/**
 * Bevisene som dekker noe som ikke kan måles: `bevis.dekker` på et steg som er ferdig i miljøet, på et krav (blir: steg)
 * eller hos kunden (hos-kunden.md). Et bevis som sier at steget ikke kan verifiseres, dekker ingenting, og heller ikke
 * et bevis fra en annen organisasjon enn `org`.
 * Gir { <nøkkel>: [{ avtrykk, dato, hvordan, hvor }] }: `avtrykk` er fingeravtrykket nøkkelen i beviset slutter med.
 */
export function dekningen({ steg = [], tasks = [], miljo = "sandkasse", org = null }) {
  const ut = new Map();
  const ta = (fields, hvor) => {
    const m = iMiljo(fields, miljo, org);
    if (m.status !== "ferdig" || !kart(m.bevis) || m.bevis.hvordan === "kan-ikke") return;
    for (const k of liste(m.bevis.dekker).map(String)) {
      const med = /^(.*)@([0-9a-f]{12})$/.exec(k);
      const nokkel = med ? med[1] : k;
      ut.set(nokkel, [...(ut.get(nokkel) ?? []), { avtrykk: med ? med[2] : null, dato: dato(m.bevis.dato), hvordan: m.bevis.hvordan, hvor }]);
    }
  };
  for (const s of steg) ta(s.fields, `${s.file}, kravet ${s.krav}`);
  for (const t of tasks) if (!t.error) ta(t.fields, `${t.file}, ${t.id}`);
  return ut;
}

// Radene et steg uten status kan følge, når teksten nevner det raden måler med slaget og navnet ordrett: «Strømmen
// «<navn>»», «Flyten «<navn>»», «Veiviseren «<navn>»». Ingen gjetting: uten slaget og hele navnet foreslås ingenting.
export function forslag(tekst, behov) {
  const ut = [];
  const nevner = (ord, navn) => typeof navn === "string" && navn && tekst.toLowerCase().includes(`${ord} «${navn.toLowerCase()}»`);
  for (const s of behov.strommer) if (nevner("strømmen", s.navn)) ut.push(`strom:${s.navn}`);
  for (const f of behov.flyter) if (nevner("flyten", f.navn)) ut.push(`flyt:${f.navn}`);
  for (const v of behov.veivisere) if (v.sakstype && nevner("veiviseren", v.navn)) ut.push(`veiviser:${v.sakstype}`);
  return [...new Set(ut)];
}

// Rekkefølgen fra verst til best, når flere statuser skal bli én.
const VERST = [MANGLER, BEVIS, ULEST, FORBEHOLD, INFO, OK];
const verst = (statuser) => VERST.find((s) => statuser.includes(s)) ?? OK;

/**
 * Er sandkassen etablert? Ren: alt den trenger, kommer inn.
 *
 * - `behov`: behovene(); `dekning`: dekningen();
 * - `integrasjoner`: analysen fra integrasjoner.mjs ({ systems, ukjente, merknader });
 * - `eksport`: svaret fra `GET /api/config/export` ({ files, notExported }), eller `{ feil }`;
 * - `plan`: filene i svaret fra `POST /api/config/plan-set`, eller `{ feil }`; `sendt`: antallet filer som ble sendt;
 * - `stier`: stiene til filene i oppsettet, under mappa. Filene sandkassen har utenom dem, er til informasjon;
 * - `erklart`: antallet typer kunderepoet sier at det bruker uten at en fil viser det (neo.iBruk);
 * - `flyter`, `strommer`, `kartkilder`, `veivisere`: svarene fra `GET /api/workflows`, `/api/streams`,
 *   `/api/geo-sources` og `/api/case-wizards` (lister), eller `{ feil, scope }`, der `scope` er sant når klienten
 *   mangler det;
 * - `environment`: svaret fra `GET /api/config/environment`, eller `{ feil }`. Det sier hvilken organisasjon svarene
 *   gjelder, og hva hver integrasjon er klar for;
 * - `steg`: stegene på kravene (kravSteg), uten løsningene som er avviklet;
 * - `bak`: { hva, repo, plugin } når repoet er på en eldre mal eller sjekk enn pluginen er laget for. Da godtar ikke
 *   sjekken i repoet formen bevisene føres i, så det første er å oppdatere repoet, og ingen rad ber om formen.
 */
export function etablert({ behov, dekning = new Map(), integrasjoner = null, eksport = null, plan = null, flyter = null, strommer: iStrommer = null, kartkilder: iKart = null, veivisere: iVeivisere = null, environment = null, steg = [], bak = null, miljo = "sandkasse", dir = "oppsett", sendt = null, erklart: sagt = 0, stier = null }) {
  const deler = [];
  const del = (navn) => {
    const rader = [];
    deler.push({ navn, rader });
    // `forer` er nøkkelen et bevis for raden føres med, nøyaktig slik: med fingeravtrykket når raden gjelder en fil.
    return (hva, status, neste, nokkel, forer) => rader.push({ hva, status, ...(neste ? { neste } : {}), ...(nokkel ? { nokkel } : {}), ...(forer ? { forer } : {}) });
  };
  const OPPDATER = "Oppdater repoet først (/forvaltning:oppdater)";
  // Organisasjonen svarene gjelder. Et bevis fra en annen gjelder ikke: sandkassen er laget på nytt siden.
  const org = orgen(environment);
  const orgFelt = org ? `, org: ${org}` : "";
  // Hvor og hvordan et bevis føres. Er repoet bak pluginen, godtar ikke sjekken i repoet formen ennå.
  const bevisFores = (nokkel) => (bak ? `${OPPDATER}: beviset føres i en form repoet får med oppdateringen.` : `Før beviset på steget det hører til (på kravet, eller i hos-kunden.md), under miljo.${miljo}, med ${fores("dekker", [nokkel])}${orgFelt}`);
  // En rad som ikke kan måles: grønn når et bevis dekker nøkkelen, ellers «kan ikke leses». `fil` er fingeravtrykket av
  // fila raden er utledet av: beviset gjelder bare fila slik den var da det ble ført.
  const ulest = (add, hva, nokkel, hvorfor, gjor, fil) => {
    const alle = dekning.get(nokkel) ?? [];
    const full = `${nokkel}@${fil}`;
    const b = alle.find((x) => x.avtrykk === fil);
    if (b) add(`${hva}: ført med bevis ${b.dato} (${b.hvordan}), for fila slik den er nå, ikke målt av skriptet. ${b.hvor}`, OK, null, nokkel);
    else if (alle.length) {
      const g = alle[alle.length - 1];
      const grunn = g.avtrykk ? `beviset gjelder en annen versjon av fila (fingeravtrykket ${g.avtrykk}; fila har nå ${fil})` : "beviset har ikke fingeravtrykket av fila";
      add(`${hva}: ${grunn}, så det gjelder ikke. ${g.hvor}`, ULEST, `${gjor} ${bevisFores(full)}`, nokkel, bak ? null : full);
    } else add(`${hva}: kan ikke måles. ${hvorfor}`, ULEST, `${gjor} ${bevisFores(full)}`, nokkel, bak ? null : full);
  };
  // Et svar fra Neo som ikke er lest: raden sier hvorfor, og hvilket scope klienten mangler.
  const ikkeLest = (svar) => (svar?.feil ? ` (${svar.feil})` : "");
  const gjorLest = (svar, scope, raden) => (svar?.funksjon ? "Organisasjonen mangler funksjonen Neo nevner: si det til forvalteren" : svar?.scope ? `Maskinklienten mangler scopet ${scope} («Se» på raden «${raden}» under API-klienter i Neo). Gjør det trappa sier i trinn 4 (check-setup.mjs), og kjør på nytt` : "Se at trappa er grønn (check-setup.mjs), og kjør på nytt");

  // Repoet mot pluginen: er repoet bak, er oppdateringen det første.
  if (bak) {
    const hva = bak.hva === "mal" ? "malen" : "sjekken";
    del("Repoet")(`Repoet er på ${hva} ${bak.repo}, og pluginen er laget for ${bak.plugin}. Sjekken i repoet godtar ikke formen bevisene og stegene føres i`, MANGLER, "Oppdater repoet (/forvaltning:oppdater), og kjør på nytt");
  }

  // Integrasjonene: hver part i oversikten. En part som ikke er i bruk, er grønn uten å være målt.
  const ikkeIBruk = new Set();
  let add = del("Integrasjonene");
  const lest = environment && !environment.feil;
  if (!org) add(lest ? "Neo svarte uten organisasjonen svarene gjelder, så bevisene kan ikke holdes mot den" : `Organisasjonen i ${miljo} er ikke lest${ikkeLest(environment)}, så bevisene kan ikke holdes mot den`, ULEST, lest ? "Si det til forvalteren: svaret fra GET /api/config/environment har en annen form enn skriptet kjenner" : "Se at trappa er grønn (check-setup.mjs), og kjør på nytt");
  if (!integrasjoner) add("Oversikten over integrasjonene er ikke lest", ULEST, "Kjør integrasjoner.mjs, og rett det den sier");
  else {
    for (const s of integrasjoner.systems) {
      if (s.ikkeIBruk) ikkeIBruk.add(`integrasjon:${s.system}`);
      const n = s.rader.filter((r) => ![OK, INFO, FORBEHOLD].includes(r.status)).length;
      const forbehold = s.rader.filter((r) => r.status === FORBEHOLD).length;
      if (s.status === OK && forbehold) add(`${tittel(s)}: ${forbehold} steg er ført som ferdig uten at ${forbehold === 1 ? "det" : "de"} kan verifiseres`, FORBEHOLD, null, `integrasjon:${s.system}`);
      else if (s.status === OK) {
        add(`${tittel(s)}${s.hvorfor?.length ? "" : " (ikke i bruk)"}`, OK, null, `integrasjon:${s.system}`);
      }
      else add(`${tittel(s)}: ${n === 1 ? "1 rad er ikke grønn" : `${n} rader er ikke grønne`} i oversikten`, s.status === UKJENT ? ULEST : s.status === BEVIS ? BEVIS : MANGLER, s.neste, `integrasjon:${s.system}`);
    }
    for (const u of (integrasjoner.ukjente ?? []).filter((x) => x.avgjores === false)) add(`${u.hva[0].toUpperCase()}${u.hva.slice(1)} (${u.hvor}): ${UAVGJORT}`, ULEST, UAVGJORT_NESTE);
    for (const u of (integrasjoner.ukjente ?? []).filter((x) => x.avgjores !== false)) add(`${u.hva}, ${u.hvor}: ingen plugin kjenner typen`, MANGLER, "Kjør /forvaltning:oppdater. Kjenner ingen plugin typen etter det, har den ingen oppskrift ennå: si det til forvalteren");
    for (const m of integrasjoner.merknader ?? []) add(m.tekst, MANGLER, m.handling);
    if (!integrasjoner.systems.length && !(integrasjoner.ukjente ?? []).length) add(`Ingen fil i ${dir}/ bruker en integrasjon eller en postboks`, OK);
  }

  // Strømmene: dem flytene peker på, og dem filene har. En strøm fila sier er av, skal være av.
  add = del("Strømmene");
  for (const s of behov.strommer) {
    const hva = `Strømmen «${s.navn}» (${s.fil && s.files.length === 1 ? s.fil : `${filene(s.files.filter((f) => f !== s.fil))} peker på den`})`;
    const nokkel = `strom:${s.navn}`;
    const w = Array.isArray(iStrommer) ? iStrommer.find((x) => x?.name === s.navn) : null;
    if (!Array.isArray(iStrommer)) add(`${hva}: strømmene i ${miljo} er ikke lest${ikkeLest(iStrommer)}`, ULEST, gjorLest(iStrommer, "stream:read", "Dataflyt"), nokkel);
    else if (!w) add(`${hva}: finnes ikke i ${miljo}`, MANGLER, s.fil ? "Gjennomfør planen (/forvaltning:gjennomfor)" : `Lag strømmen i Neo-UI i ${miljo}, under integrasjonen den hører til, med navnet «${s.navn}» nøyaktig slik, og ta den inn i ${dir}/ (konfig.mjs ta-inn). Planen avviser flyten til strømmen finnes`, nokkel);
    else if (typeof w.active !== "boolean") add(`${hva}: Neo svarte uten active`, ULEST, "Si det til forvalteren: svaret fra GET /api/streams har en annen form enn skriptet kjenner", nokkel);
    else if (w.active) add(`${hva} er på`, OK, null, nokkel);
    else if (s.av) add(`${hva} er av, slik fila sier`, OK, null, nokkel);
    else add(`${hva} er slått av`, MANGLER, `Slå på strømmen i Neo-UI i ${miljo}`, nokkel);
  }
  if (!behov.strommer.length) add(`Ingen flyt peker på en strøm, og ingen fil i ${dir}/ er en strøm`, OK);

  // Filene: planen sier om sandkassen har hver fil, med innholdet repoet har.
  add = del("Filene");
  if (!plan || plan.feil) add(`Planen for filene i ${dir}/ er ikke lest${plan?.feil ? `: ${plan.feil}` : ""}`, ULEST, "Se at trappa er grønn (check-setup.mjs), og kjør på nytt");
  else if (!plan.length && !sendt) {
    // Uten filer måles sandkassen på det kunderepoet sier at det bruker. Sier det ingenting, er det ingenting å måle.
    if (sagt) add(`Ingen filer i ${dir}/: ${miljo} måles på det ${I_BRUK} i .claude/neo.config.json sier`, INFO);
    else add(`Ingen filer i ${dir}/, og ${I_BRUK} sier ingenting: repoet sier ikke ennå hva som skal stå i ${miljo === "sandkasse" ? "sandkassen" : miljo}`, MANGLER, "Bygg konfigen til løsningen, slik løypa i README-en til solution sier");
  } else {
    // Grønt bare når planen har hver fil som ble sendt, og sier «unchanged» uttrykkelig for hver. Alt annet er rødt.
    const med = (a) => plan.filter((p) => p?.action === a);
    const avvist = med("rejected");
    const nye = med("create");
    const endret = med("update");
    const uendret = med("unchanged");
    const andre = plan.filter((p) => !["rejected", "create", "update", "unchanged"].includes(p?.action));
    const stier = (ps) => filene(ps.map((p) => `${dir}/${p.path}`));
    const alle = plan.length === sendt;
    if (!alle) add(`Planen svarte for ${antall(plan.length, "fil", "filer")}, og ${sendt ?? "et ukjent antall"} ble sendt fra ${dir}/`, MANGLER, "Kjør på nytt. Står det likt, si det til forvalteren: planen fra Neo svarer ikke for hver fil");
    else if (uendret.length === plan.length) add(plan.length === 1 ? `Fila i ${dir}/ er i ${miljo}, uendret i planen` : `Alle ${plan.length} filene i ${dir}/ er i ${miljo}, uendret i planen`, OK);
    for (const p of avvist) add(`${dir}/${p.path} er avvist i planen: ${liste(p.reasons).join("; ")}`, MANGLER, `Rett det planen sier om ${dir}/${p.path}, og lag planen på nytt (/forvaltning:plan)`);
    if (nye.length) add(`${antall(nye.length, "fil", "filer")} er ikke i ${miljo} (${stier(nye)})`, MANGLER, "Lag planen (/forvaltning:plan), og gjennomfør den (/forvaltning:gjennomfor)");
    if (endret.length) add(`${antall(endret.length, "fil", "filer")} er ulik i repoet og i ${miljo} (${stier(endret)})`, MANGLER, `Lag planen (/forvaltning:plan) og les forskjellen. Er endringen gjort i Neo, ta den inn i ${dir}/ med et snapshot; ellers gjennomfør planen (/forvaltning:gjennomfor)`);
    // Det planen sier om objektet utover innholdet. Funnene i en flyt står under Flytene.
    for (const p of plan.filter((x) => ["create", "update", "unchanged"].includes(x?.action))) {
      const g = p.accessGroups;
      const navn = (l) => liste(l).map((x) => `«${x}»`).join(", ") || "ingen";
      if (g?.outcome === "differs") add(`Tilgangsgruppene på sakstypen i ${dir}/${p.path} er andre i ${miljo} (${navn(g.current)}) enn i fila (${navn(g.wanted)}), og en gjennomføring endrer dem ikke`, MANGLER, `Finn ut hvilke som gjelder. Er det dem i fila, sett dem på sakstypen i Neo-UI i ${miljo}; er det dem i Neo, ta fila inn på nytt (konfig.mjs ta-inn)`);
      const funn = p.kind === "workflow" ? [] : liste(p.funn);
      if (funn.length) add(`${dir}/${p.path} har ${antall(funn.length, "funn", "funn")}: ${funn.map((f) => f?.melding ?? f?.regel).join("; ")}`, MANGLER, `Rett det planen sier om ${dir}/${p.path}, og lag planen på nytt (/forvaltning:plan). En mal eller regel med funn blir stående som utkast`);
    }
    for (const p of andre) add(`${dir}/${p?.path ?? "en fil uten sti"}: planen svarte «${p?.action ?? "uten action"}», som skriptet ikke kjenner`, MANGLER, UAVGJORT_NESTE);
  }

  // Koblingene: et steg med koblingen satt i organisasjonen (integrationId: org) er koblet til en integrasjon der.
  // Planen sier det per fil: orgBindings, med nodeId og binding (null når steget står ukoblet). At en integrasjon av
  // typen finnes, sier ikke at steget er koblet til den.
  add = del("Koblingene");
  const planFor = new Map(plan && !plan.feil ? plan.map((p) => [`${dir}/${p?.path}`, p]) : []);
  for (const f of behov.flyter.filter((x) => x.org.length)) {
    const flyten = `flyten «${f.navn ?? f.file}» (${f.file})`;
    const p = planFor.get(f.file);
    for (const n of f.org) {
      const hva = `Steget ${n.id ?? "uten id"} (${n.stegtype}) i ${flyten}`;
      const b = Array.isArray(p?.orgBindings) ? p.orgBindings.find((x) => x?.nodeId === n.id) : null;
      if (!plan || plan.feil) add(`${hva}: planen er ikke lest, så koblingen er ikke lest`, ULEST, "Se at trappa er grønn (check-setup.mjs), og kjør på nytt");
      else if (!b) add(`${hva}: planen sier ikke koblingen${p?.action === "rejected" ? ", fordi fila er avvist" : ""}`, ULEST, p?.action === "rejected" ? `Rett det planen sier om ${f.file}, og kjør på nytt` : "Kjør på nytt. Står det likt, si det til forvalteren: planen fra Neo har ikke orgBindings for steget");
      else if (typeof b.binding === "string" && b.binding) add(`${hva} er koblet til ${b.binding.replace(/^ref:integration:/, "").split("/").map(decode).join(" «")}»`, OK);
      else add(`${hva} er ikke koblet til en integrasjon i organisasjonen`, MANGLER, `Koble steget til ${n.type ? `en integrasjon av typen ${n.type}` : "integrasjonen"} i flyten i Neo-UI i ${miljo}. Mangler integrasjonen, sier oversikten over integrasjonene hva den trenger`);
    }
  }
  if (!behov.flyter.some((x) => x.org.length)) add("Ingen flyt har et steg med koblingen satt i organisasjonen", OK);

  // Kartkildene: organisasjonens egen kilde med nøkkelen, slått på.
  add = del("Kartkildene");
  for (const k of behov.kartkilder) {
    const hva = `Kartkilden «${k.nokkel}» (${filene(k.files)} peker på den)`;
    const nokkel = `kartkilde:${k.nokkel}`;
    const med = Array.isArray(iKart) ? iKart.filter((x) => x?.sourceKey === k.nokkel) : [];
    const egen = med.find((x) => x.own === true);
    if (!Array.isArray(iKart)) add(`${hva}: kartkildene i ${miljo} er ikke lest${ikkeLest(iKart)}`, ULEST, gjorLest(iKart, "geo_source:read", "Kartkilder"), nokkel);
    else if (egen?._isEnabled === true) add(`${hva} er organisasjonens egen, og er på`, OK, null, nokkel);
    else if (egen) add(`${hva} er slått av`, MANGLER, `Slå på kilden under «Kartlag» i Neo-UI i ${miljo}`, nokkel);
    else if (med.length) add(`${hva} finnes, men er ikke organisasjonens egen, og en flyt slår ikke opp i den`, MANGLER, `Åpne «Kartlag» i Neo-UI i ${miljo}, velg «Kopier til min organisasjon» på kilden, og se at kopien fikk nøkkelen «${k.nokkel}» og er slått på`, nokkel);
    else add(`${hva} finnes ikke i ${miljo}`, MANGLER, `Legg inn kilden under «Kartlag» i Neo-UI i ${miljo}, med nøkkelen «${k.nokkel}» nøyaktig slik, og slå den på`, nokkel);
  }
  for (const u of behov.kartuttrykk) ulest(add, `Kartkildene i ${u.file}: ${antall(u.noder.length, "kartsteg", "kartsteg")} har kilden som et uttrykk (${filene(u.noder)}), så nøklene står ikke i fila`, `kartkilder:${u.file}`, "Bare kjøringen kjenner nøklene", `Finn nøklene uttrykket gir (tabellen eller steget det leser fra), og se at organisasjonen har sin egen kilde med hver av dem, slått på («Kartlag» i Neo-UI i ${miljo}).`, u.avtrykk);
  if (!behov.kartkilder.length && !behov.kartuttrykk.length) add(`Ingen fil i ${dir}/ peker på en kartkilde`, OK);

  // Evnene: stegene i flytene som bruker en evne integrasjonen må være klar for. Neo har målt den, og sier hva som
  // mangler. For et steg med koblingen i organisasjonen sier planen hvilken integrasjon det er, og det samme når
  // sandkassen har sin egen integrasjon i stedet for den fila navngir.
  add = del("Evnene");
  for (const u of behov.uavklart) {
    const hvem = u.plugin ? `pluginen ${u.plugin} sier ikke evnene sine` : "ingen plugin kjenner typen";
    add(`Evnene til ${u.type} (${filene(u.files)} kaller med den) kan ikke avgjøres: ${hvem}`, ULEST, u.plugin ? `Oppdater pluginen ${u.plugin} (/forvaltning:oppdater), og kjør på nytt` : "Kjør /forvaltning:oppdater. Kjenner ingen plugin typen etter det, har den ingen oppskrift ennå: si det til forvalteren");
  }
  for (const e of behov.evner) {
    const bruker = `evnen «${e.evne.navn}» (${filene(e.files)} bruker den)`;
    const peker = `ref:integration:${encode(e.type)}/${encode(e.integrasjon ?? "")}`;
    // Har sandkassen sin egen integrasjon i stedet for den fila navngir, er det den steget kaller, og den som måles.
    const koblet = e.integrasjon
      ? [...new Set(e.noder.map((n) => liste(planFor.get(n.file)?.sandboxBindings).find((x) => x?.nodeId === n.id && x.wanted === n.peker)?.binding ?? peker))]
      : [...new Set(e.noder.map((n) => liste(planFor.get(n.file)?.orgBindings).find((x) => x?.nodeId === n.id)?.binding ?? null))];
    if (!environment || environment.feil) add(`${e.type}${e.integrasjon ? ` «${e.integrasjon}»` : ""}, ${bruker}: integrasjonene i ${miljo} er ikke lest${ikkeLest(environment)}`, ULEST, "Se at trappa er grønn (check-setup.mjs), og kjør på nytt", e.nokkel);
    else if (e.integrasjon && plan?.feil && !liste(environment.integrations).some((x) => x?.ref === peker) && liknende({ kind: "integration", type: e.type }, environment).length) add(`${e.type} «${e.integrasjon}», ${bruker}: sandkassen har ikke integrasjonen med det navnet, og planen, som sier hvilken stegene bruker, er ikke lest`, ULEST, "Se at trappa er grønn (check-setup.mjs), og kjør på nytt", e.nokkel);
    else if (e.integrasjon && koblet.includes(peker) && !liste(environment.integrations).some((x) => x?.ref === peker) && e.noder.some((n) => planFor.get(n.file)?.action === "rejected") && liknende({ kind: "integration", type: e.type }, environment).length) add(`${e.type} «${e.integrasjon}», ${bruker}: en fil er avvist i planen, så det er ikke avgjort hvilken integrasjon steget får`, ULEST, "Rett det planen sier om fila først, slik raden under Filene sier, og kjør på nytt", e.nokkel);
    else if (koblet.includes(null)) add(`${e.type} (koblingen er satt i organisasjonen), ${bruker}: et steg er ikke koblet, så evnen kan ikke leses`, ULEST, "Koble steget først, slik raden under Koblingene sier, og kjør på nytt", e.nokkel);
    else {
      const svar = koblet.map((ref) => evnen(environment, ref, e.evne));
      const v = svar.find((x) => x.status === MANGLER) ?? svar.find((x) => x.status === ULEST) ?? svar[0];
      add(`${v.navn}, ${bruker} ${v.tekst}`, v.status, v.neste ? v.neste.replaceAll("<miljø>", miljo) : null, e.nokkel);
    }
  }
  if (!behov.evner.length && !behov.uavklart.length) add("Ingen flyt bruker en evne som må sjekkes for seg", OK);

  // Flytene: slått på, med versjonen i fila, og med hendelsene sine.
  add = del("Flytene");
  if (!flyter || flyter.feil) {
    if (behov.flyter.length) add(`Flytene i ${miljo} er ikke lest${ikkeLest(flyter)}`, ULEST, gjorLest(flyter, "workflow:read", "Saksoppsett og flyter"));
  } else
    for (const f of behov.flyter) {
      const hva = `Flyten «${f.navn ?? f.file}» (${f.file})`;
      const nokkel = f.navn ? `flyt:${f.navn}` : null;
      const treff = flyter.filter((w) => w.name === f.navn);
      const ubundet = f.ubundet.length ? `. ${antall(f.ubundet.length, "stegtype har", "stegtyper har")} koblingen til integrasjonen satt i organisasjonen (integrationId: org), og må kobles der før flyten kan slås på: ${f.ubundet.join(", ")}` : "";
      if (!f.navn) add(`${hva} har ikke navn (spec.name)`, MANGLER, "Rett fila: en flyt har navnet i spec.name");
      else if (!treff.length) add(`${hva} finnes ikke i ${miljo}`, MANGLER, "Gjennomfør planen (/forvaltning:gjennomfor), og slå flyten på", nokkel);
      else if (treff.length > 1) add(`${hva}: ${treff.length} flyter i ${miljo} har dette navnet`, MANGLER, "Gi flytene hvert sitt navn i Neo, eller slett den som er til overs", nokkel);
      else {
        const w = treff[0];
        if (typeof w.status !== "string" || typeof w.published !== "boolean") add(`${hva}: Neo svarte uten status og published`, ULEST, "Si det til forvalteren: svaret fra GET /api/workflows har en annen form enn skriptet kjenner", nokkel);
        else if (w.status !== "ACTIVE") add(`${hva} er ${w.published ? "slått av" : "et utkast, aldri slått på"}${w.antallFunn ? `, med ${antall(w.antallFunn, "funn", "funn")} i editoren` : ""}${ubundet}`, MANGLER, `${f.ubundet.length ? "Sett opp integrasjonen stegene trenger, koble stegene til den i Neo-UI, og slå" : "Slå"} flyten på med bryteren i lista over flyter i ${miljo}`, nokkel);
        else if (w.notReceiving) add(`${hva} er på, men får ingen hendelser: ${ikkeMottar(w.notReceiving)}`, MANGLER, `Slå på det flyten lytter på i Neo-UI i ${miljo}: ${ikkeMottar(w.notReceiving)}`, nokkel);
        else if (w.hasDraft) add(`${hva} er på, men har endringer i Neo som ikke er publisert`, MANGLER, `Publiser endringene i Neo-UI, eller forkast dem. Ta et snapshot etterpå, og ta det som er endret, inn i ${dir}/`, nokkel);
        // Neo trekker fra det et prøvesvar dekker, og planen gjør ikke det. Tallet fra Neo avgjør når det finnes.
        else if (w.antallFunn ?? liste(planFor.get(f.file)?.funn).length) add(`${hva} er på, men har funn: ${liste(planFor.get(f.file)?.funn).map((x) => x?.melding ?? x?.regel).join("; ") || antall(w.antallFunn, "funn", "funn")}`, MANGLER, `Rett funnene i ${f.file}, og gjennomfør planen på nytt. Editoren i Neo viser hvert funn på steget`, nokkel);
        else add(`${hva} er på`, OK, null, nokkel);
      }
    }
  if (!behov.flyter.length) add(`Ingen flyt i ${dir}/`, OK);

  // Veiviserne: publisert, med versjonen i fila. Saken leser den publiserte, og gjennomføringen skriver utkastet. Neo
  // har én veiviser per sakstype, og svaret har navnet på sakstypen.
  add = del("Veiviserne");
  for (const v of behov.veivisere) {
    const hva = `Veiviseren for sakstypen ${v.sakstype} (${v.file})`;
    const nokkel = `veiviser:${v.sakstype}`;
    const w = Array.isArray(iVeivisere) ? iVeivisere.find((x) => x?.caseType?.name === v.sakstypenavn) : null;
    const publiser = `Publiser veiviseren i Neo-UI i ${miljo}`;
    if (!v.sakstype) add(`Veiviseren i ${v.file} sier ikke sakstypen (spec.caseType)`, MANGLER, "Rett fila: en veiviser hører til en sakstype");
    else if (!Array.isArray(iVeivisere)) add(`${hva}: veiviserne i ${miljo} er ikke lest${ikkeLest(iVeivisere)}`, ULEST, gjorLest(iVeivisere, "case_wizard:read", "Veivisere"), nokkel);
    else if (!v.sakstypenavn) add(`${hva}: verken ${dir}/ eller ${miljo} har en sakstype med nøkkelen ${v.sakstype}`, MANGLER, `Rett spec.caseType i ${v.file}, eller ta sakstypen inn i ${dir}/`, nokkel);
    else if (!w) add(`${hva} finnes ikke i ${miljo}`, MANGLER, "Gjennomfør planen (/forvaltning:gjennomfor), og publiser veiviseren", nokkel);
    else if (typeof w.isPublished !== "boolean" || typeof w.hasUnpublishedChanges !== "boolean") add(`${hva}: Neo svarte uten isPublished og hasUnpublishedChanges`, ULEST, "Si det til forvalteren: svaret fra GET /api/case-wizards har en annen form enn skriptet kjenner", nokkel);
    else if (!w.isPublished) add(`${hva} er ikke publisert`, MANGLER, publiser, nokkel);
    else if (w.hasUnpublishedChanges) add(`${hva} er publisert, men har endringer som ikke er publisert`, MANGLER, publiser, nokkel);
    else add(`${hva} er publisert`, OK, null, nokkel);
  }
  if (!behov.veivisere.length) add(`Ingen veiviser i ${dir}/`, OK);

  // Stegene på kravene: det som gjøres i Neo utenfor filene. Et steg som er det samme som en rad over, følger raden.
  const malt = new Map(deler.flatMap((d) => d.rader).filter((r) => r.nokkel).map((r) => [r.nokkel, r]));
  add = del("Stegene på kravene");
  // Statusen til ett steg der det står: statusen, resten av raden, og neste steg.
  const ett = (s) => {
    const m = iMiljo(s.fields, miljo, org);
    if (m.status === "gjelder-ikke") return { status: INFO, tekst: `gjelder ikke i ${miljo}: ${m.hvorfor ?? "uten grunn"}` };
    const folger = liste(s.fields.folger).map(String);
    if (folger.length) {
      const ukjent = folger.filter((k) => !malt.has(k));
      const ubrukt = folger.filter((k) => ikkeIBruk.has(k));
      if (ubrukt.length) return { status: MANGLER, tekst: `følger ${ubrukt.join(", ")}, som ikke er i bruk, så raden måler ingenting`, neste: `Trengs steget, er det en fil i ${dir}/ som mangler. Ellers: sett status: gjelder-ikke med hvorfor under miljo.${miljo} på steget i ${s.file}` };
      if (ukjent.length) return { status: MANGLER, tekst: `følger ${ukjent.join(", ")}, som ikke er en rad her`, neste: `Rett folger på steget i ${s.file}: nøkkelen er den raden har. Radene: ${[...malt.keys()].join(", ") || "ingen"}` };
      const st = verst(folger.map((k) => malt.get(k).status));
      if (st === OK) return { status: OK, tekst: `følger ${folger.join(", ")}` };
      const forste = folger.find((k) => malt.get(k).status === st);
      return { status: st, tekst: `følger ${forste}, som ${st === ULEST ? "ikke kan leses" : st === BEVIS ? "mangler bevis" : st === FORBEHOLD ? "er ført uten at det kan verifiseres" : st === INFO ? "er til informasjon" : "mangler"}`, neste: malt.get(forste).neste };
    }
    if (m.status === "ferdig" && kart(m.bevis) && m.bevis.hvordan === "kan-ikke") return { status: FORBEHOLD, tekst: `er ført som ferdig i ${miljo}, men kan ikke verifiseres: ${m.bevis.hva ?? "beviset sier ikke hvorfor"}` };
    if (m.status === "ferdig" && m.bevis) return { status: OK, tekst: "" };
    if (m.status === "ferdig" && m.utgatt && !org) return { status: ULEST, tekst: `er ferdig i ${miljo}, men ${m.utgatt}`, neste: "Se raden om organisasjonen under Integrasjonene" };
    if (m.status === "ferdig") return { status: BEVIS, tekst: m.utgatt ? `er ferdig i ${miljo}, men beviset gjelder ikke: ${m.utgatt}` : `er ferdig i ${miljo} uten bevis`, neste: bak ? `${OPPDATER} før beviset føres på steget` : `Verifiser steget i Neo: les at det er gjort, og før beviset under miljo.${miljo} på steget: { dato, hvordan, hva${orgFelt} }` };
    const nokler = bak ? [] : forslag(String(s.steg), behov).filter((k) => malt.has(k));
    const folg = nokler.length ? ` Teksten nevner ${nokler.join(" og ")}, som skriptet måler: er steget det samme som raden, før ${fores("folger", nokler)} på steget i stedet.` : "";
    return { status: MANGLER, tekst: `er ikke ført som gjort i ${miljo}`, neste: bak ? `${OPPDATER} før status og bevis føres på steget` : `Gjør steget i ${miljo} og verifiser det, eller se at det alt er gjort. Før status og bevis under miljo.${miljo} på steget (status: ferdig, bevis: { dato, hvordan, hva${orgFelt} }), eller status: gjelder-ikke med hvorfor.${folg}` };
  };
  // Det samme steget kan stå på flere krav. I én løsning er det ett steg, og et steg i felles/krav er det samme som
  // steget med samme tekst i en løsning. To løsninger slås aldri sammen: et bevis teller bare i gruppa det står i.
  const felles = steg.filter((s) => s.felles);
  const grupper = new Map();
  for (const s of steg.filter((x) => !x.felles)) {
    const k = JSON.stringify([s.sted, s.steg]);
    grupper.set(k, [...(grupper.get(k) ?? []), s]);
  }
  for (const [k, g] of grupper) grupper.set(k, [...g, ...felles.filter((s) => s.steg === g[0].steg)]);
  const iLosning = new Set([...grupper.values()].map((g) => g[0].steg));
  for (const s of felles.filter((x) => !iLosning.has(x.steg))) {
    const k = JSON.stringify([null, s.steg]);
    grupper.set(k, [...(grupper.get(k) ?? []), s]);
  }
  for (const g of grupper.values()) {
    const vurdert = g.map((s) => ({ s, ...ett(s) }));
    // Et bevis ett sted gjør raden grønn. Ellers vinner den dårligste statusen.
    const valgt = vurdert.find((v) => v.status === OK) ?? vurdert.find((v) => v.status === verst(vurdert.map((x) => x.status)));
    const hvor = [...new Set(g.map((x) => `${x.file}, kravet ${x.krav}`))];
    const hva = `«${g[0].steg}» (${hvor.length > 2 ? `${hvor.slice(0, 2).join("; ")} og ${hvor.length - 2} til` : hvor.join("; ")})`;
    const flere = g.length > 1 && valgt.neste && [MANGLER, BEVIS].includes(valgt.status) && !liste(valgt.s.fields.folger).length && !bak ? " Står steget på flere krav i løsningen, føres det ett sted" : "";
    add(`${hva}${valgt.tekst ? ` ${valgt.tekst}` : ""}`, valgt.status, valgt.neste ? `${valgt.neste}${flere}` : null);
  }
  if (!steg.length) add("Ingen krav har et steg som gjøres i Neo utenfor filene", OK);

  const rader = deler.flatMap((d) => d.rader.map((r) => ({ del: d.navn, ...r })));
  const mangler = rader.filter((r) => r.status === MANGLER || r.status === BEVIS);
  const uleste = rader.filter((r) => r.status === ULEST);
  // Neste steg er den første raden som ikke er grønn, i rekkefølgen over: den er rekkefølgen ting må gjøres i.
  const neste = rader.find((r) => r.status === MANGLER || r.status === BEVIS || r.status === ULEST) ?? null;
  // Det sandkassen har uten fil: til informasjon. Typen står slik Neo skriver den.
  // Filene sandkassen har som repoet ikke har: standardoppsettet, eller noe som er laget i Neo. De gjør ikke tilstanden
  // rød: repoet sier ikke at sandkassen skal ha dem.
  const bareINeo = stier && eksport && !eksport.feil ? liste(eksport.files).map((f) => f?.path).filter((x) => typeof x === "string" && !stier.includes(x)).sort() : [];
  const utenFil = eksport && !eksport.feil ? liste(eksport.notExported).map((x) => `\`${x.rootType}\` «${x.name}»`) : [];
  const forbehold = rader.filter((r) => r.status === FORBEHOLD);
  return { miljo, org, etablert: !mangler.length && !uleste.length, mangler: mangler.length, uleste: uleste.length, forbehold: forbehold.length, neste: neste ? { del: neste.del, hva: neste.hva, gjor: neste.neste } : null, deler, utenFil, bareINeo };
}

// Integrasjonen en peker gir, og om den er klar for evnen, slik Neo målte den sist.
function evnen(environment, ref, evne) {
  const [type, navnet] = ref.replace(/^ref:integration:/, "").split("/").map(decode);
  const navn = `${type} «${navnet}»`;
  const i = liste(environment.integrations).find((x) => x?.appName === type && x?.name === navnet);
  const c = liste(i?.capabilities).find((x) => x?.key === evne.id);
  const mal = `Mål integrasjonen på nytt i Neo-UI i <miljø>: ${evne.doc}`;
  if (!i) return { navn, status: MANGLER, tekst: "kan ikke brukes: integrasjonen finnes ikke", neste: "Sett opp integrasjonen (/forvaltning:integrasjoner)" };
  if (!c) return { navn, status: ULEST, tekst: i.capabilities === null ? "har ingen måling i Neo" : "står ikke i svaret fra Neo", neste: "Oppdater pluginene (/forvaltning:oppdater), og kjør på nytt. Står det likt, si det til forvalteren: evnen i manifestet er ikke en evne Neo måler" };
  if (c.state === "ready") return { navn, status: OK, tekst: `er klar${i.verifiedAt ? `, målt ${dato(i.verifiedAt)}` : ""}` };
  const hvorfor = liste(c.reasons).map(ikkeKlar).join("; ");
  if (c.state === "not_verified") return { navn, status: MANGLER, tekst: `er ikke målt${hvorfor ? `: ${hvorfor}` : ""}`, neste: mal };
  return { navn, status: MANGLER, tekst: `er ikke klar: ${hvorfor || "Neo sier ikke hvorfor"}`, neste: `Rett det slik oppskriften for systemet sier (/forvaltning:integrasjoner). ${mal}` };
}

// Hvorfor en evne ikke er klar, slik Neo sier det (`reasons` på evnen).
function ikkeKlar(r) {
  const scopes = liste(r?.scopes).join(", ");
  if (r?.code === "missing_scopes") return `klienten mangler ${scopes}`;
  if (r?.code === "undecided_scopes") return `utstederen svarte ikke om ${scopes}`;
  if (r?.code === "no_service") return "ingen meldingstjeneste er valgt";
  if (r?.code === "no_roles") return "integrasjonen har ingen rolle";
  if (r?.code === "no_accounts") return "ingen konto er oppgitt";
  if (r?.code === "step_failed") return `steget ${r.step} i målingen feilet`;
  if (r?.code === "client_rejected") return "utstederen avviste klienten";
  if (r?.code === "setup_invalid") return "oppsettet kan ikke leses og må lagres på nytt";
  return `Neo sier «${r?.code ?? JSON.stringify(r)}»`;
}

// Hvorfor en flyt som er på, ikke får hendelser, slik Neo sier det (`notReceiving` i `GET /api/workflows`).
function ikkeMottar(n) {
  const strom = n?.streamName ? `strømmen «${n.streamName}»` : "strømmen";
  if (n?.kind === "stream_off") return `${strom} er slått av`;
  if (n?.kind === "subscription_off") return `abonnementet til ${strom} er slått av`;
  if (n?.kind === "event_types_off") return `hendelsestypene ${liste(n.eventTypes).join(", ")} i ${strom} er slått av`;
  if (n?.kind === "stream_missing") return "strømmen flyten lytter på, finnes ikke";
  return `Neo sier «${n?.kind ?? JSON.stringify(n)}»`;
}

const MERKE = { [OK]: "✅", [MANGLER]: "❌", [BEVIS]: "⚠️", [ULEST]: "◻️", [INFO]: "ℹ️", [FORBEHOLD]: "❔" };

export function render(k, { dir = "oppsett" } = {}) {
  const navn = k.miljo === "sandkasse" ? "sandkassen" : `miljøet ${k.miljo}`;
  const Navn = navn[0].toUpperCase() + navn.slice(1);
  const out = [`# Er ${navn} etablert?`, ""];
  const uten = k.forbehold ? `${k.forbehold} er ført uten at ${k.forbehold === 1 ? "det" : "de"} kan verifiseres` : null;
  if (k.etablert) out.push(`${Navn} er etablert: alt repoet sier den skal ha, er på plass${uten ? `, og ${uten}` : ""}. Det sier ikke at løsningen er riktig eller prøvd: det viser testrunden.`, "");
  else {
    const hva = [k.mangler ? `${k.mangler} mangler` : null, k.uleste ? `${k.uleste} kan ikke leses` : null, uten].filter(Boolean);
    out.push(`${Navn} er ikke etablert: ${hva.length > 1 ? `${hva.slice(0, -1).join(", ")}, og ${hva.at(-1)}` : hva[0]}.`, "", `→ Neste (${k.neste.del}): ${k.neste.hva}`, `  ${k.neste.gjor}`, "");
  }
  for (const d of k.deler) {
    out.push(`## ${d.navn}`, "");
    for (const r of d.rader) out.push(`- ${MERKE[r.status]} ${r.hva}`, ...(r.forer ? [`  Beviset føres med ${fores("dekker", [r.forer])}${k.org ? `, org: ${k.org}` : ""}`] : []));
    out.push("");
  }
  if (k.bareINeo?.length) out.push(`ℹ️ Sandkassen har ${antall(k.bareINeo.length, "fil", "filer")} som ikke står i oppsettet: ${filene(k.bareINeo)}. Det er standardoppsettet, eller noe som er laget i Neo. «node konfig.mjs forskjell» lister dem, og «ta-inn» tar inn dem som hører til oppsettet.`, "");
  if (k.utenFil.length) out.push(`ℹ️ Sandkassen har også dette uten fil, med typen slik Neo skriver den: ${k.utenFil.join(", ")}. Det styres i Neo, og står i ikke-med.md i snapshotet.`, "");
  out.push("✅ på plass · ❌ mangler · ⚠️ ferdig uten bevis · ◻️ kan ikke leses: gjør det raden sier · ❔ ført uten at det kan verifiseres · ℹ️ til informasjon");
  return out.join("\n");
}

const grunn = (e) => String(e?.message ?? e).split("\n")[0];

// Navnet på sakstypen med nøkkelen, lest av eksporten.
function sakstypenavn(eksport, slug) {
  for (const f of liste(eksport?.files)) {
    if (!String(f?.path).startsWith("case-types/") || typeof f.text !== "string") continue;
    const spec = parseYaml(f.text)?.spec;
    if (spec?.slug === slug) return spec.name ?? null;
  }
  return null;
}

export async function main(argv, { log = console.log, probe = {} } = {}) {
  if (argv.some((a) => a !== "--json")) throw new Usage("Bruk: node etablert.mjs [--json]");
  let t;
  try {
    t = await lesTilstanden({ probe });
  } catch (e) {
    if (e instanceof TilstandUsage) throw new Usage(e.message);
    throw e;
  }
  const { root, miljo, dir, api } = t;
  const docs = [];
  const files = [];
  for (const rel of t.t.repo === 0 ? [] : yamlFiles(join(root, dir)).map((p) => p.split("\\").join("/")).sort()) {
    const text = readFileSync(join(root, dir, rel), "utf8");
    files.push({ path: rel, text });
    try {
      docs.push({ path: `${dir}/${rel}`, doc: parseYaml(text), text });
    } catch {
      // En fil som ikke kan leses, avviser planen, med grunnen.
    }
  }
  const eksport = t.feil ? { feil: t.feil } : t.svar;
  // Uten filer er det ingenting å planlegge. Planen leses én gang, og gjelder også oversikten over integrasjonene.
  const plan = t.feil ? { feil: t.feil } : (t.plan ?? (files.length ? await lesPlanen(api, files) : []));
  let o;
  try {
    o = await oversikt({ probe: { ...probe, api, environment: t.environment ?? undefined, plan } });
  } catch (e) {
    if (e instanceof IntegrasjonerUsage) throw new Usage(e.message);
    throw e;
  }
  const behov = behovene({ docs, manifester: o.manifester });
  // Sakstypen en veiviser hører til, kan stå bare i sandkassen: navnet leses da av eksporten.
  for (const v of behov.veivisere.filter((x) => x.sakstype && !x.sakstypenavn)) v.sakstypenavn = sakstypenavn(eksport, v.sakstype);
  // Hver liste leses bare når oppsettet trenger den. Uten scopet svarer Neo 403.
  const les = async (trengs, sti, rader = (x) => x) => {
    if (!trengs) return null;
    try {
      const svar = rader(await api.get(sti));
      return Array.isArray(svar) ? svar : { feil: `Neo svarte ikke med en liste på ${sti}` };
    } catch (e) {
      // Neo svarer 403 både når klienten mangler scopet, og når organisasjonen mangler funksjonen (no_feature).
      const nei = e instanceof NeoApiError && e.status === 403;
      const funksjon = nei && e.body?.code === "no_feature";
      return { feil: grunn(e), scope: nei && !funksjon, funksjon };
    }
  };
  const [flyter, strommer, kartkilder, veivisere] = await Promise.all([
    les(behov.flyter.length, "/api/workflows"),
    les(behov.strommer.length, "/api/streams"),
    // Kildene som er slått av, er med, så de kan skilles fra dem som ikke finnes. En avkortet liste er ikke et svar.
    les(behov.kartkilder.length, "/api/geo-sources?includeDisabled=true", (x) => (x?.hasMore ? null : x?.sources)),
    les(behov.veivisere.length, "/api/case-wizards"),
  ]);
  const steg = kravSteg(root).filter((s) => s.felles || solutionStatus(root, s.sted) !== "avviklet");
  // Repoet mot pluginen, slik trappa måler det («Repoet følger pluginen»).
  const a = avvik(repoet(root), (probe.malen ?? pluginen)());
  const bak = a?.retning === "repoet" ? { hva: a.hva, repo: a.repo, plugin: a.plugin } : null;
  const k = etablert({ behov, dekning: dekningen({ steg, tasks: o.tasks, miljo, org: orgen(o.environment) }), integrasjoner: o.r, eksport, plan, flyter, strommer, kartkilder, veivisere, environment: o.environment, steg, bak, miljo, dir, sendt: files.length, erklart: erklart(o.data).length, stier: files.map((f) => f.path) });
  if (argv.includes("--json")) log(JSON.stringify({ ...k, integrasjonerGroenn: groenn(o.r), behov }, null, 2));
  else log(render(k, { dir }));
  return k.etablert ? 0 : 1;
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
