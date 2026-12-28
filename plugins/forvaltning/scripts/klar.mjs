#!/usr/bin/env node
// Klar for innsending: er sandkassen satt opp slik at en sak kan sendes inn og gå gjennom løsningen? Målt, ikke antatt.
// Bare lesing. Skriptet svarer «klar for innsending», eller lister det som mangler, med ett neste steg.
//
// Skriptet har ingen liste per løsning. Det regner ut hva sandkassen trenger av det filene i <oppsettDir> peker på, og
// holder det mot sandkassen. Ulike løsninger gir derfor ulike lister, fra samme regel:
//
//   Integrasjonene   oversikten over integrasjonene (integrasjoner.mjs): hver part filene peker på, er grønn
//   Strømmene        hver strøm en flyt peker på (`ref:stream:<navn>`), finnes i sandkassen. Neo skriver ikke strømmer
//                    som fil, men eksporten lister dem (`notExported` i `GET /api/config/export`)
//   Filene           planen for alle filene samlet (`POST /api/config/plan-set`, som ikke lagrer) sier «uendret» for
//                    hver fil: sandkassen har filene, med innholdet repoet har
//   Kartkildene      hver kartkilde et kartsteg i en flyt eller et kartlag på en sakstype peker på, er organisasjonens
//                    egen og slått på. Neo slår den opp blant organisasjonens egne kilder; en global kilde er ikke nok
//   Evnene           en integrasjon kan være klar for én bruk og ikke for en annen. Manifestet til systemet sier hvilke
//                    steg som bruker en evne (`evner`), og flytene sier om stegene finnes
//   Flytene          hver flyt i filene er slått på i sandkassen, kjører versjonen i fila, og får hendelsene sine
//                    (`GET /api/workflows`, scopet workflow:read)
//   Veiviserne       hver veiviser i filene er publisert. Gjennomføringen skriver utkastet; saken leser den publiserte
//   Stegene          hvert steg på et krav (blir: steg) er gjort i miljøet, med bevis, eller gjelder ikke der
//
// Det maskinklienten ikke kan lese i Neo (kartkildene, evnene og veiviserne: flatene er bare åpne for en innlogget
// bruker), står som «kan ikke leses», verken rødt eller grønt. Agenten leser det i Neo-UI med personens innlogging og
// fører beviset på steget det hører til, med nøkkelen raden viser i `bevis.dekker`. Da er raden grønn, og sier at den
// er ført med bevis, ikke målt. Et bevis for en veiviser som er eldre enn fila, gjelder ikke lenger.
//
//   node klar.mjs [--json]
//
// Exit: 0 klar for innsending · 1 noe mangler eller kan ikke leses · 2 feil bruk eller config.
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NeoApiError } from "./lib/neo-api.mjs";
import { BEVIS, groenn, INFO, MANGLER, OK, oversikt, tittel, UKJENT, Usage as IntegrasjonerUsage } from "./integrasjoner.mjs";
import { yamlFiles } from "./konfig.mjs";
import { oppforinger } from "./manifester.mjs";
import { iMiljo, kravSteg, parseYaml, solutionStatus } from "./sjekk.mjs";
import { les as lesTilstanden, Usage as TilstandUsage } from "./tilstand.mjs";

export class Usage extends Error {}

// Kan ikke leses med maskinklienten, og ingen bevis dekker det: verken rødt eller grønt.
export const ULEST = "ulest";

// Kartstegene i en flyt som slår opp i én kartkilde når de kjører, med feltet som bærer nøkkelen til kilden. Fra Neo:
// `geoKildeFelter` i packages/workflow-engine/src/node-inputs/kart.ts (sourceId, påkrevd), brukt av de tre stegene.
// Verdien er nøkkelen til kilden (`sourceKey`), en ren streng som er lik på tvers av miljøene. Planen sjekker den ikke.
export const KARTSTEG = { GeoSokKartlag: "sourceId", GeoFinnNaermeste: "sourceId", GeoHentObjekt: "sourceId" };

