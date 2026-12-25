import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { analyse, main, parseRef, refsIn, render } from "./integrasjoner.mjs";
import { iMappa, les } from "./manifester.mjs";

// Manifestene leses fra pluginene i dette repoet, ikke fra markedsplassen på maskinen.
process.env.NEO_FORVALTNING_MANIFESTER = new URL("../..", import.meta.url).pathname;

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
  const fiks = r.systems.find((s) => s.system === "fiks");
  assert.match(fiks.neste, /hos-kunden\.md, med tilgangen først/);
  assert.ok(fiks.rader.some((x) => x.status === "mangler" && /Integrasjonen «Fiks» \(KS_FIKS\)/.test(x.hva) && /navnet «Fiks» nøyaktig/.test(x.neste)));
  const doc = r.systems.find((s) => s.system === "documaster");
  assert.match(doc.rader[0].neste, /"documaster@neo-forvaltning": true/);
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
  const r = analyse({ data: DATA, refs: [], environment: null, keyNames: new Set(["fiks--integrasjon-passord"]), plugins: ["fiks", "maskinporten"], systemDirs: ["fiks", "maskinporten"], tasks });
  const mp = r.systems.find((s) => s.system === "maskinporten");
  assert.match(mp.neste, /^Verifiser «Lag klienten»/);
  assert.ok(mp.rader.some((x) => x.status === "bevis" && /ferdig uten bevis/.test(x.hva)));
  assert.equal(mp.status, "mangler", "statusen er det verste: klient-id-en mangler, selv om beviset er neste steg");
  const fiks = r.systems.find((s) => s.system === "fiks");
  assert.equal(fiks.neste, "Gjør «Lag integrasjonen» (Administratoren), og verifiser det rett etterpå");
  assert.ok(fiks.rader.some((x) => x.status === "venter" && x.neste === "Venter på fiks/avtale"));
  assert.ok(mp.rader.some((x) => x.status === "mangler" && x.hva === "maskinporten.klienter"), "klient-id-en er en plassholder");
  assert.ok(fiks.rader.some((x) => x.status === "ok" && x.hva === "nøkkel fiks--integrasjon-passord"));
  assert.ok(fiks.rader.some((x) => x.status === "info" && /fiks--svarinn-passord/.test(x.hva)), "en hemmelighet på en integrasjon kunden ikke bruker (SVARINN), mangler ikke");
  const utenPassord = analyse({ data: DATA, refs: [], environment: null, keyNames: new Set(), plugins: ["fiks", "maskinporten"], systemDirs: ["fiks", "maskinporten"], tasks });
  assert.ok(utenPassord.systems.find((s) => s.system === "fiks").rader.some((x) => x.status === "mangler" && x.hva === "nøkkel fiks--integrasjon-passord"), "en hemmelighet integrasjonen i bruk (KS_FIKS) trenger, er rød når den mangler");
  assert.match(render(r), /## ❌ KS Fiks \(fiks\)\n\n- ✅ Pluginen fiks/);
  assert.match(render(r), /## ❌ Maskinporten \(maskinporten\): utsteder/);
  assert.match(render(r), /- ⚠️ maskinporten\/klient er ferdig uten bevis/);
  const info = mp.rader.find((x) => /maskinporten--fiks-nokkel/.test(x.hva));
  assert.equal(info?.status, "info", "feilsøkingsnøkkelen er informasjon, ikke noe som mangler");
});

