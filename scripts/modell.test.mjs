// Modellen ende til ende: en ny type, en ny utsteder og et system med to typer går samme vei som i virkeligheten.
// Manifestene, oppskriftene og lista over Neos typer kopieres til en midlertidig mappe og endres der. Så kjøres sjekken
// av repoet (formen på manifestet, modellen og oppskriftene), og `forvaltning` leser manifestene fra mappa og regner ut
// hva en kunde trenger. `forvaltning` endres ikke i noen av tilfellene.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkManifest, checkModell, checkOppskrifter } from "./check.mjs";
import { analyse, parseRef } from "../plugins/forvaltning/scripts/integrasjoner.mjs";
import { iMappa } from "../plugins/forvaltning/scripts/manifester.mjs";

const REPO = fileURLToPath(new URL("..", import.meta.url));

// En kopi av det modellen består av: neo-typer.json, og manifestet og oppskriftene til hver plugin.
const kopi = () => {
  const root = mkdtempSync(join(tmpdir(), "modell-"));
  cpSync(join(REPO, "neo-typer.json"), join(root, "neo-typer.json"));
  for (const p of readdirSync(join(REPO, "plugins"))) {
    if (!existsSync(join(REPO, "plugins", p, "neo-plugin.json"))) continue;
    mkdirSync(join(root, "plugins", p), { recursive: true });
    cpSync(join(REPO, "plugins", p, "neo-plugin.json"), join(root, "plugins", p, "neo-plugin.json"));
    if (existsSync(join(REPO, "plugins", p, "docs"))) cpSync(join(REPO, "plugins", p, "docs"), join(root, "plugins", p, "docs"), { recursive: true });
  }
  return root;
};
const json = (root, fil, endre) => {
  const d = JSON.parse(readFileSync(join(root, fil), "utf8"));
  endre(d);
  writeFileSync(join(root, fil), JSON.stringify(d, null, 2));
};
const manifest = (root, p, endre) => json(root, `plugins/${p}/neo-plugin.json`, endre);
const typer = (root, endre) => json(root, "neo-typer.json", endre);
const leggTil = (root, fil, tekst) => writeFileSync(join(root, fil), readFileSync(join(root, fil), "utf8") + tekst);
// Sjekken av repoet, for det modellen angår: formen på hvert manifest, modellen og oppskriftene.
const funn = (root) => [...readdirSync(join(root, "plugins")).flatMap((p) => checkManifest(root, p, JSON.parse(readFileSync(join(root, "plugins", p, "neo-plugin.json"), "utf8")))), ...checkModell(root), ...checkOppskrifter(root)].map((x) => x.message);

const STEG = (tittel, tekst) => `\n### ${tittel}\n\n- **Hvem:** agenten, med brukerens innlogging.\n- **Ferdig når** ${tekst}\n- **Verifiseres:** agenten leser svaret (\`ui\`).\n`;
const NEO = { environments: ["sandkasse", "produksjon"], defaultEnv: "sandkasse", byEnv: { sandkasse: { url: "https://neo.example", apiClient: { clientId: "k" } } } };
const kunde = (root, { data, peker, plugins }) => {
  const manifester = iMappa(join(root, "plugins"));
  const refs = peker.map((t) => ({ ...parseRef(t, manifester), files: ["oppsett/workflows/a.yaml"] }));
  return analyse({ data: { version: 1, hvelv: "kv-kunde", neo: NEO, ...data }, refs, keyNames: new Set(), plugins, tasks: [], manifester });
};
const rad = (r, system, re) => r.systems.find((s) => s.system === system)?.rader.find((x) => re.test(x.hva));

test("repoet slik det står, er grønt: hver type og hver utsteder Neo har, har en plugin eller en grunn", () => {
  const root = kopi();
  assert.deepEqual(funn(root), []);
  rmSync(root, { recursive: true });
});