const decode = (p) => p.replace(/%2F/gi, "/").replace(/%25/g, "%");
const liste = (x) => (Array.isArray(x) ? x : []);
const kart = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const dato = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d ?? "").slice(0, 10));
const filene = (files) => (files.length > 3 ? `${files.slice(0, 3).join(", ")} og ${files.length - 3} til` : files.join(", "));
const antall = (n, en, flere) => `${n} ${n === 1 ? en : flere}`;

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
 * Det filene i oppsettet trenger av sandkassen, utledet av filene og manifestene. Ren.
 *
 * - `docs`: filene i oppsettet, lest: [{ path, doc }], med stien fra roten av repoet;
 * - `manifester`: manifestene til pluginene. `evner` på en type sier hvilke steg som bruker en evne.
 */
export function behovene({ docs = [], manifester = {} }) {
  const flyter = [];
  const veivisere = [];
  const strom = new Map();
  const kilder = new Map();
  const uttrykk = [];
  const evner = new Map();
  // Stegtypen → evnen, fra manifestene: { type, evne }.
  const evneFor = new Map();
  for (const m of Object.values(manifester)) for (const o of oppforinger(m)) for (const e of liste(o.evner)) for (const s of liste(e.steg)) evneFor.set(s, { type: o.type, plugin: m.plugin, evne: e });
  const legg = (map, key, file, mer = {}) => {
    if (!map.has(key)) map.set(key, { ...mer, files: [] });
    if (!map.get(key).files.includes(file)) map.get(key).files.push(file);
  };
  for (const { path, doc } of docs) {
    if (doc?.kind === "workflow") {
      const navn = typeof doc.spec?.name === "string" ? doc.spec.name : null;
      const ubundet = [];
      for (const n of nodene(doc)) {
        const type = n.data.type;
        if (n.data.integrationId === "org") ubundet.push(type);
        const felt = KARTSTEG[type];
        const kilde = felt ? n.data.inputs?.[felt] : undefined;
        if (typeof kilde === "string" && kilde.trim()) {
          if (kilde.includes("{{")) uttrykk.push({ file: path, node: n.id, steg: type });
          else legg(kilder, kilde.trim(), path);
        }
        const e = evneFor.get(type);
        if (e) {
          const ref = /^ref:integration:[^/]+\/(.+)$/.exec(String(n.data.integrationId ?? ""));
          const integrasjon = ref ? decode(ref[1]) : null;
          legg(evner, `evne:${e.type}/${integrasjon ?? "org"}/${e.evne.id}`, path, { type: e.type, plugin: e.plugin, integrasjon, evne: e.evne });
        }
      }
      for (const s of strommer(doc)) legg(strom, s, path);
      flyter.push({ file: path, navn, ubundet: [...new Set(ubundet)].sort() });
    } else if (doc?.kind === "caseWizard") veivisere.push({ file: path, sakstype: typeof doc.spec?.caseType === "string" ? doc.spec.caseType : null, navn: doc.spec?.name ?? null });
    else if (doc?.kind === "caseType") for (const l of liste(doc.spec?.geoLayers)) if (typeof l?.sourceKey === "string" && l.sourceKey.trim()) legg(kilder, l.sourceKey.trim(), path);
  }
  const ut = (map, navn) => [...map].map(([k, v]) => ({ [navn]: k, ...v })).sort((a, b) => String(a[navn]).localeCompare(String(b[navn])));
  // Uttrykkene samles per fil: kildene de gir, står ikke i fila.
  const perFil = new Map();
  for (const u of uttrykk) legg(perFil, u.file, u.node);
  return { flyter, veivisere, strommer: ut(strom, "navn"), kartkilder: ut(kilder, "nokkel"), kartuttrykk: [...perFil].map(([file, v]) => ({ file, noder: v.files })), evner: ut(evner, "nokkel") };
}

/**
 * Bevisene som dekker noe maskinklienten ikke kan lese: `bevis.dekker` på et steg som er ferdig i miljøet, på et krav
 * (blir: steg) eller hos kunden (hos-kunden.md). Et bevis som sier at steget ikke kan verifiseres, dekker ingenting.
 * Gir { <nøkkel>: { dato, hvordan, hvor } }, med det nyeste beviset per nøkkel.
 */
