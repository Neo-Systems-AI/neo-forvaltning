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
//   Strømmene        strom:<navn>           hver strøm en flyt peker på (`ref:stream:<navn>`), finnes i sandkassen.
//                                           Neo skriver ikke strømmer som fil, men eksporten lister dem (`notExported`)
//   Filene                                  planen for alle filene samlet (`POST /api/config/plan-set`, som ikke
//                                           lagrer) sier «uendret» for hver fil som ble sendt
//   Koblingene                              hvert steg med koblingen satt i organisasjonen (`integrationId: org`) er
//                                           koblet til en integrasjon: planen sier det per fil (`orgBindings`, med
//                                           `nodeId` og `binding`, som er null når steget står ukoblet)
//   Kartkildene      kartkilde:<nøkkel>     hver kartkilde et kartsteg eller et kartlag på en sakstype peker på, er
//                    kartkilder:<fil>       organisasjonens egen og slått på. Neo slår den opp blant organisasjonens
//                                           egne kilder; en global kilde er ikke nok
//   Evnene           evne:<TYPE>/<navn>/<id>  en integrasjon kan være klar for én bruk og ikke for en annen. Manifestet
//                                           til systemet sier hvilke steg som bruker en evne (`evner`)
//   Flytene          flyt:<navn>            hver flyt i filene er slått på, kjører versjonen i fila, og får hendelsene
//                                           sine (`GET /api/workflows`, scopet workflow:read)
//   Veiviserne       veiviser:<sakstype>    hver veiviser i filene er publisert. Gjennomføringen skriver utkastet
//   Stegene                                 hvert steg på et krav (blir: steg) følger en rad over (`folger`), er gjort
//                                           i miljøet med bevis, eller gjelder ikke der
//
// Det maskinklienten ikke kan lese i Neo (kartkildene, evnene og veiviserne: flatene er bare åpne for en innlogget
// bruker), står som «kan ikke leses», verken rødt eller grønt. Agenten leser det i Neo-UI med personens innlogging og
// fører beviset på steget det hører til, med nøkkelen raden viser, i `bevis.dekker`. Da er raden grønn, og sier at den
// er ført med bevis, ikke målt. Ingen rad er grønn uten at den er målt, eller ført med et bevis som gjelder. Et steg
// som er ført som ferdig med et bevis som sier at det ikke kan verifiseres (`hvordan: kan-ikke`), stopper ikke
// tilstanden, men har sitt eget merke og telles i oppsummeringen. Et bevis som står inn for en fil (en veiviser, eller kartkildene en fil gir som
// uttrykk), bærer fingeravtrykket av fila: er fila endret, gjelder beviset ikke lenger.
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
import { BEVIS, FORBEHOLD, groenn, INFO, MANGLER, OK, oversikt, STEG, tittel, UAVGJORT, UAVGJORT_NESTE, UKJENT, Usage as IntegrasjonerUsage } from "./integrasjoner.mjs";
import { yamlFiles } from "./konfig.mjs";
import { erklart, I_BRUK, oppforinger } from "./manifester.mjs";
import { iMiljo, kravSteg, parseYaml, solutionStatus } from "./sjekk.mjs";
import { les as lesTilstanden, Usage as TilstandUsage } from "./tilstand.mjs";
import { avvik, pluginen, repoet } from "./versjoner.mjs";

export class Usage extends Error {}

// Kan ikke leses med maskinklienten, og ingen bevis dekker det: verken rødt eller grønt.
export const ULEST = "ulest";

// Stegene i en flyt, slik Neo har dem: `integrasjon` er typen integrasjon et steg kaller med, og `kartkilde` feltet i
// inputs som bærer nøkkelen til kartkilden (`sourceKey`, en ren streng som er lik på tvers av miljøene).
export { STEG };

// Fingeravtrykket av en fil: de tolv første tegnene i sha256 av innholdet.
export const avtrykk = (text) => createHash("sha256").update(text).digest("hex").slice(0, 12);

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
 * - `manifester`: manifestene til pluginene. `evner` på en type sier hvilke steg som bruker en evne;
 * - `steg`: Neos stegtyper ({ integrasjon, kartkilde }).
 */