test("en ny type mot et kjent system: typen i lista, én oppføring i manifestet og stegene i oppskriften", () => {
  const root = kopi();
  // Neo får typen: lista sier det, og sjekken er rød til en plugin har den.
  typer(root, (d) => d.slag.integrasjoner.typer.push("FIKS_ARKIV"));
  assert.match(funn(root).join("\n"), /integrasjoner: FIKS_ARKIV er en type i Neo uten plugin\. Legg typen inn i manifestet til systemet den hører til/);
  // Oppføringen uten stegene: sjekken sier hva som mangler.
  manifest(root, "fiks", (m) => m.integrasjoner.push({ evner: [], type: "FIKS_ARKIV", klienter: [{ rolle: "service", auth: "PRIVATE_KEY_JWT", utstedere: ["maskinporten"], scopes: ["ks:fiks"], verdier: [{ path: "arkivKlient", klient: true, required: true, doc: "Maskinporten-klienten for Fiks arkiv" }] }], oppskrift: "docs/fiks.md#fiks-arkiv" }));
  assert.deepEqual(funn(root), ["integrasjoner: FIKS_ARKIV: #fiks-arkiv er ikke en overskrift i docs/fiks.md", "Verdien fiks.arkivKlient står ikke i en oppskrift i plugins/fiks/docs/. Si hvor den leses av, og før den under «Verdiene»"]);
  leggTil(root, "plugins/fiks/docs/fiks.md", `\n## Fiks arkiv\n${STEG("Bestill Fiks arkiv", "klienten står i `fiks.arkivKlient`.")}`);
  assert.deepEqual(funn(root), []);
  // Hos kunden: forvaltning kjenner typen fra manifestet, og peker ut stegene.
  const r = kunde(root, { data: { fiks: { miljo: "test" }, maskinporten: { miljo: "test" } }, peker: ["ref:integration:FIKS_ARKIV/Arkiv"], plugins: ["fiks", "maskinporten"] });
  assert.deepEqual(r.ukjente, []);
  assert.deepEqual(r.systems.map((s) => s.system), ["maskinporten", "fiks"]);
  assert.equal(rad(r, "fiks", /^fiks\.arkivKlient$/).status, "mangler", "klienten til den nye typen er påkrevd når typen er i bruk");
  assert.match(rad(r, "fiks", /hos-kunden\.md/).neste, /docs\/fiks\.md#fiks-arkiv/);
  rmSync(root, { recursive: true });
});

test("Altinn med to typer, hver med sin klient og sine scopes", () => {
  const root = kopi();
  // Altinn som mottaker står som udekket i dag. Når adapteren er bygget, tas typen inn slik: ut av unntakene, inn i
  // manifestet med sin egen klient og sitt eget scope, og stegene i oppskriften.
  typer(root, (d) => delete d.slag.integrasjoner.udekket.ALTINN);
  assert.match(funn(root).join("\n"), /integrasjoner: ALTINN er en type i Neo uten plugin/);
  manifest(root, "altinn", (m) => m.integrasjoner.push({ evner: [], type: "ALTINN", klienter: [{ rolle: "service", auth: "PRIVATE_KEY_JWT", utstedere: ["maskinporten"], scopes: ["altinn:mottak"], verdier: [{ path: "mottakKlient", klient: true, required: true, doc: "Maskinporten-klienten for mottak" }] }], oppskrift: "docs/altinn.md#altinn-som-mottaker" }));
  leggTil(root, "plugins/altinn/docs/altinn.md", `\n## Altinn som mottaker\n${STEG("Lag klienten for mottak", "klienten står i `altinn.mottakKlient`.")}`);
  assert.deepEqual(funn(root), []);
  const manifester = iMappa(join(root, "plugins"));
  const scopes = Object.fromEntries(manifester.altinn.integrasjoner.map((o) => [o.type, o.klienter[0].scopes]));
  assert.deepEqual(Object.keys(scopes), ["ALTINN_APPS", "ALTINN"]);
  // Kunden har to klienter hos Maskinporten. Tjenesteeier-klienten har scopene sine; mottaks-klienten mangler sitt.
  const data = { altinn: { klient: "altinn", mottakKlient: "altinn-mottak" }, maskinporten: { miljo: "test", klienter: { altinn: { clientId: "a", scopes: scopes.ALTINN_APPS }, "altinn-mottak": { clientId: "b", scopes: ["altinn:serviceowner"] } } } };
  const r = kunde(root, { data, peker: ["ref:integration:ALTINN_APPS/Skjema", "ref:integration:ALTINN/Innboks"], plugins: ["altinn", "maskinporten"] });
  assert.deepEqual(r.systems.map((s) => [s.system, s.rolle]), [["maskinporten", "utsteder"], ["altinn", "system"]]);
  assert.equal(rad(r, "altinn", /^maskinporten\.klienter\.altinn\.scopes$/), undefined, "tjenesteeier-klienten har scopene manifestet krever");
  assert.match(rad(r, "altinn", /^maskinporten\.klienter\.altinn-mottak\.scopes$/).neste, /Klienten mangler scopet altinn:mottak, som ALTINN krever/, "scopene leses av manifestet, per klient");
  // Bare tjenesteeieren i bruk: klienten for mottak kreves ikke.
  const bare = kunde(root, { data: { ...data, altinn: { klient: "altinn" } }, peker: ["ref:integration:ALTINN_APPS/Skjema"], plugins: ["altinn", "maskinporten"] });
  assert.equal(rad(bare, "altinn", /mottak/i), undefined);
  rmSync(root, { recursive: true });
});

test("en ny utsteder: en ny utstederplugin, og systemet nevner den bare", () => {
  const root = kopi();
  // Systemet nevner en utsteder ingen plugin har: rødt.
  manifest(root, "krr", (m) => (m.integrasjoner[0].klienter[0].utstedere = ["ansattporten"]));
  assert.deepEqual(funn(root), ["integrasjoner: KRR, klienten service nevner utstederen «ansattporten», som ikke har en utstederplugin. Lag plugins/ansattporten/ med utsteder i manifestet og oppskriften for å lage en klient der"]);
  // Utstederpluginen: manifestet og oppskriften. Neo må kjenne utstederen, ellers er det rødt.
  mkdirSync(join(root, "plugins/ansattporten/docs"), { recursive: true });
  writeFileSync(join(root, "plugins/ansattporten/neo-plugin.json"), JSON.stringify({ format: 1, plugin: "ansattporten", identiteter: [], utsteder: { navn: "Ansattporten", neo: ["ansattporten"], oppskrift: "docs/ansattporten.md#oppgavene", klienter: "klienter", verdier: [{ path: "klienter", required: true, doc: "Klientene med navn" }] } }));
  writeFileSync(join(root, "plugins/ansattporten/docs/ansattporten.md"), `# Ansattporten\n\n## Tilgangen\n\n| Tilgangen | Sjekken | Mangler den |\n|---|---|---|\n| Kunden er med | Agenten ser organisasjonen | Bli med |\n\n## Oppgavene\n${STEG("Lag klienten", "klienten står i `ansattporten.klienter`.")}`);
  // Klient-ID-en leses tilbake fra utstederen, så et steg sier det; ellers er verdien verken et valg eller lest tilbake.
  assert.match(funn(root).join("\n"), /Verdien ansattporten\.klienter er verken et valg kunden tar/);
  writeFileSync(join(root, "plugins/ansattporten/docs/ansattporten.md"), readFileSync(join(root, "plugins/ansattporten/docs/ansattporten.md"), "utf8").replace("- **Ferdig når**", "- **Leser tilbake:** klient-ID-en til `ansattporten.klienter.<klient>.clientId`.\n- **Ferdig når**"));
  assert.deepEqual(funn(root), ["utsteder.neo: ansattporten er ikke en utsteder i Neo (neo-typer.json). Bruk navnet Neo har, eller legg den inn i lista når Neo har fått den"]);
  typer(root, (d) => d.utstedere.typer.push("ansattporten"));
  assert.deepEqual(funn(root), []);
  // Hos kunden: klienten slås opp hos den nye utstederen, som står først, med utstederens navn.
  const r = kunde(root, { data: { krr: { miljo: "test", klient: "krr" } }, peker: ["ref:integration:KRR/Kontaktregisteret"], plugins: ["krr"] });
  assert.deepEqual(r.systems.map((s) => [s.system, s.navn, s.rolle]), [["ansattporten", "Ansattporten", "utsteder"], ["krr", "Kontakt- og reservasjonsregisteret", "system"]]);
  assert.match(r.systems[0].neste, /^claude plugin install ansattporten@neo-forvaltning --scope project/, "pluginen til utstederen må være på");
  assert.equal(rad(r, "krr", /^ansattporten\.klienter\.krr$/).status, "mangler");
  assert.equal(r.systems.some((s) => s.system === "maskinporten"), false, "den gamle utstederen er ikke med");
  // Pluginene på maskinen er eldre enn manifestet til systemet: utstederen er ukjent, og raden sier oppdater.
  rmSync(join(root, "plugins/ansattporten"), { recursive: true });
  const uten = kunde(root, { data: { krr: { miljo: "test", klient: "krr" } }, peker: ["ref:integration:KRR/Kontaktregisteret"], plugins: ["krr"] });
  assert.match(rad(uten, "krr", /ingen plugin kjenner utstederen «ansattporten»/).neste, /\/forvaltning:oppdater/);
  rmSync(root, { recursive: true });
});