export function dekningen({ steg = [], tasks = [], miljo = "sandkasse" }) {
  const ut = new Map();
  const ta = (fields, hvor) => {
    const m = iMiljo(fields, miljo);
    if (m.status !== "ferdig" || !kart(m.bevis) || m.bevis.hvordan === "kan-ikke") return;
    for (const k of liste(m.bevis.dekker).map(String)) if (!ut.has(k) || dato(m.bevis.dato) > ut.get(k).dato) ut.set(k, { dato: dato(m.bevis.dato), hvordan: m.bevis.hvordan, hvor });
  };
  for (const s of steg) ta(s.fields, `${s.file}, kravet ${s.krav}`);
  for (const t of tasks) if (!t.error) ta(t.fields, `${t.file}, ${t.id}`);
  return ut;
}

/**
 * Er sandkassen klar for innsending? Ren: alt den trenger, kommer inn.
 *
 * - `behov`: behovene(); `dekning`: dekningen();
 * - `integrasjoner`: analysen fra integrasjoner.mjs ({ systems, ukjente, merknader });
 * - `eksport`: svaret fra `GET /api/config/export` ({ files, notExported }), eller `{ feil }`;
 * - `plan`: filene i svaret fra `POST /api/config/plan-set`, eller `{ feil }`;
 * - `flyter`: svaret fra `GET /api/workflows` (en liste), eller `{ feil, scope }`;
 * - `steg`: stegene på kravene (kravSteg), uten løsningene som er avviklet;
 * - `endret`: { <fil>: ÅÅÅÅ-MM-DD } for filene med en veiviser: dagen fila sist ble endret i repoet.
 */