export function behovene({ docs = [], manifester = {}, steg = STEG }) {
  const flyter = [];
  const veivisere = [];
  const strom = new Map();
  const kilder = new Map();
  const uttrykk = new Map();
  const evner = new Map();
  const typer = new Map();
  // Typen → oppføringen i manifestet, og stegtypen → evnen.
  const oppforing = new Map();
  const evneFor = new Map();
  for (const m of Object.values(manifester)) {
    for (const o of oppforinger(m).filter((x) => x.slag === "integrasjoner")) {
      oppforing.set(o.type, { plugin: m.plugin, sier: Array.isArray(o.evner) });
      for (const e of liste(o.evner)) for (const s of liste(e.steg)) evneFor.set(s, { type: o.type, plugin: m.plugin, evne: e });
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
      for (const n of nodene(doc)) {
        const type = n.data.type;
        if (n.data.integrationId === "org") {
          ubundet.push(type);
          org.push({ id: n.id ?? null, stegtype: type, type: steg.integrasjon?.[type] ?? null });
        }
        if (steg.integrasjon?.[type]) legg(typer, steg.integrasjon[type], path);
        const felt = steg.kartkilde?.[type];
        const kilde = felt ? n.data.inputs?.[felt] : undefined;
        if (typeof kilde === "string" && kilde.trim()) {
          if (kilde.includes("{{")) legg(uttrykk, path, n.id, { avtrykk: avtrykk(text) });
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
      flyter.push({ file: path, navn, ubundet: [...new Set(ubundet)].sort(), org });
    } else if (doc?.kind === "caseWizard") {
      veivisere.push({ file: path, sakstype: typeof doc.spec?.caseType === "string" ? doc.spec.caseType : null, navn: typeof doc.spec?.name === "string" ? doc.spec.name : null, avtrykk: avtrykk(text) });
    } else if (doc?.kind === "caseType") for (const l of liste(doc.spec?.geoLayers)) if (typeof l?.sourceKey === "string" && l.sourceKey.trim()) legg(kilder, l.sourceKey.trim(), path);
  }
  const ut = (map, navn) => [...map].map(([k, v]) => ({ [navn]: k, ...v })).sort((a, b) => String(a[navn]).localeCompare(String(b[navn])));
  // Typene flytene kaller med, der manifestet ikke sier evnene: en plugin fra før feltet fantes, eller ingen plugin.
  // Et manifest uten feltet sier ikke «ingen evner», så det kan ikke avgjøres.
  const uavklart = ut(typer, "type").filter((t) => !oppforing.get(t.type)?.sier).map((t) => ({ ...t, plugin: oppforing.get(t.type)?.plugin ?? null }));
  return { flyter, veivisere, strommer: ut(strom, "navn"), kartkilder: ut(kilder, "nokkel"), kartuttrykk: [...uttrykk].map(([file, v]) => ({ file, noder: v.files, avtrykk: v.avtrykk })), evner: ut(evner, "nokkel"), uavklart };
}

/**
 * Bevisene som dekker noe maskinklienten ikke kan lese: `bevis.dekker` på et steg som er ferdig i miljøet, på et krav
 * (blir: steg) eller hos kunden (hos-kunden.md). Et bevis som sier at steget ikke kan verifiseres, dekker ingenting.
 * Gir { <nøkkel>: [{ avtrykk, dato, hvordan, hvor }] }: `avtrykk` er fingeravtrykket nøkkelen i beviset slutter med.
 */
export function dekningen({ steg = [], tasks = [], miljo = "sandkasse" }) {
  const ut = new Map();
  const ta = (fields, hvor) => {
    const m = iMiljo(fields, miljo);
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
 * - `flyter`: svaret fra `GET /api/workflows` (en liste), eller `{ feil, scope }`;
 * - `steg`: stegene på kravene (kravSteg), uten løsningene som er avviklet;
 * - `bak`: { hva, repo, plugin } når repoet er på en eldre mal eller sjekk enn pluginen er laget for. Da godtar ikke
 *   sjekken i repoet formen bevisene føres i, så det første er å oppdatere repoet, og ingen rad ber om formen.
 */
export function etablert({ behov, dekning = new Map(), integrasjoner = null, eksport = null, plan = null, flyter = null, steg = [], bak = null, miljo = "sandkasse", dir = "oppsett", sendt = null, erklart: sagt = 0, stier = null }) {
  const deler = [];
  const del = (navn) => {
    const rader = [];
    deler.push({ navn, rader });
    // `forer` er nøkkelen et bevis for raden føres med, nøyaktig slik: med fingeravtrykket når raden gjelder en fil.
    return (hva, status, neste, nokkel, forer) => rader.push({ hva, status, ...(neste ? { neste } : {}), ...(nokkel ? { nokkel } : {}), ...(forer ? { forer } : {}) });
  };
  const OPPDATER = "Oppdater repoet først (/forvaltning:oppdater)";
  // Hvor og hvordan et bevis føres. Er repoet bak pluginen, godtar ikke sjekken i repoet formen ennå.
  const bevisFores = (nokkel) => (bak ? `${OPPDATER}: beviset føres i en form repoet får med oppdateringen.` : `Før beviset på steget det hører til (på kravet, eller i hos-kunden.md), under miljo.${miljo}, med ${fores("dekker", [nokkel])}`);
  // En rad maskinklienten ikke kan lese: grønn når et bevis dekker nøkkelen, ellers «kan ikke leses». `fil` er
  // fingeravtrykket av fila raden er utledet av: beviset gjelder bare fila slik den var da det ble ført.
  const ulest = (add, hva, nokkel, hvorfor, gjor, { fil = null } = {}) => {
    const alle = dekning.get(nokkel) ?? [];
    const full = fil ? `${nokkel}@${fil}` : nokkel;
    const b = fil ? alle.find((x) => x.avtrykk === fil) : alle[0];
    if (b) add(`${hva}: ført med bevis ${b.dato} (${b.hvordan})${fil ? ", for fila slik den er nå" : ""}, ikke målt av skriptet. ${b.hvor}`, OK, null, nokkel);
    else if (alle.length) {
      const g = alle[alle.length - 1];
      const grunn = g.avtrykk ? `beviset gjelder en annen versjon av fila (fingeravtrykket ${g.avtrykk}; fila har nå ${fil})` : "beviset har ikke fingeravtrykket av fila";
      add(`${hva}: ${grunn}, så det gjelder ikke. ${g.hvor}`, ULEST, `${gjor} ${bevisFores(full)}`, nokkel, bak ? null : full);
    } else add(`${hva}: kan ikke leses med maskinklienten. ${hvorfor}`, ULEST, `${gjor} ${bevisFores(full)}`, nokkel, bak ? null : full);
  };

  // Repoet mot pluginen: er repoet bak, er oppdateringen det første.
  if (bak) {
    const hva = bak.hva === "mal" ? "malen" : "sjekken";
    del("Repoet")(`Repoet er på ${hva} ${bak.repo}, og pluginen er laget for ${bak.plugin}. Sjekken i repoet godtar ikke formen bevisene og stegene føres i`, MANGLER, "Oppdater repoet (/forvaltning:oppdater), og kjør på nytt");
  }

  // Integrasjonene: hver part i oversikten.
  let add = del("Integrasjonene");
  if (!integrasjoner) add("Oversikten over integrasjonene er ikke lest", ULEST, "Kjør integrasjoner.mjs, og rett det den sier");
  else {
    for (const s of integrasjoner.systems) {
      const n = s.rader.filter((r) => ![OK, INFO, FORBEHOLD].includes(r.status)).length;
      const forbehold = s.rader.filter((r) => r.status === FORBEHOLD).length;
      if (s.status === OK && forbehold) add(`${tittel(s)}: ${forbehold} steg er ført som ferdig uten at ${forbehold === 1 ? "det" : "de"} kan verifiseres`, FORBEHOLD, null, `integrasjon:${s.system}`);
      else if (s.status === OK) add(`${tittel(s)}${s.hvorfor?.length ? "" : " (ikke i bruk)"}`, OK, null, `integrasjon:${s.system}`);
      else add(`${tittel(s)}: ${n === 1 ? "1 rad er ikke grønn" : `${n} rader er ikke grønne`} i oversikten`, s.status === UKJENT ? ULEST : s.status === BEVIS ? BEVIS : MANGLER, s.neste, `integrasjon:${s.system}`);
    }
    for (const u of (integrasjoner.ukjente ?? []).filter((x) => x.avgjores === false)) add(`${u.hva[0].toUpperCase()}${u.hva.slice(1)} (${u.hvor}): ${UAVGJORT}`, ULEST, UAVGJORT_NESTE);
    for (const u of (integrasjoner.ukjente ?? []).filter((x) => x.avgjores !== false)) add(`${u.hva}, ${u.hvor}: ingen plugin kjenner typen`, MANGLER, "Kjør /forvaltning:oppdater. Kjenner ingen plugin typen etter det, har den ingen oppskrift ennå: si det til forvalteren");
    for (const m of integrasjoner.merknader ?? []) add(m.tekst, MANGLER, m.handling);
    if (!integrasjoner.systems.length && !(integrasjoner.ukjente ?? []).length) add(`Ingen fil i ${dir}/ bruker en integrasjon eller en postboks`, OK);
  }

  // Strømmene flytene peker på. Planen avviser en flyt som peker på en strøm som ikke finnes.
  add = del("Strømmene");
  const iNeo = eksport && !eksport.feil ? new Set(liste(eksport.notExported).filter((x) => x.rootType === "stream").map((x) => x.name)) : null;
  for (const s of behov.strommer) {
    const hva = `Strømmen «${s.navn}» (${filene(s.files)} peker på den)`;
    const nokkel = `strom:${s.navn}`;
    if (!iNeo) add(`${hva}: sandkassen er ikke lest${eksport?.feil ? ` (${eksport.feil})` : ""}`, ULEST, "Se at trappa er grønn (check-setup.mjs), og kjør på nytt", nokkel);
    else if (iNeo.has(s.navn)) add(hva, OK, null, nokkel);
    else add(`${hva}: finnes ikke i ${miljo}`, MANGLER, `Lag strømmen i Neo-UI i ${miljo}, under integrasjonen den hører til, med navnet «${s.navn}» nøyaktig slik. Planen avviser flyten til strømmen finnes`, nokkel);
  }
  if (!behov.strommer.length) add("Ingen flyt peker på en strøm", OK);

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

  // Kartkildene: organisasjonens egen kilde med nøkkelen, slått på. Bare en innlogget bruker kan lese dem.
  add = del("Kartkildene");
  const kartHvorfor = "Kartkildene er bare åpne for en innlogget bruker i Neo";
  for (const k of behov.kartkilder) ulest(add, `Kartkilden «${k.nokkel}» (${filene(k.files)} peker på den)`, `kartkilde:${k.nokkel}`, kartHvorfor, `Åpne «Kartlag» i Neo-UI i ${miljo}, og se at organisasjonen har sin egen kopi av kilden med nøkkelen «${k.nokkel}», slått på. Har den bare den globale, velg «Kopier til min organisasjon», og se at kopien fikk samme nøkkel.`);
  for (const u of behov.kartuttrykk) ulest(add, `Kartkildene i ${u.file}: ${antall(u.noder.length, "kartsteg", "kartsteg")} har kilden som et uttrykk (${filene(u.noder)}), så nøklene står ikke i fila`, `kartkilder:${u.file}`, kartHvorfor, `Finn nøklene uttrykket gir (tabellen eller steget det leser fra), og se i «Kartlag» i Neo-UI i ${miljo} at organisasjonen har sin egen kopi av hver, slått på.`, { fil: u.avtrykk });
  if (!behov.kartkilder.length && !behov.kartuttrykk.length) add(`Ingen fil i ${dir}/ peker på en kartkilde`, OK);

  // Evnene: stegene i flytene som bruker en evne integrasjonen må være klar for.
  add = del("Evnene");
  for (const u of behov.uavklart) {
    const hvem = u.plugin ? `pluginen ${u.plugin} sier ikke evnene sine` : "ingen plugin kjenner typen";
    add(`Evnene til ${u.type} (${filene(u.files)} kaller med den) kan ikke avgjøres: ${hvem}`, ULEST, u.plugin ? `Oppdater pluginen ${u.plugin} (/forvaltning:oppdater), og kjør på nytt` : "Kjør /forvaltning:oppdater. Kjenner ingen plugin typen etter det, har den ingen oppskrift ennå: si det til forvalteren");
  }
  for (const e of behov.evner) {
    const hvor = e.integrasjon ? `${e.type} «${e.integrasjon}»` : `${e.type} (koblingen er satt i organisasjonen)`;
    ulest(add, `${hvor}, evnen «${e.evne.navn}» (${filene(e.files)} bruker den)`, e.nokkel, "Integrasjonene er bare åpne for en innlogget bruker i Neo", `Åpne integrasjonen i Neo-UI i ${miljo}, og les det: ${e.evne.doc}.`);
  }
  if (!behov.evner.length && !behov.uavklart.length) add("Ingen flyt bruker en evne som må sjekkes for seg", OK);

  // Flytene: slått på, med versjonen i fila, og med hendelsene sine.
  add = del("Flytene");
  if (!flyter || flyter.feil) {
    if (behov.flyter.length) add(`Flytene i ${miljo} er ikke lest${flyter?.feil ? `: ${flyter.feil}` : ""}`, ULEST, flyter?.scope ? "Gi maskinklienten scopet workflow:read («Se» på raden «Saksoppsett og flyter» under API-klienter i Neo), og kjør på nytt" : "Se at trappa er grønn (check-setup.mjs), og kjør på nytt");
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
        else add(`${hva} er på`, OK, null, nokkel);
      }
    }
  if (!behov.flyter.length) add(`Ingen flyt i ${dir}/`, OK);

  // Veiviserne: publisert, med versjonen i fila.
  add = del("Veiviserne");
  for (const v of behov.veivisere) {
    if (!v.sakstype) add(`Veiviseren i ${v.file} sier ikke sakstypen (spec.caseType)`, MANGLER, "Rett fila: en veiviser hører til en sakstype");
    else ulest(add, `Veiviseren for sakstypen ${v.sakstype} (${v.file})`, `veiviser:${v.sakstype}`, "Veiviserne er bare åpne for en innlogget bruker i Neo", `Åpne veiviseren i Neo-UI i ${miljo}, og se at den er publisert uten endringer som ikke er publisert. Gjennomføringen skriver utkastet, og saken leser den publiserte: publiser den når den ikke er det.`, { fil: v.avtrykk });
  }
  if (!behov.veivisere.length) add(`Ingen veiviser i ${dir}/`, OK);

  // Stegene på kravene: det som gjøres i Neo utenfor filene. Et steg som er det samme som en rad over, følger raden.
  const malt = new Map(deler.flatMap((d) => d.rader).filter((r) => r.nokkel).map((r) => [r.nokkel, r]));
  add = del("Stegene på kravene");
  // Statusen til ett steg der det står: statusen, resten av raden, og neste steg.
  const ett = (s) => {
    const m = iMiljo(s.fields, miljo);
    if (m.status === "gjelder-ikke") return { status: INFO, tekst: `gjelder ikke i ${miljo}: ${m.hvorfor ?? "uten grunn"}` };
    const folger = liste(s.fields.folger).map(String);
    if (folger.length) {
      const ukjent = folger.filter((k) => !malt.has(k));
      if (ukjent.length) return { status: MANGLER, tekst: `følger ${ukjent.join(", ")}, som ikke er en rad her`, neste: `Rett folger på steget i ${s.file}: nøkkelen er den raden har. Radene: ${[...malt.keys()].join(", ") || "ingen"}` };
      const st = verst(folger.map((k) => malt.get(k).status));
      if (st === OK) return { status: OK, tekst: `følger ${folger.join(", ")}` };
      const forste = folger.find((k) => malt.get(k).status === st);
      return { status: st, tekst: `følger ${forste}, som ${st === ULEST ? "ikke kan leses" : st === BEVIS ? "mangler bevis" : st === FORBEHOLD ? "er ført uten at det kan verifiseres" : st === INFO ? "er til informasjon" : "mangler"}`, neste: malt.get(forste).neste };
    }
    if (m.status === "ferdig" && kart(m.bevis) && m.bevis.hvordan === "kan-ikke") return { status: FORBEHOLD, tekst: `er ført som ferdig i ${miljo}, men kan ikke verifiseres: ${m.bevis.hva ?? "beviset sier ikke hvorfor"}` };
    if (m.status === "ferdig" && m.bevis) return { status: OK, tekst: "" };
    if (m.status === "ferdig") return { status: BEVIS, tekst: `er ferdig i ${miljo} uten bevis`, neste: bak ? `${OPPDATER} før beviset føres på steget` : `Verifiser steget i Neo: les at det er gjort, og før beviset under miljo.${miljo} på steget: { dato, hvordan, hva }` };
    const nokler = bak ? [] : forslag(String(s.steg), behov).filter((k) => malt.has(k));
    const folg = nokler.length ? ` Teksten nevner ${nokler.join(" og ")}, som skriptet måler: er steget det samme som raden, før ${fores("folger", nokler)} på steget i stedet.` : "";
    return { status: MANGLER, tekst: `er ikke ført som gjort i ${miljo}`, neste: bak ? `${OPPDATER} før status og bevis føres på steget` : `Gjør steget i ${miljo} og verifiser det, eller se at det alt er gjort. Før status og bevis under miljo.${miljo} på steget (status: ferdig, bevis: { dato, hvordan, hva }), eller status: gjelder-ikke med hvorfor.${folg}` };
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
  // Det sandkassen har uten fil, som ingen flyt peker på: til informasjon. Typen står slik Neo skriver den.
  const strom = new Set(behov.strommer.map((s) => s.navn));
  // Filene sandkassen har som repoet ikke har: standardoppsettet, eller noe som er laget i Neo. De gjør ikke tilstanden
  // rød: repoet sier ikke at sandkassen skal ha dem.
  const bareINeo = stier && eksport && !eksport.feil ? liste(eksport.files).map((f) => f?.path).filter((x) => typeof x === "string" && !stier.includes(x)).sort() : [];
  const utenFil = eksport && !eksport.feil ? liste(eksport.notExported).filter((x) => !(x.rootType === "stream" && strom.has(x.name))).map((x) => `\`${x.rootType}\` «${x.name}»`) : [];
  const forbehold = rader.filter((r) => r.status === FORBEHOLD);
  return { miljo, etablert: !mangler.length && !uleste.length, mangler: mangler.length, uleste: uleste.length, forbehold: forbehold.length, neste: neste ? { del: neste.del, hva: neste.hva, gjor: neste.neste } : null, deler, utenFil, bareINeo };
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
    for (const r of d.rader) out.push(`- ${MERKE[r.status]} ${r.hva}`, ...(r.forer ? [`  Beviset føres med ${fores("dekker", [r.forer])}`] : []));
    out.push("");
  }
  if (k.bareINeo?.length) out.push(`ℹ️ Sandkassen har ${antall(k.bareINeo.length, "fil", "filer")} som ikke står i oppsettet: ${filene(k.bareINeo)}. Det er standardoppsettet, eller noe som er laget i Neo. «node konfig.mjs forskjell» lister dem, og «ta-inn» tar inn dem som hører til oppsettet.`, "");
  if (k.utenFil.length) out.push(`ℹ️ Sandkassen har også dette uten fil, som ingen flyt peker på, med typen slik Neo skriver den: ${k.utenFil.join(", ")}. Det styres i Neo, og står i ikke-med.md i snapshotet.`, "");
  out.push("✅ på plass · ❌ mangler · ⚠️ ferdig uten bevis · ◻️ kan ikke leses: les det i Neo-UI og før beviset, eller oppdater det raden sier · ❔ ført uten at det kan verifiseres · ℹ️ til informasjon");
  return out.join("\n");
}

const grunn = (e) => String(e?.message ?? e).split("\n")[0];

export async function main(argv, { log = console.log, probe = {} } = {}) {
  if (argv.some((a) => a !== "--json")) throw new Usage("Bruk: node etablert.mjs [--json]");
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
      docs.push({ path: `${dir}/${rel}`, doc: parseYaml(text), text });
    } catch {
      // En fil som ikke kan leses, avviser planen, med grunnen.
    }
  }
  const eksport = t.feil ? { feil: t.feil } : t.svar;
  let plan = null;
  if (t.feil) plan = { feil: t.feil };
  else if (files.length) {
    try {
      const svar = await api.post("/api/config/plan-set", { files });
      plan = Array.isArray(svar?.files) ? svar.files : { feil: "Neo svarte ikke med en plan for filene" };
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
  const steg = kravSteg(root).filter((s) => s.felles || solutionStatus(root, s.sted) !== "avviklet");
  // Repoet mot pluginen, slik trappa måler det («Repoet følger pluginen»).
  const a = avvik(repoet(root), (probe.malen ?? pluginen)());
  const bak = a?.retning === "repoet" ? { hva: a.hva, repo: a.repo, plugin: a.plugin } : null;
  const k = etablert({ behov, dekning: dekningen({ steg, tasks: o.tasks, miljo }), integrasjoner: o.r, eksport, plan, flyter, steg, bak, miljo, dir, sendt: files.length, erklart: erklart(o.data).length, stier: files.map((f) => f.path) });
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
