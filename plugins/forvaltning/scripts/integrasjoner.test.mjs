import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { analyse, main, parseRef, refsIn, render } from "./integrasjoner.mjs";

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
  assert.deepEqual(parseRef("ref:integration:KS_FIKS/Fiks%2FSvarUt 100%25"), { kind: "integration", ref: "ref:integration:KS_FIKS/Fiks%2FSvarUt 100%25", app: "KS_FIKS", name: "Fiks/SvarUt 100%", system: "fiks" });
  assert.equal(parseRef("ref:mailbox:MICROSOFT/a@b.example").system, "entra");
  assert.equal(parseRef("ref:integration:SALESFORCE/X").system, null);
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

test("systemene regnes ut av pekerne, mappene og pluginene, med Maskinporten først", () => {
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
  assert.ok(fiks.rader.some((x) => x.status === "mangler" && x.hva === "nøkkel fiks--svarinn-passord"), "en hemmelighet systemet trenger, er rød når den mangler");
  assert.match(render(r), /## ❌ fiks\n\n- ✅ Pluginen fiks/);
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
    const out = lines.join("\n");
    assert.equal(code, 1);
    assert.match(out, /Sandkassen er lest: 1 integrasjoner og 0 postbokser/);
    assert.match(out, /✅ Integrasjonen «Kontaktregisteret» \(KRR\) i sandkassen/);
    assert.match(out, /Postboksen postmottak@kommune.example \(MICROSOFT\) i sandkassen/);
    assert.match(out, /## ❌ entra/);
    assert.match(out, /→ Neste: Gjør «Sjekk tilgangen» \(Agenten\)/);
    const json = [];
    await main(["--json", "--uten-neo"], { log: (l) => json.push(l), probe: {} });
    assert.equal(JSON.parse(json[0]).environment, null);
  } finally {
    process.chdir(cwd);
    rmSync(root, { recursive: true });
  }
});