export function klar({ behov, dekning = new Map(), integrasjoner = null, eksport = null, plan = null, flyter = null, steg = [], endret = {}, miljo = "sandkasse", dir = "oppsett" }) {
  const deler = [];
  const del = (navn) => {
    const rader = [];
    deler.push({ navn, rader });
    return (hva, status, neste) => rader.push({ hva, status, ...(neste ? { neste } : {}) });
  };
  // En rad maskinklienten ikke kan lese: grønn når et bevis dekker nøkkelen, ellers «kan ikke leses».
  const ulest = (add, hva, nokkel, hvorfor, gjor, { etter } = {}) => {
    const b = dekning.get(nokkel);
    if (b && etter && b.dato < etter) add(`${hva}: beviset fra ${b.dato} er eldre enn fila (endret ${etter})`, ULEST, `${gjor} Før et nytt bevis med dekker: [${nokkel}] (${b.hvor})`);
    else if (b) add(`${hva}: ført med bevis ${b.dato} (${b.hvordan}), ikke målt av skriptet. ${b.hvor}`, OK);
    else add(`${hva}: kan ikke leses med maskinklienten. ${hvorfor}`, ULEST, `${gjor} Før beviset på steget det hører til (på kravet, eller i hos-kunden.md), under miljo.${miljo}, med dekker: [${nokkel}]`);
  };

  // Integrasjonene: hver part i oversikten.
  let add = del("Integrasjonene");
  if (!integrasjoner) add("Oversikten over integrasjonene er ikke lest", ULEST, "Kjør integrasjoner.mjs, og rett det den sier");
  else {
    for (const s of integrasjoner.systems) {
      if (s.status === OK) add(`${tittel(s)}${s.hvorfor?.length ? "" : " (ikke i bruk)"}`, OK);
      else add(`${tittel(s)}: ${s.rader.filter((r) => ![OK, INFO].includes(r.status)).length} rader er ikke grønne i oversikten`, s.status === UKJENT ? ULEST : s.status === BEVIS ? BEVIS : MANGLER, s.neste);
    }
    for (const u of integrasjoner.ukjente ?? []) add(`${u.hva}, ${u.hvor}: ingen plugin kjenner typen`, MANGLER, "Kjør /forvaltning:oppdater. Kjenner ingen plugin typen etter det, har den ingen oppskrift ennå: si det til forvalteren");
    for (const m of integrasjoner.merknader ?? []) add(m.tekst, MANGLER, m.handling);
    if (!integrasjoner.systems.length) add(`Ingen fil i ${dir}/ peker på en integrasjon eller en postboks`, OK);
  }

  // Strømmene flytene peker på. Planen avviser en flyt som peker på en strøm som ikke finnes.
  add = del("Strømmene");
  const iNeo = eksport && !eksport.feil ? new Set(liste(eksport.notExported).filter((x) => x.rootType === "stream").map((x) => x.name)) : null;
  for (const s of behov.strommer) {
    const hva = `Strømmen «${s.navn}» (${filene(s.files)} peker på den)`;
    if (!iNeo) add(`${hva}: sandkassen er ikke lest${eksport?.feil ? ` (${eksport.feil})` : ""}`, ULEST, "Se at trappa er grønn (check-setup.mjs), og kjør på nytt");
    else if (iNeo.has(s.navn)) add(hva, OK);
    else add(`${hva}: finnes ikke i ${miljo}`, MANGLER, `Lag strømmen i Neo-UI i ${miljo}, under integrasjonen den hører til, med navnet «${s.navn}» nøyaktig slik. Planen avviser flyten til strømmen finnes`);
  }
  if (!behov.strommer.length) add("Ingen flyt peker på en strøm", OK);

  // Filene: planen sier om sandkassen har hver fil, med innholdet repoet har.
  add = del("Filene");
  if (!plan || plan.feil) add(`Planen for filene i ${dir}/ er ikke lest${plan?.feil ? `: ${plan.feil}` : ""}`, ULEST, "Se at trappa er grønn (check-setup.mjs), og kjør på nytt");
  else if (!plan.length) add(`Ingen filer i ${dir}/: ingen løsning er bygget, så det er ingenting å sende inn i`, MANGLER, "Bygg konfigen til løsningen, slik løypa i README-en til solution sier");
  else {
    const med = (a) => plan.filter((p) => p.action === a);
    const avvist = med("rejected");
    const nye = med("create");
    const endretIPlanen = med("update");
    const stier = (ps) => filene(ps.map((p) => `${dir}/${p.path}`));
    if (!avvist.length && !nye.length && !endretIPlanen.length) add(`Alle ${plan.length} filene i ${dir}/ er i ${miljo}, uendret i planen`, OK);
    for (const p of avvist) add(`${dir}/${p.path} er avvist i planen: ${liste(p.reasons).join("; ")}`, MANGLER, `Rett det planen sier om ${dir}/${p.path}, og lag planen på nytt (/forvaltning:plan)`);
    if (nye.length) add(`${antall(nye.length, "fil", "filer")} er ikke i ${miljo} (${stier(nye)})`, MANGLER, "Lag planen (/forvaltning:plan), og gjennomfør den (/forvaltning:gjennomfor)");
    if (endretIPlanen.length) add(`${antall(endretIPlanen.length, "fil", "filer")} er ulik i repoet og i ${miljo} (${stier(endretIPlanen)})`, MANGLER, `Lag planen (/forvaltning:plan) og les forskjellen. Er endringen gjort i Neo, ta den inn i ${dir}/ med et snapshot; ellers gjennomfør planen (/forvaltning:gjennomfor)`);
  }

  // Kartkildene: organisasjonens egen kilde med nøkkelen, slått på. Bare en innlogget bruker kan lese dem.
  add = del("Kartkildene");
  const kartHvorfor = "Kartkildene er bare åpne for en innlogget bruker i Neo";
  for (const k of behov.kartkilder) ulest(add, `Kartkilden «${k.nokkel}» (${filene(k.files)} peker på den)`, `kartkilde:${k.nokkel}`, kartHvorfor, `Åpne «Kartlag» i Neo-UI i ${miljo}, og se at organisasjonen har sin egen kopi av kilden med nøkkelen «${k.nokkel}», slått på. Har den bare den globale, velg «Kopier til min organisasjon», og se at kopien fikk samme nøkkel.`);
  for (const u of behov.kartuttrykk) ulest(add, `Kartkildene i ${u.file}: ${antall(u.noder.length, "kartsteg har", "kartsteg har")} kilden som et uttrykk (${filene(u.noder)}), så nøklene står ikke i fila`, `kartkilder:${u.file}`, kartHvorfor, `Finn nøklene uttrykket gir (tabellen eller steget det leser fra), og se i «Kartlag» i Neo-UI i ${miljo} at organisasjonen har sin egen kopi av hver, slått på.`);
  if (!behov.kartkilder.length && !behov.kartuttrykk.length) add(`Ingen fil i ${dir}/ peker på en kartkilde`, OK);

  // Evnene: stegene i flytene som bruker en evne integrasjonen må være klar for.
  add = del("Evnene");
  for (const e of behov.evner) {
    const hvor = e.integrasjon ? `${e.type} «${e.integrasjon}»` : `${e.type} (koblingen er satt i organisasjonen)`;
    ulest(add, `${hvor}, evnen «${e.evne.navn}» (${filene(e.files)} bruker den)`, e.nokkel, "Integrasjonene er bare åpne for en innlogget bruker i Neo", `Åpne integrasjonen i Neo-UI i ${miljo}, og les det: ${e.evne.doc}`);
  }
  if (!behov.evner.length) add("Ingen flyt bruker en evne som må sjekkes for seg", OK);

  // Flytene: slått på, med versjonen i fila, og med hendelsene sine.
  add = del("Flytene");
  if (!flyter || flyter.feil) {
    if (behov.flyter.length) add(`Flytene i ${miljo} er ikke lest${flyter?.feil ? `: ${flyter.feil}` : ""}`, ULEST, flyter?.scope ? "Gi maskinklienten scopet workflow:read («Se» på raden «Saksoppsett og flyter» under API-klienter i Neo), og kjør på nytt" : "Se at trappa er grønn (check-setup.mjs), og kjør på nytt");
  } else
    for (const f of behov.flyter) {
      const hva = `Flyten «${f.navn ?? f.file}» (${f.file})`;
      const treff = flyter.filter((w) => w.name === f.navn);
      const ubundet = f.ubundet.length ? `. ${antall(f.ubundet.length, "stegtype har", "stegtyper har")} koblingen til integrasjonen satt i organisasjonen (integrationId: org), og må kobles der før flyten kan slås på: ${f.ubundet.join(", ")}` : "";
      if (!f.navn) add(`${hva} har ikke navn (spec.name)`, MANGLER, "Rett fila: en flyt har navnet i spec.name");
      else if (!treff.length) add(`${hva} finnes ikke i ${miljo}`, MANGLER, "Gjennomfør planen (/forvaltning:gjennomfor), og slå flyten på");
      else if (treff.length > 1) add(`${hva}: ${treff.length} flyter i ${miljo} har dette navnet`, MANGLER, "Gi flytene hvert sitt navn i Neo, eller slett den som er til overs");
      else {
        const w = treff[0];
        if (typeof w.status !== "string" || typeof w.published !== "boolean") add(`${hva}: Neo svarte uten status og published`, ULEST, "Si det til forvalteren: svaret fra GET /api/workflows har en annen form enn skriptet kjenner");
        else if (w.status !== "ACTIVE") add(`${hva} er ${w.published ? "slått av" : "et utkast, aldri slått på"}${w.antallFunn ? `, med ${antall(w.antallFunn, "funn", "funn")} i editoren` : ""}${ubundet}`, MANGLER, `${f.ubundet.length ? "Sett opp integrasjonen stegene trenger, koble stegene til den i Neo-UI, og slå" : "Slå"} flyten på med bryteren i lista over flyter i ${miljo}`);
        else if (w.notReceiving) add(`${hva} er på, men får ingen hendelser: ${ikkeMottar(w.notReceiving)}`, MANGLER, `Slå på det flyten lytter på i Neo-UI i ${miljo}: ${ikkeMottar(w.notReceiving)}`);
        else if (w.hasDraft) add(`${hva} er på, men har endringer i Neo som ikke er publisert`, MANGLER, `Publiser endringene i Neo-UI, eller forkast dem. Ta et snapshot etterpå, og ta det som er endret, inn i ${dir}/`);
        else add(`${hva} er på`, OK);
      }
    }
  if (!behov.flyter.length) add(`Ingen flyt i ${dir}/`, OK);

  // Veiviserne: publisert, med versjonen i fila.
  add = del("Veiviserne");
  for (const v of behov.veivisere) {
    if (!v.sakstype) add(`Veiviseren i ${v.file} sier ikke sakstypen (spec.caseType)`, MANGLER, "Rett fila: en veiviser hører til en sakstype");
    else ulest(add, `Veiviseren for sakstypen ${v.sakstype} (${v.file})`, `veiviser:${v.sakstype}`, "Veiviserne er bare åpne for en innlogget bruker i Neo", `Åpne veiviseren i Neo-UI i ${miljo}, og se at den er publisert uten endringer som ikke er publisert. Gjennomføringen skriver utkastet, og saken leser den publiserte: publiser den når den ikke er det.`, { etter: endret[v.file] });
  }
  if (!behov.veivisere.length) add(`Ingen veiviser i ${dir}/`, OK);

  // Stegene på kravene: det som gjøres i Neo utenfor filene.
  add = del("Stegene på kravene");
  // Det samme steget kan stå på flere krav. Det er ett steg: statusen og beviset føres ett sted, og gjelder for alle.
  const like = new Map();
  for (const s of steg) like.set(s.steg, [...(like.get(s.steg) ?? []), s]);
  const rang = (m) => (m.status === "ferdig" && m.bevis ? 0 : m.status === "gjelder-ikke" ? 1 : m.status === "ferdig" ? 2 : 3);
  for (const [tekst, alle] of like) {
    const forst = [...alle].sort((x, y) => rang(iMiljo(x.fields, miljo)) - rang(iMiljo(y.fields, miljo)))[0];
    const m = iMiljo(forst.fields, miljo);
    const hvor = [...new Set(alle.map((x) => `${x.file}, kravet ${x.krav}`))];
    const hva = `«${tekst}» (${hvor.length > 2 ? `${hvor.slice(0, 2).join("; ")} og ${hvor.length - 2} til` : hvor.join("; ")})`;
    if (m.status === "gjelder-ikke") add(`${hva} gjelder ikke i ${miljo}: ${m.hvorfor ?? "uten grunn"}`, INFO);
    else if (m.status === "ferdig" && m.bevis) add(hva, OK);
    else if (m.status === "ferdig") add(`${hva} er ferdig i ${miljo} uten bevis`, BEVIS, `Verifiser steget, og før beviset under miljo.${miljo} på steget: { dato, hvordan, hva }`);
    else add(`${hva} er ikke ført som gjort i ${miljo}`, MANGLER, `Gjør steget i ${miljo} og verifiser det, eller se at det alt er gjort. Før status og bevis under miljo.${miljo} på steget (status: ferdig, bevis: { dato, hvordan, hva }), eller status: gjelder-ikke med hvorfor.${alle.length > 1 ? " Står steget på flere krav, føres det ett sted" : ""}`);
  }
  if (!steg.length) add("Ingen krav har et steg som gjøres i Neo utenfor filene", OK);

  const rader = deler.flatMap((d) => d.rader.map((r) => ({ del: d.navn, ...r })));
  const mangler = rader.filter((r) => r.status === MANGLER || r.status === BEVIS);
  const uleste = rader.filter((r) => r.status === ULEST);
  // Neste steg er den første raden som ikke er grønn, i rekkefølgen over: den er rekkefølgen ting må gjøres i.
  const neste = rader.find((r) => r.status === MANGLER || r.status === BEVIS || r.status === ULEST) ?? null;
  // Det sandkassen har uten fil, som ingen flyt peker på: til informasjon.
  const strom = new Set(behov.strommer.map((s) => s.navn));
  const utenFil = eksport && !eksport.feil ? liste(eksport.notExported).filter((x) => !(x.rootType === "stream" && strom.has(x.name))).map((x) => `${x.rootType} «${x.name}»`) : [];
  return { miljo, klar: !mangler.length && !uleste.length, mangler: mangler.length, uleste: uleste.length, neste: neste ? { del: neste.del, hva: neste.hva, gjor: neste.neste } : null, deler, utenFil };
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

const MERKE = { [OK]: "✅", [MANGLER]: "❌", [BEVIS]: "⚠️", [ULEST]: "◻️", [INFO]: "ℹ️" };

export function render(k, { dir = "oppsett" } = {}) {
  const out = [`# Klar for innsending i ${k.miljo}?`, ""];
  if (k.klar) out.push(`Ja: klar for innsending. Alt filene i ${dir}/ peker på, er på plass i ${k.miljo}.`, "");
  else {
    const hva = [k.mangler ? `${k.mangler} mangler` : null, k.uleste ? `${k.uleste} kan ikke leses med maskinklienten` : null].filter(Boolean).join(", og ");
    out.push(`Nei: ${hva}.`, "", `→ Neste (${k.neste.del}): ${k.neste.hva}`, `  ${k.neste.gjor}`, "");
  }
  for (const d of k.deler) {
    out.push(`## ${d.navn}`, "");
    for (const r of d.rader) out.push(`- ${MERKE[r.status]} ${r.hva}`);
    out.push("");
  }
  if (k.utenFil.length) out.push(`ℹ️ Sandkassen har også dette uten fil, som ingen flyt peker på: ${k.utenFil.join(", ")}. Det styres i Neo, og står i ikke-med.md i snapshotet.`, "");
  out.push("✅ på plass · ❌ mangler · ⚠️ ferdig uten bevis · ◻️ kan ikke leses med maskinklienten: les det i Neo-UI, og før beviset · ℹ️ til informasjon");
  return out.join("\n");
}

const grunn = (e) => String(e?.message ?? e).split("\n")[0];

// Dagen en fil sist ble endret i repoet (commiten), eller null når git ikke svarer.
function sistEndret(root, file, cmd) {
  try {
    return cmd("git", ["-C", root, "log", "-1", "--format=%cs", "--", file]) || null;
  } catch {
    return null;
  }
}

const kjor = (name, args) => execFileSync(name, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30_000 }).trim();

