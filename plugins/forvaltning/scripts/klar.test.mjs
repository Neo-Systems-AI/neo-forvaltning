import { test } from "node:test";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { behovene, dekningen, klar, main, render, ULEST, Usage } from "./klar.mjs";
import { iMappa } from "./manifester.mjs";
import { parseYaml } from "./sjekk.mjs";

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
const docs = Object.entries(FILER).map(([path, text]) => ({ path, doc: parseYaml(text) }));
const BEHOV = behovene({ docs, manifester: ALLE });

const FLYTER = [
  { name: "Parkering – inntak", status: "ACTIVE", published: true, hasDraft: false, antallFunn: 0, notReceiving: null },
  { name: "Parkering – send vedtaket", status: "ACTIVE", published: true, hasDraft: false, antallFunn: 0, notReceiving: null },
];
const EKSPORT = { ok: true, files: [], notExported: [{ rootType: "stream", name: "Søknad om parkering – innsendt", reason: "x" }, { rootType: "notificationPolicy", name: "Varsling", reason: "x" }] };
const PLAN = Object.keys(FILER).map((p) => ({ path: p.replace("oppsett/", ""), action: "unchanged" }));
const GRONN = { systems: [{ system: "altinn", navn: "Altinn", rolle: "system", status: "ok", neste: "", hvorfor: ["x"], rader: [] }], ukjente: [], merknader: [] };
const bevis = (dekker, dato = "2027-03-02") => ({ miljo: { sandkasse: { status: "ferdig", bevis: { dato, hvordan: "ui", hva: "lest av siden", dekker } } } });
const STEG = [{ krav: "veiviseren", file: "losninger/parkering/krav/forlop.md", sted: "parkering", steg: "Veiviseren publiseres", fields: { steg: "Veiviseren publiseres", hvorfor: "x", ...bevis(["veiviser:parkering", "kartkilde:parkeringssoner", "kartkilde:gatenett", "kartkilder:oppsett/workflows/inntak.yaml"]) } }];
const TASKS = [{ id: "melding", file: "integrasjoner/altinn/hos-kunden.md", fields: { hvem: "A", gjor: "agent", ...bevis(["evne:ALTINN_APPS/Altinn test/send_correspondence"]) } }];
const ALT = () => ({ behov: BEHOV, dekning: dekningen({ steg: STEG, tasks: TASKS }), integrasjoner: GRONN, eksport: EKSPORT, plan: PLAN, flyter: FLYTER, steg: STEG });
const rad = (k, del, re) => k.deler.find((d) => d.navn === del).rader.find((r) => re.test(r.hva));

test("behovene regnes ut av filene: flytene, veiviserne, strømmene, kartkildene og evnene, uten en liste per løsning", () => {
  assert.deepEqual(BEHOV.flyter, [
    { file: "oppsett/workflows/inntak.yaml", navn: "Parkering – inntak", ubundet: [] },
    { file: "oppsett/workflows/vedtak.yaml", navn: "Parkering – send vedtaket", ubundet: ["DocumasterOpprettJournalpost"] },
  ]);
  assert.deepEqual(BEHOV.veivisere, [{ file: "oppsett/case-wizards/parkering.yaml", sakstype: "parkering", navn: "Søknad om parkering" }]);
  assert.deepEqual(BEHOV.strommer, [{ navn: "Søknad om parkering – innsendt", files: ["oppsett/workflows/inntak.yaml"] }]);
  assert.deepEqual(BEHOV.kartkilder, [
    { nokkel: "gatenett", files: ["oppsett/case-types/parkering.yaml"] },
    { nokkel: "parkeringssoner", files: ["oppsett/workflows/inntak.yaml", "oppsett/case-types/parkering.yaml"] },
  ], "kartstegene og kartlagene på sakstypen; et annet steg med et felt som heter det samme, er ikke en kartkilde");
  assert.deepEqual(BEHOV.kartuttrykk, [{ file: "oppsett/workflows/inntak.yaml", noder: ["krets"] }], "en kilde som er et uttrykk, står ikke i fila");
  assert.deepEqual(BEHOV.evner.map((e) => [e.nokkel, e.type, e.integrasjon, e.evne.id, e.files]), [["evne:ALTINN_APPS/Altinn test/send_correspondence", "ALTINN_APPS", "Altinn test", "send_correspondence", ["oppsett/workflows/vedtak.yaml"]]], "bare steget som sender, bruker evnen; inntaket gjør det ikke");
  assert.deepEqual(behovene({ docs: [], manifester: ALLE }), { flyter: [], veivisere: [], strommer: [], kartkilder: [], kartuttrykk: [], evner: [] });
  const ubundet = behovene({ docs: [{ path: "oppsett/workflows/v.yaml", doc: parseYaml(VEDTAK.replace('"ref:integration:ALTINN_APPS/Altinn test"', "org")) }], manifester: ALLE });
  assert.deepEqual(ubundet.evner.map((e) => e.nokkel), ["evne:ALTINN_APPS/org/send_correspondence"]);
  assert.deepEqual(behovene({ docs, manifester: {} }).evner, [], "evnene står i manifestet til systemet, ikke i skriptet");
});

