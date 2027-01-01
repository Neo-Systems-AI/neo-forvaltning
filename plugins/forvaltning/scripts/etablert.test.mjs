import { test } from "node:test";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { avtrykk, behovene, dekningen, forslag, etablert, main, render, STEG, ULEST, Usage } from "./etablert.mjs";
import { NeoApiError } from "./lib/neo-api.mjs";
import { orgen } from "./integrasjoner.mjs";
import { iMappa } from "./manifester.mjs";
import { dekkerNokkel, folgerNokkel, parseYaml } from "./sjekk.mjs";

// Manifestene leses fra pluginene i dette repoet, ikke fra markedsplassen på maskinen.
process.env.NEO_FORVALTNING_MANIFESTER = fileURLToPath(new URL("../..", import.meta.url));
const ALLE = iMappa(process.env.NEO_FORVALTNING_MANIFESTER);

// En løsning med inntak fra Altinn, et kartoppslag, et vedtak som sendes i Altinn, og arkivering med koblingen satt i
// organisasjonen. Oppdiktet.
const INNTAK = `apiVersion: neo-config/v1
kind: workflow
spec:
  name: Parkering – inntak
  definition:
    nodes:
      - id: hendelse
        data:
          type: EventReceived
          inputs:
            streamId: "ref:stream:Søknad om parkering – innsendt"
            eventTypeIds: []
      - id: hent
        data:
          type: AltinnGetSubmission
          integrationId: "ref:integration:ALTINN_APPS/Altinn test"
      - id: sone
        data:
          type: GeoSearchMapLayer
          inputs: { sourceId: parkeringssoner, collection: soner }
      - id: krets
        data:
          type: GeoFindNearest
          inputs: { sourceId: "{{tabell:rad.kilde}}" }
      - id: flett
        data:
          type: DataTransform
          inputs: { sourceKey: ikke-en-kartkilde }
`;
const VEDTAK = `apiVersion: neo-config/v1
kind: workflow
spec:
  name: Parkering – send vedtaket
  definition:
    nodes:
      - id: send
        data:
          type: AltinnSendMessage
          integrationId: "ref:integration:ALTINN_APPS/Altinn test"
      - id: arkiver
        data:
          type: DocumasterCreateJournalEntry
          integrationId: org
`;
const VEIVISER = "apiVersion: neo-config/v1\nkind: caseWizard\nspec:\n  caseType: parkering\n  name: Søknad om parkering\n  steps: []\n";
const SAKSTYPE = "apiVersion: neo-config/v1\nkind: caseType\nspec:\n  name: Parkering\n  slug: parkering\n  geoLayers:\n    - { sourceKey: parkeringssoner, collection: soner, visible: true, sortOrder: 0 }\n    - { sourceKey: gatenett, collection: gater, visible: false, sortOrder: 1 }\n";
const FILER = { "oppsett/workflows/inntak.yaml": INNTAK, "oppsett/workflows/vedtak.yaml": VEDTAK, "oppsett/case-wizards/parkering.yaml": VEIVISER, "oppsett/case-types/parkering.yaml": SAKSTYPE };
const lest = (filer) => Object.entries(filer).map(([path, text]) => ({ path, doc: parseYaml(text), text }));
const BEHOV = behovene({ docs: lest(FILER), manifester: ALLE });
const I = avtrykk(INNTAK);
const EVNE = "evne:ALTINN_APPS/Altinn test/send_correspondence";

const FLYTER = [
  { name: "Parkering – inntak", status: "ACTIVE", published: true, hasDraft: false, antallFunn: 0, notReceiving: null },
  { name: "Parkering – send vedtaket", status: "ACTIVE", published: true, hasDraft: false, antallFunn: 0, notReceiving: null },
];
const EKSPORT = { ok: true, files: [], notExported: [{ rootType: "workflow", name: "Til en person", reason: "x" }] };
// Svarene fra Neo om det filene peker på, slik rutene gir dem.
const STROMMER = [{ name: "Søknad om parkering – innsendt", active: true }];
const KART = [{ sourceKey: "parkeringssoner", own: true, _isEnabled: true }, { sourceKey: "gatenett", own: true, _isEnabled: true }];
const VEIVISERE = [{ name: "Søknad om parkering", caseType: { name: "Parkering" }, isPublished: true, hasUnpublishedChanges: false }];
const klar = (...keys) => keys.map((key) => ({ key, label: key, state: "ready", reasons: [] }));
const integrasjon = (appName, name, capabilities) => ({ appName, name, ref: `ref:integration:${appName}/${name}`, verifiedAt: "2027-03-01T08:00:00.000Z", capabilities });
const ORG = "org-1/kloning-1";
const MILJO = { organization: { id: "org-1", createdAt: "2027-01-01T00:00:00.000Z", environmentType: "SANDBOX" }, clone: { runId: "kloning-1", status: "SUCCEEDED" }, integrations: [integrasjon("ALTINN_APPS", "Altinn test", klar("read_submissions", "acknowledge", "send_correspondence", "manage_subscriptions", "read_events")), integrasjon("DOCUMASTER", "Arkivet", klar("archive"))], mailboxes: [] };
// Planen slik Neo svarer: hver fil med action, og koblingen hvert steg med integrationId: org har i organisasjonen.
const PLAN = Object.keys(FILER).map((p) => ({ path: p.replace("oppsett/", ""), action: "unchanged", orgBindings: p.endsWith("vedtak.yaml") ? [{ nodeId: "arkiver", binding: "ref:integration:DOCUMASTER/Arkivet" }] : [] }));
const GRONN = { systems: [{ system: "altinn", navn: "Altinn", rolle: "system", status: "ok", neste: "", hvorfor: ["x"], rader: [] }], ukjente: [], merknader: [] };
const bevis = (dekker) => ({ miljo: { sandkasse: { status: "ferdig", bevis: { dato: "2027-03-02", hvordan: "ui", hva: "lest av siden", org: ORG, ...(dekker ? { dekker } : {}) } } } });
const steget = (o) => ({ krav: "veiviseren", file: "losninger/parkering/krav/forlop.md", sted: "parkering", felles: false, steg: "Veiviseren publiseres", ...o, fields: { steg: o?.steg ?? "Veiviseren publiseres", hvorfor: "x", ...o?.fields } });
const STEGET = steget({ fields: bevis([`kartkilder:oppsett/workflows/inntak.yaml@${I}`]) });
const ALT = () => ({ behov: BEHOV, dekning: dekningen({ steg: [STEGET], org: ORG }), integrasjoner: GRONN, eksport: EKSPORT, plan: PLAN, sendt: PLAN.length, flyter: FLYTER, strommer: STROMMER, kartkilder: KART, veivisere: VEIVISERE, environment: MILJO, steg: [STEGET] });
const rad = (k, del, re) => k.deler.find((d) => d.navn === del).rader.find((r) => re.test(r.hva));
const stegene = (k) => k.deler.find((d) => d.navn === "Stegene på kravene").rader;

