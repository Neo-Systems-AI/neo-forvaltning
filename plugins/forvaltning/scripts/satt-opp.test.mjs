import { test } from "node:test";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { avtrykk, behovene, dekningen, forslag, sattOpp, main, render, STEG, ULEST, Usage } from "./satt-opp.mjs";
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
          type: AltinnHentInnsending
          integrationId: "ref:integration:ALTINN_APPS/Altinn test"
      - id: sone
        data:
          type: GeoSokKartlag
          inputs: { sourceId: parkeringssoner, collection: soner }
      - id: krets
        data:
          type: GeoFinnNaermeste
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
          type: AltinnSendMelding
          integrationId: "ref:integration:ALTINN_APPS/Altinn test"
      - id: arkiver
        data:
          type: DocumasterOpprettJournalpost
          integrationId: org
`;
const VEIVISER = "apiVersion: neo-config/v1\nkind: caseWizard\nspec:\n  caseType: parkering\n  name: Søknad om parkering\n  steps: []\n";
const SAKSTYPE = "apiVersion: neo-config/v1\nkind: caseType\nspec:\n  name: Parkering\n  slug: parkering\n  geoLayers:\n    - { sourceKey: parkeringssoner, collection: soner, visible: true, sortOrder: 0 }\n    - { sourceKey: gatenett, collection: gater, visible: false, sortOrder: 1 }\n";
const FILER = { "oppsett/workflows/inntak.yaml": INNTAK, "oppsett/workflows/vedtak.yaml": VEDTAK, "oppsett/case-wizards/parkering.yaml": VEIVISER, "oppsett/case-types/parkering.yaml": SAKSTYPE };
const lest = (filer) => Object.entries(filer).map(([path, text]) => ({ path, doc: parseYaml(text), text }));
const BEHOV = behovene({ docs: lest(FILER), manifester: ALLE });
const V = avtrykk(VEIVISER);
const I = avtrykk(INNTAK);
const EVNE = "evne:ALTINN_APPS/Altinn test/send_correspondence";

const FLYTER = [
  { name: "Parkering – inntak", status: "ACTIVE", published: true, hasDraft: false, antallFunn: 0, notReceiving: null },
  { name: "Parkering – send vedtaket", status: "ACTIVE", published: true, hasDraft: false, antallFunn: 0, notReceiving: null },
];
const EKSPORT = { ok: true, files: [], notExported: [{ rootType: "stream", name: "Søknad om parkering – innsendt", reason: "x" }, { rootType: "notificationPolicy", name: "Varsling", reason: "x" }] };
const PLAN = Object.keys(FILER).map((p) => ({ path: p.replace("oppsett/", ""), action: "unchanged" }));
const GRONN = { systems: [{ system: "altinn", navn: "Altinn", rolle: "system", status: "ok", neste: "", hvorfor: ["x"], rader: [] }], ukjente: [], merknader: [] };
const bevis = (dekker) => ({ miljo: { sandkasse: { status: "ferdig", bevis: { dato: "2027-03-02", hvordan: "ui", hva: "lest av siden", ...(dekker ? { dekker } : {}) } } } });
const steget = (o) => ({ krav: "veiviseren", file: "losninger/parkering/krav/forlop.md", sted: "parkering", felles: false, steg: "Veiviseren publiseres", ...o, fields: { steg: o?.steg ?? "Veiviseren publiseres", hvorfor: "x", ...o?.fields } });
const STEGET = steget({ fields: bevis([`veiviser:parkering@${V}`, "kartkilde:parkeringssoner", "kartkilde:gatenett", `kartkilder:oppsett/workflows/inntak.yaml@${I}`]) });
const TASKS = [{ id: "melding", file: "integrasjoner/altinn/hos-kunden.md", fields: { hvem: "A", gjor: "agent", ...bevis([EVNE]) } }];
const ALT = () => ({ behov: BEHOV, dekning: dekningen({ steg: [STEGET], tasks: TASKS }), integrasjoner: GRONN, eksport: EKSPORT, plan: PLAN, flyter: FLYTER, steg: [STEGET] });
const rad = (k, del, re) => k.deler.find((d) => d.navn === del).rader.find((r) => re.test(r.hva));
const stegene = (k) => k.deler.find((d) => d.navn === "Stegene på kravene").rader;

test("behovene regnes ut av filene: flytene, veiviserne, strømmene, kartkildene og evnene, uten en liste per løsning", () => {
  assert.deepEqual(BEHOV.flyter, [
    { file: "oppsett/workflows/inntak.yaml", navn: "Parkering – inntak", ubundet: [] },
    { file: "oppsett/workflows/vedtak.yaml", navn: "Parkering – send vedtaket", ubundet: ["DocumasterOpprettJournalpost"] },
  ]);
  assert.deepEqual(BEHOV.veivisere, [{ file: "oppsett/case-wizards/parkering.yaml", sakstype: "parkering", navn: "Søknad om parkering", avtrykk: V }]);
  assert.match(V, /^[0-9a-f]{12}$/);
  assert.deepEqual(BEHOV.strommer, [{ navn: "Søknad om parkering – innsendt", files: ["oppsett/workflows/inntak.yaml"] }]);
  assert.deepEqual(BEHOV.kartkilder, [
    { nokkel: "gatenett", files: ["oppsett/case-types/parkering.yaml"] },
    { nokkel: "parkeringssoner", files: ["oppsett/workflows/inntak.yaml", "oppsett/case-types/parkering.yaml"] },
  ], "kartstegene og kartlagene på sakstypen; et annet steg med et felt som heter det samme, er ikke en kartkilde");
  assert.deepEqual(BEHOV.kartuttrykk, [{ file: "oppsett/workflows/inntak.yaml", noder: ["krets"], avtrykk: I }], "en kilde som er et uttrykk, står ikke i fila");
  assert.deepEqual(BEHOV.evner.map((e) => [e.nokkel, e.type, e.integrasjon, e.evne.id, e.files]), [[EVNE, "ALTINN_APPS", "Altinn test", "send_correspondence", ["oppsett/workflows/vedtak.yaml"]]], "bare steget som sender, bruker evnen; inntaket gjør det ikke");
  assert.deepEqual(BEHOV.uavklart, [], "manifestene sier evnene sine, også når de ikke har noen");
  assert.deepEqual(behovene({ docs: [], manifester: ALLE }), { flyter: [], veivisere: [], strommer: [], kartkilder: [], kartuttrykk: [], evner: [], uavklart: [] });
  const ubundet = behovene({ docs: lest({ "oppsett/workflows/v.yaml": VEDTAK.replace('"ref:integration:ALTINN_APPS/Altinn test"', "org") }), manifester: ALLE });
  assert.deepEqual(ubundet.evner.map((e) => e.nokkel), ["evne:ALTINN_APPS/org/send_correspondence"]);
  // Stegtypene er Neos, og står i kopien av Neos typer: skriptet har ingen egen liste.
  assert.deepEqual([STEG.integrasjon.AltinnSendMelding, STEG.kartkilde.GeoSokKartlag], ["ALTINN_APPS", "sourceId"]);
  assert.deepEqual(behovene({ docs: lest(FILER), manifester: ALLE, steg: { integrasjon: {}, kartkilde: {} } }).kartuttrykk, []);
  // Nøklene skriptet gir, er dem sjekken godtar i et bevis og på et steg.
  assert.ok([EVNE, "kartkilde:gatenett", `veiviser:parkering@${V}`, `kartkilder:oppsett/workflows/inntak.yaml@${I}`].every(dekkerNokkel));
  assert.ok([EVNE, "veiviser:parkering", "flyt:Parkering – inntak", "strom:Søknad om parkering – innsendt", "integrasjon:altinn"].every(folgerNokkel));
});

test("satt opp bare når alt repoet sier sandkassen skal ha, er på plass", () => {
  const k = sattOpp(ALT());
  assert.deepEqual([k.sattOpp, k.mangler, k.uleste, k.neste], [true, 0, 0, null], render(k));
  assert.match(render(k), /^# Er sandkassen satt opp\?\n\nSandkassen er satt opp: alt repoet sier den skal ha, er på plass\. Det sier ikke at løsningen er riktig eller prøvd: det viser testrunden\./);
  assert.match(rad(k, "Veiviserne", /parkering/).hva, /ført med bevis 2027-03-02 \(ui\), for fila slik den er nå, ikke målt av skriptet\. losninger\/parkering\/krav\/forlop\.md, kravet veiviseren$/);
  assert.deepEqual(k.utenFil, ["`notificationPolicy` «Varsling»"], "typen står slik Neo skriver den, som kode");
  assert.deepEqual(k.deler.map((d) => d.navn), ["Integrasjonene", "Strømmene", "Filene", "Kartkildene", "Evnene", "Flytene", "Veiviserne", "Stegene på kravene"]);
  assert.equal(rad(sattOpp({ ...ALT(), plan: [PLAN[0]] }), "Filene", /uendret/).hva, "Fila i oppsett/ er i sandkasse, uendret i planen");
});

test("det maskinklienten ikke kan lese, er verken rødt eller grønt til et bevis dekker det", () => {
  const k = sattOpp({ ...ALT(), dekning: new Map(), steg: [] });
  assert.deepEqual([k.sattOpp, k.mangler, k.uleste], [false, 0, 5]);
  const kilde = rad(k, "Kartkildene", /gatenett/);
  assert.equal(kilde.status, ULEST);
  assert.match(kilde.hva, /^Kartkilden «gatenett» \(oppsett\/case-types\/parkering\.yaml peker på den\): kan ikke leses med maskinklienten\. Kartkildene er bare åpne for en innlogget bruker i Neo$/);
  assert.match(kilde.neste, /organisasjonen har sin egen kopi av kilden med nøkkelen «gatenett», slått på\. Har den bare den globale, velg «Kopier til min organisasjon».*dekker: \["kartkilde:gatenett"\]$/);
  const evne = rad(k, "Evnene", /ALTINN_APPS/);
  assert.match(evne.hva, /^ALTINN_APPS «Altinn test», evnen «sende vedtak og meldinger» \(oppsett\/workflows\/vedtak\.yaml bruker den\): kan ikke leses/);
  assert.match(evne.neste, /Under «Meldingstjeneste» på integrasjonen står «Klar til å sende».*dekker: \["evne:ALTINN_APPS\/Altinn test\/send_correspondence"\]$/, "i anførselstegn, så et navn med komma ikke deles");
  assert.match(render(k), /Sandkassen er ikke satt opp: 5 kan ikke leses\.\n\n→ Neste \(Kartkildene\): Kartkilden «gatenett»/);

  // Et bevis som sier at steget ikke kan verifiseres, dekker ingenting, og et steg som ikke er ferdig, heller ikke.
  const med = (sandkasse) => dekningen({ steg: [steget({ fields: { miljo: { sandkasse } } })] });
  assert.equal(med({ status: "ferdig", bevis: { dato: "2027-03-02", hvordan: "kan-ikke", hva: "x", dekker: ["kartkilde:gatenett"] } }).size, 0);
  assert.equal(med({ status: "i-gang", bevis: { dato: "2027-03-02", hvordan: "ui", hva: "x", dekker: ["kartkilde:gatenett"] } }).size, 0);
  assert.equal(dekningen({ steg: [STEGET], miljo: "produksjon" }).size, 0, "et bevis i sandkassen gjelder ikke produksjonen");
});

test("et bevis som står inn for en fil, bærer fingeravtrykket av fila: er fila endret, gjelder det ikke", () => {
  // Skriptet skriver ut nøyaktig verdien som skal føres.
  const uten = sattOpp({ ...ALT(), dekning: new Map(), steg: [] });
  assert.match(rad(uten, "Veiviserne", /parkering/).neste, new RegExp(`dekker: \\["veiviser:parkering@${V}"\\]$`));
  assert.match(rad(uten, "Kartkildene", /uttrykk/).neste, new RegExp(`dekker: \\["kartkilder:oppsett/workflows/inntak\\.yaml@${I}"\\]$`));

  // Fila med veiviseren endres: beviset har fingeravtrykket av den gamle, også når det er ført samme dag.
  const ny = VEIVISER.replace("steps: []", "steps: [{ title: Hvem søker }]");
  const endret = { ...ALT(), behov: behovene({ docs: lest({ ...FILER, "oppsett/case-wizards/parkering.yaml": ny }), manifester: ALLE }) };
  const k = sattOpp(endret);
  assert.deepEqual([k.sattOpp, k.uleste], [false, 1]);
  const v = rad(k, "Veiviserne", /parkering/);
  assert.equal(v.status, ULEST);
  assert.equal(v.hva, `Veiviseren for sakstypen parkering (oppsett/case-wizards/parkering.yaml): beviset gjelder en annen versjon av fila (fingeravtrykket ${V}; fila har nå ${avtrykk(ny)}), så det gjelder ikke. losninger/parkering/krav/forlop.md, kravet veiviseren`);
  assert.match(v.neste, new RegExp(`dekker: \\["veiviser:parkering@${avtrykk(ny)}"\\]$`));
  // Et nytt bevis ved siden av det gamle gjør raden grønn igjen: rekkefølgen og datoen betyr ingenting.
  const nytt = steget({ krav: "ny", fields: { miljo: { sandkasse: { status: "ferdig", bevis: { dato: "2020-01-01", hvordan: "ui", hva: "x", dekker: [`veiviser:parkering@${avtrykk(ny)}`] } } } } });
  assert.equal(sattOpp({ ...endret, dekning: dekningen({ steg: [nytt, STEGET], tasks: TASKS }), steg: [STEGET] }).sattOpp, true);

  // Et bevis uten fingeravtrykk står ikke inn for en fil, og en kartkilde gitt som uttrykk følger fila på samme måte.
  const gammel = sattOpp({ ...ALT(), dekning: dekningen({ steg: [steget({ fields: bevis(["veiviser:parkering", "kartkilde:parkeringssoner", "kartkilde:gatenett", `kartkilder:oppsett/workflows/inntak.yaml@${"0".repeat(12)}`]) })], tasks: TASKS }) });
  assert.match(rad(gammel, "Veiviserne", /parkering/).hva, /beviset har ikke fingeravtrykket av fila, så det gjelder ikke/);
  assert.match(rad(gammel, "Kartkildene", /uttrykk/).hva, new RegExp(`beviset gjelder en annen versjon av fila \\(fingeravtrykket 000000000000; fila har nå ${I}\\)`));
  assert.equal(rad(gammel, "Kartkildene", /gatenett/).status, "ok", "en kartkilde med nøkkelen i fila står ikke inn for en fil");
  assert.equal(gammel.sattOpp, false);
});

test("et manifest som ikke sier evnene sine, kan ikke avgjøres, og er aldri grønt", () => {
  // En systemplugin fra før feltet fantes: flytene kaller med typen, og manifestet har ikke nøkkelen.
  const { evner: _, ...oppforing } = ALLE.altinn.integrasjoner[0];
  const eldre = behovene({ docs: lest(FILER), manifester: { ...ALLE, altinn: { ...ALLE.altinn, integrasjoner: [oppforing] } } });
  assert.deepEqual(eldre.evner, []);
  assert.deepEqual(eldre.uavklart, [{ type: "ALTINN_APPS", files: ["oppsett/workflows/inntak.yaml", "oppsett/workflows/vedtak.yaml"], plugin: "altinn" }]);
  const k = sattOpp({ ...ALT(), behov: eldre });
  const r = rad(k, "Evnene", /ALTINN_APPS/);
  assert.deepEqual([k.sattOpp, r.status, r.hva, r.neste], [false, ULEST, "Evnene til ALTINN_APPS (oppsett/workflows/inntak.yaml, oppsett/workflows/vedtak.yaml kaller med den) kan ikke avgjøres: pluginen altinn sier ikke evnene sine", "Oppdater pluginen altinn (/forvaltning:oppdater), og kjør på nytt"]);
  assert.equal(rad(k, "Evnene", /Ingen flyt bruker/), undefined, "raden sier aldri «ingen evner» når den ikke vet");
  // Ingen plugin har typen, heller ikke som koblingen er satt i organisasjonen.
  const { documaster: __, ...uten } = ALLE;
  assert.deepEqual(behovene({ docs: lest(FILER), manifester: uten }).uavklart, [{ type: "DOCUMASTER", files: ["oppsett/workflows/vedtak.yaml"], plugin: null }]);
  assert.match(rad(sattOpp({ ...ALT(), behov: behovene({ docs: lest(FILER), manifester: uten }) }), "Evnene", /DOCUMASTER/).hva, /kan ikke avgjøres: ingen plugin kjenner typen$/);
  // En tom liste sier «ingen»: det er grønt.
  assert.equal(rad(sattOpp({ ...ALT(), behov: behovene({ docs: lest({ "oppsett/workflows/v.yaml": VEDTAK.replace("AltinnSendMelding", "AltinnHentInnsending") }), manifester: ALLE }) }), "Evnene", /Ingen flyt bruker/).status, "ok");
});

test("flytene: på, med versjonen i fila og hendelsene sine; ellers sier raden hva som er i veien", () => {
  const med = (endring) => sattOpp({ ...ALT(), flyter: FLYTER.map((f) => (f.name === "Parkering – send vedtaket" ? { ...f, ...endring } : f)) });
  const utkast = rad(med({ status: "DRAFT", published: false }), "Flytene", /send vedtaket/);
  assert.equal(utkast.status, "mangler");
  assert.match(utkast.hva, /er et utkast, aldri slått på\. 1 stegtype har koblingen til integrasjonen satt i organisasjonen \(integrationId: org\), og må kobles der før flyten kan slås på: DocumasterOpprettJournalpost$/);
  assert.match(utkast.neste, /^Sett opp integrasjonen stegene trenger, koble stegene til den i Neo-UI, og slå flyten på med bryteren i lista over flyter i sandkasse$/);
  assert.match(rad(med({ status: "DRAFT", published: true, antallFunn: 2 }), "Flytene", /send vedtaket/).hva, /er slått av, med 2 funn i editoren/);
  assert.match(rad(med({ hasDraft: true }), "Flytene", /send vedtaket/).hva, /er på, men har endringer i Neo som ikke er publisert$/);
  assert.match(rad(med({ notReceiving: { kind: "stream_off", streamName: "Innsendt" } }), "Flytene", /send vedtaket/).hva, /får ingen hendelser: strømmen «Innsendt» er slått av$/);
  assert.match(rad(med({ status: undefined }), "Flytene", /send vedtaket/).hva, /Neo svarte uten status og published$/);
  const borte = sattOpp({ ...ALT(), flyter: [FLYTER[0]] });
  assert.match(rad(borte, "Flytene", /send vedtaket/).hva, /finnes ikke i sandkasse$/);
  assert.equal(rad(sattOpp({ ...ALT(), flyter: [...FLYTER, FLYTER[0]] }), "Flytene", /inntak/).status, "mangler", "to flyter med samme navn");
  const scope = sattOpp({ ...ALT(), flyter: { feil: "GET /api/workflows → 403: mangler scope", scope: true } });
  assert.deepEqual([rad(scope, "Flytene", /ikke lest/).status, rad(scope, "Flytene", /ikke lest/).neste], [ULEST, "Gi maskinklienten scopet workflow:read («Se» på raden «Saksoppsett og flyter» under API-klienter i Neo), og kjør på nytt"]);
});

test("integrasjonene, strømmene og filene: det første som ikke er grønt, er neste steg", () => {
  const en = { system: "documaster", navn: "Documaster", rolle: "system", status: "mangler", neste: "Sett documaster.utsteder", hvorfor: ["x"], rader: [{ hva: "a", status: "mangler" }, { hva: "b", status: "ok" }] };
  const rod = { systems: [...GRONN.systems, en], ukjente: [], merknader: [] };
  const k = sattOpp({ ...ALT(), integrasjoner: rod, eksport: { ok: true, files: [], notExported: [] }, plan: [{ path: "workflows/inntak.yaml", action: "rejected", reasons: ["definition, node hendelse, streamId: stream «Søknad om parkering – innsendt» finnes ikke i sandboxen."] }, { path: "workflows/vedtak.yaml", action: "create" }, { path: "case-types/parkering.yaml", action: "update" }] });
  assert.equal(k.sattOpp, false);
  assert.deepEqual(k.neste, { del: "Integrasjonene", hva: "Documaster (documaster): 1 rad er ikke grønn i oversikten", gjor: "Sett documaster.utsteder" });
  assert.match(rad(sattOpp({ ...ALT(), integrasjoner: { ...rod, systems: [{ ...en, rader: [...en.rader, { hva: "c", status: "bevis" }] }] } }), "Integrasjonene", /Documaster/).hva, /: 2 rader er ikke grønne i oversikten$/);
  assert.match(rad(k, "Strømmene", /innsendt/).hva, /finnes ikke i sandkasse$/);
  assert.match(rad(k, "Strømmene", /innsendt/).neste, /med navnet «Søknad om parkering – innsendt» nøyaktig slik\. Planen avviser flyten til strømmen finnes$/);
  assert.match(rad(k, "Filene", /avvist/).hva, /^oppsett\/workflows\/inntak\.yaml er avvist i planen: definition, node hendelse/);
  assert.match(rad(k, "Filene", /er ikke i sandkasse/).hva, /^1 fil er ikke i sandkasse \(oppsett\/workflows\/vedtak\.yaml\)$/);
  assert.match(rad(k, "Filene", /ulik/).hva, /^1 fil er ulik i repoet og i sandkasse/);
  const ulest = sattOpp({ ...ALT(), eksport: { feil: "fetch failed" }, plan: { feil: "fetch failed" }, integrasjoner: null });
  assert.deepEqual([rad(ulest, "Filene", /ikke lest/).status, rad(ulest, "Strømmene", /innsendt/).status, rad(ulest, "Integrasjonene", /ikke lest/).status], [ULEST, ULEST, ULEST], "det som ikke er lest, er aldri grønt");
  const tom = sattOpp({ behov: behovene({ docs: [] }), integrasjoner: { systems: [], ukjente: [], merknader: [] }, eksport: { ok: true, files: [], notExported: [] }, plan: [], flyter: null });
  assert.equal(tom.sattOpp, false, "uten filer sier repoet ikke hva sandkassen skal ha");
  assert.match(rad(tom, "Filene", /Ingen filer/).hva, /repoet sier ikke ennå hva som skal stå i sandkasse$/);
});

test("stegene på kravene: gjort med bevis, eller ikke et steg i miljøet; et steg uten bevis er ikke ferdig", () => {
  const steg = [STEGET, steget({ krav: "team", file: "losninger/parkering/krav/roller.md", steg: "Teamet settes opp" }), steget({ krav: "frist", file: "f.md", steg: "Varslingen settes", fields: { miljo: { sandkasse: { status: "ferdig" } } } }), steget({ krav: "prod", file: "f.md", steg: "Kilden lages i produksjonen", fields: { miljo: { sandkasse: { status: "gjelder-ikke", hvorfor: "Gjelder produksjonen" } } } })];
  const k = sattOpp({ ...ALT(), steg });
  assert.deepEqual(["Teamet", "Varslingen", "Kilden", "Veiviseren"].map((n) => rad(k, "Stegene på kravene", new RegExp(n)).status), ["mangler", "bevis", "info", "ok"]);
  assert.equal(rad(k, "Stegene på kravene", /Teamet/).hva, "«Teamet settes opp» (losninger/parkering/krav/roller.md, kravet team) er ikke ført som gjort i sandkasse");
  assert.equal(rad(k, "Stegene på kravene", /Varslingen/).neste, "Verifiser steget i Neo: les at det er gjort, og før beviset under miljo.sandkasse på steget: { dato, hvordan, hva }", "et steg på et krav har ingen oppskrift");
  assert.equal(rad(k, "Stegene på kravene", /Kilden/).hva, "«Kilden lages i produksjonen» (f.md, kravet prod) gjelder ikke i sandkasse: Gjelder produksjonen");
  assert.deepEqual([k.sattOpp, k.mangler], [false, 2]);
});

test("det samme steget: ett steg i én løsning og i felles, aldri på tvers av to løsninger", () => {
  const tekst = "Teamet settes opp i Neo";
  const a = (fields = {}) => steget({ krav: "team", file: "losninger/parkering/krav/roller.md", sted: "parkering", steg: tekst, fields });
  const b = (fields = {}) => steget({ krav: "team", file: "losninger/skjenking/krav/roller.md", sted: "skjenking", steg: tekst, fields });
  const f = (fields = {}) => steget({ krav: "team-felles", file: "felles/krav/roller.md", sted: "felles", felles: true, steg: tekst, fields });
  const rader = (steg) => stegene(sattOpp({ ...ALT(), steg: [STEGET, ...steg] })).filter((r) => /Teamet/.test(r.hva)).map((r) => [r.status, r.hva.replace(`«${tekst}» `, "")]);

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
  assert.match(stegene(sattOpp({ ...ALT(), steg: [STEGET, a(), c()] })).find((r) => /Teamet/.test(r.hva)).neste, /Står steget på flere krav i løsningen, føres det ett sted$/);
});

test("et steg som er det samme som en rad skriptet måler, følger raden i stedet for å gjenta den", () => {
  const folger = (nokler, mer = {}) => steget({ krav: "inn", steg: "Strømmen «Søknad om parkering – innsendt» lages, og inntaket slås på", fields: { folger: nokler, ...mer } });
  const kjor = (steg, o = {}) => stegene(sattOpp({ ...ALT(), ...o, steg: [STEGET, steg] })).find((r) => /Strømmen/.test(r.hva));
  const begge = ["strom:Søknad om parkering – innsendt", "flyt:Parkering – inntak"];

  // Grønt når radene er grønne, uten eget bevis.
  const ok = kjor(folger(begge));
  assert.deepEqual([ok.status, ok.hva], ["ok", "«Strømmen «Søknad om parkering – innsendt» lages, og inntaket slås på» (losninger/parkering/krav/forlop.md, kravet inn) følger strom:Søknad om parkering – innsendt, flyt:Parkering – inntak"]);
  // Steget har statusen til den dårligste raden, med radens neste steg.
  const av = kjor(folger(begge), { flyter: [{ ...FLYTER[0], status: "DRAFT", published: false }, FLYTER[1]] });
  assert.deepEqual([av.status, av.neste], ["mangler", "Slå flyten på med bryteren i lista over flyter i sandkasse"]);
  assert.match(av.hva, /følger flyt:Parkering – inntak, som mangler$/);
  // En rad som ikke kan leses, gir et steg som ikke kan leses; et bevis for raden gjør begge grønne.
  const veiviser = steget({ krav: "inn", steg: "Strømmen og veiviseren", fields: { folger: ["veiviser:parkering"] } });
  assert.equal(kjor(veiviser).status, "ok");
  assert.equal(kjor(veiviser, { dekning: dekningen({ steg: [steget({ fields: bevis(["kartkilde:parkeringssoner", "kartkilde:gatenett", `kartkilder:oppsett/workflows/inntak.yaml@${I}`]) })], tasks: TASKS }) }).status, ULEST);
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
  assert.doesNotMatch(stegene(sattOpp({ ...ALT(), steg: [STEGET, steget({ krav: "t", steg: "Teamet settes opp" })] })).find((r) => /Teamet/.test(r.hva)).neste, /folger/);
});

test("et repo på en eldre mal: det første er å oppdatere repoet, og ingen rad ber om en form repoet ikke godtar", () => {
  const bak = { hva: "mal", repo: "0.13.0", plugin: "0.14.0" };
  const k = sattOpp({ ...ALT(), dekning: new Map(), bak, steg: [steget({ krav: "t", steg: "Strømmen «Søknad om parkering – innsendt» lages" }), steget({ krav: "f", steg: "Varslingen settes", fields: { miljo: { sandkasse: { status: "ferdig" } } } })] });
  assert.equal(k.sattOpp, false);
  assert.deepEqual(k.neste, { del: "Repoet", hva: "Repoet er på malen 0.13.0, og pluginen er laget for 0.14.0. Sjekken i repoet godtar ikke formen bevisene og stegene føres i", gjor: "Oppdater repoet (/forvaltning:oppdater), og kjør på nytt" });
  const neste = k.deler.flatMap((d) => d.rader).map((r) => r.neste).filter(Boolean);
  assert.ok(neste.length > 5);
  for (const n of neste) assert.doesNotMatch(n, /dekker|folger|miljo\./, n);
  assert.match(rad(k, "Veiviserne", /parkering/).neste, /publiser den når den ikke er det\. Oppdater repoet først \(\/forvaltning:oppdater\): beviset føres i en form repoet får med oppdateringen\.$/);
  assert.equal(rad(k, "Stegene på kravene", /Strømmen/).neste, "Oppdater repoet først (/forvaltning:oppdater) før status og bevis føres på steget");
  assert.match(rad(sattOpp({ ...ALT(), bak: { hva: "sjekk", repo: "4.8.0", plugin: "4.9.0" } }), "Repoet", /Repoet/).hva, /^Repoet er på sjekken 4\.8\.0/);
  assert.equal(sattOpp(ALT()).deler[0].navn, "Integrasjonene", "i takt: ingen rad om repoet");
});

test("skriptet leser repoet og sandkassen, og gir exit 0 bare når alt er grønt", async () => {
  const root = mkdtempSync(join(tmpdir(), "satt-opp-"));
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
  const eksport = { ok: true, files: [{ path: "workflows/varsel.yaml" }, { path: "case-wizards/parkering.yaml" }], notExported: [] };
  const api = (flyt, { eks = eksport, plan = null } = {}) => ({
    get: async (p) => (kall.push(`GET ${p}`), p === "/api/config/export" ? eks : p === "/api/workflows" ? [{ name: "Varsel", status: flyt, published: flyt === "ACTIVE", hasDraft: false, antallFunn: 0, notReceiving: null }] : { integrations: [], mailboxes: [] }),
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
    const utkast = await kjor({ api: api("DRAFT") });
    assert.equal(utkast.kode, 1);
    assert.match(utkast.ut, /Sandkassen er ikke satt opp: 2 mangler, og 1 kan ikke leses\.\n\n→ Neste \(Flytene\): Flyten «Varsel» \(oppsett\/workflows\/varsel\.yaml\) er et utkast, aldri slått på\n  Slå flyten på med bryteren i lista over flyter i sandkasse/);
    assert.deepEqual(kall.filter((k) => !k.includes("environment")), ["GET /api/config/export", "POST /api/config/plan-set", "GET /api/workflows"], "bare lesing, og planen som ikke lagrer");
    assert.equal(kall.filter((k) => k.includes("environment")).length, 1, "sandkassen leses én gang");
    assert.match(utkast.ut, new RegExp(`dekker: \\["veiviser:parkering@${V}"\\]`), "skriptet skriver ut verdien som skal føres");

    const medBevis = (nokkel) => krav(`    miljo:\n      sandkasse:\n        status: ferdig\n        bevis: { dato: 2027-03-02, hvordan: ui, hva: "Veiviseren står som publisert", dekker: ["${nokkel}"] }\n`);
    skriv("losninger/parkering/krav/forlop.md", medBevis(`veiviser:parkering@${V}`));
    const klart = await kjor({ api: api("ACTIVE") });
    assert.equal(klart.kode, 0, klart.ut);
    assert.match(klart.ut, /Sandkassen er satt opp: /);
    const json = JSON.parse((await kjor({ api: api("ACTIVE") }, ["--json"])).ut);
    assert.deepEqual([json.sattOpp, json.behov.veivisere[0].sakstype], [true, "parkering"]);

    // Fila endres etter beviset: fingeravtrykket er et annet, uten git og uten dato.
    skriv("oppsett/case-wizards/parkering.yaml", `${VEIVISER}# en endring\n`);
    const endret = await kjor({ api: api("ACTIVE") });
    assert.equal(endret.kode, 1);
    assert.match(endret.ut, new RegExp(`beviset gjelder en annen versjon av fila \\(fingeravtrykket ${V}; fila har nå ${avtrykk(`${VEIVISER}# en endring\n`)}\\)`));
    skriv("oppsett/case-wizards/parkering.yaml", VEIVISER);

    // Steget følger raden for veiviseren i stedet for å ha eget bevis: beviset står hos kunden.
    skriv("losninger/parkering/krav/forlop.md", krav('    folger: ["veiviser:parkering", "flyt:Varsel"]\n'));
    const folger = await kjor({ api: api("ACTIVE") });
    assert.equal(folger.kode, 1);
    assert.match(folger.ut, /◻️ «Veiviseren publiseres i sandkassen» \(losninger\/parkering\/krav\/forlop\.md, kravet veiviseren\) følger veiviser:parkering, som ikke kan leses/);
    skriv("losninger/parkering/krav/forlop.md", medBevis(`veiviser:parkering@${V}`));

    // Repoet er på en eldre mal enn pluginen er laget for: det første er å oppdatere repoet.
    skriv("kunde.yaml", kunde("0.13.0"));
    skriv("losninger/parkering/krav/forlop.md", krav(""));
    const bak = await kjor({ api: api("ACTIVE") });
    assert.equal(bak.kode, 1);
    assert.match(bak.ut, /→ Neste \(Repoet\): Repoet er på malen 0\.13\.0, og pluginen er laget for 0\.14\.0\..*\n  Oppdater repoet \(\/forvaltning:oppdater\), og kjør på nytt/);
    assert.doesNotMatch(bak.ut, /dekker:|folger:/);
    skriv("kunde.yaml", kunde("0.14.0"));
    skriv("losninger/parkering/krav/forlop.md", medBevis(`veiviser:parkering@${V}`));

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
