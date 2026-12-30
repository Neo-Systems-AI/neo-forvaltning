import { test } from "node:test";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import * as integrasjonene from "./integrasjoner.mjs";
import { analyse, groenn, handlerFor, main, parseRef, refsIn, render, tittel, orgen, verdiavtrykk } from "./integrasjoner.mjs";
import { iBruk, iMappa, les } from "./manifester.mjs";

// Manifestene leses fra pluginene i dette repoet, ikke fra markedsplassen på maskinen.
process.env.NEO_FORVALTNING_MANIFESTER = fileURLToPath(new URL("../..", import.meta.url));

const write = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};

const FLYT = (ref) => `apiVersion: neo-config/v1\nkind: workflow\nspec:\n  name: Varsling\n  nodes:\n    - type: integration\n      integrationId: "${ref}"\n    - type: email\n      sender: { mode: POSTBOKS, integrationId: "ref:mailbox:MICROSOFT/postmottak@kommune.example" }\n`;

const DATA = {
  version: 1,
  hvelv: "kv-kunde",
  neo: { environments: ["sandkasse", "produksjon"], defaultEnv: "sandkasse", byEnv: { sandkasse: { url: "https://neo.example", apiClient: { clientId: "k" } } } },
  maskinporten: { miljo: "test", klienter: { fiks: { clientId: "<klient-id>" } } },
  fiks: { miljo: "test", klient: "fiks" },
};

const ALLE = iMappa(process.env.NEO_FORVALTNING_MANIFESTER);
const ref = (token, manifester = ALLE) => ({ ...parseRef(token, manifester), files: ["oppsett/workflows/a.yaml"] });
const part = (r, system) => r.systems.find((s) => s.system === system);
const rad = (r, system, re) => part(r, system)?.rader.find((x) => re.test(x.hva));

// En flyt slik Neo skriver den: stegtypen og koblingen til integrasjonen står på noden.
const flyt = (noder) => `apiVersion: neo-config/v1\nkind: workflow\nspec:\n  name: Flyt\n  definition:\n    nodes:\n${noder.map(([type, id], i) => `      - id: n${i}\n        data:\n          type: ${type}\n${id ? `          integrationId: "${id}"\n` : ""}`).join("")}`;
const iRepo = (filer, manifester = ALLE) => {
  const root = mkdtempSync(join(tmpdir(), "integrasjoner-"));
  for (const [p, t] of Object.entries(filer)) write(root, p, t);
  const refs = refsIn(root, "oppsett", manifester);
  rmSync(root, { recursive: true });
  return refs;
};

const task = (system, id, fields, title = id) => ({ system, id, title, ref: `${system}/${id}`, file: `integrasjoner/${system}/hos-kunden.md`, fields, etter: (fields.etter ?? []).map((e) => (e.includes("/") ? e : `${system}/${e}`)) });

test("en peker leses slik Neo skriver den, med / og % kodet i navnet", () => {
  assert.deepEqual(parseRef("ref:integration:KS_FIKS/Fiks%2FSvarUt 100%25"), { kind: "integration", ref: "ref:integration:KS_FIKS/Fiks%2FSvarUt 100%25", slag: "integrasjoner", type: "KS_FIKS", app: "KS_FIKS", name: "Fiks/SvarUt 100%", system: "fiks" });
  assert.equal(parseRef("ref:mailbox:MICROSOFT/a@b.example").system, "entra");
  assert.equal(parseRef("ref:integration:SVARINN/Mottak").system, "fiks", "et system kan ha flere typer");
  assert.equal(parseRef("ref:integration:SALESFORCE/X").system, null, "en type ingen plugin kjenner");
  assert.equal(parseRef("org"), null);
});

test("pekerne i oppsettet samles, hver én gang, med filene", () => {
  const root = mkdtempSync(join(tmpdir(), "integrasjoner-"));
  write(root, "oppsett/workflows/a.yaml", FLYT("ref:integration:KRR/Kontaktregisteret"));
  write(root, "oppsett/workflows/b.yaml", FLYT("ref:integration:KRR/Kontaktregisteret"));
  write(root, "oppsett/workflows/c.yaml", "ikke: [gyldig");
  const refs = refsIn(root, "oppsett");
  assert.deepEqual(refs.map((r) => [r.ref, r.files.length]), [
    ["ref:integration:KRR/Kontaktregisteret", 2],
    ["ref:mailbox:MICROSOFT/postmottak@kommune.example", 2],
  ]);
  rmSync(root, { recursive: true });
});

test("systemene regnes ut av pekerne, mappene og pluginene, og utstederen av klientene står først", () => {
  const refs = [parseRef("ref:integration:KS_FIKS/Fiks"), parseRef("ref:integration:DOCUMASTER/Arkiv")].map((r) => ({ ...r, files: ["oppsett/workflows/a.yaml"] }));
  const r = analyse({ data: DATA, refs, environment: { integrations: [{ ref: "ref:integration:DOCUMASTER/Arkiv" }], mailboxes: [] }, keyNames: new Set(), plugins: ["forvaltning", "solution", "fiks", "maskinporten"], systemDirs: ["altinn"], tasks: [] });
  assert.deepEqual(r.systems.map((s) => s.system), ["maskinporten", "altinn", "documaster", "fiks"]);
  assert.match(rad(r, "altinn", /Ingen type er i bruk/).hva, /ALTINN_APPS under integrasjoner.*neo\.iBruk/, "mappa alene gjør ikke typen til i bruk");
  assert.deepEqual(part(r, "altinn").rader.filter((x) => x.status !== "info").map((x) => x.hva), ["Pluginen altinn"], "det som ikke er i bruk, krever bare pluginen til mappa");
  const fiks = r.systems.find((s) => s.system === "fiks");
  assert.match(fiks.neste, /hos-kunden\.md, med tilgangen først/);
  assert.ok(fiks.rader.some((x) => x.status === "mangler" && /Integrasjonen «Fiks» \(KS_FIKS\)/.test(x.hva) && /navnet «Fiks» nøyaktig/.test(x.neste)));
  const doc = r.systems.find((s) => s.system === "documaster");
  assert.match(doc.rader[0].neste, /^claude plugin install documaster@neo-forvaltning --scope project/);
  assert.ok(doc.rader.some((x) => x.status === "ok" && /«Arkiv»/.test(x.hva)));
  assert.ok(doc.rader.some((x) => x.status === "mangler" && x.hva === "documaster.apiUrl"));
});