test("klar for innsending bare når alt filene peker på, er på plass", () => {
  const k = klar(ALT());
  assert.deepEqual([k.klar, k.mangler, k.uleste, k.neste], [true, 0, 0, null], render(k));
  assert.match(render(k), /^# Klar for innsending i sandkasse\?\n\nJa: klar for innsending\./);
  assert.match(rad(k, "Veiviserne", /parkering/).hva, /ført med bevis 2027-03-02 \(ui\), ikke målt av skriptet\. losninger\/parkering\/krav\/forlop\.md, kravet veiviseren$/);
  assert.deepEqual(k.utenFil, ["notificationPolicy «Varsling»"]);
});

test("det maskinklienten ikke kan lese, er verken rødt eller grønt til et bevis dekker det", () => {
  const k = klar({ ...ALT(), dekning: new Map(), steg: [] });
  assert.deepEqual([k.klar, k.mangler, k.uleste], [false, 0, 5]);
  const kilde = rad(k, "Kartkildene", /gatenett/);
  assert.equal(kilde.status, ULEST);
  assert.match(kilde.hva, /^Kartkilden «gatenett» \(oppsett\/case-types\/parkering\.yaml peker på den\): kan ikke leses med maskinklienten\. Kartkildene er bare åpne for en innlogget bruker i Neo$/);
  assert.match(kilde.neste, /organisasjonen har sin egen kopi av kilden med nøkkelen «gatenett», slått på\. Har den bare den globale, velg «Kopier til min organisasjon».*dekker: \[kartkilde:gatenett\]$/);
  assert.match(rad(k, "Kartkildene", /uttrykk/).neste, /dekker: \[kartkilder:oppsett\/workflows\/inntak\.yaml\]$/);
  const evne = rad(k, "Evnene", /ALTINN_APPS/);
  assert.match(evne.hva, /^ALTINN_APPS «Altinn test», evnen «sende vedtak og meldinger» \(oppsett\/workflows\/vedtak\.yaml bruker den\): kan ikke leses/);
  assert.match(evne.neste, /Under «Meldingstjeneste» på integrasjonen står «Klar til å sende».*dekker: \[evne:ALTINN_APPS\/Altinn test\/send_correspondence\]$/);
  assert.match(render(k), /Nei: 5 kan ikke leses med maskinklienten\.\n\n→ Neste \(Kartkildene\): Kartkilden «gatenett»/);

  // Et bevis som sier at steget ikke kan verifiseres, dekker ingenting, og et steg som ikke er ferdig, heller ikke.
  const kanIkke = dekningen({ steg: [{ ...STEG[0], fields: { miljo: { sandkasse: { status: "ferdig", bevis: { dato: "2027-03-02", hvordan: "kan-ikke", hva: "x", dekker: ["veiviser:parkering"] } } } } }] });
  assert.equal(kanIkke.size, 0);
  assert.equal(dekningen({ steg: [{ ...STEG[0], fields: { miljo: { sandkasse: { status: "i-gang", bevis: { dato: "2027-03-02", hvordan: "ui", hva: "x", dekker: ["veiviser:parkering"] } } } } }] }).size, 0);
  assert.equal(dekningen({ steg: STEG, miljo: "produksjon" }).size, 0, "et bevis i sandkassen gjelder ikke produksjonen");

  // Fila med veiviseren er endret etter beviset: gjennomføringen skrev et nytt utkast, så beviset gjelder ikke lenger.
  const gammelt = klar({ ...ALT(), endret: { "oppsett/case-wizards/parkering.yaml": "2027-03-05" } });
  assert.equal(gammelt.klar, false);
  assert.match(rad(gammelt, "Veiviserne", /parkering/).hva, /beviset fra 2027-03-02 er eldre enn fila \(endret 2027-03-05\)$/);
  assert.equal(klar({ ...ALT(), endret: { "oppsett/case-wizards/parkering.yaml": "2027-03-02" } }).klar, true);
});

test("flytene: på, med versjonen i fila og hendelsene sine; ellers sier raden hva som er i veien", () => {
  const med = (endring) => klar({ ...ALT(), flyter: FLYTER.map((f) => (f.name === "Parkering – send vedtaket" ? { ...f, ...endring } : f)) });
  const utkast = rad(med({ status: "DRAFT", published: false }), "Flytene", /send vedtaket/);
  assert.equal(utkast.status, "mangler");
  assert.match(utkast.hva, /er et utkast, aldri slått på\. 1 stegtype har koblingen til integrasjonen satt i organisasjonen \(integrationId: org\), og må kobles der før flyten kan slås på: DocumasterOpprettJournalpost$/);
  assert.match(utkast.neste, /^Sett opp integrasjonen stegene trenger, koble stegene til den i Neo-UI, og slå flyten på med bryteren i lista over flyter i sandkasse$/);
  assert.match(rad(med({ status: "DRAFT", published: true, antallFunn: 2 }), "Flytene", /send vedtaket/).hva, /er slått av, med 2 funn i editoren/);
  assert.match(rad(med({ hasDraft: true }), "Flytene", /send vedtaket/).hva, /er på, men har endringer i Neo som ikke er publisert$/);
  assert.match(rad(med({ notReceiving: { kind: "stream_off", streamName: "Innsendt" } }), "Flytene", /send vedtaket/).hva, /får ingen hendelser: strømmen «Innsendt» er slått av$/);
  assert.match(rad(med({ status: undefined }), "Flytene", /send vedtaket/).hva, /Neo svarte uten status og published$/);
  const borte = klar({ ...ALT(), flyter: [FLYTER[0]] });
  assert.match(rad(borte, "Flytene", /send vedtaket/).hva, /finnes ikke i sandkasse$/);
  assert.equal(rad(klar({ ...ALT(), flyter: [...FLYTER, FLYTER[0]] }), "Flytene", /inntak/).status, "mangler", "to flyter med samme navn");
  const scope = klar({ ...ALT(), flyter: { feil: "GET /api/workflows → 403: mangler scope", scope: true } });
  assert.deepEqual([rad(scope, "Flytene", /ikke lest/).status, rad(scope, "Flytene", /ikke lest/).neste], [ULEST, "Gi maskinklienten scopet workflow:read («Se» på raden «Saksoppsett og flyter» under API-klienter i Neo), og kjør på nytt"]);
});

test("integrasjonene, strømmene, filene og stegene: det første som ikke er grønt, er neste steg", () => {
  const rod = { systems: [...GRONN.systems, { system: "documaster", navn: "Documaster", rolle: "system", status: "mangler", neste: "Sett documaster.utsteder", hvorfor: ["x"], rader: [{ hva: "a", status: "mangler" }, { hva: "b", status: "ok" }] }], ukjente: [], merknader: [] };
  const k = klar({ ...ALT(), integrasjoner: rod, eksport: { ok: true, files: [], notExported: [] }, plan: [{ path: "workflows/inntak.yaml", action: "rejected", reasons: ["definition, node hendelse, streamId: stream «Søknad om parkering – innsendt» finnes ikke i sandboxen."] }, { path: "workflows/vedtak.yaml", action: "create" }, { path: "case-types/parkering.yaml", action: "update" }], steg: [...STEG, { krav: "team", file: "losninger/parkering/krav/roller.md", sted: "parkering", steg: "Teamet settes opp", fields: { steg: "Teamet settes opp", hvorfor: "x" } }, { krav: "frist", file: "f.md", sted: "parkering", steg: "Varslingen settes", fields: { miljo: { sandkasse: { status: "ferdig" } } } }, { krav: "prod", file: "f.md", sted: "parkering", steg: "Kilden lages i produksjonen", fields: { miljo: { sandkasse: { status: "gjelder-ikke", hvorfor: "Gjelder produksjonen" } } } }] });
  assert.equal(k.klar, false);
  assert.deepEqual(k.neste, { del: "Integrasjonene", hva: "Documaster (documaster): 1 rader er ikke grønne i oversikten", gjor: "Sett documaster.utsteder" });
  assert.match(rad(k, "Strømmene", /innsendt/).hva, /finnes ikke i sandkasse$/);
  assert.match(rad(k, "Strømmene", /innsendt/).neste, /med navnet «Søknad om parkering – innsendt» nøyaktig slik\. Planen avviser flyten til strømmen finnes$/);
  assert.match(rad(k, "Filene", /avvist/).hva, /^oppsett\/workflows\/inntak\.yaml er avvist i planen: definition, node hendelse/);
  assert.match(rad(k, "Filene", /er ikke i sandkasse/).hva, /^1 fil er ikke i sandkasse \(oppsett\/workflows\/vedtak\.yaml\)$/);
  assert.match(rad(k, "Filene", /ulik/).hva, /^1 fil er ulik i repoet og i sandkasse/);
  assert.deepEqual(["Teamet", "Varslingen", "Kilden"].map((n) => rad(k, "Stegene på kravene", new RegExp(n)).status), ["mangler", "bevis", "info"]);
  assert.match(rad(k, "Stegene på kravene", /Teamet/).hva, /^«Teamet settes opp» \(losninger\/parkering\/krav\/roller\.md, kravet team\) er ikke ført som gjort i sandkasse$/);
  // Det samme steget på to krav er ett steg: beviset føres ett sted.
  const to = klar({ ...ALT(), steg: [...STEG, { ...STEG[0], krav: "publisert", fields: { steg: STEG[0].steg, hvorfor: "x" } }] });
  assert.equal(to.klar, true);
  assert.equal(to.deler.find((d) => d.navn === "Stegene på kravene").rader.length, 1);
  assert.match(rad(to, "Stegene på kravene", /Veiviseren/).hva, /kravet veiviseren; losninger\/parkering\/krav\/forlop\.md, kravet publisert\)$/);
  const ulest = klar({ ...ALT(), eksport: { feil: "fetch failed" }, plan: { feil: "fetch failed" }, integrasjoner: null });
  assert.deepEqual([rad(ulest, "Filene", /ikke lest/).status, rad(ulest, "Strømmene", /innsendt/).status, rad(ulest, "Integrasjonene", /ikke lest/).status], [ULEST, ULEST, ULEST], "det som ikke er lest, er aldri grønt");
  const tom = klar({ behov: behovene({ docs: [] }), integrasjoner: { systems: [], ukjente: [], merknader: [] }, eksport: { ok: true, files: [], notExported: [] }, plan: [], flyter: null });
  assert.equal(tom.klar, false, "uten en løsning er det ingenting å sende inn i");
  assert.match(rad(tom, "Filene", /Ingen filer/).hva, /ingen løsning er bygget/);
});