test("behovene regnes ut av filene: flytene, veiviserne, strømmene, kartkildene og evnene, uten en liste per løsning", () => {
  assert.deepEqual(BEHOV.flyter, [
    { file: "oppsett/workflows/inntak.yaml", navn: "Parkering – inntak", ubundet: [], org: [] },
    { file: "oppsett/workflows/vedtak.yaml", navn: "Parkering – send vedtaket", ubundet: ["DocumasterCreateJournalEntry"], org: [{ id: "arkiver", stegtype: "DocumasterCreateJournalEntry", type: "DOCUMASTER" }] },
  ]);
  assert.deepEqual(BEHOV.veivisere, [{ file: "oppsett/case-wizards/parkering.yaml", sakstype: "parkering", sakstypenavn: "Parkering", navn: "Søknad om parkering" }]);
  assert.match(I, /^[0-9a-f]{12}$/);
  assert.deepEqual(BEHOV.strommer, [{ navn: "Søknad om parkering – innsendt", files: ["oppsett/workflows/inntak.yaml"] }]);
  assert.deepEqual(BEHOV.kartkilder, [
    { nokkel: "gatenett", files: ["oppsett/case-types/parkering.yaml"] },
    { nokkel: "parkeringssoner", files: ["oppsett/workflows/inntak.yaml", "oppsett/case-types/parkering.yaml"] },
  ], "kartstegene og kartlagene på sakstypen; et annet steg med et felt som heter det samme, er ikke en kartkilde");
  assert.deepEqual(BEHOV.kartuttrykk, [{ file: "oppsett/workflows/inntak.yaml", noder: ["krets"], avtrykk: I }], "en kilde som er et uttrykk, står ikke i fila");
  assert.deepEqual(BEHOV.evner.map((e) => [e.nokkel, e.integrasjon, e.files]), [
    ["evne:ALTINN_APPS/Altinn test/manage_subscriptions", "Altinn test", ["oppsett/workflows/inntak.yaml"]],
    ["evne:ALTINN_APPS/Altinn test/read_events", "Altinn test", ["oppsett/workflows/inntak.yaml"]],
    ["evne:ALTINN_APPS/Altinn test/read_submissions", "Altinn test", ["oppsett/workflows/inntak.yaml"]],
    [EVNE, "Altinn test", ["oppsett/workflows/vedtak.yaml"]],
    ["evne:DOCUMASTER/org/archive", null, ["oppsett/workflows/vedtak.yaml"]],
  ]);
  // En strøm som fil er et behov også når ingen flyt peker på den, og sier om den skal være av.
  const strom = (navn, active) => `apiVersion: neo-config/v1\nkind: stream\nspec: { name: ${navn}, active: ${active}, eventTypes: [] }\n`;
  assert.deepEqual(behovene({ docs: lest({ "oppsett/streams/a.yaml": strom("A", "ACTIVE"), "oppsett/streams/b.yaml": strom("B", "INACTIVE") }), manifester: ALLE }).strommer, [
    { navn: "A", files: ["oppsett/streams/a.yaml"], fil: "oppsett/streams/a.yaml", av: false },
    { navn: "B", files: ["oppsett/streams/b.yaml"], fil: "oppsett/streams/b.yaml", av: true },
  ]);
  // Et HTTP-steg uten integrasjon bruker ingen.
  const http = (mer) => behovene({ docs: lest({ "oppsett/workflows/h.yaml": `kind: workflow\nspec: { name: H, definition: { nodes: [{ id: a, data: { type: HttpRequest${mer} } }] } }\n` }), manifester: ALLE }).uavklart.map((u) => u.type);
  assert.deepEqual([http(""), http(', integrationId: "ref:integration:HTTP_CONNECTION/X"')], [[], ["HTTP_CONNECTION"]]);
  assert.deepEqual(BEHOV.uavklart, [], "manifestene sier evnene sine, også når de ikke har noen");
  assert.deepEqual(behovene({ docs: [], manifester: ALLE }), { flyter: [], veivisere: [], strommer: [], kartkilder: [], kartuttrykk: [], evner: [], uavklart: [] });
  const ubundet = behovene({ docs: lest({ "oppsett/workflows/v.yaml": VEDTAK.replace('"ref:integration:ALTINN_APPS/Altinn test"', "org") }), manifester: ALLE });
  assert.deepEqual(ubundet.evner.map((e) => [e.nokkel, e.noder]), [["evne:ALTINN_APPS/org/send_correspondence", [{ file: "oppsett/workflows/v.yaml", id: "send" }]], ["evne:DOCUMASTER/org/archive", [{ file: "oppsett/workflows/v.yaml", id: "arkiver" }]]]);
  // Stegtypene er Neos, og står i kopien av Neos typer: skriptet har ingen egen liste.
  assert.deepEqual([STEG.integrasjon.AltinnSendMessage, STEG.kartkilde.GeoSearchMapLayer], ["ALTINN_APPS", "sourceId"]);
  assert.deepEqual(behovene({ docs: lest(FILER), manifester: ALLE, steg: { integrasjon: {}, kartkilde: {} } }).kartuttrykk, []);
  // Nøklene skriptet gir, er dem sjekken godtar i et bevis og på et steg.
  assert.ok(dekkerNokkel(`kartkilder:oppsett/workflows/inntak.yaml@${I}`));
  assert.ok(![EVNE, "kartkilde:gatenett", `veiviser:parkering@${I}`].some(dekkerNokkel), "det skriptet måler, dekkes ikke av et bevis");
  assert.ok([EVNE, "veiviser:parkering", "flyt:Parkering – inntak", "strom:Søknad om parkering – innsendt", "integrasjon:altinn"].every(folgerNokkel));
});

test("etablert bare når alt repoet sier sandkassen skal ha, er på plass", () => {
  const k = etablert(ALT());
  assert.deepEqual([k.etablert, k.mangler, k.uleste, k.neste], [true, 0, 0, null], render(k));
  assert.match(render(k), /^# Er sandkassen etablert\?\n\nSandkassen er etablert: alt repoet sier den skal ha, er på plass\. Det sier ikke at løsningen er riktig eller prøvd: det viser testrunden\./);
  assert.match(rad(k, "Kartkildene", /uttrykk/).hva, /ført med bevis 2027-03-02 \(ui\), for fila slik den er nå, ikke målt av skriptet\. losninger\/parkering\/krav\/forlop\.md, kravet veiviseren$/);
  assert.deepEqual(k.utenFil, ["`workflow` «Til en person»"], "typen står slik Neo skriver den, som kode");
  assert.deepEqual(k.deler.map((d) => d.navn), ["Integrasjonene", "Strømmene", "Filene", "Koblingene", "Kartkildene", "Evnene", "Flytene", "Veiviserne", "Stegene på kravene"]);
  assert.equal(rad(etablert({ ...ALT(), plan: [PLAN[0]], sendt: 1 }), "Filene", /uendret/).hva, "Fila i oppsett/ er i sandkasse, uendret i planen");
  assert.equal(rad(k, "Koblingene", /arkiver/).hva, "Steget arkiver (DocumasterCreateJournalEntry) i flyten «Parkering – send vedtaket» (oppsett/workflows/vedtak.yaml) er koblet til DOCUMASTER «Arkivet»");
});

const status = (k, del, re) => [rad(k, del, re).status, rad(k, del, re).hva.replace(/^.*?\)(:)? ?/, "")];
const uendret = (o) => etablert({ ...ALT(), ...o });