test("oppgavene hos kunden: et ferdig steg uten bevis er gult og neste steg, så det neste som ikke venter", () => {
  const tasks = [
    task("maskinporten", "tilgang", { status: "ferdig", hvem: "Agenten", bevis: { dato: "2027-01-02", hvordan: "api", hva: "token" } }),
    task("maskinporten", "klient", { status: "ferdig", hvem: "Agenten" }, "Lag klienten"),
    task("fiks", "integrasjon", { status: "ikke-startet", hvem: "Administratoren", etter: ["maskinporten/klient"] }, "Lag integrasjonen"),
    task("fiks", "rolle", { status: "ikke-startet", hvem: "Administratoren", etter: ["avtale"] }, "Rollen"),
    task("fiks", "avtale", { status: "i-gang", hvem: "Arkivlederen" }, "Avtalen"),
  ];
  const refs = [ref("ref:integration:KS_FIKS/Fiks")];
  const r = analyse({ data: DATA, refs, environment: null, keyNames: new Set(["fiks--integrasjon-passord"]), plugins: ["fiks", "maskinporten"], systemDirs: ["fiks", "maskinporten"], tasks });
  const mp = r.systems.find((s) => s.system === "maskinporten");
  assert.match(mp.neste, /^Verifiser «Lag klienten»/);
  assert.ok(mp.rader.some((x) => x.status === "bevis" && /ferdig i sandkasse uten bevis/.test(x.hva)));
  assert.ok(mp.rader.some((x) => x.status === "info" && /hos-kunden\.md sier ikke hvilket miljø statusen gjelder: den er lest som den står/.test(x.hva)), "den gamle formen leses i en overgang, og raden sier det");
  assert.equal(mp.status, "mangler", "statusen er det verste: klient-id-en mangler, selv om beviset er neste steg");
  const fiks = r.systems.find((s) => s.system === "fiks");
  assert.equal(fiks.neste, "Gjør «Lag integrasjonen» i sandkasse (Administratoren), og verifiser det rett etterpå");
  assert.ok(fiks.rader.some((x) => x.status === "venter" && x.neste === "Venter på fiks/avtale"));
  assert.ok(mp.rader.some((x) => x.status === "mangler" && x.hva === "maskinporten.klienter"), "klient-id-en er en plassholder");
  assert.ok(fiks.rader.some((x) => x.status === "ok" && x.hva === "nøkkel fiks--integrasjon-passord"));
  assert.equal(rad(r, "fiks", /fiks--svarinn-passord/).hva, "nøkkel fiks--svarinn-passord står ikke i hvelvet (hører til SVARINN, som ikke er i bruk)", "en hemmelighet på en type kunden ikke bruker, mangler ikke, og raden sier hvilken type");
  const utenPassord = analyse({ data: DATA, refs, environment: null, keyNames: new Set(), plugins: ["fiks", "maskinporten"], systemDirs: ["fiks", "maskinporten"], tasks });
  assert.ok(utenPassord.systems.find((s) => s.system === "fiks").rader.some((x) => x.status === "mangler" && x.hva === "nøkkel fiks--integrasjon-passord"), "en hemmelighet integrasjonen i bruk (KS_FIKS) trenger, er rød når den mangler");
  assert.match(render(r), /## ❌ KS Fiks \(fiks\): system og utsteder\n\nHvorfor: KS_FIKS «Fiks»: oppsett\/workflows\/a\.yaml peker på den\.\n\n- ✅ Pluginen fiks/);
  assert.match(render(r), /## ❌ Maskinporten \(maskinporten\): utsteder/);
  assert.match(render(r), /- ⚠️ maskinporten\/klient er ferdig i sandkasse uten bevis/);
  const info = mp.rader.find((x) => /maskinporten--fiks-nokkel/.test(x.hva));
  assert.equal(info?.status, "info", "feilsøkingsnøkkelen er informasjon, ikke noe som mangler");
});

test("alt på plass: neste steg er «Verifiser» i Neo, og et hvelv som ikke kan leses, er ukjent", () => {
  const data = { ...DATA, maskinporten: { miljo: "test", klienter: { fiks: { clientId: "abc", scopes: ["ks:fiks"] } } }, fiks: { miljo: "test", klient: "fiks" } };
  const tasks = [task("fiks", "tilgang", { hvem: "Agenten", miljo: { sandkasse: { status: "ferdig", bevis: { dato: "2027-01-02", hvordan: "ui", hva: "rollen gir familierelasjoner", org: "a" } } } })];
  const refs = [{ ...parseRef("ref:integration:KS_FIKS/Fiks"), files: ["a.yaml"] }];
  const env = { organization: { id: "a" }, integrations: [{ ref: "ref:integration:KS_FIKS/Fiks" }], mailboxes: [] };
  let r = analyse({ data, refs, environment: env, keyNames: new Set(["fiks--integrasjon-passord", "fiks--svarinn-passord"]), plugins: ["fiks"], systemDirs: ["fiks"], tasks });
  const fiks = r.systems.find((s) => s.system === "fiks");
  assert.equal(fiks.status, "ok");
  assert.match(fiks.neste, /kjør «Verifiser» på integrasjonen i Neo/);
  assert.equal(rad(r, "fiks", /Oppgavene hos kunden/).hva, "Oppgavene hos kunden i sandkasse (1 av 1)");
  r = analyse({ data, refs, environment: { feil: "403" }, keyNames: { feil: "Please run 'az login'" }, plugins: ["fiks"], systemDirs: ["fiks"], tasks });
  const f2 = r.systems.find((s) => s.system === "fiks");
  assert.equal(f2.status, "ukjent");
  assert.ok(f2.rader.some((x) => x.status === "ukjent" && /az login/.test(x.neste)));
  assert.ok(f2.rader.some((x) => x.status === "ukjent" && /Kunne ikke lese sandkassen: 403/.test(x.neste)));
});

test("CLI: leser repoet og sandkassen, og gir exit 1 når noe mangler", async () => {
  const root = mkdtempSync(join(tmpdir(), "integrasjoner-"));
  write(root, ".claude/neo.config.json", JSON.stringify({ ...DATA, hvelv: "<hvelv>" }));
  write(root, ".claude/settings.json", JSON.stringify({ enabledPlugins: { "forvaltning@neo-forvaltning": true, "krr@neo-forvaltning": true } }));
  write(root, "oppsett/workflows/a.yaml", FLYT("ref:integration:KRR/Kontaktregisteret"));
  write(root, "integrasjoner/krr/hos-kunden.md", "## tilgang Sjekk tilgangen\n\n```yaml\nstatus: ikke-startet\nhvem: Agenten\n```\n");
  execFileSync("git", ["init", "-q", root]);
  const cwd = process.cwd();
  process.chdir(root);
  try {
    const lines = [];
    const api = { get: async (path) => (assert.equal(path, "/api/config/environment"), { integrations: [{ appName: "KRR", name: "Kontaktregisteret", ref: "ref:integration:KRR/Kontaktregisteret" }], mailboxes: [] }) };
    const code = await main([], { log: (l) => lines.push(l), probe: { api } });
    assert.match(lines.join("\n"), /Manifestene er lest fra mappa /);
    const out = lines.join("\n");
    assert.equal(code, 1);
    assert.match(out, /Neo er lest \(sandkasse\): 1 integrasjoner og 0 postbokser/);
    assert.match(out, /✅ Integrasjonen «Kontaktregisteret» \(KRR\) i sandkassen/);
    assert.match(out, /Postboksen postmottak@kommune.example \(MICROSOFT\) i sandkassen/);
    assert.match(out, /## ❌ Microsoft 365 \(entra\)/);
    assert.match(out, /^# Integrasjonene i sandkasse\n\nIntegrasjonene er per miljø i Neo\. Dette er sandkasse/);
    assert.match(out, /Hvorfor: KRR «Kontaktregisteret»: oppsett\/workflows\/a\.yaml peker på den\./, "oversikten sier hvorfor hver integrasjon er med");
    assert.match(out, /→ Neste: Gjør «Sjekk tilgangen» i sandkasse \(Agenten\)/);
    const json = [];
    await main(["--json", "--uten-neo"], { log: (l) => json.push(l), probe: {} });
    assert.equal(JSON.parse(json[0]).environment, null);
  } finally {
    process.chdir(cwd);
    rmSync(root, { recursive: true });
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// Modellen prøvd på typiske tilfeller, med manifestene i repoet. Tilfellene som legger til noe nytt (en type, en
// utsteder), går gjennom sjekken av manifestene og lesingen fra mappa, og står i scripts/modell.test.mjs.

const kjor = (o) => analyse({ data: DATA, refs: [], keyNames: new Set(), plugins: [], tasks: [], manifester: ALLE, ...o });

test("i bruk: en peker eller et steg i oppsettet, eller neo.iBruk i config-fila, og sandkassen sier bare hva som finnes", () => {
  const fiks = ALLE.fiks;
  assert.deepEqual([...iBruk(fiks, { data: DATA })], [], "en verdi som er satt, gjør ikke typen til i bruk");
  assert.deepEqual([...iBruk(fiks, { data: DATA, refs: [ref("ref:integration:KS_FIKS/Fiks")] })], ["integrasjoner:KS_FIKS"]);
  assert.deepEqual([...iBruk(fiks, { data: { neo: { iBruk: { integrasjoner: ["SVARINN"] } } } })], ["integrasjoner:SVARINN"]);
  assert.deepEqual([...iBruk(fiks, { data: { neo: { iBruk: { postbokser: ["SVARINN"] } } } })].sort(), ["integrasjoner:SVARINN", "postbokser:SVARINN"], "postboksen trenger integrasjonen den kobles til gjennom");
  assert.deepEqual([...iBruk(ALLE.esignering, { data: {} })], [], "et system med én type er ikke i bruk av den grunn");
  // SvarInn finnes i sandkassen, men ingen peker viser til den, og kunderepoet sier det ikke: til informasjon.
  const environment = { integrations: [{ appName: "SVARINN", name: "Mottak", ref: "ref:integration:SVARINN/Mottak" }], mailboxes: [] };
  const r = kjor({ refs: [ref("ref:integration:KS_FIKS/Fiks")], environment, plugins: ["fiks", "maskinporten"] });
  assert.equal(rad(r, "fiks", /SVARINN \(integrasjoner\) finnes i sandkassen, men er ikke i bruk/).status, "info");
  assert.equal(rad(r, "fiks", /fiks--svarinn-passord/).status, "info");
  // Sagt i config-fila: da kreves klientene, verdiene og hemmelighetene, uten en peker.
  const sagt = kjor({ data: { ...DATA, neo: { ...DATA.neo, iBruk: { integrasjoner: ["SVARINN"] } } }, plugins: ["fiks"] });
  assert.equal(rad(sagt, "fiks", /nøkkel fiks--svarinn-passord$/).status, "mangler");
  // En plugin som er på uten at noe er i bruk, krever ingenting.
  const paa = kjor({ plugins: ["krr", "maskinporten"] });
  assert.deepEqual(paa.systems.map((s) => [s.system, s.status, s.neste]), [["krr", "ok", "Ingenting å gjøre: ikke i bruk"], ["maskinporten", "ok", "Ingenting å gjøre: ikke i bruk"]]);
  assert.match(rad(paa, "maskinporten", /Ingen klient i bruk/).hva, /utstedt her/);
});

test("i bruk følger også av stegene: en flyt med et steg som kaller med en integrasjon, uten en peker til den", () => {
  // Koblingen til integrasjonen er satt i organisasjonen (integrationId: org), så fila har ingen peker. Stegtypen sier
  // typen (kopien av Neos typer), og typen er i bruk uten at kunderepoet fører den i neo.iBruk.
  const refs = iRepo({
    "oppsett/workflows/arkiver.yaml": flyt([["DocumasterOpprettJournalpost", "org"], ["DocumasterOpprettDokument", "org"], ["SetCaseStatus", null]]),
    "oppsett/workflows/journal.yaml": flyt([["DocumasterOpprettJournalpost", "org"], ["OppslagKrr", "ref:integration:KRR/Kontaktregisteret"]]),
  });
  assert.deepEqual(refs.map((r) => [r.kind, r.ref, r.system, r.files, r.stegtyper ?? null]), [
    ["steg", "steg:DOCUMASTER", "documaster", ["oppsett/workflows/arkiver.yaml", "oppsett/workflows/journal.yaml"], ["DocumasterOpprettDokument", "DocumasterOpprettJournalpost"]],
    ["integration", "ref:integration:KRR/Kontaktregisteret", "krr", ["oppsett/workflows/journal.yaml"], null],
  ], "et steg med en peker teller gjennom pekeren; et steg som ikke kaller med en integrasjon, teller ikke");
  assert.deepEqual([...iBruk(ALLE.documaster, { data: {}, refs })], ["integrasjoner:DOCUMASTER"], "samme begrep som for en peker");

  // Raden sier at typen finnes, ikke at stegene er koblet: det måler etablert.mjs med planen fra Neo.
  const doc = refs.filter((r) => r.type === "DOCUMASTER");
  const typen = (integrations) => part(kjor({ refs: doc, ...(integrations ? { environment: { integrations, mailboxes: [] } } : {}), plugins: ["documaster"] }), "documaster").rader.filter((x) => /av typen DOCUMASTER/.test(x.hva)).map((x) => [x.status, x.hva]);
  const en = { appName: "DOCUMASTER", name: "Arkivet", ref: "ref:integration:DOCUMASTER/Arkivet" };
  assert.deepEqual(typen([]), [["mangler", "En integrasjon av typen DOCUMASTER i sandkassen"]]);
  assert.deepEqual(typen([en]), [["ok", "Én integrasjon av typen DOCUMASTER finnes i sandkassen: «Arkivet». Om stegene er koblet til den, måler etablert.mjs"]]);
  assert.deepEqual(typen([en, { ...en, name: "Prøve" }]), [["ok", "2 integrasjoner av typen DOCUMASTER finnes i sandkassen: «Arkivet», «Prøve». Om stegene er koblet til den, måler etablert.mjs"]]);
  assert.deepEqual(typen(null), [["ukjent", "En integrasjon av typen DOCUMASTER i sandkassen"]], "sandkassen er ikke lest");
  const uten = kjor({ refs: doc, environment: { integrations: [], mailboxes: [] }, plugins: ["documaster"] });
  assert.deepEqual(part(uten, "documaster").hvorfor, ["DOCUMASTER, koblet i organisasjonen: oppsett/workflows/arkiver.yaml, oppsett/workflows/journal.yaml har stegene DocumasterOpprettDokument, DocumasterOpprettJournalpost, som kaller med typen. Ingen peker: koblingen til integrasjonen settes i organisasjonen (integrationId: org)"]);
  assert.equal(rad(uten, "documaster", /^En integrasjon av typen/).neste, "Lag integrasjonen i sandkassen i Neo-UI, med typen DOCUMASTER, og kjør «Verifiser». Koble så stegene til den i Neo-UI (oppsett/workflows/arkiver.yaml, oppsett/workflows/journal.yaml: DocumasterOpprettDokument, DocumasterOpprettJournalpost)");
  assert.equal(rad(uten, "documaster", /finnes i sandkassen, men er ikke i bruk/), undefined);
  assert.notEqual(part(uten, "documaster").neste, "Ingenting å gjøre: ikke i bruk");
});

test("en type med både en peker og et steg uten peker har én rad, med begge grunnene, og står én gang som ukjent", () => {
  const filer = { "oppsett/workflows/a.yaml": flyt([["DocumasterOpprettJournalpost", "ref:integration:DOCUMASTER/Arkivet"], ["DocumasterOpprettDokument", "org"]]) };
  const refs = iRepo(filer);
  assert.deepEqual(refs.map((r) => r.ref), ["ref:integration:DOCUMASTER/Arkivet", "steg:DOCUMASTER"]);
  const iSandkassen = (integrations) => part(kjor({ refs, environment: { integrations, mailboxes: [] }, plan: [], plugins: ["documaster"] }), "documaster").rader.filter((x) => /sandkassen/.test(x.hva)).map((x) => [x.status, x.hva]);
  // Pekeren sier navnet: det er den raden som gjelder, også når en annen integrasjon av typen finnes.
  assert.deepEqual(iSandkassen([]), [["mangler", "Integrasjonen «Arkivet» (DOCUMASTER) i sandkassen"]]);
  assert.deepEqual(iSandkassen([{ appName: "DOCUMASTER", name: "Annet", ref: "ref:integration:DOCUMASTER/Annet" }]), [["mangler", "Integrasjonen «Arkivet» (DOCUMASTER) i sandkassen: finnes ikke med det navnet, og planen fra Neo gir ikke hvert steg sandkassens egen («Annet» (DOCUMASTER))"]]);
  assert.deepEqual(iSandkassen([{ appName: "DOCUMASTER", name: "Arkivet", ref: "ref:integration:DOCUMASTER/Arkivet" }]), [["ok", "Integrasjonen «Arkivet» (DOCUMASTER) i sandkassen"]]);
  assert.deepEqual(part(kjor({ refs, plugins: ["documaster"] }), "documaster").hvorfor.map((h) => h.split(":")[0]), ["DOCUMASTER «Arkivet»", "DOCUMASTER, koblet i organisasjonen"]);
  // Ingen plugin kjenner typen: én linje, med filene.
  const { documaster: _, ...andre } = ALLE;
  const ukjent = iRepo({ ...filer, "oppsett/workflows/b.yaml": flyt([["DocumasterOpprettDokument", "org"]]) }, { ...andre });
  assert.deepEqual(kjor({ refs: ukjent, plugins: [], manifester: andre }).ukjente.map((u) => [u.hva, u.hvor]), [["DOCUMASTER (integrasjoner)", "oppsett/workflows/a.yaml, oppsett/workflows/b.yaml"]]);
});

test("et steg uten gyldig integrationId er rødt for seg, og endrer ikke ordlyden for stegene med org", () => {
  // Neo avviser steget i planen, både uten integrationId og med en id som ikke er en peker.
  const refs = iRepo({ "oppsett/workflows/c.yaml": flyt([["OppslagKrr", "org"], ["OppslagKrr", null]]), "oppsett/workflows/d.yaml": flyt([["SvarUtSend", "0b1f-en-id"]]) });
  assert.deepEqual(refs.map((r) => [r.ref, r.files]), [["steg:KRR", ["oppsett/workflows/c.yaml"]], ["steg-ugyldig:KRR", ["oppsett/workflows/c.yaml"]], ["steg-ugyldig:KS_FIKS", ["oppsett/workflows/d.yaml"]]]);
  const r = kjor({ refs, environment: { integrations: [{ appName: "KRR", name: "Kontaktregisteret", ref: "ref:integration:KRR/Kontaktregisteret" }], mailboxes: [] }, plugins: ["krr", "fiks"] });
  assert.deepEqual(part(r, "krr").hvorfor, [
    "KRR, koblet i organisasjonen: oppsett/workflows/c.yaml har steget OppslagKrr, som kaller med typen. Ingen peker: koblingen til integrasjonen settes i organisasjonen (integrationId: org)",
    "KRR, uten gyldig integrationId: oppsett/workflows/c.yaml har steget OppslagKrr, som kaller med typen, uten en peker og uten org. Neo avviser steget i planen: integrationId er en peker eller org",
  ]);
  const ugyldig = rad(r, "krr", /har ikke en gyldig integrationId$/);
  assert.deepEqual([ugyldig.status, ugyldig.hva, ugyldig.neste], ["mangler", "Steget OppslagKrr i oppsett/workflows/c.yaml har ikke en gyldig integrationId", "Sett integrationId på steget i fila: en peker (ref:integration:KRR/<navn>), eller org når koblingen settes i organisasjonen. Neo avviser steget i planen slik det står"]);
  assert.equal(rad(r, "krr", /^Én integrasjon av typen KRR finnes/).status, "ok");
  assert.equal(rad(r, "fiks", /SvarUtSend i oppsett\/workflows\/d\.yaml har ikke en gyldig integrationId$/).status, "mangler");
  assert.deepEqual([...iBruk(ALLE.fiks, { data: {}, refs })], ["integrasjoner:KS_FIKS"], "typen er i bruk, så det den trenger, kreves");
});

test("integrationId: org på en stegtype kopien av Neos typer ikke har: kan ikke avgjøres, og er aldri grønt", () => {
  const refs = iRepo({ "oppsett/workflows/b.yaml": flyt([["DocumasterNyttSteg", "org"]]) });
  assert.deepEqual(refs.map((r) => [r.kind, r.ref, r.system, r.type, r.stegtyper]), [["steg-ukjent", "steg-ukjent:DocumasterNyttSteg", null, null, ["DocumasterNyttSteg"]]]);
  assert.deepEqual([...iBruk(ALLE.documaster, { data: {}, refs })], [], "typen er ikke kjent, så ingenting kan kreves");
  const r = kjor({ refs, environment: { integrations: [], mailboxes: [] }, plugins: ["documaster"] });
  assert.deepEqual(r.ukjente, [{ ref: "steg-ukjent:DocumasterNyttSteg", hva: "steget DocumasterNyttSteg med integrationId: org", avgjores: false, files: ["oppsett/workflows/b.yaml"], hvor: "oppsett/workflows/b.yaml" }]);
  assert.equal(groenn({ ...r, merknader: [] }), false);
  assert.match(render(r), /\n◻️ Steget DocumasterNyttSteg med integrationId: org, oppsett\/workflows\/b\.yaml: kan ikke avgjøres hvilken integrasjon steget bruker: stegtypen står ikke i kopien av Neos typer i pluginen forvaltning\. Oppdater pluginen forvaltning \(\/forvaltning:oppdater\), og kjør på nytt\.$/);
  // En node uten data, eller med noe annet enn tekst i feltene, stopper ikke lesingen.
  assert.deepEqual(iRepo({ "oppsett/workflows/f.yaml": "kind: workflow\nspec:\n  name: F\n  definition:\n    nodes:\n      - null\n      - id: x\n      - id: y\n        data: null\n      - id: z\n        data: { type: OppslagKrr, integrationId: 5 }\n" }).map((x) => x.ref), ["steg-ugyldig:KRR"]);
});

test("en oppgave som er ferdig med et bevis som sier at den ikke kan verifiseres, har sitt eget merke", () => {
  const steg = (bevis) => task("krr", "avtale", { hvem: "IT", miljo: { sandkasse: { status: "ferdig", ...(bevis ? { bevis } : {}) } } }, "Avtalen er inngått");
  const kjorMedSteg = (bevis) => kjor({ refs: [ref("ref:integration:KRR/Kontaktregisteret")], plugins: ["krr"], tasks: [steg(bevis)] });
  const r = kjorMedSteg({ dato: "2027-01-12", hvordan: "kan-ikke", hva: "Avtalen ligger hos kunden, og kan ikke leses herfra" });
  const f = rad(r, "krr", /^krr\/avtale/);
  assert.deepEqual([f.status, f.hva, f.neste], ["forbehold", "krr/avtale er ført som ferdig i sandkasse, men kan ikke verifiseres: Avtalen ligger hos kunden, og kan ikke leses herfra", undefined]);
  assert.match(render(r), /\n- ❔ krr\/avtale er ført som ferdig i sandkasse, men kan ikke verifiseres/);
  assert.equal(rad(kjorMedSteg({ dato: "2027-01-12", hvordan: "ui", hva: "lest" }), "krr", /^krr\/avtale/), undefined, "et bevis som er lest, gir ingen rad");
  assert.equal(rad(kjorMedSteg(null), "krr", /^krr\/avtale/).status, "bevis");
});

test("et HTTP-steg uten integrasjon er i orden; med en er typen i bruk", () => {
  const flyten = (mer) => iRepo({ "oppsett/workflows/h.yaml": `kind: workflow\nspec: { name: H, definition: { nodes: [{ id: a, data: { type: HttpRequest${mer} } }] } }\n` }).map((r) => [r.kind, r.type]);
  assert.deepEqual([flyten(""), flyten(", integrationId: org")], [[], [["steg", "HTTP_CONNECTION"]]]);
});

test("et bevis gjelder bare organisasjonen i Neo det ble ført i", () => {
  assert.deepEqual([orgen({ organization: { id: "a" }, clone: { runId: "k" } }), orgen({ organization: { id: "a" }, clone: null }), orgen({}), orgen(null)], ["a/k", "a", null, null]);
  const steg = task("krr", "avtale", { hvem: "IT", miljo: { sandkasse: { status: "ferdig", bevis: { dato: "2027-01-12", hvordan: "ui", hva: "lest", org: "a/k1" } } } }, "Avtalen er inngått");
  const kjorI = (runId) => kjor({ refs: [ref("ref:integration:KRR/Kontaktregisteret")], plugins: ["krr"], tasks: [steg], environment: { organization: { id: "a" }, clone: { runId }, integrations: [], mailboxes: [] } });
  assert.equal(rad(kjorI("k1"), "krr", /^krr\/avtale/), undefined);
  const r = rad(kjorI("k2"), "krr", /^krr\/avtale/);
  assert.deepEqual([r.status, /men beviset gjelder ikke: det ble ført i en annen organisasjon/.test(r.hva), /org: a\/k2 \}/.test(r.neste)], ["bevis", true, true]);
  assert.match(render(kjorI("k2")), /Et bevis føres med org: a\/k2/);
  // Er organisasjonen ikke lest, er det ukjent om beviset gjelder: aldri grønt, og ikke et steg som må gjøres på nytt.
  for (const environment of [{ feil: "403" }, { integrations: [], mailboxes: [] }]) {
    const u = kjor({ systemDirs: ["krr"], plugins: ["krr"], tasks: [steg], environment });
    assert.deepEqual([groenn({ ...u, merknader: [] }), rad(u, "krr", /^krr\/avtale/).status], [false, "ukjent"]);
  }
  assert.equal(rad(kjor({ systemDirs: ["krr"], plugins: ["krr"], tasks: [steg], environment: null }), "krr", /^krr\/avtale/), undefined, "uten Neo holdes beviset ikke mot noe");
});

test("sandkassens integrasjon og postboks kan hete noe annet enn i produksjonen: planen fra Neo avgjør, ikke navnet", async () => {
  const F = "ref:integration:KS_FIKS/Fiks";
  const T = "ref:integration:KS_FIKS/Fiks test";
  const P = "ref:mailbox:MICROSOFT/post@k.example";
  const PT = "ref:mailbox:MICROSOFT/test@k.example";
  const a = "oppsett/workflows/a.yaml";
  const b = "oppsett/workflows/b.yaml";
  const refs = [{ ...ref(F), files: [a, b] }, { ...ref(P), files: [a] }];
  const environment = { integrations: [{ appName: "KS_FIKS", name: "Fiks test", ref: T }], mailboxes: [{ provider: "MICROSOFT", email: "test@k.example", ref: PT }] };
  const fil = (path, bindings, mer = {}) => ({ path: path.replace("oppsett/", ""), action: "unchanged", sandboxBindings: bindings.map(([wanted, binding], i) => ({ nodeId: `n${i}`, wanted, binding })), ...mer });
  const med = (plan, env = environment) => {
    const r = kjor({ refs, environment: env, plan, plugins: ["fiks", "maskinporten", "entra"] });
    return [rad(r, "fiks", /^Integrasjonen «Fiks»/), rad(r, "entra", /^Postboksen post@/)];
  };
  const [i, p] = med([fil(a, [[F, T], [P, PT]]), fil(b, [[F, T]])]);
  assert.deepEqual([i.status, i.hva], ["ok", "Integrasjonen «Fiks» (KS_FIKS) i sandkassen: Neo gir stegene sandkassens egen, «Fiks test» (KS_FIKS)"]);
  assert.deepEqual([p.status, p.hva], ["ok", "Postboksen post@k.example (MICROSOFT) i sandkassen: Neo gir stegene sandkassens egen, test@k.example (MICROSOFT)"]);
  // Aldri grønt når en av filene ikke får den, er avvist, eller får en som ikke finnes.
  for (const plan of [[fil(a, [[F, T]])], [fil(a, [[F, T]]), fil(b, [])], [fil(a, [[F, T]]), fil(b, [[F, T]], { action: "rejected" })], [fil(a, [[F, T]]), fil(b, [[F, "ref:integration:KS_FIKS/Borte"]])]]) assert.equal(med(plan)[0].status, "mangler");
  assert.match(med([])[0].neste, /velger kundens org-admin i promoteringen i Neo hvilken i produksjonen den svarer til\. Ellers lag integrasjonen/);
  // En avvist fil avgjør ingenting: raden ber om å rette den, ikke om å lage en ny integrasjon.
  const [nei] = med([fil(a, [[F, T]]), fil(b, [], { action: "rejected" })]);
  assert.match(nei.hva, /oppsett\/workflows\/b\.yaml er avvist i planen/);
  assert.doesNotMatch(nei.neste, /[Ll]ag integrasjonen/);
  // Miljøet har bare postboksene som kan sende. Planen sier hvilken steget får.
  const [, stum] = med([fil(a, [[F, T], [P, PT]]), fil(b, [[F, T]])], { ...environment, mailboxes: [] });
  assert.deepEqual([stum.status, stum.neste], ["mangler", "Slå på «Kan sende» på postboksen i Neo-UI i sandkassen"]);
  // Planen er ikke lest: ikke kjent. Finnes ingen av typen, er det rødt uansett.
  assert.deepEqual(med({ feil: "403" }).map((x) => x.status), ["ukjent", "ukjent"]);
  assert.match(med({ feil: "403" })[0].hva, /er ikke lest: 403$/);
  assert.deepEqual(med(null, { integrations: [], mailboxes: [] }).map((x) => x.status), ["mangler", "mangler"]);

  // Skriptet leser planen selv, og bare når navnet mangler og sandkassen har en annen av typen.
  const root = mkdtempSync(join(tmpdir(), "integrasjoner-"));
  write(root, ".claude/neo.config.json", JSON.stringify({ ...DATA, hvelv: "<hvelv>" }));
  write(root, a, flyt([["FiksFolkeregisterOppslag", F]]));
  execFileSync("git", ["init", "-q", root]);
  const cwd = process.cwd();
  process.chdir(root);
  try {
    const les = async (navn) => {
      const kall = [];
      const linjer = [];
      const api = { get: async () => ({ integrations: [{ appName: "KS_FIKS", name: navn, ref: `ref:integration:KS_FIKS/${navn}` }], mailboxes: [] }), post: async (sti, body) => (kall.push([sti, body.files.map((f) => f.path)]), { files: [fil(a, [[F, T]])] }) };
      await main([], { log: (l) => linjer.push(l), probe: { api, plugins: ["fiks"] } });
      return [kall, linjer.join("\n")];
    };
    const [kall, ut] = await les("Fiks test");
    assert.deepEqual(kall, [["/api/config/plan-set", ["workflows/a.yaml"]]]);
    assert.match(ut, /✅ Integrasjonen «Fiks» \(KS_FIKS\) i sandkassen: Neo gir stegene sandkassens egen, «Fiks test»/);
    assert.deepEqual((await les("Fiks"))[0], [], "navnet finnes: planen trengs ikke");
  } finally {
    process.chdir(cwd);
    rmSync(root, { recursive: true });
  }
});

test("en ny Fiks-integrasjon hos en kunde: bare kunderepoet endres, med en peker til", () => {
  const refs = [ref("ref:integration:KS_FIKS/Fiks"), ref("ref:integration:KS_FIKS/Fiks barnehage")];
  const r = kjor({ refs, environment: { integrations: [{ appName: "KS_FIKS", name: "Fiks", ref: "ref:integration:KS_FIKS/Fiks" }], mailboxes: [] }, plan: [], plugins: ["fiks", "maskinporten"] });
  assert.equal(rad(r, "fiks", /«Fiks» \(KS_FIKS\)/).status, "ok");
  assert.match(rad(r, "fiks", /«Fiks barnehage» \(KS_FIKS\)/).neste, /med typen KS_FIKS og navnet «Fiks barnehage» nøyaktig slik/);
});

test("KS Fiks har to klienter: tjenesteklienten fra Maskinporten med scopet, og integrasjonens egen, som KS Fiks utsteder", () => {
  assert.deepEqual(ALLE.fiks.integrasjoner.find((o) => o.type === "KS_FIKS").klienter.map((k) => [k.rolle, k.auth, k.utstedere]), [["service", "PRIVATE_KEY_JWT", ["maskinporten"]], ["supplementary", "CLIENT_SECRET", ["fiks"]]]);
  const r = kjor({ refs: [ref("ref:integration:KS_FIKS/Fiks")], plugins: ["fiks", "maskinporten"] });
  assert.deepEqual(r.systems.map((s) => [s.system, s.navn, s.rolle]), [["maskinporten", "Maskinporten", "utsteder"], ["fiks", "KS Fiks", "system og utsteder"]]);
  // Scopet manifestet krever, står ikke på klienten i config-fila: en rad som sier hvilket.
  assert.match(rad(r, "fiks", /^maskinporten\.klienter\.fiks\.scopes$/).neste, /Klienten mangler scopet ks:fiks, som KS_FIKS krever/);
  const med = kjor({ data: { ...DATA, maskinporten: { miljo: "test", klienter: { fiks: { clientId: "abc", scopes: ["ks:fiks", "annet"] } } } }, refs: [ref("ref:integration:KS_FIKS/Fiks")], plugins: ["fiks", "maskinporten"] });
  assert.equal(rad(med, "fiks", /scopes$/), undefined);
  assert.equal(rad(med, "fiks", /nøkkel fiks--integrasjon-passord$/).status, "mangler", "passordet til integrasjonens egen klient");
});

test("Documaster: manifestet lister de tillatte utstederne, og kunderepoet sier hvilken", () => {
  const dm = (documaster, mer = {}) => kjor({ data: { ...DATA, documaster, ...mer }, refs: [ref("ref:integration:DOCUMASTER/Arkiv")], keyNames: new Set(["documaster--client-secret"]), plugins: ["documaster"] });
  const verdier = { apiUrl: "https://a.example", clientId: "c", scope: "openid" };
  const usagt = dm(verdier);
  assert.match(rad(usagt, "documaster", /Klientene til DOCUMASTER: utstederen er ikke sagt/).neste, /Sett documaster\.utsteder .* entra eller documaster/);
  assert.equal(usagt.systems.length, 1, "valget sies én gang, og ingen utsteder kommer med før det er gjort");
  assert.equal(rad(usagt, "documaster", /^documaster\.tokenUrl$/), undefined, "token-adressen kreves ikke før utstederen er sagt");
  const entra = dm({ ...verdier, utsteder: "entra" });
  assert.deepEqual(entra.systems.map((s) => [s.system, s.navn, s.rolle]), [["entra", "Entra ID", "utsteder"], ["documaster", "Documaster", "system"]], "utstederen står først, med utstederens navn");
  assert.equal(tittel(part(entra, "entra")), "Entra ID (entra): utsteder");
  assert.match(part(entra, "entra").rader[0].neste, /^claude plugin install entra@neo-forvaltning --scope project/, "pluginen til utstederen må være på");
  assert.equal(rad(entra, "documaster", /^documaster\.tokenUrl$/), undefined, "med Entra ID følger token-adressen av tenanten");
  assert.equal(rad(entra, "entra", /^entra\.tenantId$/).status, "mangler", "og tenanten er påkrevd hos utstederen");
  assert.equal(rad(dm({ ...verdier, utsteder: "entra" }, { entra: { tenantId: "t" } }), "entra", /^entra\.tenantId$/), undefined);
  const egen = dm({ ...verdier, utsteder: "documaster" });
  assert.deepEqual(egen.systems.map((s) => tittel(s)), ["Documaster (documaster): system, og utstederen Documasters egen pålogging"], "Documasters egen pålogging trenger ingen annen plugin");
  assert.equal(rad(egen, "documaster", /^documaster\.tokenUrl$/).status, "mangler", "hos Documasters egen pålogging står token-adressen i config-fila");
  assert.match(rad(dm({ ...verdier, utsteder: "maskinporten" }), "documaster", /er ikke en utsteder DOCUMASTER kan bruke/).neste, /entra eller documaster/);
});

test("eSignering og SvarInn: klienten er et sertifikat kunden har med seg, eller utstedt av systemet selv", () => {
  const r = kjor({ data: { ...DATA, fiks: { miljo: "test", svarinnMottakersystem: "m" } }, refs: [ref("ref:integration:ESIGNERING/Signering"), ref("ref:integration:SVARINN/Mottak")], plugins: ["fiks", "esignering"] });
  assert.deepEqual(r.systems.map((s) => [s.system, s.rolle]), [["esignering", "system"], ["fiks", "system og utsteder"]], "ingen annen utsteder kommer med");
  assert.match(rad(r, "esignering", /Tjenesteklienten til ESIGNERING/).hva, /kunden har den med\. En utsteder av virksomhetssertifikater/);
  assert.equal(rad(r, "esignering", /Tjenesteklienten/).status, "info");
  assert.deepEqual(ALLE.fiks.integrasjoner.find((o) => o.type === "SVARINN").klienter.map((k) => [k.rolle, k.auth, k.utstedere]), [["service", "PRIVATE_KEY_JWT", ["fiks"]], ["supplementary", "CLIENT_SECRET", ["fiks"]]]);
  assert.equal(rad(r, "fiks", /nøkkel fiks--svarinn-passord$/).status, "mangler", "passordet til mottakersystemet trengs når SVARINN er i bruk");
  assert.match(rad(r, "fiks", /fiks--integrasjon-passord/).hva, /hører til KS_FIKS, som ikke er i bruk/);
  assert.equal(rad(r, "fiks", /^fiks\.klient$/), undefined);
});

test("Microsoft: postboksen, innloggingen og provisjoneringen er hvert sitt slag, og innloggingen sies i neo.iBruk", () => {
  assert.deepEqual(["integrasjoner", "postbokser", "innlogging", "provisjonering"].map((slag) => ALLE.entra[slag].map((o) => o.type)), [["MICROSOFT"], ["MICROSOFT"], ["ENTRA_ID"], ["SCIM"]]);
  // Postboksen flyten sender fra: integrasjonen den kobles til gjennom, er i bruk, med klienten hos Entra ID.
  const post = kjor({ refs: [ref("ref:mailbox:MICROSOFT/postmottak@kommune.example")], plugins: ["entra"] });
  assert.equal(tittel(part(post, "entra")), "Microsoft 365 (entra): system, og utstederen Entra ID");
  assert.equal(rad(post, "entra", /nøkkel exchange--client-secret$/).status, "mangler");
  assert.match(rad(post, "entra", /entra--sso-client-secret/).hva, /hører til ENTRA_ID, som ikke er i bruk/);
  assert.match(rad(post, "entra", /entra--scim-token/).hva, /hører til SCIM, som ikke er i bruk/);
  // Innloggingen har ingen peker: en verdi som er satt, er ikke nok. Kunderepoet sier det.
  const verdi = kjor({ data: { ...DATA, entra: { sso: { clientId: "s" } } }, plugins: ["entra"] });
  assert.equal(rad(verdi, "entra", /entra--sso-client-secret/).status, "info");
  const sso = kjor({ data: { ...DATA, neo: { ...DATA.neo, iBruk: { innlogging: ["ENTRA_ID"], provisjonering: ["SCIM"] } } }, plugins: ["entra"] });
  assert.equal(rad(sso, "entra", /nøkkel entra--sso-client-secret$/).status, "mangler");
  assert.equal(rad(sso, "entra", /nøkkel entra--scim-token$/).status, "mangler");
  assert.equal(rad(sso, "entra", /exchange--client-secret/).status, "info");
});

test("en type ingen plugin kjenner, i en peker, i neo.iBruk eller i sandkassen: en gul rad med /forvaltning:oppdater", () => {
  const environment = { integrations: [{ appName: "PUBLIC_360", name: "Arkiv", ref: "ref:integration:PUBLIC_360/Arkiv" }], mailboxes: [{ provider: "GOOGLE", email: "a@b.example", ref: "ref:mailbox:GOOGLE/a@b.example" }] };
  const r = kjor({ data: { ...DATA, neo: { ...DATA.neo, iBruk: { integrasjoner: ["ALTINN"] } } }, refs: [ref("ref:integration:SALESFORCE/CRM")], environment });
  assert.deepEqual(r.ukjente.map((u) => [u.hva, u.hvor]), [
    ["SALESFORCE (integrasjoner)", "oppsett/workflows/a.yaml"],
    ["ALTINN (integrasjoner)", "neo.iBruk.integrasjoner i .claude/neo.config.json"],
    ["PUBLIC_360 (integrasjoner)", "i sandkassen"],
    ["GOOGLE (postbokser)", "i sandkassen"],
  ]);
  assert.equal(r.systems.length, 0, "Altinn som mottaker er udekket: ingen blir bedt om å sette den opp");
  assert.match(render(r), /⚠️ PUBLIC_360 \(integrasjoner\), i sandkassen: ingen plugin kjenner typen\. Kjør \/forvaltning:oppdater/);
});

test("flyten peker på et system kunden ikke har installert: raden sier hvilken plugin som mangler", () => {
  const r = kjor({ refs: [ref("ref:integration:KS_FIKS/Fiks")], plugins: ["forvaltning", "solution"] });
  assert.equal(part(r, "fiks").neste, "claude plugin install fiks@neo-forvaltning --scope project (installerer pluginen og slår den på i .claude/settings.json)", "ingen omstart for å gå videre");
  assert.match(part(r, "maskinporten").neste, /^claude plugin install maskinporten@neo-forvaltning --scope project/, "og utstederen av klienten");
});

// ---------------------------------------------------------------------------------------------------------------------
// Hvor manifestene leses.

const manifest = (dir, p, m = {}) => write(dir, `${p}/neo-plugin.json`, JSON.stringify({ format: 1, plugin: p, ...m }));
const NYTT = { system: "Et nytt system", integrasjoner: [{ type: "NYTT", klienter: [], oppskrift: "docs/nytt.md#oppgavene" }] };

test("manifestet leses der pluginen er installert, og fra markedsplassen for dem som ikke er det", () => {
  const dir = mkdtempSync(join(tmpdir(), "claude-"));
  const marked = join(dir, "marketplaces", "neo-forvaltning");
  const egen = join(dir, "egen");
  manifest(dir, "egen", { plugin: "forvaltning" });
  write(dir, "egen/neo-plugin.json", JSON.stringify({ format: 1, plugin: "forvaltning" }));
  const kjent = () => write(dir, "plugins/known_marketplaces.json", JSON.stringify({ "neo-forvaltning": { installLocation: marked } }));
  const lesHer = () => les({ configDir: dir, roots: ["/repo"], mappe: "", egen });

  // Markedsplassen er ikke lagt til: bare forvaltning selv er kjent, og merknaden sier kommandoen.
  let r = lesHer();
  assert.deepEqual([Object.keys(r.manifester), r.kilder], [["forvaltning"], { forvaltning: "egen" }]);
  assert.deepEqual(r.merknader, [{ tekst: "Markedsplassen neo-forvaltning er ikke lagt til på maskinen, så pluginene som ikke er installert, er ukjente", handling: "claude plugin marketplace add Neo-Systems-AI/neo-forvaltning" }]);

  // Markedsplassen er fra før manifestene: en annen melding, med oppdateringen.
  kjent();
  write(marked, "plugins/fiks/README.md", "# fiks");
  r = lesHer();
  assert.match(r.merknader[0].tekst, /er eldre enn manifestene/);
  assert.match(r.merknader[0].handling, /^claude plugin marketplace update neo-forvaltning/);

  // Markedsplassen har et system forvaltning aldri har hørt om: det er med, uten en ny versjon av forvaltning.
  manifest(join(marked, "plugins"), "forvaltning");
  manifest(join(marked, "plugins"), "nytt", NYTT);
  manifest(join(marked, "plugins"), "fiks", { system: "KS Fiks (markedsplassen)" });
  r = lesHer();
  assert.deepEqual(r.kilder, { forvaltning: "egen", fiks: "markedsplassen", nytt: "markedsplassen" });
  assert.deepEqual(r.merknader, []);
  assert.equal(parseRef("ref:integration:NYTT/X", r.manifester).system, "nytt");

  // En installert plugin leses der den er installert, så manifestet og oppskriften er samme versjon. Det som er
  // installert for repoet, går foran det som er installert for personen, og et annet repo sin installasjon gjelder ikke.
  const inst = (v) => join(dir, "cache", "fiks", v);
  for (const v of ["1.0.0", "2.0.0", "3.0.0"]) manifest(join(dir, "cache", "fiks"), v, { plugin: "fiks", system: `KS Fiks ${v}` });
  const installert = (liste) => write(dir, "plugins/installed_plugins.json", JSON.stringify({ version: 2, plugins: { "fiks@neo-forvaltning": liste } }));
  installert([{ scope: "user", installPath: inst("1.0.0") }, { scope: "project", projectPath: "/repo", installPath: inst("2.0.0") }, { scope: "project", projectPath: "/et-annet", installPath: inst("3.0.0") }]);
  r = lesHer();
  assert.deepEqual([r.kilder.fiks, r.manifester.fiks.system], ["installert", "KS Fiks 2.0.0"]);

  // Installert i en versjon fra før manifestene: manifestet leses fra markedsplassen, og raden sier oppdater.
  write(dir, "cache/fiks/0.8.0/README.md", "# fiks");
  installert([{ scope: "user", installPath: inst("0.8.0") }]);
  r = lesHer();
  assert.equal(r.kilder.fiks, "markedsplassen");
  assert.deepEqual(r.merknader, [{ tekst: "fiks er installert i en versjon fra før manifestene, så manifestet er lest fra markedsplassen", handling: "/forvaltning:oppdater" }]);

  // Et manifest med et nyere format enn forvaltning forstår, leses ikke: en gul rad, ikke en krasj.
  write(marked, "plugins/nytt/neo-plugin.json", JSON.stringify({ format: 2, plugin: "nytt", system: { navn: "En form vi ikke kjenner" } }));
  installert([]);
  r = lesHer();
  assert.equal(r.manifester.nytt, undefined);
  assert.deepEqual(r.merknader, [{ tekst: "Manifestet til nytt har et nyere format enn forvaltning forstår (1), og er ikke lest", handling: "/forvaltning:oppdater" }]);
  const analysert = analyse({ data: DATA, refs: [parseRef("ref:integration:NYTT/X", r.manifester)].map((x) => ({ ...x, files: ["a.yaml"] })), plugins: [], tasks: [], manifester: r.manifester });
  assert.match(render({ ...analysert, merknader: r.merknader }), /⚠️ NYTT \(integrasjoner\), a\.yaml: ingen plugin kjenner typen[\s\S]*⚠️ Manifestet til nytt har et nyere format enn forvaltning forstår \(1\), og er ikke lest\. Kjør \/forvaltning:oppdater/);
  rmSync(dir, { recursive: true });
});

test("NEO_FORVALTNING_MANIFESTER: en mappe med plugins leses i stedet, og en mappe som ikke finnes, er en forståelig feil", () => {
  const dir = mkdtempSync(join(tmpdir(), "mappe-"));
  manifest(dir, "nytt", NYTT);
  manifest(dir, "senere", { format: 9 });
  const r = les({ mappe: dir });
  assert.deepEqual([r.kilder, r.sti], [{ nytt: "mappa" }, dir]);
  assert.match(r.merknader[0].tekst, /Manifestet til senere har et nyere format/);
  assert.throws(() => les({ mappe: join(dir, "finnes-ikke") }), /NEO_FORVALTNING_MANIFESTER peker på .*finnes-ikke, som ikke finnes\. Sett den til en mappe med plugins/);
  rmSync(dir, { recursive: true });
});

// ---------------------------------------------------------------------------------------------------------------------
// Miljøet: integrasjonene er per miljø i Neo. Et steg står én gang med statusen og beviset per miljø, verdiene gjelder
// miljøet som måles, og organisasjonen hører til klienten.

// Oppdiktede organisasjonsnumre med gyldig kontrollsiffer, i serien de syntetiske virksomhetene har.
const ORG = "363086381";
const ANNEN = "372962917";
const BRUK = { ...DATA, maskinporten: { miljo: "test", klienter: { fiks: { clientId: "abc", scopes: ["ks:fiks"] } } }, fiks: { miljo: "test", klient: "fiks", integrasjon: "i-1" } };
const FIKS = [ref("ref:integration:KS_FIKS/Fiks")];
const fores = (sti, data = BRUK) => `${sti}@${verdiavtrykk(sti.split(".").reduce((x, k) => x?.[k], data))}`;
const bevis = (verdier) => ({ dato: "2027-01-02", hvordan: "ui", hva: "lest av siden", org: "a", ...(verdier ? { verdier } : {}) });

// En persona som handler for kunden, så klientene har en å logge inn som.
const PERS = [{ id: "oppsett", data: { identiteter: { samarbeidsportalen: { miljo: "test", innlogging: "testid", "handler-for": ORG } } } }];

test("et steg står én gang, og bare miljøet som måles, teller: ferdig i produksjonen er ikke ferdig i sandkassen, og et steg som ikke gjelder her, holder ikke noe tilbake", () => {
  const tasks = [
    task("maskinporten", "portalen", { hvem: "En som kan forplikte kunden", gjor: "menneske", miljo: { sandkasse: { status: "gjelder-ikke", hvorfor: "Piloten bruker en testorganisasjon" } } }, "Bli med i Samarbeidsportalen"),
    task("maskinporten", "klient", { hvem: "Administratoren", gjor: "agent", etter: ["portalen"], miljo: { produksjon: { status: "ferdig", bevis: bevis() } } }, "Lag klienten"),
  ];
  const r = analyse({ data: BRUK, refs: FIKS, keyNames: new Set(), plugins: ["fiks", "maskinporten"], systemDirs: ["maskinporten"], tasks, kundeOrg: ORG, personaer: PERS });
  assert.equal(r.miljo, "sandkasse");
  const mp = part(r, "maskinporten");
  assert.equal(mp.neste, "Gjør «Lag klienten» i sandkasse (Administratoren), og verifiser det rett etterpå");
  assert.ok(!mp.rader.some((x) => /^maskinporten\/portalen/.test(x.hva)), "steget som ikke gjelder i sandkassen, er ikke en rad, og aldri neste steg");
  const prod = analyse({ data: BRUK, refs: FIKS, keyNames: new Set(), plugins: ["fiks", "maskinporten"], systemDirs: ["maskinporten"], tasks, kundeOrg: ORG, personaer: PERS, miljo: "produksjon" });
  assert.equal(part(prod, "maskinporten").rader.find((x) => /portalen/.test(x.hva)).status, "mangler", "i produksjonen er det første steget ikke startet");
  const ferdig = analyse({ data: BRUK, refs: FIKS, keyNames: new Set(), plugins: ["fiks", "maskinporten"], systemDirs: ["maskinporten"], kundeOrg: ORG, personaer: PERS, tasks: [tasks[0], task("maskinporten", "klient", { hvem: "A", gjor: "agent", etter: ["portalen"], miljo: { sandkasse: { status: "ferdig", bevis: bevis(["maskinporten.klienter.fiks.clientId"]) } } })] });
  assert.equal(rad(ferdig, "maskinporten", /Oppgavene hos kunden/).hva, "Oppgavene hos kunden i sandkasse (1 av 1; 1 gjelder ikke her)");
});

test("en verdi i config-fila uten bevis i miljøet er ikke verifisert der, og er neste steg; kundens valg leses ikke tilbake", () => {
  const kjorMed = (tasks, data = BRUK) => analyse({ data, refs: FIKS, environment: { organization: { id: "a" }, integrations: [{ ref: "ref:integration:KS_FIKS/Fiks" }], mailboxes: [] }, keyNames: new Set(["fiks--integrasjon-passord"]), plugins: ["fiks", "maskinporten"], systemDirs: [], tasks, kundeOrg: ORG, personaer: PERS });
  const uten = kjorMed([task("fiks", "integrasjon", { hvem: "A", gjor: "agent", miljo: { produksjon: { status: "ferdig", bevis: bevis(["fiks.integrasjon"]) } } })]);
  const r1 = rad(uten, "fiks", /fiks\.integrasjon/);
  assert.deepEqual([r1.hva, r1.status], ["fiks.integrasjon (står uten miljø) er ikke verifisert i sandkasse", "bevis"], "et bevis i produksjonen verifiserer ikke verdien i sandkassen");
  assert.match(r1.neste, /^Les fiks\.integrasjon tilbake fra systemet slik oppskriften sier.*bevis\.verdier under miljo\.sandkasse.*Verdien brukes ikke før den er lest tilbake$/);
  assert.equal(rad(uten, "maskinporten", /maskinporten\.klienter\.fiks/).hva, "maskinporten.klienter.fiks.clientId (står uten miljø) er ikke verifisert i sandkasse");
  assert.ok(!part(uten, "fiks").rader.some((x) => /fiks\.(miljo|klient) /.test(x.hva)) && !part(uten, "maskinporten").rader.some((x) => /maskinporten\.miljo/.test(x.hva)), "miljøet hos systemet og navnet på klienten er kundens valg");
  const med = kjorMed([
    task("fiks", "integrasjon", { hvem: "A", gjor: "agent", miljo: { sandkasse: { status: "ferdig", bevis: bevis([fores("fiks.integrasjon")]) } } }),
    task("maskinporten", "klient", { hvem: "A", gjor: "agent", miljo: { sandkasse: { status: "ferdig", bevis: bevis([fores("maskinporten.klienter.fiks.clientId")]) } } }),
  ]);
  assert.deepEqual(med.systems.map((s) => [s.system, s.status]), [["maskinporten", "ok"], ["fiks", "ok"]], "beviset på steget sier hvilke verdier som ble lest tilbake");
  // Verdien står under miljøet: raden sier det ikke som «uten miljø».
  const perMiljo = { ...BRUK, fiks: { miljo: "test", klient: "fiks", integrasjon: "i-1", byEnv: { sandkasse: { integrasjon: "i-1" } } } };
  assert.equal(rad(kjorMed([], perMiljo), "fiks", /fiks\.integrasjon/).hva, "fiks.integrasjon er ikke verifisert i sandkasse");
});

test("et bevis for en verdi gjelder verdien slik den var: endres den, må den leses tilbake på nytt", () => {
  const steg = (verdier, o = {}) => [task("fiks", "integrasjon", { hvem: "A", gjor: "agent", miljo: { sandkasse: { status: "ferdig", ...o, bevis: { ...bevis(verdier), ...o.bevis } } } })];
  const kjor = (tasks, integrasjon = "i-1") => rad(analyse({ data: { ...BRUK, fiks: { ...BRUK.fiks, integrasjon } }, refs: FIKS, environment: { organization: { id: "a" }, integrations: [{ ref: "ref:integration:KS_FIKS/Fiks" }], mailboxes: [] }, keyNames: new Set(), plugins: ["fiks", "maskinporten"], tasks, kundeOrg: ORG, personaer: PERS }), "fiks", /^fiks\.integrasjon/);
  const V = fores("fiks.integrasjon");
  // Beviset for et annet felt på klienten dekker ikke klient-ID-en.
  const K = "maskinporten.klienter.fiks";
  const klient = (clientId) => rad(analyse({ data: { ...BRUK, maskinporten: { ...BRUK.maskinporten, klienter: { fiks: { ...BRUK.maskinporten.klienter.fiks, clientId } } } }, refs: FIKS, keyNames: new Set(), plugins: ["fiks", "maskinporten"], tasks: [task("maskinporten", "klient", { hvem: "A", gjor: "agent", miljo: { sandkasse: { status: "ferdig", bevis: bevis([fores(`${K}.clientId`), fores(`${K}.scopes`)]) } } })], kundeOrg: ORG, personaer: PERS }), "maskinporten", /clientId/);
  assert.equal(klient("abc"), undefined);
  assert.match(klient("ny").hva, /den er endret etter at beviset ble ført$/);
  assert.equal(kjor(steg([V])), undefined);
  assert.match(kjor(steg([V]), "i-2").hva, /ikke verifisert i sandkasse: den er endret etter at beviset ble ført$/);
  assert.match(kjor(steg(["fiks.integrasjon"])).hva, /beviset har ikke fingeravtrykket av verdien$/);
  assert.ok(kjor(steg(["fiks.integrasjon"])).neste.includes(`: ${V} (`), "raden sier det som skal føres");
  assert.equal(kjor(steg([V], { bevis: { hvordan: "kan-ikke" } })).status, "forbehold");
  assert.equal(kjor(steg([V], { status: "i-gang" })).status, "bevis", "steget er ikke ferdig");
});

test("det neo.iBruk sier, måles mot sandkassen, og steg som venter på hverandre, er en feil og ikke bare venting", () => {
  const data = { ...BRUK, neo: { ...BRUK.neo, iBruk: { integrasjoner: ["KS_FIKS"] } } };
  const kjor = (integrations) => rad(analyse({ data, refs: [], environment: { organization: { id: "a" }, integrations, mailboxes: [] }, keyNames: new Set(), plugins: ["fiks", "maskinporten"], tasks: [], kundeOrg: ORG, personaer: PERS }), "fiks", /av typen KS_FIKS i sandkassen \(neo\.iBruk/).status;
  assert.deepEqual([kjor([]), kjor([{ appName: "KS_FIKS", name: "Fiks", ref: "ref:integration:KS_FIKS/Fiks" }])], ["mangler", "ok"]);
  const sso = analyse({ data: { ...BRUK, neo: { ...BRUK.neo, iBruk: { innlogging: ["ENTRA_ID"] } } }, refs: [], environment: { organization: { id: "a" }, integrations: [], mailboxes: [] }, keyNames: new Set(), plugins: ["entra"], tasks: [], kundeOrg: ORG, personaer: PERS });
  assert.equal(rad(sso, "entra", /neo\.iBruk/), undefined, "svaret fra Neo sier ikke innloggingen");
  const gjort = [task("fiks", "a", { hvem: "A", gjor: "agent", etter: ["b", "c"] }), task("fiks", "b", { hvem: "A", gjor: "agent", etter: ["a"], miljo: { sandkasse: { status: "ferdig", bevis: bevis() } } }), task("fiks", "c", { hvem: "A", gjor: "agent" })];
  assert.equal(rad(analyse({ data: BRUK, refs: FIKS, keyNames: new Set(), plugins: ["fiks", "maskinporten"], tasks: gjort, kundeOrg: ORG, personaer: PERS }), "fiks", /^fiks\/a/).status, "venter", "et ferdig steg holder ingen tilbake");
  const ring = [task("fiks", "a", { hvem: "A", gjor: "agent", etter: ["b"] }, "Først"), task("fiks", "b", { hvem: "A", gjor: "agent", etter: ["a"] }, "Så")];
  const r = analyse({ data: BRUK, refs: FIKS, keyNames: new Set(), plugins: ["fiks", "maskinporten"], tasks: ring, kundeOrg: ORG, personaer: PERS });
  assert.deepEqual([rad(r, "fiks", /^fiks\/a/).status, rad(r, "fiks", /^fiks\/b/).status], ["mangler", "mangler"]);
});

test("organisasjonen hører til klienten: den som står på klienten, ellers kundens, og personaen som handler for den", () => {
  const personaer = [
    { id: "oppsett", data: { identiteter: { samarbeidsportalen: { miljo: "test", innlogging: "testid", "handler-for": ORG }, neo: { epost: "a@test.example" } } } },
    { id: "oppsett-fiks", data: { identiteter: { samarbeidsportalen: { miljo: "test", innlogging: "testid", "handler-for": "372 962 917" } } } },
  ];
  const kjorMed = (klient, o = {}) => analyse({ data: { ...BRUK, maskinporten: { miljo: "test", klienter: { fiks: { clientId: "abc", scopes: ["ks:fiks"], ...klient } } } }, refs: FIKS, keyNames: new Set(), plugins: ["fiks", "maskinporten"], tasks: [], kundeOrg: ORG, personaer, ...o });
  assert.equal(rad(kjorMed({}), "maskinporten", /^Klienten «fiks»/).hva, `Klienten «fiks» (til KS_FIKS): organisasjonen ${ORG} (kunden, fra kunde.yaml). Logg inn som oppsett (samarbeidsportalen, testid)`);
  assert.equal(rad(kjorMed({ organisasjon: ANNEN }), "maskinporten", /^Klienten «fiks»/).hva, `Klienten «fiks» (til KS_FIKS): organisasjonen ${ANNEN}. Logg inn som oppsett-fiks (samarbeidsportalen, testid)`, "en annen organisasjon enn kundens eier denne klienten");
  assert.match(rad(kjorMed({ organisasjon: ANNEN }, { personaer: [] }), "maskinporten", /^Klienten «fiks»/).hva, /Ingen persona i test\/personaer\/ handler for den \(handler-for: "372962917"\)$/);
  const utenPersona = kjorMed({ organisasjon: ANNEN }, { personaer: [] });
  assert.equal(rad(utenPersona, "maskinporten", /^Klienten «fiks»/).status, "bevis", "gul: ingen kan logge inn for klienten");
  const steg = [task("maskinporten", "portalen", { hvem: "En som kan forplikte kunden", gjor: "menneske" }, "Bli med i Samarbeidsportalen")];
  const medSteg = kjorMed({}, { personaer: [personaer[1]], tasks: steg });
  assert.match(rad(medSteg, "maskinporten", /^Klienten «fiks»/).hva, /Ingen persona i test\/personaer\/ handler for den \(handler-for: "363086381"\)\. Personaene som finnes: oppsett-fiks \(samarbeidsportalen\) for 372962917$/);
  assert.match(part(medSteg, "maskinporten").neste, /^Avklar organisasjonen klienten «fiks» hører til, før noe steg gjøres\. Hører den til en organisasjon en persona alt handler for \(oppsett-fiks \(samarbeidsportalen\) for 372962917\), sett maskinporten\.klienter\.fiks\.organisasjon/, "foran menneskesteget, som kanskje ikke gjelder");
  assert.doesNotMatch(part(medSteg, "maskinporten").neste, /Samarbeidsportalen»/);
  assert.match(part(utenPersona, "maskinporten").neste, /^Avklar organisasjonen klienten «fiks» hører til, før noe steg gjøres\. Hører den til en annen organisasjon enn 372962917, sett maskinporten\.klienter\.fiks\.organisasjon/, "raden styrer neste steg, foran stegene hos kunden");
  const uten = rad(kjorMed({}, { kundeOrg: null }), "maskinporten", /^Klienten «fiks»/);
  assert.deepEqual([uten.status, uten.neste], ["mangler", "Sett maskinporten.klienter.fiks.organisasjon i .claude/neo.config.json til organisasjonsnummeret som eier klienten hos Maskinporten, eller fyll ut kunde.organisasjonsnummer i kunde.yaml når det er kundens"]);
  assert.equal(rad(kjorMed({ organisasjon: "123456789" }), "maskinporten", /^Klienten «fiks»/).status, "mangler", "kontrollsifferet stemmer ikke");
  assert.deepEqual(handlerFor(personaer, ANNEN), ["oppsett-fiks (samarbeidsportalen, testid)"]);
});

test("hvorfor en part er med: flytene som peker på integrasjonen, det kunderepoet sier, og klienten utstederen utsteder", () => {
  const refs = [{ ...parseRef("ref:integration:KS_FIKS/Fiks"), files: ["oppsett/workflows/a.yaml", "oppsett/workflows/b.yaml", "oppsett/workflows/c.yaml", "oppsett/workflows/d.yaml", "oppsett/workflows/e.yaml"] }];
  const r = analyse({ data: { ...BRUK, neo: { ...BRUK.neo, iBruk: { innlogging: ["ENTRA_ID"] } } }, refs, keyNames: new Set(), plugins: ["fiks", "maskinporten", "entra"], tasks: [], kundeOrg: ORG });
  assert.deepEqual(part(r, "fiks").hvorfor, ["KS_FIKS «Fiks»: oppsett/workflows/a.yaml, oppsett/workflows/b.yaml, oppsett/workflows/c.yaml og 2 til peker på den"]);
  assert.deepEqual(part(r, "maskinporten").hvorfor, ["utsteder tjenesteklienten til KS_FIKS (fiks)"]);
  assert.deepEqual(part(r, "entra").hvorfor, ["ENTRA_ID: neo.iBruk.innlogging i .claude/neo.config.json sier det"]);
  assert.match(render(r), /## .+ Maskinporten \(maskinporten\): utsteder\n\nHvorfor: utsteder tjenesteklienten til KS_FIKS \(fiks\)\.\n/);
});

test("en fil som peker på integrasjonen flere ganger, står én gang; en klient uten persona er en opplysning", () => {
  const root = mkdtempSync(join(tmpdir(), "refs-"));
  mkdirSync(join(root, "oppsett/workflows"), { recursive: true });
  writeFileSync(join(root, "oppsett/workflows/a.yaml"), 'spec:\n  nodes:\n    - integrationId: "ref:integration:KS_FIKS/Fiks"\n    - integrationId: "ref:integration:KS_FIKS/Fiks"\n');
  writeFileSync(join(root, "oppsett/workflows/b.yaml"), 'spec:\n  nodes:\n    - integrationId: "ref:integration:KS_FIKS/Fiks"\n');
  assert.deepEqual(refsIn(root, "oppsett", ALLE).map((r) => r.files), [["oppsett/workflows/a.yaml", "oppsett/workflows/b.yaml"]]);
  rmSync(root, { recursive: true });
});

test("identiteten for systemet stegene gjøres i, sies før steget starter: en persona for systemet og organisasjonen, ellers er det kundens å oppgi", () => {
  const { identitetene, identiteterFor } = integrasjonene;
  assert.deepEqual(identitetene({ identiteter: ["fiks-forvaltning", ["samarbeidsportalen", "ansattporten"]] }), [["fiks-forvaltning"], ["samarbeidsportalen", "ansattporten"]]);
  assert.deepEqual(identitetene({}), []);
  const steg = [task("fiks", "integrasjonen", { hvem: "Administratoren i Fiks forvaltning", gjor: "agent" }, "Lag integrasjonen")];
  const kjorMed = (personaer, o = {}) => analyse({ data: BRUK, refs: FIKS, keyNames: new Set(), plugins: ["fiks", "maskinporten"], tasks: steg, kundeOrg: ORG, personaer, ...o });

  // Personaen har identiteten for Samarbeidsportalen, men ikke for Fiks forvaltning: gult på KS Fiks, og det er neste
  // steg.
  const uten = kjorMed(PERS);
  const raden = rad(uten, "fiks", /^Innloggingen i fiks-forvaltning/);
  assert.deepEqual([raden.status, raden.hva], ["bevis", `Innloggingen i fiks-forvaltning: ingen persona i test/personaer/ har identiteten for organisasjonen ${ORG}`]);
  assert.match(part(uten, "fiks").neste, new RegExp(`^Kunden oppgir identiteten for fiks-forvaltning før stegene starter: spør hvem hos kunden som har rettigheten der for organisasjonen ${ORG}, ikke om et nummer\\. Skriv svaret i en persona i test/personaer/, under identiteter\\.fiks-forvaltning med handler-for: "${ORG}"`));
  assert.equal(rad(uten, "maskinporten", /^Innloggingen i samarbeidsportalen eller ansattporten/).status, "ok", "utstederen har identiteten");

  // Identiteten finnes for systemet, men for en annen organisasjon enn klientens.
  const annen = kjorMed([...PERS, { id: "admin", data: { identiteter: { "fiks-forvaltning": { innlogging: "testid", "handler-for": ANNEN } } } }]);
  assert.match(rad(annen, "fiks", /^Innloggingen i fiks-forvaltning/).hva, /Identitetene som finnes: admin \(fiks-forvaltning\) for 372962917$/);

  // Med identiteten er raden grønn, og sier hvem.
  const med = kjorMed([{ id: "oppsett", data: { identiteter: { ...PERS[0].data.identiteter, "fiks-forvaltning": { innlogging: "egen", "handler-for": ORG }, altinn: { innlogging: "testid", "handler-for": ORG } } } }]);
  assert.deepEqual([rad(med, "fiks", /^Innloggingen i fiks-forvaltning/).status, rad(med, "fiks", /^Innloggingen i fiks-forvaltning/).hva], ["ok", `Innloggingen i fiks-forvaltning for organisasjonen ${ORG}: oppsett (fiks-forvaltning, egen)`]);
  assert.doesNotMatch(part(med, "fiks").neste, /identiteten/);

  // Hvert system oppskriften logger inn i, har sin rad: Fiks forvaltning, og tilgangsstyringen i Altinn.
  assert.equal(rad(med, "fiks", /^Innloggingen i altinn/).status, "ok");
  assert.match(part(kjorMed([{ id: "oppsett", data: { identiteter: { ...PERS[0].data.identiteter, "fiks-forvaltning": { innlogging: "egen", "handler-for": ORG } } } }]), "fiks").neste, /^Kunden oppgir identiteten for altinn før stegene starter/);

  // Et manifest uten feltet er fra før feltet fantes. Det sier ikke «ingen»: raden kan ikke avgjøres, og er aldri
  // grønn.
  const { identiteter: _, ...gammel } = ALLE.fiks;
  const eldre = kjorMed(PERS, { manifester: { ...ALLE, fiks: gammel } });
  const uavklart = rad(eldre, "fiks", /^Innloggingen i systemene/);
  assert.deepEqual([uavklart.status, uavklart.hva, uavklart.neste], ["ukjent", "Innloggingen i systemene stegene gjøres i, kan ikke avgjøres: pluginen fiks sier ikke identitetene sine", "Oppdater pluginen fiks (/forvaltning:oppdater), og kjør på nytt"]);
  assert.notEqual(part(eldre, "fiks").status, "ok");
  assert.equal(rad(kjorMed(PERS, { manifester: { ...ALLE, fiks: { ...ALLE.fiks, identiteter: [] } } }), "fiks", /^Innloggingen i/), undefined, "en tom liste sier «ingen»");

  // Organisasjonen er klientens, også når den ikke er kundens; en av identitetene som kan brukes om hverandre, er nok.
  const prod = analyse({ data: { ...BRUK, maskinporten: { miljo: "test", klienter: { fiks: { clientId: "abc", scopes: ["ks:fiks"], organisasjon: ANNEN } } } }, refs: FIKS, keyNames: new Set(), plugins: ["fiks", "maskinporten"], tasks: [], kundeOrg: ORG, personaer: [{ id: "leder", data: { identiteter: { ansattporten: { innlogging: "egen", "handler-for": ANNEN } } } }] });
  assert.equal(rad(prod, "maskinporten", /^Innloggingen i samarbeidsportalen eller ansattporten/).hva, `Innloggingen i samarbeidsportalen eller ansattporten for organisasjonen ${ANNEN}: leder (ansattporten, egen)`);
  assert.match(rad(prod, "fiks", /^Innloggingen i fiks-forvaltning/).hva, new RegExp(`for organisasjonen ${ANNEN}$`));

  // Når stegene er gjort, kreves ingen identitet lenger.
  const ferdig = kjorMed(PERS, { tasks: [task("fiks", "integrasjonen", { hvem: "A", gjor: "agent", miljo: { sandkasse: { status: "ferdig", bevis: bevis() } } })] });
  assert.equal(rad(ferdig, "fiks", /^Innloggingen i/), undefined);

  // En identitet uten organisasjon (en konto i en tenant) gjelder uansett organisasjon.
  assert.deepEqual(identiteterFor([{ id: "it", data: { identiteter: { entra: { innlogging: "egen", epost: "it@kommune.example" } } } }], ["entra"], ORG), { treff: ["it (entra, egen)"], andre: [] });
});