test("skriptet leser repoet og sandkassen, og gir exit 0 bare når alt er grønt", async () => {
  const root = mkdtempSync(join(tmpdir(), "klar-"));
  const skriv = (p, t) => {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), typeof t === "string" ? t : JSON.stringify(t));
  };
  skriv(".claude/neo.config.json", { version: 1, neo: { environments: ["sandkasse", "produksjon"], defaultEnv: "sandkasse", byEnv: { sandkasse: { url: "https://neo.example", apiClient: { clientId: "k" } } } } });
  skriv("kunde.yaml", 'type: kunde\nkunde: { navn: Eksempel kommune, organisasjonsnummer: "" }\n');
  skriv("oppsett/workflows/varsel.yaml", "apiVersion: neo-config/v1\nkind: workflow\nspec:\n  name: Varsel\n  definition:\n    nodes:\n      - id: a\n        data: { type: SetCaseStatus }\n");
  skriv("oppsett/case-wizards/parkering.yaml", VEIVISER);
  skriv("losninger/parkering/losning.yaml", "formal: x\neier: Kunden\nstatus: i-test\nintegrasjoner: []\n");
  const krav = (miljo) => `## veiviseren Saken ledes steg for steg\n\n\`\`\`yaml\nflyt: menneske\nhvorfor: x\nkilde: [K1]\nblir:\n  - fil: oppsett/case-wizards/parkering.yaml\n  - steg: Veiviseren publiseres i sandkassen\n    hvorfor: Gjennomføringen skriver utkastet\n${miljo}\`\`\`\n`;
  skriv("losninger/parkering/krav/forlop.md", krav(""));
  execFileSync("git", ["init", "-q", root]);
  const kall = [];
  const api = (flyt) => ({
    get: async (p) => (kall.push(`GET ${p}`), p === "/api/config/export" ? { ok: true, files: [{ path: "workflows/varsel.yaml" }, { path: "case-wizards/parkering.yaml" }], notExported: [] } : p === "/api/workflows" ? [{ name: "Varsel", status: flyt, published: flyt === "ACTIVE", hasDraft: false, antallFunn: 0, notReceiving: null }] : { integrations: [], mailboxes: [] }),
    post: async (p, body) => (kall.push(`POST ${p}`), { files: body.files.map((f) => ({ path: f.path, action: "unchanged" })) }),
  });
  const cwd = process.cwd();
  process.chdir(root);
  try {
    const kjor = async (probe, argv = []) => {
      const linjer = [];
      const kode = await main(argv, { log: (l) => linjer.push(l), probe: { manifester: ALLE, plugins: ["forvaltning"], cmd: () => "2027-03-01", ...probe } });
      return { kode, ut: linjer.join("\n") };
    };
    const utkast = await kjor({ api: api("DRAFT") });
    assert.equal(utkast.kode, 1);
    assert.match(utkast.ut, /Nei: 2 mangler, og 1 kan ikke leses med maskinklienten\.\n\n→ Neste \(Flytene\): Flyten «Varsel» \(oppsett\/workflows\/varsel\.yaml\) er et utkast, aldri slått på\n  Slå flyten på med bryteren i lista over flyter i sandkasse/);
    assert.deepEqual(kall.filter((k) => !k.includes("environment")), ["GET /api/config/export", "POST /api/config/plan-set", "GET /api/workflows"], "bare lesing, og planen som ikke lagrer");
    assert.equal(kall.filter((k) => k.includes("environment")).length, 1, "sandkassen leses én gang");

    skriv("losninger/parkering/krav/forlop.md", krav('    miljo:\n      sandkasse:\n        status: ferdig\n        bevis: { dato: 2027-03-02, hvordan: ui, hva: "Veiviseren står som publisert", dekker: ["veiviser:parkering"] }\n'));
    const klart = await kjor({ api: api("ACTIVE") });
    assert.equal(klart.kode, 0, klart.ut);
    assert.match(klart.ut, /Ja: klar for innsending\./);
    const json = JSON.parse((await kjor({ api: api("ACTIVE") }, ["--json"])).ut);
    assert.deepEqual([json.klar, json.behov.veivisere[0].sakstype], [true, "parkering"]);
    assert.equal((await kjor({ api: api("ACTIVE"), cmd: () => "2027-03-09" })).kode, 1, "fila er endret etter beviset");

    const nede = await kjor({ api: { get: async () => { throw new Error("fetch failed"); }, post: async () => { throw new Error("fetch failed"); } } });
    assert.equal(nede.kode, 1);
    assert.match(nede.ut, /Planen for filene i oppsett\/ er ikke lest: fetch failed/);
    await assert.rejects(main(["--ukjent"]), Usage);
  } finally {
    process.chdir(cwd);
    rmSync(root, { recursive: true });
  }
});