export async function main(argv, { log = console.log, probe = {} } = {}) {
  if (argv.some((a) => a !== "--json")) throw new Usage("Bruk: node klar.mjs [--json]");
  let t, o;
  try {
    t = await lesTilstanden({ probe });
    o = await oversikt({ probe: { ...probe, api: t.api, environment: t.environment ?? undefined } });
  } catch (e) {
    if (e instanceof TilstandUsage || e instanceof IntegrasjonerUsage) throw new Usage(e.message);
    throw e;
  }
  const { root, miljo, dir, api } = t;
  const docs = [];
  const files = [];
  for (const rel of t.t.repo === 0 ? [] : yamlFiles(join(root, dir)).map((p) => p.split("\\").join("/")).sort()) {
    const text = readFileSync(join(root, dir, rel), "utf8");
    files.push({ path: rel, text });
    try {
      docs.push({ path: `${dir}/${rel}`, doc: parseYaml(text) });
    } catch {
      // En fil som ikke kan leses, avviser planen, med grunnen.
    }
  }
  const eksport = t.feil ? { feil: t.feil } : t.svar;
  let plan = null;
  if (t.feil) plan = { feil: t.feil };
  else if (files.length) {
    try {
      plan = (await api.post("/api/config/plan-set", { files })).files;
    } catch (e) {
      plan = { feil: grunn(e) };
    }
  } else plan = [];
  const behov = behovene({ docs, manifester: o.manifester });
  let flyter = null;
  if (behov.flyter.length) {
    try {
      flyter = await api.get("/api/workflows");
      if (!Array.isArray(flyter)) flyter = { feil: "Neo svarte ikke med en liste over flytene" };
    } catch (e) {
      flyter = { feil: grunn(e), scope: e instanceof NeoApiError && e.status === 403 };
    }
  }
  const steg = kravSteg(root).filter((s) => s.sted === "felles" || solutionStatus(root, s.sted) !== "avviklet");
  const cmd = probe.cmd ?? kjor;
  const endret = Object.fromEntries(behov.veivisere.map((v) => [v.file, sistEndret(root, v.file, cmd)]).filter(([, d]) => d));
  const k = klar({ behov, dekning: dekningen({ steg, tasks: o.tasks, miljo }), integrasjoner: o.r, eksport, plan, flyter, steg, endret, miljo, dir });
  if (argv.includes("--json")) log(JSON.stringify({ ...k, integrasjonerGroenn: groenn(o.r), behov }, null, 2));
  else log(render(k, { dir }));
  return k.klar ? 0 : 1;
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