test("strømmene, kartkildene og veiviserne måles med svarene fra Neo", () => {
  // Strømmen: på, av, eller borte.
  const strom = (l) => uendret({ strommer: l });
  assert.deepEqual(status(strom(STROMMER), "Strømmene", /innsendt/), ["ok", "er på"]);
  assert.deepEqual(status(strom([{ ...STROMMER[0], active: false }]), "Strømmene", /innsendt/), ["mangler", "er slått av"]);
  assert.deepEqual(status(strom([{ name: STROMMER[0].name }]), "Strømmene", /innsendt/), [ULEST, "Neo svarte uten active"]);
  assert.match(rad(strom([]), "Strømmene", /innsendt/).neste, /med navnet «Søknad om parkering – innsendt» nøyaktig slik, og ta den inn i oppsett\/ \(konfig\.mjs ta-inn\)\. Planen avviser flyten til strømmen finnes$/);
  const fil = behovene({ docs: lest({ "oppsett/streams/b.yaml": "kind: stream\nspec: { name: B, active: INACTIVE }\n" }), manifester: ALLE });
  const b = (l) => rad(etablert({ behov: fil, strommer: l }), "Strømmene", /«B»/);
  assert.deepEqual([b([{ name: "B", active: false }]).status, b([{ name: "B", active: false }]).hva, b([]).neste], ["ok", "Strømmen «B» (oppsett/streams/b.yaml) er av, slik fila sier", "Gjennomfør planen (/forvaltning:gjennomfor)"]);

  // Kartkilden: bare organisasjonens egen, slått på.
  const kart = (endring) => uendret({ kartkilder: [KART[0], ...(endring ? [{ ...KART[1], ...endring }] : [])] });
  assert.deepEqual(status(kart({}), "Kartkildene", /gatenett/), ["ok", "er organisasjonens egen, og er på"]);
  assert.deepEqual(status(kart({ _isEnabled: false }), "Kartkildene", /gatenett/), ["mangler", "er slått av"]);
  assert.deepEqual(status(kart({ own: false }), "Kartkildene", /gatenett/), ["mangler", "finnes, men er ikke organisasjonens egen, og en flyt slår ikke opp i den"]);
  assert.deepEqual(status(kart(null), "Kartkildene", /gatenett/), ["mangler", "finnes ikke i sandkasse"]);
  assert.equal(rad(uendret({ kartkilder: [...KART, { ...KART[1], own: false, _isEnabled: false }] }), "Kartkildene", /gatenett/).status, "ok", "en annens kilde med samme nøkkel betyr ingenting");

  // Veiviseren: publisert, og uten endringer som ikke er det.
  const veiviser = (endring) => uendret({ veivisere: endring ? [{ ...VEIVISERE[0], ...endring }] : [] });
  assert.deepEqual(status(veiviser({}), "Veiviserne", /parkering/), ["ok", "er publisert"]);
  assert.deepEqual(status(veiviser({ isPublished: false }), "Veiviserne", /parkering/), ["mangler", "er ikke publisert"]);
  assert.deepEqual(status(veiviser({ hasUnpublishedChanges: true }), "Veiviserne", /parkering/), ["mangler", "er publisert, men har endringer som ikke er publisert"]);
  assert.deepEqual(status(veiviser(null), "Veiviserne", /parkering/), ["mangler", "finnes ikke i sandkasse"]);
  assert.equal(rad(veiviser({ caseType: { name: "Skjenking" } }), "Veiviserne", /parkering/).status, "mangler", "veiviseren til en annen sakstype med samme navn er ikke denne");
  assert.equal(rad(veiviser({ hasUnpublishedChanges: undefined }), "Veiviserne", /parkering/).status, ULEST);

  // Uten scopet er raden verken rød eller grønn, og sier hvilket scope klienten mangler. Et bevis hjelper ikke.
  const feil = { feil: "403", scope: true };
  const k = uendret({ strommer: feil, kartkilder: feil, veivisere: feil });
  assert.deepEqual([k.etablert, k.mangler, k.uleste], [false, 0, 4]);
  assert.deepEqual([["Strømmene", /innsendt/], ["Kartkildene", /gatenett/], ["Veiviserne", /parkering/]].map(([d, re]) => /scopet (\S+) \(«Se» på raden «(.+?)»/.exec(rad(k, d, re).neste).slice(1)), [["stream:read", "Dataflyt"], ["geo_source:read", "Kartkilder"], ["case_wizard:read", "Veivisere"]]);
  assert.match(rad(uendret({ kartkilder: { feil: "fetch failed" } }), "Kartkildene", /gatenett/).neste, /^Se at trappa er grønn/);
});

test("en flyt som starter på en strøm og leser en innsending, trenger at integrasjonen kan ta imot hendelser", () => {
  const uten = { ...MILJO, integrations: MILJO.integrations.map((i) => ({ ...i, capabilities: i.capabilities.map((c) => (c.key === "read_events" ? { ...c, state: "not_ready", reasons: [{ code: "missing_scopes", scopes: ["altinn:events.subscribe"] }] } : c)) })) };
  const k = uendret({ environment: uten });
  assert.deepEqual([k.etablert, rad(k, "Evnene", /lese hendelser/).status], [false, "mangler"], "strømmen og flyten er på, men ingenting kommer inn");
  const utenStrom = INNTAK.replace('"ref:stream:Søknad om parkering – innsendt"', '""');
  assert.deepEqual(behovene({ docs: lest({ "oppsett/workflows/i.yaml": utenStrom }), manifester: ALLE }).evner.map((e) => e.evne.id), ["read_submissions"]);
});

test("et steg som følger en integrasjon som ikke er i bruk, er ikke gjort", () => {
  const s = steget({ steg: "Integrasjonen lages", fields: { folger: ["integrasjon:fiks"] } });
  const ubrukt = { ...GRONN, systems: [...GRONN.systems, { system: "fiks", navn: "KS Fiks", rolle: "system", status: "ok", neste: "", hvorfor: [], ikkeIBruk: true, rader: [] }] };
  const egen = { ...ubrukt, systems: ubrukt.systems.map((x) => ({ ...x, ikkeIBruk: false })) };
  assert.equal(stegene(uendret({ integrasjoner: egen, steg: [STEGET, s] })).find((x) => /Integrasjonen lages/.test(x.hva)).status, "ok", "kundens eget system uten plugin");
  const r = stegene(uendret({ integrasjoner: ubrukt, steg: [STEGET, s] })).find((x) => /Integrasjonen lages/.test(x.hva));
  assert.deepEqual([r.status, /ikke er i bruk/.test(r.hva), /gjelder-ikke/.test(r.neste)], ["mangler", true, true]);
});

test("evnene måles med det Neo sier om integrasjonen, også når koblingen er satt i organisasjonen", () => {
  const med = (endring, plan = PLAN) => uendret({ plan, environment: { ...MILJO, integrations: MILJO.integrations.map((i) => ({ ...i, ...endring(i) })) } });
  const evne = (state, reasons = []) => (i) => ({ capabilities: i.capabilities.map((c) => (["send_correspondence", "archive"].includes(c.key) ? { ...c, state, reasons } : c)) });
  const alle = (k) => k.deler.find((d) => d.navn === "Evnene").rader.map((r) => [r.status, r.hva]);
  assert.deepEqual(alle(uendret({})), [
    ["ok", "ALTINN_APPS «Altinn test», evnen «styre abonnementet på hendelser» (oppsett/workflows/inntak.yaml bruker den) er klar, målt 2027-03-01"],
    ["ok", "ALTINN_APPS «Altinn test», evnen «lese hendelser» (oppsett/workflows/inntak.yaml bruker den) er klar, målt 2027-03-01"],
    ["ok", "ALTINN_APPS «Altinn test», evnen «lese innsendinger» (oppsett/workflows/inntak.yaml bruker den) er klar, målt 2027-03-01"],
    ["ok", "ALTINN_APPS «Altinn test», evnen «sende vedtak og meldinger» (oppsett/workflows/vedtak.yaml bruker den) er klar, målt 2027-03-01"],
    ["ok", "DOCUMASTER «Arkivet», evnen «arkivere i Documaster» (oppsett/workflows/vedtak.yaml bruker den) er klar, målt 2027-03-01"],
  ]);
  const mangler = med(evne("not_ready", [{ code: "missing_scopes", scopes: ["a", "b"] }, { code: "no_service" }, { code: "nytt" }]));
  const r = rad(mangler, "Evnene", /sende vedtak/);
  assert.deepEqual([mangler.etablert, r.status, /er ikke klar: klienten mangler a, b; ingen meldingstjeneste er valgt; Neo sier «nytt»$/.test(r.hva)], [false, "mangler", true]);
  assert.match(r.neste, /^Rett det slik oppskriften for systemet sier \(\/forvaltning:integrasjoner\)\. Mål integrasjonen på nytt i Neo-UI i sandkasse: «Verifiser» på integrasjonen/);
  const umalt = rad(med(evne("not_verified")), "Evnene", /arkivere/);
  assert.deepEqual([umalt.status, umalt.neste], ["mangler", "Mål integrasjonen på nytt i Neo-UI i sandkasse: «Test tjenestekonto» på integrasjonen"]);
  // `null` er ingen måling, aldri klar. En evne Neo ikke kjenner, og en integrasjon som ikke finnes, heller ikke.
  assert.deepEqual(alle(med(() => ({ capabilities: null }))).map(([s]) => s), Array(5).fill(ULEST));
  assert.deepEqual(alle(med(() => ({ capabilities: [] }))).map(([s]) => s), Array(5).fill(ULEST));
  assert.deepEqual(alle(uendret({ environment: { ...MILJO, integrations: [] } })).map(([s]) => s), Array(5).fill("mangler"));
  assert.deepEqual(alle(uendret({ environment: { feil: "fetch failed" } })).map(([s]) => s), Array(5).fill(ULEST));
  const ukoblet = med(() => ({}), PLAN.map((p) => ({ ...p, orgBindings: [{ nodeId: "arkiver", binding: null }] })));
  assert.match(rad(ukoblet, "Evnene", /arkivere/).hva, /et steg er ikke koblet, så evnen kan ikke leses$/);
  // Sandkassen har sin egen integrasjon i stedet for den fila navngir: planen sier hvilken, og den måles.
  const EGEN = "ref:integration:ALTINN_APPS/Altinn tt02";
  const environment = { ...MILJO, integrations: MILJO.integrations.map((i) => (i.appName === "ALTINN_APPS" ? { ...i, name: "Altinn tt02", ref: EGEN } : i)) };
  const NODE = { "workflows/inntak.yaml": "hent", "workflows/vedtak.yaml": "send" };
  const egen = PLAN.map((p) => ({ ...p, sandboxBindings: NODE[p.path] ? [{ nodeId: NODE[p.path], wanted: "ref:integration:ALTINN_APPS/Altinn test", binding: EGEN }] : [] }));
  const hos = (plan, env = environment) => alle(uendret({ plan, environment: env })).slice(0, 4);
  assert.deepEqual(hos(egen).map(([s, h]) => [s, h.split(",")[0]]), Array(4).fill(["ok", "ALTINN_APPS «Altinn tt02»"]));
  assert.deepEqual(hos(PLAN).map(([s]) => s), Array(4).fill("mangler"), "planen gir ikke stegene en annen");
  assert.deepEqual(hos({ feil: "403" }).map(([s]) => s), Array(4).fill(ULEST), "planen er ikke lest");
  const avvist = hos(PLAN.map((p) => ({ ...p, action: "rejected" })));
  assert.deepEqual([avvist.map(([s]) => s), avvist.every(([, h]) => /avvist i planen, så det er ikke avgjort/.test(h))], [Array(4).fill(ULEST), true]);
  // Neo gir `wanted` ordrett fra fila, også med liten f i %2f.
  const skrå = behovene({ docs: lest({ "oppsett/workflows/v.yaml": VEDTAK.replace("Altinn test", "A%2fB") }), manifester: ALLE });
  const skråPlan = [{ path: "workflows/v.yaml", action: "unchanged", orgBindings: [], sandboxBindings: [{ nodeId: "send", wanted: "ref:integration:ALTINN_APPS/A%2fB", binding: EGEN }] }];
  assert.match(rad(etablert({ ...ALT(), behov: skrå, plan: skråPlan, environment }), "Evnene", /sende vedtak/).hva, /^ALTINN_APPS «Altinn tt02», .* er klar/);
  const umaltEgen = { ...environment, integrations: environment.integrations.map((i) => ({ ...i, capabilities: i.capabilities.map((c) => ({ ...c, state: "not_verified" })) })) };
  assert.deepEqual(hos(egen, umaltEgen).map(([s]) => s), Array(4).fill("mangler"), "sandkassens egen må være målt");
});

test("planen: tilgangsgrupper som er andre i Neo, og funn i en fil, er ikke grønt selv om fila er uendret", () => {
  const med = (path, mer) => uendret({ plan: PLAN.map((p) => (p.path === path ? { ...p, ...mer } : p)) });
  const g = { wanted: ["Parkering"], current: [], missing: ["Parkering"], organizationGroups: [] };
  const differs = med("case-types/parkering.yaml", { kind: "caseType", accessGroups: { ...g, outcome: "differs" } });
  assert.deepEqual([differs.etablert, rad(differs, "Filene", /Tilgangsgruppene/).hva], [false, "Tilgangsgruppene på sakstypen i oppsett/case-types/parkering.yaml er andre i sandkasse (ingen) enn i fila («Parkering»), og en gjennomføring endrer dem ikke"]);
  for (const outcome of ["same", "link"]) assert.equal(med("case-types/parkering.yaml", { accessGroups: { ...g, outcome } }).etablert, true);
  assert.match(rad(med("case-types/parkering.yaml", { kind: "documentTemplate", funn: [{ regel: "x", melding: "Feltet finnes ikke" }] }), "Filene", /funn/).hva, /har 1 funn: Feltet finnes ikke$/);
});

test("det som ikke er lest eller ikke har formen, gjør aldri et bevis grønt", () => {
  // Miljøet svarte ikke: organisasjonen er ukjent, og ingen bevis kan holdes mot den. Uten en integrasjon i bruk er det
  // bare raden om organisasjonen som sier det.
  for (const environment of [null, { feil: "403" }]) {
    const k = uendret({ environment, behov: behovene({ docs: [] }), plan: [], sendt: 0, dekning: new Map() });
    assert.equal(k.etablert, false);
    assert.equal(rad(k, "Integrasjonene", /^Organisasjonen i sandkasse er ikke lest/).status, ULEST);
    assert.equal(stegene(k)[0].status, ULEST);
  }
  const tekst = steget({ fields: { miljo: { sandkasse: { status: "ferdig", bevis: "sett i UI" } } } });
  assert.equal(stegene(uendret({ steg: [tekst] }))[0].status, "bevis");
  // Neo teller funn i en flyt som er på.
  assert.match(rad(uendret({ flyter: FLYTER.map((f) => ({ ...f, antallFunn: 2 })) }), "Flytene", /vedtak/).hva, /er på, men har funn: 2 funn$/);
  // Et prøvesvar i sandkassen dekker et funn planen fortsatt har: tallet fra Neo gjelder. Uten tallet gjelder planen.
  const medFunn = (flyter) => rad(uendret({ flyter, plan: PLAN.map((p) => ({ ...p, funn: [{ melding: "mangler utdata" }] })) }), "Flytene", /send vedtaket/);
  assert.equal(medFunn(FLYTER).status, "ok");
  assert.match(medFunn(FLYTER.map(({ antallFunn, ...f }) => f)).hva, /har funn: mangler utdata$/);
  // Organisasjonen mangler funksjonen: et scope hjelper ikke.
  assert.match(rad(uendret({ kartkilder: { feil: "403", scope: false, funksjon: true } }), "Kartkildene", /gatenett/).neste, /mangler funksjonen/);
});

test("kartkilder en flyt regner ut: et bevis står inn, og bærer fingeravtrykket av fila", () => {
  // Skriptet skriver ut nøyaktig verdien som skal føres, med organisasjonen.
  const uten = etablert({ ...ALT(), dekning: new Map(), steg: [] });
  assert.deepEqual([uten.etablert, uten.mangler, uten.uleste], [false, 0, 1]);
  assert.match(rad(uten, "Kartkildene", /uttrykk/).neste, new RegExp(`dekker: \\["kartkilder:oppsett/workflows/inntak\\.yaml@${I}"\\], org: ${ORG}$`));
  assert.match(render(uten), new RegExp(`Beviset føres med dekker: \\["kartkilder:oppsett/workflows/inntak\\.yaml@${I}"\\], org: ${ORG}`));

  // Fila endres: beviset har fingeravtrykket av den gamle, også når det er ført samme dag.
  const ny = INNTAK.replace("tabell:rad.kilde", "tabell:rad.kart");
  const endret = { ...ALT(), behov: behovene({ docs: lest({ ...FILER, "oppsett/workflows/inntak.yaml": ny }), manifester: ALLE }) };
  const v = rad(etablert(endret), "Kartkildene", /uttrykk/);
  assert.equal(v.status, ULEST);
  assert.match(v.hva, new RegExp(`beviset gjelder en annen versjon av fila \\(fingeravtrykket ${I}; fila har nå ${avtrykk(ny)}\\), så det gjelder ikke`));
  // Et nytt bevis ved siden av det gamle gjør raden grønn igjen: rekkefølgen og datoen betyr ingenting.
  const nytt = steget({ krav: "ny", fields: bevis([`kartkilder:oppsett/workflows/inntak.yaml@${avtrykk(ny)}`]) });
  assert.equal(etablert({ ...endret, dekning: dekningen({ steg: [nytt, STEGET], org: ORG }) }).etablert, true);
  assert.match(rad(etablert({ ...ALT(), dekning: dekningen({ steg: [steget({ fields: bevis(["kartkilder:oppsett/workflows/inntak.yaml"]) })], org: ORG }) }), "Kartkildene", /uttrykk/).hva, /beviset har ikke fingeravtrykket av fila, så det gjelder ikke/);

  // Et bevis som sier at steget ikke kan verifiseres, dekker ingenting, og et steg som ikke er ferdig, heller ikke.
  const med = (sandkasse) => dekningen({ steg: [steget({ fields: { miljo: { sandkasse } } })] });
  const dekker = [`kartkilder:a.yaml@${I}`];
  assert.equal(med({ status: "ferdig", bevis: { dato: "2027-03-02", hvordan: "kan-ikke", hva: "x", dekker } }).size, 0);
  assert.equal(med({ status: "i-gang", bevis: { dato: "2027-03-02", hvordan: "ui", hva: "x", dekker } }).size, 0);
  assert.equal(dekningen({ steg: [STEGET], miljo: "produksjon" }).size, 0, "et bevis i sandkassen gjelder ikke produksjonen");
});

test("sandkassen er laget på nytt: ingen bevis fra den gamle gjelder i den nye", () => {
  const kjor = (environment) => etablert({ ...ALT(), environment, dekning: dekningen({ steg: [STEGET], org: orgen(environment) }) });
  assert.equal(kjor(MILJO).etablert, true);
  // Samme navn og samme klient, men en ny organisasjon, eller en ny kloning i den samme.
  for (const ny of [{ ...MILJO, organization: { ...MILJO.organization, id: "org-2" } }, { ...MILJO, clone: { runId: "kloning-2", status: "SUCCEEDED" } }, { ...MILJO, clone: null }]) {
    const k = kjor(ny);
    assert.equal(k.etablert, false);
    assert.equal(rad(k, "Kartkildene", /uttrykk/).status, ULEST);
    const r = stegene(k)[0];
    assert.deepEqual([r.status, /er ferdig i sandkasse, men beviset gjelder ikke: det ble ført i en annen organisasjon i Neo, eller før sandkassen ble laget på nytt$/.test(r.hva)], ["bevis", true]);
    assert.match(r.neste, new RegExp(`org: ${orgen(ny)} \\}$`));
  }
  // Et bevis som ikke sier hvor det ble ført, gjelder ikke.
  const uten = steget({ fields: { miljo: { sandkasse: { status: "ferdig", bevis: { dato: "2027-03-02", hvordan: "ui", hva: "x" } } } } });
  assert.match(stegene(etablert({ ...ALT(), steg: [uten] }))[0].hva, /beviset gjelder ikke: det sier ikke hvilken organisasjon i Neo det ble ført i \(org\)$/);
  // Sier Neo ikke hvilken organisasjon det er, kan bevisene ikke holdes mot den: aldri grønt.
  const ukjent = kjor({ ...MILJO, organization: undefined });
  assert.deepEqual([ukjent.etablert, rad(ukjent, "Integrasjonene", /uten organisasjonen/).status], [false, ULEST]);
});

test("et manifest som ikke sier evnene sine, kan ikke avgjøres, og er aldri grønt", () => {
  // En systemplugin fra før feltet fantes: flytene kaller med typen, og manifestet har ikke nøkkelen.
  const { evner: _, ...oppforing } = ALLE.altinn.integrasjoner[0];
  const eldre = behovene({ docs: lest(FILER), manifester: { ...ALLE, altinn: { ...ALLE.altinn, integrasjoner: [oppforing] } } });
  assert.deepEqual(eldre.evner.map((e) => e.type), ["DOCUMASTER"]);
  assert.deepEqual(eldre.uavklart, [{ type: "ALTINN_APPS", files: ["oppsett/workflows/inntak.yaml", "oppsett/workflows/vedtak.yaml"], plugin: "altinn" }]);
  const k = etablert({ ...ALT(), behov: eldre });
  const r = rad(k, "Evnene", /ALTINN_APPS/);
  assert.deepEqual([k.etablert, r.status, r.hva, r.neste], [false, ULEST, "Evnene til ALTINN_APPS (oppsett/workflows/inntak.yaml, oppsett/workflows/vedtak.yaml kaller med den) kan ikke avgjøres: pluginen altinn sier ikke evnene sine", "Oppdater pluginen altinn (/forvaltning:oppdater), og kjør på nytt"]);
  assert.equal(rad(k, "Evnene", /Ingen flyt bruker/), undefined, "raden sier aldri «ingen evner» når den ikke vet");
  // Ingen plugin har typen, heller ikke som koblingen er satt i organisasjonen.
  const { documaster: __, ...uten } = ALLE;
  assert.deepEqual(behovene({ docs: lest(FILER), manifester: uten }).uavklart, [{ type: "DOCUMASTER", files: ["oppsett/workflows/vedtak.yaml"], plugin: null }]);
  assert.match(rad(etablert({ ...ALT(), behov: behovene({ docs: lest(FILER), manifester: uten }) }), "Evnene", /DOCUMASTER/).hva, /kan ikke avgjøres: ingen plugin kjenner typen$/);
  // En tom liste sier «ingen»: det er grønt.
  assert.equal(rad(etablert({ ...ALT(), behov: behovene({ docs: lest({ "oppsett/workflows/v.yaml": VEDTAK }), manifester: { ...ALLE, altinn: { ...ALLE.altinn, integrasjoner: [{ ...oppforing, evner: [] }] }, documaster: { ...ALLE.documaster, integrasjoner: ALLE.documaster.integrasjoner.map((o) => ({ ...o, evner: [] })) } } }) }), "Evnene", /Ingen flyt bruker/).status, "ok");
});

test("flytene: på, med versjonen i fila og hendelsene sine; ellers sier raden hva som er i veien", () => {
  const med = (endring) => etablert({ ...ALT(), flyter: FLYTER.map((f) => (f.name === "Parkering – send vedtaket" ? { ...f, ...endring } : f)) });
  const utkast = rad(med({ status: "DRAFT", published: false }), "Flytene", /send vedtaket/);
  assert.equal(utkast.status, "mangler");
  assert.match(utkast.hva, /er et utkast, aldri slått på\. 1 stegtype har koblingen til integrasjonen satt i organisasjonen \(integrationId: org\), og må kobles der før flyten kan slås på: DocumasterCreateJournalEntry$/);
  assert.match(utkast.neste, /^Sett opp integrasjonen stegene trenger, koble stegene til den i Neo-UI, og slå flyten på med bryteren i lista over flyter i sandkasse$/);
  assert.match(rad(med({ status: "DRAFT", published: true, antallFunn: 2 }), "Flytene", /send vedtaket/).hva, /er slått av, med 2 funn i editoren/);
  assert.match(rad(med({ hasDraft: true }), "Flytene", /send vedtaket/).hva, /er på, men har endringer i Neo som ikke er publisert$/);
  assert.match(rad(med({ notReceiving: { kind: "stream_off", streamName: "Innsendt" } }), "Flytene", /send vedtaket/).hva, /får ingen hendelser: strømmen «Innsendt» er slått av$/);
  assert.match(rad(med({ status: undefined }), "Flytene", /send vedtaket/).hva, /Neo svarte uten status og published$/);
  const borte = etablert({ ...ALT(), flyter: [FLYTER[0]] });
  assert.match(rad(borte, "Flytene", /send vedtaket/).hva, /finnes ikke i sandkasse$/);
  assert.equal(rad(etablert({ ...ALT(), flyter: [...FLYTER, FLYTER[0]] }), "Flytene", /inntak/).status, "mangler", "to flyter med samme navn");
  const scope = etablert({ ...ALT(), flyter: { feil: "GET /api/workflows → 403: mangler scope", scope: true } });
  assert.deepEqual([rad(scope, "Flytene", /ikke lest/).status, rad(scope, "Flytene", /ikke lest/).neste], [ULEST, "Maskinklienten mangler scopet workflow:read («Se» på raden «Saksoppsett og flyter» under API-klienter i Neo). Gjør det trappa sier i trinn 4 (check-setup.mjs), og kjør på nytt"]);
});

test("integrasjonene, strømmene og filene: det første som ikke er grønt, er neste steg", () => {
  const en = { system: "documaster", navn: "Documaster", rolle: "system", status: "mangler", neste: "Sett documaster.utsteder", hvorfor: ["x"], rader: [{ hva: "a", status: "mangler" }, { hva: "b", status: "ok" }] };
  const rod = { systems: [...GRONN.systems, en], ukjente: [], merknader: [] };
  const k = etablert({ ...ALT(), integrasjoner: rod, strommer: [], plan: [{ path: "workflows/inntak.yaml", action: "rejected", reasons: ["definition, node hendelse, streamId: stream «Søknad om parkering – innsendt» finnes ikke i sandboxen."] }, { path: "workflows/vedtak.yaml", action: "create" }, { path: "case-types/parkering.yaml", action: "update" }], sendt: 3 });
  assert.equal(k.etablert, false);
  assert.deepEqual(k.neste, { del: "Integrasjonene", hva: "Documaster (documaster): 1 rad er ikke grønn i oversikten", gjor: "Sett documaster.utsteder" });
  assert.match(rad(etablert({ ...ALT(), integrasjoner: { ...rod, systems: [{ ...en, rader: [...en.rader, { hva: "c", status: "bevis" }] }] } }), "Integrasjonene", /Documaster/).hva, /: 2 rader er ikke grønne i oversikten$/);
  assert.match(rad(k, "Strømmene", /innsendt/).hva, /finnes ikke i sandkasse$/);
  assert.match(rad(k, "Strømmene", /innsendt/).neste, /Planen avviser flyten til strømmen finnes$/);
  assert.match(rad(k, "Filene", /avvist/).hva, /^oppsett\/workflows\/inntak\.yaml er avvist i planen: definition, node hendelse/);
  assert.match(rad(k, "Filene", /er ikke i sandkasse/).hva, /^1 fil er ikke i sandkasse \(oppsett\/workflows\/vedtak\.yaml\)$/);
  assert.match(rad(k, "Filene", /ulik/).hva, /^1 fil er ulik i repoet og i sandkasse/);
  const ulest = etablert({ ...ALT(), strommer: { feil: "fetch failed" }, plan: { feil: "fetch failed" }, integrasjoner: null });
  assert.deepEqual([rad(ulest, "Filene", /ikke lest/).status, rad(ulest, "Strømmene", /innsendt/).status, rad(ulest, "Integrasjonene", /ikke lest/).status], [ULEST, ULEST, ULEST], "det som ikke er lest, er aldri grønt");
  const tom = etablert({ behov: behovene({ docs: [] }), integrasjoner: { systems: [], ukjente: [], merknader: [] }, eksport: { ok: true, files: [], notExported: [] }, plan: [], flyter: null });
  assert.equal(tom.etablert, false, "uten filer og uten neo.iBruk sier repoet ikke hva sandkassen skal ha");
  assert.equal(rad(tom, "Filene", /Ingen filer/).hva, "Ingen filer i oppsett/, og neo.iBruk sier ingenting: repoet sier ikke ennå hva som skal stå i sandkassen");
});

test("et repo uten filer, men med neo.iBruk, måles på det det har", () => {
  const uten = { behov: behovene({ docs: [] }), eksport: { ok: true, files: [], notExported: [] }, plan: [], sendt: 0, flyter: null, erklart: 1, environment: MILJO };
  const entra = (status, rader = []) => ({ systems: [{ system: "entra", navn: "Microsoft Entra ID", rolle: "system", status, neste: "Lag appregistreringen", hvorfor: ["ENTRA_ID: neo.iBruk.innlogging i .claude/neo.config.json sier det"], rader }], ukjente: [], merknader: [] });
  const ok = etablert({ ...uten, integrasjoner: entra("ok") });
  assert.deepEqual([ok.etablert, rad(ok, "Filene", /Ingen filer/).status, rad(ok, "Filene", /Ingen filer/).hva], [true, "info", "Ingen filer i oppsett/: sandkasse måles på det neo.iBruk i .claude/neo.config.json sier"]);
  const rod = etablert({ ...uten, integrasjoner: entra("mangler", [{ hva: "a", status: "mangler" }]) });
  assert.deepEqual([rod.etablert, rod.neste.del, rod.neste.gjor], [false, "Integrasjonene", "Lag appregistreringen"]);
});

test("filer som bare finnes i sandkassen, er til informasjon og gjør ikke tilstanden rød", () => {
  const stier = Object.keys(FILER).map((p) => p.replace("oppsett/", ""));
  const eksport = { ...EKSPORT, files: [...stier.map((path) => ({ path })), { path: "workflows/laget-i-neo.yaml" }, { path: "inbox-tags/standard.yaml" }] };
  const k = etablert({ ...ALT(), eksport, stier });
  assert.deepEqual([k.etablert, k.bareINeo], [true, ["inbox-tags/standard.yaml", "workflows/laget-i-neo.yaml"]]);
  assert.match(render(k), /\nℹ️ Sandkassen har 2 filer som ikke står i oppsettet: inbox-tags\/standard\.yaml, workflows\/laget-i-neo\.yaml\. Det er standardoppsettet, eller noe som er laget i Neo\. «node konfig\.mjs forskjell» lister dem, og «ta-inn» tar inn dem som hører til oppsettet\.\n/);
  assert.deepEqual(etablert({ ...ALT(), eksport: { ...EKSPORT, files: stier.map((path) => ({ path })) }, stier }).bareINeo, []);
  assert.deepEqual(etablert({ ...ALT(), eksport: { feil: "fetch failed" }, stier }).bareINeo, [], "ikke lest: ingenting sies");
});

test("filene: grønt bare når planen svarer «unchanged» for hver fil som ble sendt", () => {
  const filene = (plan, sendt = plan.length) => etablert({ ...ALT(), plan, sendt }).deler.find((d) => d.navn === "Filene").rader.map((r) => [r.status, r.hva]);
  assert.deepEqual(filene(PLAN), [["ok", "Alle 4 filene i oppsett/ er i sandkasse, uendret i planen"]]);
  // Planen svarer for færre filer enn det ble sendt: resten er ikke målt.
  assert.deepEqual(filene(PLAN.slice(0, 3), 4), [["mangler", "Planen svarte for 3 filer, og 4 ble sendt fra oppsett/"]]);
  assert.deepEqual(filene(PLAN, null), [["mangler", "Planen svarte for 4 filer, og et ukjent antall ble sendt fra oppsett/"]]);
  // En action skriptet ikke kjenner, eller ingen, er aldri «uendret».
  assert.deepEqual(filene([PLAN[0], { path: "a.yaml", action: "delete" }, { path: "b.yaml" }, null]), [
    ["mangler", "oppsett/a.yaml: planen svarte «delete», som skriptet ikke kjenner"],
    ["mangler", "oppsett/b.yaml: planen svarte «uten action», som skriptet ikke kjenner"],
    ["mangler", "oppsett/en fil uten sti: planen svarte «uten action», som skriptet ikke kjenner"],
  ]);
  assert.equal(etablert({ ...ALT(), plan: PLAN.map((p, i) => (i ? p : { ...p, action: "error" })) }).etablert, false);
});

test("koblingene: et steg med integrationId: org er koblet når planen sier det, ikke når typen finnes", () => {
  // To steg med koblingen i organisasjonen, i hver sin flyt.
  const filer = { ...FILER, "oppsett/workflows/inntak.yaml": INNTAK.replace('"ref:integration:ALTINN_APPS/Altinn test"', "org") };
  const behov = behovene({ docs: lest(filer), manifester: ALLE });
  const plan = (inntak, vedtak) => PLAN.map((p) => (p.path === "workflows/inntak.yaml" ? { ...p, ...inntak } : p.path === "workflows/vedtak.yaml" ? { ...p, ...vedtak } : p));
  // Fila er endret, så beviset for kartkildene i den føres med det nye fingeravtrykket.
  const s = steget({ fields: bevis([`kartkilder:oppsett/workflows/inntak.yaml@${avtrykk(filer["oppsett/workflows/inntak.yaml"])}`]) });
  const environment = { ...MILJO, integrations: [...MILJO.integrations, integrasjon("ALTINN_APPS", "Altinn/test", klar("read_submissions", "manage_subscriptions", "read_events"))] };
  const alt = { ...ALT(), behov, environment, dekning: dekningen({ steg: [s], org: ORG }), steg: [s] };
  const kjor = (p) => etablert({ ...alt, plan: p });
  const koblingene = (k) => k.deler.find((d) => d.navn === "Koblingene").rader.map((r) => [r.status, r.hva]);
  const HENT = "Steget hent (AltinnGetSubmission) i flyten «Parkering – inntak» (oppsett/workflows/inntak.yaml)";
  const ARKIVER = "Steget arkiver (DocumasterCreateJournalEntry) i flyten «Parkering – send vedtaket» (oppsett/workflows/vedtak.yaml)";
  const koblet = { orgBindings: [{ nodeId: "hent", binding: "ref:integration:ALTINN_APPS/Altinn%2Ftest" }] };
  const ukoblet = { orgBindings: [{ nodeId: "arkiver", binding: null }] };

  const begge = kjor(plan(koblet, {}));
  assert.deepEqual(koblingene(begge), [["ok", `${HENT} er koblet til ALTINN_APPS «Altinn/test»`], ["ok", `${ARKIVER} er koblet til DOCUMASTER «Arkivet»`]]);
  assert.equal(begge.etablert, true, render(begge));
  // Ett steg står ukoblet: rødt, med flyten og steget, også når en integrasjon av typen finnes i sandkassen.
  const en = kjor(plan(koblet, ukoblet));
  assert.deepEqual(koblingene(en), [["ok", `${HENT} er koblet til ALTINN_APPS «Altinn/test»`], ["mangler", `${ARKIVER} er ikke koblet til en integrasjon i organisasjonen`]]);
  assert.deepEqual([en.etablert, en.neste.del, en.neste.gjor], [false, "Koblingene", "Koble steget til en integrasjon av typen DOCUMASTER i flyten i Neo-UI i sandkasse. Mangler integrasjonen, sier oversikten over integrasjonene hva den trenger"]);
  assert.deepEqual(koblingene(kjor(plan({ orgBindings: [{ nodeId: "hent", binding: null }] }, ukoblet))).map(([st]) => st), ["mangler", "mangler"]);
  // Planen sier ikke koblingen: aldri grønt.
  assert.deepEqual(koblingene(kjor(plan({ orgBindings: [] }, { orgBindings: undefined }))), [["ulest", `${HENT}: planen sier ikke koblingen`], ["ulest", `${ARKIVER}: planen sier ikke koblingen`]]);
  assert.deepEqual(koblingene(kjor(plan(koblet, { action: "rejected", reasons: ["x"], orgBindings: undefined })))[1], ["ulest", `${ARKIVER}: planen sier ikke koblingen, fordi fila er avvist`]);
  assert.deepEqual(koblingene(kjor({ feil: "fetch failed" })).map(([st, hva]) => [st, /planen er ikke lest/.test(hva)]), [["ulest", true], ["ulest", true]]);
  // Ingen flyt har et slikt steg.
  const ingen = behovene({ docs: lest({ "oppsett/workflows/inntak.yaml": INNTAK }), manifester: ALLE });
  assert.deepEqual(koblingene(etablert({ ...ALT(), behov: ingen, plan: [PLAN[0]], sendt: 1 })), [["ok", "Ingen flyt har et steg med koblingen satt i organisasjonen"]]);
});

test("ført som ferdig uten at det kan verifiseres: stopper ikke tilstanden, men er aldri grønt uten forbehold", () => {
  const kanIkke = { miljo: { sandkasse: { status: "ferdig", bevis: { dato: "2027-03-02", hvordan: "kan-ikke", hva: "Avtalen ligger hos kunden", org: ORG } } } };
  const s = steget({ krav: "avtale", steg: "Avtalen med leverandøren er inngått", fields: kanIkke });
  const k = etablert({ ...ALT(), steg: [STEGET, s] });
  const r = rad(k, "Stegene på kravene", /Avtalen/);
  assert.deepEqual([r.status, r.hva], ["forbehold", "«Avtalen med leverandøren er inngått» (losninger/parkering/krav/forlop.md, kravet avtale) er ført som ferdig i sandkasse, men kan ikke verifiseres: Avtalen ligger hos kunden"]);
  assert.deepEqual([k.etablert, k.forbehold, k.mangler, k.uleste], [true, 1, 0, 0]);
  assert.match(render(k), /^# Er sandkassen etablert\?\n\nSandkassen er etablert: alt repoet sier den skal ha, er på plass, og 1 er ført uten at det kan verifiseres\. Det sier ikke/);
  assert.match(render(k), /\n- ❔ «Avtalen med leverandøren er inngått»/);
  assert.match(render(k), /❔ ført uten at det kan verifiseres · ℹ️ til informasjon$/);
  // En oppgave hos kunden på samme måte: parten er ikke grønn uten forbehold.
  const altinn = { ...GRONN.systems[0], rader: [{ hva: "altinn/avtale er ført som ferdig i sandkasse, men kan ikke verifiseres: x", status: "forbehold" }] };
  const to = etablert({ ...ALT(), integrasjoner: { ...GRONN, systems: [altinn] }, steg: [STEGET, s], plan: PLAN.map((p) => (p.path === "workflows/vedtak.yaml" ? { ...p, orgBindings: [{ nodeId: "arkiver", binding: null }] } : p)) });
  assert.deepEqual([rad(to, "Integrasjonene", /Altinn/).status, rad(to, "Integrasjonene", /Altinn/).hva], ["forbehold", "Altinn (altinn): 1 steg er ført som ferdig uten at det kan verifiseres"]);
  assert.match(render(to), /Sandkassen er ikke etablert: 1 mangler, 1 kan ikke leses, og 2 er ført uten at de kan verifiseres\./);
  // Et bevis ett annet sted i gruppa er fortsatt grønt, og et steg som følger raden, får forbeholdet med seg.
  const medBevis = steget({ krav: "avtale-2", steg: "Avtalen med leverandøren er inngått", fields: bevis() });
  assert.equal(rad(etablert({ ...ALT(), steg: [STEGET, s, medBevis] }), "Stegene på kravene", /Avtalen/).status, "ok");
  const folger = steget({ krav: "f", steg: "Altinn er koblet til", fields: { folger: ["integrasjon:altinn"] } });
  const f = rad(etablert({ ...ALT(), integrasjoner: { ...GRONN, systems: [altinn] }, steg: [STEGET, folger] }), "Stegene på kravene", /Altinn er koblet/);
  assert.deepEqual([f.status, /følger integrasjon:altinn, som er ført uten at det kan verifiseres$/.test(f.hva)], ["forbehold", true]);
});

test("integrationId: org på en stegtype kopien av Neos typer ikke har: raden kan ikke avgjøres", () => {
  const ukjente = [{ ref: "steg-ukjent:DocumasterNyttSteg", hva: "steget DocumasterNyttSteg med integrationId: org", avgjores: false, files: ["oppsett/workflows/b.yaml"], hvor: "oppsett/workflows/b.yaml" }];
  const k = etablert({ ...ALT(), integrasjoner: { ...GRONN, ukjente } });
  const r = rad(k, "Integrasjonene", /DocumasterNyttSteg/);
  assert.deepEqual([k.etablert, r.status, r.hva, r.neste], [false, ULEST, "Steget DocumasterNyttSteg med integrationId: org (oppsett/workflows/b.yaml): kan ikke avgjøres hvilken integrasjon steget bruker: stegtypen står ikke i kopien av Neos typer i pluginen forvaltning", "Oppdater pluginen forvaltning (/forvaltning:oppdater), og kjør på nytt"]);
  // Uten en eneste part i oversikten sier raden heller ikke «ingen fil bruker en integrasjon».
  const bare = etablert({ ...ALT(), integrasjoner: { systems: [], ukjente, merknader: [] } });
  assert.deepEqual(bare.deler.find((d) => d.navn === "Integrasjonene").rader.map((x) => x.status), [ULEST]);
});

test("stegene på kravene: gjort med bevis, eller ikke et steg i miljøet; et steg uten bevis er ikke ferdig", () => {
  const steg = [STEGET, steget({ krav: "team", file: "losninger/parkering/krav/roller.md", steg: "Teamet settes opp" }), steget({ krav: "frist", file: "f.md", steg: "Varslingen settes", fields: { miljo: { sandkasse: { status: "ferdig" } } } }), steget({ krav: "prod", file: "f.md", steg: "Kilden lages i produksjonen", fields: { miljo: { sandkasse: { status: "gjelder-ikke", hvorfor: "Gjelder produksjonen" } } } })];
  const k = etablert({ ...ALT(), steg });
  assert.deepEqual(["Teamet", "Varslingen", "Kilden", "Veiviseren"].map((n) => rad(k, "Stegene på kravene", new RegExp(n)).status), ["mangler", "bevis", "info", "ok"]);
  assert.equal(rad(k, "Stegene på kravene", /Teamet/).hva, "«Teamet settes opp» (losninger/parkering/krav/roller.md, kravet team) er ikke ført som gjort i sandkasse");
  assert.equal(rad(k, "Stegene på kravene", /Varslingen/).neste, "Verifiser steget i Neo: les at det er gjort, og før beviset under miljo.sandkasse på steget: { dato, hvordan, hva, org: org-1/kloning-1 }", "et steg på et krav har ingen oppskrift");
  assert.equal(rad(k, "Stegene på kravene", /Kilden/).hva, "«Kilden lages i produksjonen» (f.md, kravet prod) gjelder ikke i sandkasse: Gjelder produksjonen");
  assert.deepEqual([k.etablert, k.mangler], [false, 2]);
});

test("det samme steget: ett steg i én løsning og i felles, aldri på tvers av to løsninger", () => {
  const tekst = "Teamet settes opp i Neo";
  const a = (fields = {}) => steget({ krav: "team", file: "losninger/parkering/krav/roller.md", sted: "parkering", steg: tekst, fields });
  const b = (fields = {}) => steget({ krav: "team", file: "losninger/skjenking/krav/roller.md", sted: "skjenking", steg: tekst, fields });
  const f = (fields = {}) => steget({ krav: "team-felles", file: "felles/krav/roller.md", sted: "felles", felles: true, steg: tekst, fields });
  const rader = (steg) => stegene(etablert({ ...ALT(), steg: [STEGET, ...steg] })).filter((r) => /Teamet/.test(r.hva)).map((r) => [r.status, r.hva.replace(`«${tekst}» `, "")]);

  // Beviset i den ene løsningen gjelder ikke den andre: to rader, og den uten bevis mangler.
  assert.deepEqual(rader([a(bevis()), b()]), [
    ["ok", "(losninger/parkering/krav/roller.md, kravet team)"],
    ["mangler", "(losninger/skjenking/krav/roller.md, kravet team) er ikke ført som gjort i sandkasse"],
  ]);
  // Et steg i felles er det samme som steget i hver løsning: beviset i felles gjelder begge, og står ikke som egen rad.
  assert.deepEqual(rader([a(), b(), f(bevis())]).map(([s]) => s), ["ok", "ok"]);
  assert.match(rader([a(), b(), f(bevis())])[1][1], /^\(losninger\/skjenking\/krav\/roller\.md, kravet team; felles\/krav\/roller\.md, kravet team-felles\)$/);
  // Beviset i en løsning gjelder ikke en annen løsning gjennom felles.
  assert.deepEqual(rader([a(bevis()), b(), f()]).map(([s]) => s), ["ok", "mangler"]);
  // Et steg i felles uten samme tekst i en løsning står for seg.
  assert.deepEqual(rader([f()]), [["mangler", "(felles/krav/roller.md, kravet team-felles) er ikke ført som gjort i sandkasse"]]);

  // I én gruppe: et bevis ett sted gjør raden grønn. Ellers vinner den dårligste statusen.
  const c = (fields) => steget({ krav: "tilgang", file: "losninger/parkering/krav/roller.md", sted: "parkering", steg: tekst, fields });
  const gjelderIkke = { miljo: { sandkasse: { status: "gjelder-ikke", hvorfor: "Piloten har ett team" } } };
  const utenBevis = { miljo: { sandkasse: { status: "ferdig" } } };
  assert.deepEqual(rader([a(), c(bevis())]).map(([s]) => s), ["ok"]);
  assert.deepEqual(rader([a(gjelderIkke), c(utenBevis)]).map(([s]) => s), ["bevis"], "gjelder-ikke på ett krav vinner ikke over ferdig uten bevis på et annet");
  assert.deepEqual(rader([a(gjelderIkke), c()]).map(([s]) => s), ["mangler"]);
  assert.deepEqual(rader([a(gjelderIkke), c(gjelderIkke)]).map(([s]) => s), ["info"]);
  assert.match(stegene(etablert({ ...ALT(), steg: [STEGET, a(), c()] })).find((r) => /Teamet/.test(r.hva)).neste, /Står steget på flere krav i løsningen, føres det ett sted$/);
});

test("et steg som er det samme som en rad skriptet måler, følger raden i stedet for å gjenta den", () => {
  const folger = (nokler, mer = {}) => steget({ krav: "inn", steg: "Strømmen «Søknad om parkering – innsendt» lages, og inntaket slås på", fields: { folger: nokler, ...mer } });
  const kjor = (steg, o = {}) => stegene(etablert({ ...ALT(), ...o, steg: [STEGET, steg] })).find((r) => /Strømmen/.test(r.hva));
  const begge = ["strom:Søknad om parkering – innsendt", "flyt:Parkering – inntak"];

  // Grønt når radene er grønne, uten eget bevis.
  const ok = kjor(folger(begge));
  assert.deepEqual([ok.status, ok.hva], ["ok", "«Strømmen «Søknad om parkering – innsendt» lages, og inntaket slås på» (losninger/parkering/krav/forlop.md, kravet inn) følger strom:Søknad om parkering – innsendt, flyt:Parkering – inntak"]);
  // Steget har statusen til den dårligste raden, med radens neste steg.
  const av = kjor(folger(begge), { flyter: [{ ...FLYTER[0], status: "DRAFT", published: false }, FLYTER[1]] });
  assert.deepEqual([av.status, av.neste], ["mangler", "Slå flyten på med bryteren i lista over flyter i sandkasse"]);
  assert.match(av.hva, /følger flyt:Parkering – inntak, som mangler$/);
  // En rad som ikke kan leses, gir et steg som ikke kan leses; et bevis for raden gjør begge grønne.
  const kart = steget({ krav: "inn", steg: "Strømmen og kartkildene", fields: { folger: ["kartkilder:oppsett/workflows/inntak.yaml"] } });
  assert.equal(kjor(kart).status, "ok");
  assert.equal(kjor(kart, { dekning: new Map() }).status, ULEST);
  // En nøkkel som ikke er en rad, er rød, og sier radene som finnes.
  const feil = kjor(folger(["flyt:Parkering – inntaket"]));
  assert.deepEqual([feil.status, /følger flyt:Parkering – inntaket, som ikke er en rad her$/.test(feil.hva), /Radene: integrasjon:altinn, strom:Søknad om parkering – innsendt, /.test(feil.neste)], ["mangler", true, true]);
  // Et steg som ikke er et steg i miljøet, er fortsatt gjelder-ikke.
  assert.equal(kjor(folger(begge, { miljo: { sandkasse: { status: "gjelder-ikke", hvorfor: "Strømmen lages i produksjonen" } } })).status, "info");

  // Forslaget: bare når teksten nevner slaget og hele navnet på noe skriptet måler. Ellers ingenting.
  assert.deepEqual(forslag("Strømmen «Søknad om parkering – innsendt» lages. Flyten «Parkering – inntak» slås på. Veiviseren «Søknad om parkering» publiseres", BEHOV), ["strom:Søknad om parkering – innsendt", "flyt:Parkering – inntak", "veiviser:parkering"]);
  assert.deepEqual(forslag("Flytene aktiveres i sandkassen", BEHOV), []);
  assert.deepEqual(forslag("Integrasjonen bindes til stegene i «Parkering – inntak»", BEHOV), [], "navnet uten slaget er ikke nok");
  assert.deepEqual(forslag("Strømmen «Søknad om parkering» lages", BEHOV), [], "et annet navn");
  const uten = kjor(steget({ krav: "inn", steg: "Strømmen «Søknad om parkering – innsendt» lages under integrasjonen" }));
  assert.match(uten.neste, /eller status: gjelder-ikke med hvorfor\. Teksten nevner strom:Søknad om parkering – innsendt, som skriptet måler: er steget det samme som raden, før folger: \["strom:Søknad om parkering – innsendt"\] på steget i stedet\.$/);
  assert.doesNotMatch(stegene(etablert({ ...ALT(), steg: [STEGET, steget({ krav: "t", steg: "Teamet settes opp" })] })).find((r) => /Teamet/.test(r.hva)).neste, /folger/);
});

test("et repo på en eldre mal: det første er å oppdatere repoet, og ingen rad ber om en form repoet ikke godtar", () => {
  const bak = { hva: "mal", repo: "0.13.0", plugin: "0.14.0" };
  const k = etablert({ ...ALT(), dekning: new Map(), bak, steg: [steget({ krav: "t", steg: "Strømmen «Søknad om parkering – innsendt» lages" }), steget({ krav: "f", steg: "Varslingen settes", fields: { miljo: { sandkasse: { status: "ferdig" } } } })] });
  assert.equal(k.etablert, false);
  assert.deepEqual(k.neste, { del: "Repoet", hva: "Repoet er på malen 0.13.0, og pluginen er laget for 0.14.0. Sjekken i repoet godtar ikke formen bevisene og stegene føres i", gjor: "Oppdater repoet (/forvaltning:oppdater), og kjør på nytt" });
  const neste = k.deler.flatMap((d) => d.rader).map((r) => r.neste).filter(Boolean);
  assert.ok(neste.length > 3);
  for (const n of neste) assert.doesNotMatch(n, /dekker|folger|miljo\.|org:/, n);
  assert.match(rad(k, "Kartkildene", /uttrykk/).neste, /slått på \(«Kartlag» i Neo-UI i sandkasse\)\. Oppdater repoet først \(\/forvaltning:oppdater\): beviset føres i en form repoet får med oppdateringen\.$/);
  assert.equal(rad(k, "Stegene på kravene", /Strømmen/).neste, "Oppdater repoet først (/forvaltning:oppdater) før status og bevis føres på steget");
  assert.match(rad(etablert({ ...ALT(), bak: { hva: "sjekk", repo: "4.8.0", plugin: "4.9.0" } }), "Repoet", /Repoet/).hva, /^Repoet er på sjekken 4\.8\.0/);
  assert.equal(etablert(ALT()).deler[0].navn, "Integrasjonene", "i takt: ingen rad om repoet");
});

test("skriptet leser repoet og sandkassen, og gir exit 0 bare når alt er grønt", async () => {
  const root = mkdtempSync(join(tmpdir(), "etablert-"));
  const skriv = (p, t) => {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), typeof t === "string" ? t : JSON.stringify(t));
  };
  skriv(".claude/neo.config.json", { version: 1, neo: { environments: ["sandkasse", "produksjon"], defaultEnv: "sandkasse", byEnv: { sandkasse: { url: "https://neo.example", apiClient: { clientId: "k" } } } } });
  const kunde = (mal) => `type: kunde\nkunde: { navn: Eksempel kommune, organisasjonsnummer: "" }\nverktoy:\n  mal: "${mal}"\n  forvaltning: "0.15.0"\n`;
  skriv("kunde.yaml", kunde("0.14.0"));
  skriv("oppsett/workflows/varsel.yaml", "apiVersion: neo-config/v1\nkind: workflow\nspec:\n  name: Varsel\n  definition:\n    nodes:\n      - id: a\n        data: { type: SetCaseStatus }\n");
  skriv("oppsett/case-wizards/parkering.yaml", VEIVISER);
  skriv("losninger/parkering/losning.yaml", "formal: x\neier: Kunden\nstatus: i-test\nintegrasjoner: []\n");
  const krav = (mer) => `## veiviseren Saken ledes steg for steg\n\n\`\`\`yaml\nflyt: menneske\nhvorfor: x\nkilde: [K1]\nblir:\n  - fil: oppsett/case-wizards/parkering.yaml\n  - steg: Veiviseren publiseres i sandkassen\n    hvorfor: Gjennomføringen skriver utkastet\n${mer}\`\`\`\n`;
  skriv("losninger/parkering/krav/forlop.md", krav(""));
  // Config-fila finnes fra roten av git-repoet. Skriptet selv spør ikke git om noe.
  execFileSync("git", ["init", "-q", root]);
  const kall = [];
  // Sakstypen står bare i sandkassen: navnet på den leses av eksporten.
  const eksport = { ok: true, files: [{ path: "workflows/varsel.yaml" }, { path: "case-wizards/parkering.yaml" }, { path: "case-types/parkering.yaml", text: SAKSTYPE }], notExported: [] };
  const api = (flyt, { eks = eksport, plan = null, publisert = true, environment = { ...MILJO, integrations: [] }, veivisere = null } = {}) => ({
    get: async (p) => {
      kall.push(`GET ${p}`);
      if (p === "/api/config/export") return eks;
      if (p === "/api/workflows") return [{ name: "Varsel", status: flyt, published: flyt === "ACTIVE", hasDraft: false, antallFunn: 0, notReceiving: null }];
      if (p === "/api/case-wizards") {
        if (veivisere) throw veivisere;
        return [{ ...VEIVISERE[0], isPublished: publisert }];
      }
      return environment;
    },
    post: async (p, body) => {
      kall.push(`POST ${p}`);
      if (plan) throw plan;
      return { files: body.files.map((f) => ({ path: f.path, action: "unchanged" })) };
    },
  });
  const cwd = process.cwd();
  process.chdir(root);
  try {
    const kjor = async (probe, argv = []) => {
      const linjer = [];
      const kode = await main(argv, { log: (l) => linjer.push(l), probe: { manifester: ALLE, plugins: ["forvaltning"], malen: () => ({ mal: "0.14.0", sjekk: "4.9.0" }), ...probe } });
      return { kode, ut: linjer.join("\n") };
    };
    const utkast = await kjor({ api: api("DRAFT", { publisert: false }) });
    assert.equal(utkast.kode, 1);
    assert.match(utkast.ut, /Sandkassen er ikke etablert: 3 mangler\.\n\n→ Neste \(Flytene\): Flyten «Varsel» \(oppsett\/workflows\/varsel\.yaml\) er et utkast, aldri slått på\n  Slå flyten på med bryteren i lista over flyter i sandkasse/);
    assert.match(utkast.ut, /❌ Veiviseren for sakstypen parkering \(oppsett\/case-wizards\/parkering\.yaml\) er ikke publisert/);
    assert.deepEqual(kall.filter((k) => !k.includes("environment")), ["GET /api/config/export", "POST /api/config/plan-set", "GET /api/workflows", "GET /api/case-wizards"], "bare lesing, planen som ikke lagrer, og bare de listene oppsettet trenger");
    assert.equal(kall.filter((k) => k.includes("environment")).length, 1, "sandkassen leses én gang");

    const medBevis = (org) => krav(`    miljo:\n      sandkasse:\n        status: ferdig\n        bevis: { dato: 2027-03-02, hvordan: ui, hva: "Lest", org: ${org} }\n`);
    skriv("losninger/parkering/krav/forlop.md", medBevis(ORG));
    const klart = await kjor({ api: api("ACTIVE") });
    assert.equal(klart.kode, 0, klart.ut);
    assert.match(klart.ut, /Sandkassen er etablert: /);
    const json = JSON.parse((await kjor({ api: api("ACTIVE") }, ["--json"])).ut);
    assert.deepEqual([json.etablert, json.org, json.behov.veivisere[0].sakstype], [true, ORG, "parkering"]);

    // Sandkassen er laget på nytt: det samme repoet er ikke etablert, og steget må verifiseres igjen.
    const nyKloning = await kjor({ api: api("ACTIVE", { environment: { ...MILJO, integrations: [], organization: { id: "org-2" }, clone: { runId: "kloning-2", status: "SUCCEEDED" } } }) });
    assert.equal(nyKloning.kode, 1);
    assert.match(nyKloning.ut, /⚠️ «Veiviseren publiseres i sandkassen» .* er ferdig i sandkasse, men beviset gjelder ikke: det ble ført i en annen organisasjon/);

    // Klienten mangler scopet: raden sier hvilket.
    const uten = await kjor({ api: api("ACTIVE", { veivisere: new NeoApiError("GET", "/api/case-wizards", 403, "mangler scope") }) });
    assert.equal(uten.kode, 1);
    assert.match(uten.ut, /Maskinklienten mangler scopet case_wizard:read \(«Se» på raden «Veivisere» under API-klienter i Neo\)/);

    // Steget følger raden for veiviseren i stedet for å ha eget bevis.
    skriv("losninger/parkering/krav/forlop.md", krav('    folger: ["veiviser:parkering", "flyt:Varsel"]\n'));
    assert.equal((await kjor({ api: api("ACTIVE") })).kode, 0);
    const folger = await kjor({ api: api("ACTIVE", { publisert: false }) });
    assert.match(folger.ut, /❌ «Veiviseren publiseres i sandkassen» \(losninger\/parkering\/krav\/forlop\.md, kravet veiviseren\) følger veiviser:parkering, som mangler/);

    // Repoet er på en eldre mal enn pluginen er laget for: det første er å oppdatere repoet.
    skriv("kunde.yaml", kunde("0.13.0"));
    skriv("losninger/parkering/krav/forlop.md", krav(""));
    const bak = await kjor({ api: api("ACTIVE") });
    assert.equal(bak.kode, 1);
    assert.match(bak.ut, /→ Neste \(Repoet\): Repoet er på malen 0\.13\.0, og pluginen er laget for 0\.14\.0\..*\n  Oppdater repoet \(\/forvaltning:oppdater\), og kjør på nytt/);
    assert.doesNotMatch(bak.ut, /dekker:|folger:/);
    skriv("kunde.yaml", kunde("0.14.0"));
    skriv("losninger/parkering/krav/forlop.md", medBevis(ORG));

    // Neo kan ikke skrive oppsettet som filer (ok: false): ingenting om filene og strømmene er grønt.
    const ikkeOk = await kjor({ api: api("ACTIVE", { eks: { ok: false, errors: ["x"] } }) });
    assert.equal(ikkeOk.kode, 1);
    assert.match(ikkeOk.ut, /◻️ Planen for filene i oppsett\/ er ikke lest: Neo kan ikke skrive oppsettet i sandkasse som filer/);
    assert.doesNotMatch(ikkeOk.ut, /uendret i planen/);

    // Planen svarer 409: sandkassen er endret mens planen ble laget. Raden er ikke lest, aldri grønn.
    const konflikt = await kjor({ api: api("ACTIVE", { plan: new Error("POST /api/config/plan-set → 409: Sandkassen er endret") }) });
    assert.equal(konflikt.kode, 1);
    assert.match(konflikt.ut, /→ Neste \(Filene\): Planen for filene i oppsett\/ er ikke lest: POST \/api\/config\/plan-set → 409: Sandkassen er endret\n  Se at trappa er grønn/);

    const nede = await kjor({ api: { get: async () => { throw new Error("fetch failed"); }, post: async () => { throw new Error("fetch failed"); } } });
    assert.equal(nede.kode, 1);
    assert.match(nede.ut, /Planen for filene i oppsett\/ er ikke lest: fetch failed/);
    await assert.rejects(main(["--ukjent"]), Usage);
  } finally {
    process.chdir(cwd);
    rmSync(root, { recursive: true });
  }
});