test("alt på plass: neste steg er «Verifiser» i Neo, og et hvelv som ikke kan leses, er ukjent", () => {
  const data = { ...DATA, maskinporten: { miljo: "test", klienter: { fiks: { clientId: "abc" } } }, fiks: { miljo: "test", klient: "fiks" } };
  const tasks = [task("fiks", "tilgang", { status: "ferdig", hvem: "Agenten", bevis: { dato: "2027-01-02", hvordan: "ui", hva: "rollen gir familierelasjoner" } })];
  const refs = [{ ...parseRef("ref:integration:KS_FIKS/Fiks"), files: ["a.yaml"] }];
  const env = { integrations: [{ ref: "ref:integration:KS_FIKS/Fiks" }], mailboxes: [] };
  let r = analyse({ data, refs, environment: env, keyNames: new Set(["fiks--integrasjon-passord", "fiks--svarinn-passord"]), plugins: ["fiks"], systemDirs: ["fiks"], tasks });
  const fiks = r.systems.find((s) => s.system === "fiks");
  assert.equal(fiks.status, "ok");
  assert.match(fiks.neste, /kjør «Verifiser» på integrasjonen i Neo/);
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
    assert.match(lines.join("\n"), /Manifestene er lest fra mappa/);
    const out = lines.join("\n");
    assert.equal(code, 1);
    assert.match(out, /Sandkassen er lest: 1 integrasjoner og 0 postbokser/);
    assert.match(out, /✅ Integrasjonen «Kontaktregisteret» \(KRR\) i sandkassen/);
    assert.match(out, /Postboksen postmottak@kommune.example \(MICROSOFT\) i sandkassen/);
    assert.match(out, /## ❌ Microsoft 365 \(entra\)/);
    assert.match(out, /→ Neste: Gjør «Sjekk tilgangen» \(Agenten\)/);
    const json = [];
    await main(["--json", "--uten-neo"], { log: (l) => json.push(l), probe: {} });
    assert.equal(JSON.parse(json[0]).environment, null);
  } finally {
    process.chdir(cwd);
    rmSync(root, { recursive: true });
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// Modellen prøvd på typiske tilfeller. Manifestene er dem i repoet; der tilfellet er noe nytt (en type, en utsteder),
// legges det til i en kopi, og forvaltning er uendret.

const ALLE = iMappa(process.env.NEO_FORVALTNING_MANIFESTER);
const med = (endre) => {
  const m = structuredClone(ALLE);
  endre(m);
  return m;
};
const ref = (token, manifester = ALLE) => ({ ...parseRef(token, manifester), files: ["oppsett/workflows/a.yaml"] });
const part = (r, system) => r.systems.find((s) => s.system === system);
const rad = (r, system, re) => part(r, system)?.rader.find((x) => re.test(x.hva));

test("en ny Fiks-integrasjon hos en kunde: bare kunderepoet endres, med en peker til", () => {
  const refs = [ref("ref:integration:KS_FIKS/Fiks"), ref("ref:integration:KS_FIKS/Fiks barnehage")];
  const r = analyse({ data: DATA, refs, environment: { integrations: [{ appName: "KS_FIKS", name: "Fiks", ref: "ref:integration:KS_FIKS/Fiks" }], mailboxes: [] }, keyNames: new Set(), plugins: ["fiks", "maskinporten"], tasks: [], manifester: ALLE });
  assert.equal(rad(r, "fiks", /«Fiks» \(KS_FIKS\)/).status, "ok");
  assert.match(rad(r, "fiks", /«Fiks barnehage» \(KS_FIKS\)/).neste, /med typen KS_FIKS og navnet «Fiks barnehage» nøyaktig slik/);
});

test("en ny type mot et kjent system: én oppføring i manifestet, og forvaltning kjenner den", () => {
  const ny = med((m) => m.fiks.integrasjoner.push({ type: "FIKS_ARKIV", klient: { utstedere: ["maskinporten"], scopes: ["ks:fiks"], verdier: [{ path: "arkivKlient", klient: true, required: true, doc: "Klienten" }] }, oppskrift: "docs/fiks.md#fiks-arkiv" }));
  assert.equal(parseRef("ref:integration:FIKS_ARKIV/Arkiv").system, null, "før oppføringen kjenner ingen plugin typen");
  const r = analyse({ data: DATA, refs: [ref("ref:integration:FIKS_ARKIV/Arkiv", ny)], keyNames: new Set(), plugins: ["fiks", "maskinporten"], tasks: [], manifester: ny });
  assert.deepEqual(r.systems.map((s) => s.system), ["maskinporten", "fiks"]);
  assert.ok(rad(r, "fiks", /^fiks\.arkivKlient$/), "klienten til den nye typen er påkrevd når typen er i bruk");
  assert.match(rad(r, "fiks", /hos-kunden\.md/).neste, /docs\/fiks\.md#fiks-arkiv/, "stegene pekes ut fra manifestet");
  assert.deepEqual(r.ukjente, []);
});

test("Altinn med to typer, hver med sin klient og sine scopes", () => {
  // Formen bærer det: mottakeren får en egen klient i en kopi av manifestet.
  const to = med((m) => {
    m.altinn.integrasjoner.find((i) => i.type === "ALTINN").klient = { utstedere: ["maskinporten"], scopes: ["altinn:mottaker"], verdier: [{ path: "mottakerKlient", klient: true, required: true, doc: "Klienten for mottak" }] };
  });
  const data = { ...DATA, maskinporten: { miljo: "test", klienter: { altinn: { clientId: "a" } } }, altinn: { klient: "altinn", mottakerKlient: "altinn-mottak" } };
  const r = analyse({ data, refs: [ref("ref:integration:ALTINN_APPS/Skjema", to), ref("ref:integration:ALTINN/Innboks", to)], keyNames: new Set(), plugins: ["altinn", "maskinporten"], tasks: [], manifester: to });
  assert.deepEqual(r.systems.map((s) => [s.system, s.rolle]), [["maskinporten", "utsteder"], ["altinn", "system"]]);
  assert.equal(rad(r, "altinn", /^maskinporten\.klienter\.altinn$/), undefined, "klienten til tjenesteeieren står hos utstederen");
  assert.equal(rad(r, "altinn", /^maskinporten\.klienter\.altinn-mottak$/).status, "mangler", "klienten til mottakeren er en annen, og mangler");
  assert.deepEqual(to.altinn.integrasjoner.map((i) => [i.type, i.klient.scopes.length]), [["ALTINN_APPS", 4], ["ALTINN", 1]]);
  // Slik Neo er i dag, har mottakeren ingen klient: bare én klient trengs.
  const idag = analyse({ data: { ...data, altinn: { klient: "altinn" } }, refs: [ref("ref:integration:ALTINN_APPS/Skjema"), ref("ref:integration:ALTINN/Innboks")], keyNames: new Set(), plugins: ["altinn", "maskinporten"], tasks: [], manifester: ALLE });
  assert.ok(!part(idag, "altinn").rader.some((x) => /maskinporten\.klienter|Klienten til ALTINN\b/.test(x.hva)));
});

test("Documaster: manifestet lister de tillatte utstederne, og kunderepoet sier hvilken", () => {
  const kjor = (documaster) => analyse({ data: { ...DATA, documaster }, refs: [ref("ref:integration:DOCUMASTER/Arkiv")], keyNames: new Set(["documaster--client-secret"]), plugins: ["documaster"], tasks: [], manifester: ALLE });
  const verdier = { apiUrl: "https://a.example", tokenUrl: "https://t.example", clientId: "c", scope: "openid" };
  const usagt = kjor(verdier);
  assert.match(rad(usagt, "documaster", /utstederen er ikke sagt/).neste, /Sett documaster\.utsteder .* entra eller documaster/);
  assert.deepEqual(usagt.systems.map((s) => s.system), ["documaster"]);
  const entra = kjor({ ...verdier, utsteder: "entra" });
  assert.deepEqual(entra.systems.map((s) => [s.system, s.rolle]), [["entra", "utsteder"], ["documaster", "system"]], "utstederen står først, og her er Entra ID bare utsteder");
  assert.match(part(entra, "entra").rader[0].neste, /"entra@neo-forvaltning": true/, "pluginen til utstederen må være på");
  const egen = kjor({ ...verdier, utsteder: "documaster" });
  assert.deepEqual(egen.systems.map((s) => [s.system, s.rolle]), [["documaster", "system og utsteder"]], "Documasters egen pålogging trenger ingen annen plugin");
  assert.match(rad(kjor({ ...verdier, utsteder: "maskinporten" }), "documaster", /er ikke en utsteder DOCUMASTER kan bruke/).neste, /entra eller documaster/);
});

test("eSignering og SvarInn har ingen klient: ingen utsteder kommer med", () => {
  const r = analyse({ data: { ...DATA, fiks: { miljo: "test", svarinnMottakersystem: "m" } }, refs: [ref("ref:integration:ESIGNERING/Signering"), ref("ref:integration:SVARINN/Mottak")], keyNames: new Set(), plugins: ["fiks", "esignering"], tasks: [], manifester: ALLE });
  assert.deepEqual(r.systems.map((s) => [s.system, s.rolle]), [["esignering", "system"], ["fiks", "system"]]);
  assert.equal(rad(r, "fiks", /nøkkel fiks--svarinn-passord$/).status, "mangler", "passordet til mottakersystemet trengs når SVARINN er i bruk");
  assert.equal(rad(r, "fiks", /fiks--integrasjon-passord/).status, "info", "KS_FIKS er ikke i bruk");
  assert.equal(rad(r, "fiks", /^fiks\.klient$/), undefined);
});

test("en ny utsteder: en ny utstederplugin, og systemet nevner den bare", () => {
  const ny = med((m) => {
    m.ansattporten = { plugin: "ansattporten", utsteder: { navn: "Ansattporten", oppskrift: "docs/ansattporten.md#oppgavene", klienter: "klienter", verdier: [{ path: "klienter", required: true, doc: "Klientene med navn" }] } };
    m.krr.integrasjoner[0].klient.utstedere = ["ansattporten"];
  });
  const r = analyse({ data: { ...DATA, krr: { miljo: "test", klient: "krr" } }, refs: [ref("ref:integration:KRR/Kontaktregisteret", ny)], keyNames: new Set(), plugins: ["krr"], tasks: [], manifester: ny });
  assert.deepEqual(r.systems.map((s) => [s.system, s.navn, s.rolle]), [["ansattporten", "Ansattporten", "utsteder"], ["krr", "Kontakt- og reservasjonsregisteret", "system"]]);
  assert.equal(rad(r, "krr", /^ansattporten\.klienter\.krr$/).status, "mangler", "klienten slås opp hos den nye utstederen");
  // En utsteder manifestet nevner, men som ingen plugin på maskinen kjenner: pluginene er eldre enn manifestet.
  const uten = med((m) => (m.krr.integrasjoner[0].klient.utstedere = ["ansattporten"]));
  assert.match(rad(analyse({ data: DATA, refs: [ref("ref:integration:KRR/K", uten)], plugins: ["krr"], tasks: [], manifester: uten }), "krr", /ingen plugin kjenner utstederen «ansattporten»/).neste, /\/forvaltning:oppdater/);
});

test("Microsoft: postboksen, innloggingen og provisjoneringen er hvert sitt slag", () => {
  assert.deepEqual(["integrasjoner", "postbokser", "innlogging", "provisjonering"].map((slag) => ALLE.entra[slag].map((o) => o.type)), [["MICROSOFT"], ["MICROSOFT"], ["ENTRA_ID"], ["SCIM"]]);
  // Bare postboksen: integrasjonen den kobles til gjennom, er i bruk, med klienten hos Entra ID. Innloggingen er det ikke.
  const post = analyse({ data: DATA, refs: [ref("ref:mailbox:MICROSOFT/postmottak@kommune.example")], keyNames: new Set(), plugins: ["entra"], tasks: [], manifester: ALLE });
  assert.equal(part(post, "entra").rolle, "system og utsteder");
  assert.equal(rad(post, "entra", /nøkkel exchange--client-secret$/).status, "mangler");
  assert.equal(rad(post, "entra", /entra--sso-client-secret/).status, "info", "innloggingen er ikke i bruk");
  assert.equal(rad(post, "entra", /entra--scim-token/).status, "info", "provisjoneringen er ikke i bruk");
  // Innloggingen tas i bruk når verdiene dens står i config-fila.
  const sso = analyse({ data: { ...DATA, entra: { sso: { clientId: "s" } } }, refs: [], keyNames: new Set(), plugins: ["entra"], tasks: [], manifester: ALLE });
  assert.equal(rad(sso, "entra", /nøkkel entra--sso-client-secret$/).status, "mangler");
  assert.equal(rad(sso, "entra", /exchange--client-secret/).status, "info");
});

test("en type i Neo som ingen plugin kjenner, i en peker eller i sandkassen: en gul rad med /forvaltning:oppdater", () => {
  const environment = { integrations: [{ appName: "PUBLIC_360", name: "Arkiv", ref: "ref:integration:PUBLIC_360/Arkiv" }], mailboxes: [{ provider: "GOOGLE", email: "a@b.example", ref: "ref:mailbox:GOOGLE/a@b.example" }] };
  const r = analyse({ data: DATA, refs: [ref("ref:integration:SALESFORCE/CRM")], environment, keyNames: new Set(), plugins: [], tasks: [], manifester: ALLE });
  assert.deepEqual(r.ukjente.map((u) => [u.hva, u.hvor]), [["SALESFORCE (integrasjoner)", "oppsett/workflows/a.yaml"], ["PUBLIC_360 (integrasjoner)", "i sandkassen"], ["GOOGLE (postbokser)", "i sandkassen"]]);
  assert.match(render(r), /⚠️ PUBLIC_360 \(integrasjoner\), i sandkassen: ingen plugin kjenner typen\. Kjør \/forvaltning:oppdater/);
});

test("flyten peker på et system kunden ikke har installert: raden sier hvilken plugin som mangler", () => {
  const r = analyse({ data: DATA, refs: [ref("ref:integration:KS_FIKS/Fiks")], keyNames: new Set(), plugins: ["forvaltning", "solution"], tasks: [], manifester: ALLE });
  assert.equal(part(r, "fiks").neste, 'Legg "fiks@neo-forvaltning": true under enabledPlugins i .claude/settings.json, og start Claude Code på nytt');
  assert.match(part(r, "maskinporten").neste, /"maskinporten@neo-forvaltning": true/, "og utstederen av klienten");
});

test("manifestene leses der markedsplassen ligger på maskinen, ellers fra kopien i pluginen", () => {
  const dir = mkdtempSync(join(tmpdir(), "claude-"));
  const marked = join(dir, "marketplaces", "neo-forvaltning");
  write(dir, "plugins/known_marketplaces.json", JSON.stringify({ "neo-forvaltning": { installLocation: marked } }));
  const kopi = join(dir, "manifester.json");
  writeFileSync(kopi, JSON.stringify({ forvaltning: { plugin: "forvaltning" } }));
  // Markedsplassen finnes ikke på maskinen: kopien, og kilden sier det.
  assert.deepEqual(les({ configDir: dir, kopi, mappe: "" }), { manifester: { forvaltning: { plugin: "forvaltning" } }, kilde: "pluginen", sti: kopi });
  // Markedsplassen har et system forvaltning ikke ble bygget med: det er med, uten en ny versjon av forvaltning.
  write(marked, "plugins/forvaltning/neo-plugin.json", JSON.stringify({ plugin: "forvaltning" }));
  write(marked, "plugins/nytt/neo-plugin.json", JSON.stringify({ plugin: "nytt", system: "Et nytt system", integrasjoner: [{ type: "NYTT", klient: null, oppskrift: "docs/nytt.md#oppgavene" }] }));
  const fra = les({ configDir: dir, kopi, mappe: "" });
  assert.deepEqual([fra.kilde, Object.keys(fra.manifester)], ["markedsplassen", ["forvaltning", "nytt"]]);
  assert.equal(parseRef("ref:integration:NYTT/X", fra.manifester).system, "nytt");
  // En markedsplass fra før manifestene (uten forvaltning sitt): kopien.
  rmSync(join(marked, "plugins/forvaltning"), { recursive: true });
  assert.equal(les({ configDir: dir, kopi, mappe: "" }).kilde, "pluginen");
  rmSync(dir, { recursive: true });
});
