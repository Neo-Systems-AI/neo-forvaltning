import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { iMiljo, kravSteg, main, run, version } from "./sjekk.mjs";
import { citations, claims, items, points } from "./les.mjs";
import { render } from "./hos-kunden.mjs";
import { ruleIds } from "./avvik.mjs";
import { checkConfigFile } from "./oppsett.mjs";
import { CONFIG, GOOD, KUNDE, LOSNING, REGISTER, caseType, git, krav, repo, write } from "./hjelp.test-lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const BUILT = join(here, "..", "plugins", "forvaltning", "scripts", "sjekk.mjs");
const check = (root, opts = {}) => run(root, { base: "HEAD", ...opts });
const msgs = (f, name, level) => f.filter((x) => x.check === name && (!level || x.level === level)).map((x) => `${x.file}: ${x.message}`).sort();
const EMPTY = (type = "standard") => ({ "kunde.yaml": KUNDE(type), ".claude/neo.config.json": CONFIG, ".github/CODEOWNERS": "* @x/y\n" });

test("et repo slik det skal være, gir ingen funn", () => {
  const root = repo(GOOD());
  assert.deepEqual(check(root), []);
  rmSync(root, { recursive: true });
});

test("et tomt standardrepo uten felles/kilder er grønt", () => {
  const root = repo(EMPTY());
  assert.deepEqual(check(root), []);
  rmSync(root, { recursive: true });
});

test("kunde.yaml: typen, kunden, løsningseieren, forvalteren og versjonene, og repo.yaml er blitt kunde.yaml", () => {
  const root = repo({ ...GOOD(), "kunde.yaml": "type: kommune\nkunde: { navn: K }\nforvalter: { navn: \"\" }\n", "repo.yaml": "type: kunde\n" });
  assert.deepEqual(msgs(check(root), "kunde"), [
    "kunde.yaml: forvalter.navn er ikke fylt ut",
    "kunde.yaml: losningseier mangler. Legg det inn i kunde.yaml, slik malen viser",
    "kunde.yaml: type må være kunde eller standard. Sett type: kunde for én kommune eller virksomhet, type: standard for standardløsninger",
    "kunde.yaml: verktoy mangler: versjonene av malen og forvaltning repoet er laget for. Legg inn verktoy: { mal: <VERSION i malen>, forvaltning: <versjonen av pluginen> }",
  ]);
  assert.deepEqual(msgs(check(root), "repo"), ["repo.yaml: Fila heter kunde.yaml, med type (kunde eller standard). Gi den nytt navn til kunde.yaml, og legg til type"]);
  rmSync(root, { recursive: true });
  const tom = repo({ ...GOOD(), "kunde.yaml": KUNDE().replace("losningseier: { navn: G, github: g }", 'losningseier: { navn: "", github: "" }') });
  assert.deepEqual(msgs(check(tom), "kunde"), [], "en tom løsningseier er et gyldig valg, og gir ingen rad");
  rmSync(tom, { recursive: true });
  // Det gamle navnet på feltet godtas ikke.
  const gammel = repo({ ...GOOD(), "kunde.yaml": KUNDE().replace("losningseier:", "godkjenner:") });
  assert.deepEqual(msgs(check(gammel), "kunde"), [
    "kunde.yaml: godkjenner heter losningseier: den som eier valgene om løsningene. Gi feltet det nye navnet, eller ta inn malen med /forvaltning:oppdater",
    "kunde.yaml: losningseier mangler. Legg det inn i kunde.yaml, slik malen viser",
  ]);
  rmSync(gammel, { recursive: true });
});

test("strukturen: konfigen i oppsett/ i roten, mappene har navn, ikke tall, og det som ikke har en form, finnes ikke", () => {
  const root = repo({
    ...GOOD(),
    "kunde.yaml": KUNDE("standard"),
    "profil.yaml": "",
    "organisasjon/README.md": "",
    "state/sandkasse.lock.json": "{}",
    "notater/x.md": "",
    "integrasjoner/README.md": "",
    "oppsett/manuelt/README.md": "# Det som gjøres for hånd\n",
    "losninger/parkering/2-forstaelse/x.md": "",
    "losninger/parkering/notater.md": "",
    "losninger/parkering/oppsett/case-types/x.yaml": caseType("x"),
    "felles/oppsett/custom-fields/x.yaml": caseType("y"),
    "losninger/parkering/test/notat.md": "",
    "losninger/parkering/test/runder/2026-11-20.md": "",
    "losninger/parkering/push/forste-versjon/runde-2.md": "",
    "losninger/parkering/push/forste-versjon/bevis/opptak.mp4": "",
    "losninger/parkering/push/forste-versjon/bevis/r1-p1.png": "",
    "losninger/parkering/push/Ny_Versjon/resultater.md": "",
    "losninger/parkering/push/notat.md": "",
    "snapshots/test/x.yaml": caseType("z"),
    "snapshots/x.yaml": caseType("z"),
    "integrasjoner/altinn/neo.yaml": "app: x\n",
    "integrasjoner/altinn/notat.txt": "",
    "integrasjoner/altinn/hemmeligheter.yaml": "altinn-nokkel: { $env: A, kilde: azure-keyvault:kv/a }\n",
  });
  const oppsett = "Konfigen står i oppsett/ i roten, slik Neo eksporterer den, og kravene peker på fila der (blir: fil: oppsett/…). En løsning og felles/ har ingen egen oppsett/. Flytt filene til oppsett/ i roten, og rett blir i kravene";
  assert.deepEqual(msgs(check(root), "repo"), [
    `felles/oppsett: ${oppsett}`,
    "integrasjoner/altinn/hemmeligheter.yaml: Nøklene ligger bare i hvelvet, med faste navn som pluginene bestemmer, og config-fila sier bare hvilket hvelv (hvelv). Ta den bort, og legg nøkkelen inn med /forvaltning:nokler",
    "integrasjoner/altinn/neo.yaml: neo.yaml har ingen form i Neo ennå. Ta den bort",
    "integrasjoner/altinn/notat.txt: En integrasjon har hos-kunden.md, og artefaktene systemet trenger i en egen mappe. Flytt fila inn i en mappe under integrasjonen",
    "losninger/parkering/2-forstaelse: Mappene har navn, ikke tall: 2-forstaelse heter forstaelse. Gi mappa nytt navn",
    "losninger/parkering/notater.md: En løsning har README.md, data, design, forstaelse, kilder, krav, losning.yaml, push, test. Det som ikke har en form, finnes ikke. Flytt innholdet inn i en av dem etter README.md i mappene, og ta bort notater.md",
    `losninger/parkering/oppsett: ${oppsett}`,
    "losninger/parkering/push/Ny_Versjon: Navnet på et push har små bokstaver, tall og bindestrek. Gi mappa nytt navn",
    "losninger/parkering/push/forste-versjon/bevis/opptak.mp4: bevis/ har skjermbilder, opptak og logger (png, jpg, gif, webp, json, txt), uten mapper. Ta bort fila, eller lagre beviset i en av formene",
    "losninger/parkering/push/forste-versjon/runde-2.md: Et push har resultater.md, funnliste.md, overlevering.md, bevis, og ingenting annet. En runde er en seksjon i resultater.md, ikke en egen fil. Flytt innholdet inn i en av dem, og ta bort runde-2.md",
    "losninger/parkering/push/notat.md: push/ har én mappe per push, med navnet på endringen. Flytt fila inn i push-mappa den hører til",
    "losninger/parkering/test/notat.md: test/ i en løsning har testcaser/ og testplan.md. Rundene står i push/<navn>/. Det som ikke har en form, finnes ikke. Flytt innholdet inn i en av dem, og ta bort resten",
    "losninger/parkering/test/runder: Rundene står i push-mappa, som seksjoner i push/<navn>/resultater.md, og funnene i funnliste.md der. Flytt hver runde inn som en seksjon med konfigversjonen øverst, og ta bort test/runder/",
    "notater: En mappe på roten er en av felles, losninger, integrasjoner, test, oppsett, snapshots, reports. Det som ikke har en form, finnes ikke. Flytt innholdet dit det hører hjemme etter README.md i mappene, og ta bort mappa",
    "oppsett/manuelt: Det som gjøres for hånd, står i kravet det gjelder (blir: { steg, hvorfor }), og ikke-med.md i snapshotet viser hva Neo ikke skriver som fil. Flytt hver beskrivelse til kravet, og ta bort mappa",
    "organisasjon: Det som er felles, står i felles/ (felles/krav/, felles/design/), og konfigen i oppsett/. Flytt innholdet dit, og ta bort mappa",
    "profil.yaml: profil.yaml har ingen form i Neo ennå. Ta den bort",
    "snapshots/test: test er ikke et miljø i neo.environments (sandkasse, produksjon). Ta bort mappa, eller rett navnet til miljøet",
    "snapshots/x.yaml: snapshots/ har én mappe per miljø, med filene Neo eksporterte. Ta bort fila, og ta et nytt snapshot med /forvaltning:snapshot",
    "state: Id-ene per miljø finnes ikke lenger: Neo skriver filene med nøkler (forvaltning 0.2.0). Ta bort state/",
  ]);
  rmSync(root, { recursive: true });
});

test("config-fila: version 1 med sandkasse og produksjon under neo.byEnv, hvelvet, og ingen hemmeligheter eller referanser", () => {
  const root = repo({
    ...GOOD(),
    ".claude/neo.config.json": JSON.stringify({
      version: 2,
      hvelv: "<hvelv>",
      nokkelPrefiks: "Demo",
      neo: { url: "https://neo.test", org: "o", mcpServer: "neo-dev", environments: ["sandkasse", "test"], byEnv: { sandkasse: { url: "https://<neo-adresse>", apiClient: { clientId: "<klient-id>", clientSecret: { $env: "NEO_K", kilde: "azure-keyvault:kv/neo" } } }, annen: {} } },
      fiks: { passord: "hemmelig", nokkel: { $env: "X" }, hemmeligheter: { ok: { $env: "OK", kilde: "azure-keyvault:kv/ok" } } },
      documaster: { klient: { hemmeligheter: "abc" } },
      oppsettDir: "oppsett",
    }),
  });
  const f = check(root);
  assert.deepEqual(msgs(f, "config", "fail"), [
    ".claude/neo.config.json: documaster.klient.hemmeligheter: Nøklene ligger bare i hvelvet, med faste navn som pluginene bestemmer, og config-fila sier bare hvilket hvelv (hvelv). Ta den bort, og legg nøkkelen inn med /forvaltning:nokler",
    ".claude/neo.config.json: fiks.hemmeligheter: Nøklene ligger bare i hvelvet, med faste navn som pluginene bestemmer, og config-fila sier bare hvilket hvelv (hvelv). Ta den bort, og legg nøkkelen inn med /forvaltning:nokler",
    ".claude/neo.config.json: fiks.nokkel er en referanse. Nøklene ligger bare i hvelvet, med faste navn som pluginene bestemmer, og config-fila sier bare hvilket hvelv (hvelv). Ta den bort, og legg nøkkelen inn med /forvaltning:nokler",
    ".claude/neo.config.json: fiks.passord står med verdi. Config-fila har ingen hemmeligheter",
    ".claude/neo.config.json: neo.byEnv.annen er ikke et miljø i neo.environments. Ta den bort, eller legg miljøet til i neo.environments",
    ".claude/neo.config.json: neo.byEnv.sandkasse.apiClient.clientSecret: Nøklene ligger bare i hvelvet, med faste navn som pluginene bestemmer, og config-fila sier bare hvilket hvelv (hvelv). Ta den bort, og legg nøkkelen inn med /forvaltning:nokler (neo--sandkasse-klient)",
    ".claude/neo.config.json: neo.environments har ikke produksjon. Miljøene er sandkasse og produksjon: legg det til",
    ".claude/neo.config.json: neo.url, neo.org, neo.mcpServer står rett under neo. Miljøene står under neo.byEnv.<miljø> med mcpServer og url, og org-en er miljøet. Flytt dem dit, slik malen viser",
    ".claude/neo.config.json: nokkelPrefiks er et kort navn for repoet i et delt hvelv (små bokstaver, tall og bindestrek), ikke \"Demo\"",
    ".claude/neo.config.json: version må være 1: versjon 2 hadde ett miljø (neo.url, neo.org, neo.mcpServer). Nå er det sandkasse og produksjon under neo.byEnv. Sett version: 1, i formen malen har",
  ]);
  assert.deepEqual(msgs(f, "config", "warn"), [
    ".claude/neo.config.json: Adressen til Neo for sandkasse er ikke fylt ut (neo.byEnv.sandkasse.url)",
    ".claude/neo.config.json: Adressen til Neo for test er ikke fylt ut (neo.byEnv.test.url)",
    ".claude/neo.config.json: Hvelvet er ikke fylt ut (hvelv): navnet på Key Vault-hvelvet nøklene ligger i",
    ".claude/neo.config.json: Maskinklienten for sandkasse er ikke fylt ut (neo.byEnv.sandkasse.apiClient). Skriptene i forvaltning trenger den",
  ]);
  rmSync(root, { recursive: true });
});

test("konfigfilene i oppsett/ og snapshots/ er Neos filer: den gamle JSON-formen, en fil som ikke er fra Neo, og et rått svar er rødt", () => {
  const root = repo({
    ...GOOD(),
    "oppsett/list_case_types.json": "[]",
    "oppsett/case-types/x.yaml": "name: x\n",
    "oppsett/notat.txt": "",
    "oppsett/manuelt/maler.md": "# Malene\n",
    "snapshots/sandkasse/raw/export_config.json": "{}",
    "snapshots/produksjon/get_workflow--a.json": "{}",
  });
  const old = "Formen fra før forvaltning 0.2.0. Ta et nytt snapshot (/forvaltning:snapshot) og bygg oppsettet fra filene Neo skriver";
  assert.deepEqual(msgs(check(root), "oppsett"), [
    "oppsett/case-types/x.yaml: Ikke en konfigfil fra Neo: den må ha apiVersion: neo-config/v1, kind og spec øverst. Ta et snapshot (/forvaltning:snapshot) og bygg fila fra den Neo skriver",
    `oppsett/list_case_types.json: ${old}`,
    "oppsett/manuelt/maler.md: Ikke en konfigfil. Oppsettet er .yaml-filer fra Neo; det som gjøres for hånd, står i kravet det gjelder (blir: { steg, hvorfor }). Ta fila bort",
    "oppsett/notat.txt: Ikke en konfigfil. Oppsettet er .yaml-filer fra Neo; det som gjøres for hånd, står i kravet det gjelder (blir: { steg, hvorfor }). Ta fila bort",
    `snapshots/produksjon/get_workflow--a.json: ${old}`,
    "snapshots/sandkasse/raw/export_config.json: Et rått svar er committet. raw/ står i .gitignore",
  ]);
  assert.deepEqual(checkConfigFile("oppsett/case-types/a.yaml", "apiVersion: neo-config/v1\nkind: caseType\nspec:\n  slug: a\n  farge: hva som helst\n"), [], "innholdet vurderes ikke: det gjør Neo i planen");
  rmSync(root, { recursive: true });
});

test("de nyere filtypene fra Neo godtas i oppsett/ og snapshots/", () => {
  const typer = { "notification-policy/varslingsoppsett": "notificationPolicy", "case-number-pattern/saksnummer": "caseNumberPattern", "saved-views/case--mine": "savedView", "insight-reports/antall": "insightReport", "insight-dashboards/leder": "insightDashboard", "forms/utfall": "form", "streams/innsendt": "stream" };
  const filer = Object.fromEntries(Object.entries(typer).flatMap(([sti, kind]) => ["oppsett", "snapshots/sandkasse"].map((m) => [`${m}/${sti}.yaml`, `apiVersion: neo-config/v1\nkind: ${kind}\nspec:\n  name: X\n`])));
  assert.deepEqual(check(repo({ ...GOOD(), ...filer })).filter((f) => f.level === "fail"), []);
});

test("en konfigfil i oppsett/ uten krav bak seg er gul", () => {
  const root = repo({ ...GOOD(), "oppsett/workflows/varsel.yaml": "apiVersion: neo-config/v1\nkind: workflow\nspec:\n  name: Varsel\n" });
  assert.deepEqual(msgs(check(root), "brukt", "warn"), ["oppsett/workflows/varsel.yaml: Ingen krav har denne fila som blir. En fil uten krav bak seg lages ikke"]);
  rmSync(root, { recursive: true });
});

test("kildene på endringen: en endret kilde er rød, en slettet bare når den ikke er trukket tilbake, og det før basen telles ikke", () => {
  const root = repo(GOOD());
  const L = "losninger/parkering/kilder";
  write(root, `${L}/filer/K1_forskriften.md`, "§ 1 Fristen er fire uker.\n");
  git(root, "commit", "-qam", "endret før basen");
  git(root, "tag", "base");
  assert.deepEqual(msgs(check(root, { base: "base" }), "kilder"), []);
  write(root, `${L}/filer/K1_forskriften.md`, "§ 1 Fristen er fem uker.\n");
  assert.deepEqual(msgs(check(root, { base: "base" }), "kilder"), [`${L}/filer/K1_forskriften.md: En lagret kilde er endret. En kilde endres aldri: en ny versjon får en ny id og en ny fil. Sett fila tilbake (git checkout), og lagre den nye versjonen som en ny kilde`]);
  git(root, "checkout", "-q", "--", ".");
  unlinkSync(join(root, `${L}/filer/K1_forskriften.md`));
  write(root, `${L}/kilder.md`, REGISTER);
  assert.match(msgs(check(root, { base: "base" }), "kilder")[0], /En lagret kilde er slettet. En kilde slettes ikke; den trekkes tilbake/);
  write(root, `${L}/kilder.md`, REGISTER.replace("[`filer/K1_forskriften.md`](filer/K1_forskriften.md)", "`filer/K1_forskriften.md` Trukket tilbake: hadde personopplysninger"));
  const f = check(root, { base: "base" });
  assert.deepEqual(msgs(f, "kilder"), []);
  assert.deepEqual(msgs(f, "forstaelse"), ["losninger/parkering/forstaelse/forlop.md: K1 er trukket tilbake (hadde personopplysninger). Skriv påstanden fra en annen kilde, eller ta den bort"]);
  assert.match(msgs(f, "krav")[0], /frist: K1 er trukket tilbake/);
  rmSync(root, { recursive: true });
});

test("uten basen er kildene ikke sjekket, og det er rødt", () => {
  const root = repo(GOOD());
  assert.deepEqual(msgs(check(root, { base: "origin/main" }), "kilder"), [".: Fant ikke basen «origin/main» i git, så det er ikke sjekket at kildene er uendret. Si basen med --base <ref> (i en PR: origin/<grenen den skal inn i>; før første commit: HEAD)"]);
  rmSync(root, { recursive: true });
});

test("forståelsen: en påstand uten kilde, eller med en kilde som ikke er i registeret på samme sted", () => {
  const root = repo({ ...GOOD(), "losninger/parkering/forstaelse/data.md": "# Data\n\n- Maks 1 400.\n- Maks 1 850. [K99]\n- Fristene står i `forlop.md`.\n", "felles/forstaelse/systemer.md": "- Arkivet er Documaster. [K2]\n", "losninger/parkering/kilder/filer/K2_x.pdf": "x" });
  const f = check(root);
  assert.deepEqual(msgs(f, "forstaelse"), [
    "felles/forstaelse/systemer.md: K2 står ikke i registeret (felles/kilder/kilder.md). Rett id-en, eller legg kilden inn i registeret",
    "losninger/parkering/forstaelse/data.md: K99 står ikke i registeret (losninger/parkering/kilder/kilder.md). Rett id-en, eller legg kilden inn i registeret",
    "losninger/parkering/forstaelse/data.md: Påstanden viser ikke til en kilde: «Maks 1 400.». Vis til kilden ([K1]), eller flytt den til «Det kildene ikke svarer på»",
  ]);
  assert.deepEqual(msgs(f, "kilder"), ["losninger/parkering/kilder/filer/K2_x.pdf: Fila står ikke i registeret (losninger/parkering/kilder/kilder.md). En lagret kilde har en id og opphav. Legg den inn i registeret med id, lenke og datoene"]);
  rmSync(root, { recursive: true });
});

test("kravene: item med yaml, flyt, hvorfor, kilde, id én gang, og blir på fila i oppsett/ når løsningen er ute av utkast", () => {
  const root = repo({
    ...GOOD(),
    "losninger/parkering/krav/dokumenter.md": [
      krav("vedtak"),
      "## frist Igjen\n\n```yaml\nflyt: automatisk\nkilde: [K9, forstaelse/forlop.md#borte]\nblir:\n  - steg: Noe\n  - fil: oppsett/case-types/borte.yaml\n  - fil: ../../README.md\n  - fil: felles/oppsett/custom-fields/x.yaml\n  - fil: oppsett/manuelt/maler.md\n  - onske: x\n    hvorfor: y\n    fil: z\n```\n",
      "## uten-blokk Et krav uten yaml-blokken\n\nTeksten, men ingen blokk.\n",
      "## felt Feltet\n\n```yaml\nflyt: menneske\nhvorfor: x\nkilde: [forstaelse/forlop.md#forløpet]\nblir:\n  - fil: oppsett/custom-fields/case-gnr.yaml\n```\n",
    ].join("\n"),
    "oppsett/custom-fields/case-gnr.yaml": "apiVersion: neo-config/v1\nkind: customFieldDefinition\nspec:\n  name: gnr\n  entityType: case\n",
  });
  assert.deepEqual(msgs(check(root), "krav").map((m) => m.replace(/^[^:]+: /, "")).sort(), [
    "Id-en frist er brukt før, i losninger/parkering/krav/dokumenter.md. Gi dette kravet en ny id",
    "frist: K9 står ikke i registeret (losninger/parkering/kilder/kilder.md). Rett id-en, eller legg kilden inn i registeret",
    "frist: blir.fil ../../README.md er ikke en konfigfil i oppsett/: oppsett/<mappa for typen>/<navn>.yaml, fra roten. Det som gjøres for hånd, er et steg",
    "frist: blir.fil felles/oppsett/custom-fields/x.yaml: konfigen står i oppsett/ i roten, slik Neo eksporterer den. En løsning og felles/ har ingen egen oppsett/. Flytt filene til oppsett/ i roten, og rett blir i kravene",
    "frist: blir.fil oppsett/case-types/borte.yaml finnes ikke. Rett stien til fila i oppsett/",
    "frist: blir.fil oppsett/manuelt/maler.md er ikke en konfigfil i oppsett/: oppsett/<mappa for typen>/<navn>.yaml, fra roten. Det som gjøres for hånd, er et steg",
    "frist: blir.steg trenger hvorfor. Skriv hvorfor kravet ikke ble konfig",
    "frist: flyt må være deterministisk, agentisk, menneske. Sett den som passer (formen står i felles/krav/README.md)",
    "frist: hver linje i blir er én av { fil: <sti> }, { steg: <tekst>, hvorfor: <tekst> } eller { onske: <tekst>, hvorfor: <tekst> }. Skriv linja i en av dem",
    "frist: hvorfor mangler. Skriv hvorfor kravet finnes",
    "frist: overskriften #borte finnes ikke i forstaelse/forlop.md. Rett lenken til en overskrift som finnes",
    "vedtak: blir mangler. Løsningen er i-test, så hvert krav sier hva det ble: { fil: oppsett/… }, { steg: …, hvorfor: … } eller { onske: …, hvorfor: … }",
    "«uten-blokk Et krav uten yaml-blokken» har ingen yaml-blokk rett under. Et krav er «## <id> <tittel>» med yaml-blokken (flyt, hvorfor, kilde, blir) rett under. Legg blokken rett under overskriften, eller gjør overskriften til en vanlig tekst",
  ].sort());
  write(root, "losninger/parkering/losning.yaml", LOSNING("utkast"));
  assert.ok(!msgs(check(root), "krav").some((m) => /vedtak: blir mangler/.test(m)), "i utkast kan blir stå tomt");
  rmSync(root, { recursive: true });
});

test("avvikene i design/: en regel som finnes og grunnen, og fila i oppsett/ når løsningen er ute av utkast", () => {
  const root = repo({
    ...GOOD(),
    "felles/design/valg.md": "## to-parkering To sakstyper med samme navn\n\n```yaml\navvik: navn-er-nokkelen\nfil: case-types/kommer.yaml\ngrunn: Kunden vil ha det slik i overgangen.\n```\n",
    "losninger/parkering/design/valg.md": "## samme Samme\n\n```yaml\navvik: navn-er-nokkelen\nfil: case-types/parkering.yaml\ngrunn: Overgangen.\n```\n\n## borte Borte\n\n```yaml\navvik: navn-og-slug\nfil: oppsett/case-types/borte.yaml\ngrunn: x\n```\n\n## feil Feil\n\n```yaml\navvik: finnes-ikke\n```\n",
  });
  const f = check(root);
  assert.deepEqual(msgs(f, "avvik", "fail"), [
    "losninger/parkering/design/valg.md: borte: oppsett/case-types/borte.yaml finnes ikke. Avviket kan stå før fila mens løsningen er i utkast; nå er den i-test. Rett stien, eller lag fila i oppsett/",
    "losninger/parkering/design/valg.md: feil: grunn mangler. Skriv hvorfor regelen brytes med vilje",
    "losninger/parkering/design/valg.md: feil: regelen «finnes-ikke» finnes ikke i mønstrene. Rett id-en til en regel som finnes (mønstrene i pluginen solution)",
  ]);
  assert.deepEqual(msgs(f, "avvik", "warn"), ["felles/design/valg.md: to-parkering: oppsett/case-types/kommer.yaml finnes ikke ennå"]);
  write(root, "losninger/parkering/losning.yaml", LOSNING("utkast"));
  assert.ok(!msgs(check(root), "avvik").some((m) => /borte:/.test(m)), "i utkast kan avviket stå før fila");
  assert.ok(ruleIds().has("navn-er-nokkelen") && ruleIds().size > 50);
  rmSync(root, { recursive: true });
});

test("integrasjonene, personaene og testcasene: ingen hemmeligheter", () => {
  const root = repo({
    ...GOOD(),
    "integrasjoner/altinn/app/oppsett.yaml": "klient:\n  secret: abc\n",
    "test/personaer/leder.yaml": "navn: Lea\nrolle: leder\nhemmeligheter:\n  passord: hemmelig\n",
    "losninger/parkering/test/testcaser/b.yaml": "beskrivelse: b\nforventet: { krav: [frist, borte] }\npersona: ukjent\ninn: { password: x }\n",
    "test/innboks.yaml": "beskrivelse: x\nlosninger: [parkering]\nforventet: { krav: [frist] }\n",
  });
  const f = check(root);
  assert.deepEqual(msgs(f, "integrasjon").map((m) => m.replace(/^[^:]+: /, "")).sort(), [
    "klient.secret står med verdi. En hemmelighet står aldri i repoet. Ta verdien ut, be eieren bytte den (den er ikke hemmelig lenger), og legg den nye inn i hvelvet med /forvaltning:nokler",
  ]);
  assert.deepEqual(msgs(f, "persona"), ["test/personaer/leder.yaml: hemmeligheter står ikke i en persona: personen logger inn selv, og passordet ligger der testidentiteten forvaltes. Ta bort hemmeligheter, og be eieren bytte verdier som har stått her"]);
  assert.deepEqual(msgs(f, "test").map((m) => m.replace(/^[^:]+: /, "")).sort(), [
    "En test i test/ går gjennom flere løsninger: losninger må ha minst to. Flytt en test for én løsning til løsningens test/testcaser/",
    "Kravet borte finnes ikke i noen krav/. Rett id-en, eller skriv kravet",
    "Personaen ukjent finnes ikke (test/personaer/ukjent.yaml)",
    "inn.password står med verdi. En hemmelighet står aldri i repoet. Ta verdien ut, be eieren bytte den (den er ikke hemmelig lenger), og legg den nye inn i hvelvet med /forvaltning:nokler",
  ]);
  rmSync(root, { recursive: true });
});

test("testplanen i en minste form: hvert krav har et punkt, og et punkt viser til krav som finnes", () => {
  const root = repo({
    ...GOOD(),
    "losninger/parkering/krav/dokumenter.md": krav("vedtak", "blir:\n  - steg: Malen lages i Neo\n    hvorfor: Malene er ikke med i filene ennå\n"),
    "losninger/parkering/test/testplan.md": "# Testplanen\n\n## Riggen\n\nTekst.\n\n## p1 Fristen\n\n```yaml\nkrav: [frist, borte]\n```\n\n### p2 Tom\n\n```yaml\nkrav: []\n```\n",
  });
  assert.deepEqual(msgs(check(root), "test"), [
    "losninger/parkering/test/testplan.md: Kravet vedtak har ikke et punkt i testplanen. Hvert krav har minst ett punkt: en overskrift med krav: [vedtak] i yaml-blokken under",
    "losninger/parkering/test/testplan.md: p1: kravet borte finnes ikke i noen krav/. Rett id-en, eller skriv kravet",
    "losninger/parkering/test/testplan.md: p2: krav er tomt. Skriv kravene punktet prøver (krav: [<id>])",
  ]);
  rmSync(root, { recursive: true });
});

test("testdataene: data/ har formen sin, en datacase har personene med rolle og fnr, og testcasen peker til en datacase som finnes", () => {
  const root = repo({
    ...GOOD(),
    "felles/data/README.md": "",
    "felles/data/kilder.yaml": "kilder: []\n",
    "felles/data/verden/skoler.yaml": "skoler: []\n",
    "felles/data/notat.md": "",
    "losninger/parkering/data/datakart.md": "# Datakartet\n",
    "losninger/parkering/data/dokumenter/legeerklaering.pdf": "",
    "losninger/parkering/data/fasit.yaml": "",
    "losninger/parkering/data/caser/innen-fristen.yaml": "beskrivelse: Søker med gyldig legeerklæring\npersoner:\n  - { rolle: soker, fnr: '01010112345', fakta: { adresse: Storgata 1 }, lest: 2026-12-01 }\n",
    "losninger/parkering/data/caser/mangler.yaml": "beskrivelse: ''\npersoner:\n  - { rolle: soker }\n  - { rolle: verge, fnr: '02020212345', fakta: { adresse: Storgata 2 } }\ninn: { password: x }\n",
    "losninger/parkering/data/caser/tom.yaml": "beskrivelse: Uten personer\n",
    "losninger/parkering/test/testcaser/med-data.yaml": "beskrivelse: b\nforventet: { krav: [frist] }\ndata: innen-fristen\n",
    "losninger/parkering/test/testcaser/feil-data.yaml": "beskrivelse: b\nforventet: { krav: [frist] }\ndata: borte\n",
    "test/flere.yaml": "beskrivelse: x\nlosninger: [parkering, parkering]\nforventet: { krav: [frist] }\ndata: innen-fristen\n",
  });
  const f = check(root);
  assert.deepEqual(msgs(f, "repo"), [
    "felles/data/notat.md: data/ i felles/ har README.md, kilder.yaml, verden. Det som ikke har en form, finnes ikke. Flytt innholdet inn i en av dem etter README.md i mappa, og ta bort resten",
    "losninger/parkering/data/fasit.yaml: data/ i en løsning har README.md, datakart.md, caser, dokumenter. Det som ikke har en form, finnes ikke. Flytt innholdet inn i en av dem etter README.md i mappa, og ta bort resten",
  ]);
  assert.deepEqual(msgs(f, "data"), [
    "losninger/parkering/data/caser/mangler.yaml: beskrivelse mangler. Skriv hvilket scenario datacasen er",
    "losninger/parkering/data/caser/mangler.yaml: inn.password står med verdi. En hemmelighet står aldri i repoet. Ta verdien ut, be eieren bytte den (den er ikke hemmelig lenger), og legg den nye inn i hvelvet med /forvaltning:nokler",
    "losninger/parkering/data/caser/mangler.yaml: personer[0] mangler rolle eller fnr. Hver person har rollen i casen og fødselsnummeret fra testmiljøet",
    "losninger/parkering/data/caser/mangler.yaml: personer[1] har fakta uten lest: datoen faktaene ble lest fra kilden. Legg inn lest: ÅÅÅÅ-MM-DD",
    "losninger/parkering/data/caser/tom.yaml: personer mangler: personene casen bygger på, hver med rolle og fnr fra testmiljøet (personer: [{ rolle: <rolle>, fnr: <fødselsnummer> }])",
  ]);
  assert.deepEqual(msgs(f, "data", "warn"), ["losninger/parkering/data/caser/mangler.yaml: personer[1] har fakta uten lest: datoen faktaene ble lest fra kilden. Legg inn lest: ÅÅÅÅ-MM-DD"]);
  assert.deepEqual(msgs(f, "test"), [
    "losninger/parkering/test/testcaser/feil-data.yaml: Datacasen borte finnes ikke (losninger/parkering/data/caser/borte.yaml). Rett navnet i data, eller lag datacasen",
    "test/flere.yaml: data peker til en datacase i en løsning. En test i test/ har ingen data; ta bort data, eller flytt testen til løsningens test/testcaser/",
  ]);
  rmSync(root, { recursive: true });
});

test("losning.yaml: bygger-pa kreves når løsningen er ute av utkast", () => {
  const root = repo({ ...GOOD(), "losninger/klage/losning.yaml": "formal: Klager\nstatus: ferdig\nintegrasjoner: [fiks]\nbygger-pa: { standard: klage }\n", "losninger/ny/README.md": "" });
  assert.deepEqual(msgs(check(root), "losning").map((m) => m.replace(/^[^:]+: /, "")).sort(), [
    "bygger-pa må være «egen», eller { standard: <navn>, versjon: <versjon> }, når løsningen er ute av utkast. Sett bygger-pa i losning.yaml",
    "eier mangler. Legg det inn i losning.yaml",
    "losning.yaml mangler: formålet, eieren, statusen, integrasjonene og hva den bygger på. Løypa i pluginen solution lager den; formen står i losninger/README.md",
    "status må være utkast, i-test, i-bruk, avviklet. Sett den som gjelder",
    "Integrasjonen fiks står ikke i integrasjoner/",
  ].sort());
  rmSync(root, { recursive: true });
});

test("lista over det kunden må gjøre: bare menneskestegene, nå, senere og ferdig, med lenker", () => {
  const root = repo({
    ".claude/settings.json": JSON.stringify({ extraKnownMarketplaces: { "neo-forvaltning": { source: { source: "github", repo: "eier/plugins" } } } }),
    "integrasjoner/entra/hos-kunden.md": "## sso Sett opp SSO\n\n```yaml\nstatus: i-gang\nhvem: IT\ngjor: menneske\n```\n\n## postboks Felles postboks\n\n```yaml\nstatus: ferdig\nhvem: IT\ngjor: menneske\n```\n\n## neo Integrasjonen i Neo\n\n```yaml\nstatus: ikke-startet\nhvem: Forvalteren\ngjor: agent\n```\n",
    "integrasjoner/altinn/hos-kunden.md": "## delegering Deleger | rollen\n\n```yaml\nstatus: ikke-startet\nhvem: Hovedadministratoren\ngjor: menneske\netter: [entra/sso, entra/postboks]\n```\n",
  });
  const md = render(root, { miljo: "sandkasse" });
  assert.match(md, /^## Sandkasse$/m);
  assert.match(md, /hos-kunden\.md sier ikke hvilket miljø statusen gjelder/, "den gamle formen leses som den står, og lista sier det");
  assert.match(md, /### Nå\n\n.*\n.*\n\| entra \| \[Sett opp SSO\]\(integrasjoner\/entra\/hos-kunden.md#sso-sett-opp-sso\) \| i-gang \| IT \| \[entra\]\(https:\/\/github.com\/eier\/plugins\/blob\/main\/docs\/README.md\) \|/);
  assert.match(md, /### Senere\n\n.*\n.*\n\| altinn \| \[Deleger \\\| rollen\]/);
  assert.match(md, /1 av 3 oppgaver er ferdige i sandkasse/);
  assert.doesNotMatch(md, /Integrasjonen i Neo/, "det agenten gjør, står ikke i lista");
  rmSync(root, { recursive: true });
});

test("CLI: versjonen, feil bruk, og rødt gir exit 1", async () => {
  const lines = [];
  const io = { out: (s) => lines.push(s), err: (s) => lines.push(s) };
  assert.equal(await main(["--versjon"], io), 0);
  assert.equal(lines.pop(), version());
  assert.equal(await main(["--ukjent"], io), 2);
  assert.equal(await main(["regler"], io), 2, "mønstrene på filene er ikke i sjekken: gjennomgangen av konfigen leser uttrekket fra Neo");
  const root = repo(GOOD());
  assert.equal(await main(["--root", root, "--base", "HEAD"], io), 0);
  write(root, "oppsett/case-types/feil.yaml", "a: [1\n");
  lines.length = 0;
  assert.equal(await main(["--root", root, "--base", "HEAD"], io), 1);
  assert.match(lines.join("\n"), /oppsett\/case-types\/feil.yaml: Ikke en konfigfil fra Neo/);
  rmSync(root, { recursive: true });
});

test("leserne: kildene i en tekst, påstandene, items og punktene i en testplan", () => {
  assert.deepEqual(citations("Fristen [K1] og [K14 § 7], [E1, K3] og [K7–K9]."), ["K1", "K14", "E1", "K3", "K7", "K8", "K9"]);
  assert.deepEqual(citations("En lenke [tekst](K1) er ikke en kilde"), []);
  assert.deepEqual(claims("## A\n\n- En [K1]:\n  - under\n- To\n").map((x) => [x.section, x.text.split("\n").length]), [["A", 2], ["A", 1]]);
  const [b] = items("## b B\n\n```yaml\nhvorfor: Fordi: det står der.\n```\n");
  assert.match(b.error, /^linje 1: /, "YAML er YAML: et kolon med mellomrom i en tekst uten anførselstegn er en feil");
  assert.deepEqual(points("## p1 A\n\n```yaml\nkrav: [a, b]\n```\n\n## annet\n\n```yaml\nx: 1\n```\n").map((p) => [p.id, p.krav]), [["p1", ["a", "b"]]]);
});

test("den bygde fila er den samme sjekken, uten avhengigheter", () => {
  assert.equal(execFileSync("node", [BUILT, "--versjon"], { encoding: "utf8" }).trim(), version());
  assert.doesNotMatch(readFileSync(BUILT, "utf8"), /from "(yaml|ajv)"/);
});

// Node gir process.argv[1] slik stien ble sagt, og import.meta.url med symlenkene løst opp. Gjennom en symlenke (som
// mktemp -d på macOS, der /var er en lenke til /private/var) ble de ulike, og sjekken var grønn uten å kjøre.
test("den bygde fila kjører gjennom en symlenke, og sier noe på hver vei", () => {
  const dir = mkdtempSync(join(tmpdir(), "lenke-"));
  const link = join(dir, "sjekk.mjs");
  symlinkSync(BUILT, link);
  const root = repo(EMPTY());
  const runIt = (...args) => {
    try {
      return { code: 0, out: execFileSync("node", [link, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) };
    } catch (e) {
      return { code: e.status, out: `${e.stdout}${e.stderr}` };
    }
  };
  assert.equal(runIt("--versjon").out.trim(), version());
  assert.deepEqual(runIt("--root", root, "--base", "HEAD"), { code: 0, out: `Ingen funn (sjekken ${version()}).\n` });
  write(root, "profil.yaml", "");
  const red = runIt("--root", root, "--base", "HEAD");
  assert.equal(red.code, 1);
  assert.match(red.out, /profil.yaml/);
  for (const args of [["hos-kunden", "--root", root], ["--ukjent"], ["slett"]]) {
    const r = runIt(...args);
    assert.ok(r.out.trim().length > 0, `${args.join(" ")} gir exit ${r.code} uten utskrift`);
  }
  rmSync(dir, { recursive: true });
  rmSync(root, { recursive: true });
});

test("landskapet: målene og områdene i felles/landskapet/, med kilde på hver påstand og blir på hver kandidat", () => {
  const L = "felles/landskapet";
  const ok = {
    ...GOOD(),
    "felles/kilder/kilder.md": "| Id | Hva | Eier | Leses med |\n|---|---|---|---|\n| K1 | Organisasjonskartet | Kunden | fil |\n| E1 | Intervjuet ved start | Kunden | fil |\n",
    [`${L}/README.md`]: "# Landskapet\n",
    [`${L}/malene.md`]: "# Målene\n\n- Byggesakene tar for lang tid. [E1]\n\n## Rekkefølgen\n\n1. `pipefornyelse`: størst volum og enklest regel.\n",
    [`${L}/byggesak.md`]: "# Byggesak\n\n## Overlappet\n\n- Pipefornyelse og tilbygg deler kontrollen. [K1]\n\n## Sakstypene\n\n| Familie | Kandidatene |\n|---|---|\n| Uten ansvarsrett | pipefornyelse |\n\n## pipefornyelse Pipefornyelse\n\n```yaml\nblir: sakstypen pipefornyelse, i familien byggesak uten ansvarsrett\nlosning: parkering\n```\n\n- Hjemmelen er pbl. § 20-5. [K1]\n- Fristene står i `malene.md`.\n\n### Hullene\n\n- Hvor mange søknader kommer i året?\n",
  };
  const root = repo(ok);
  assert.deepEqual(check(root), []);
  rmSync(root, { recursive: true });

  const bad = repo({
    ...ok,
    [`${L}/malene.md`]: "# Målene\n\n- Byggesakene tar for lang tid.\n- Saksbehandlerne er for få. [K9]\n\n## Rekkefølgen\n\n1. `borte`: fordi.\n",
    [`${L}/byggesak.md`]: "## pipefornyelse Pipefornyelse\n\n```yaml\nlosning: finnes-ikke\n```\n",
    [`${L}/annet.md`]: "## pipefornyelse To ganger\n\n```yaml\nblir: x\n```\n\n## Sakstypene\n\n## Notater\n",
    [`${L}/Notater.md`]: "",
    [`${L}/vedlegg/x.md`]: "",
    "losninger/parkering/landskapet/x.md": "",
  });
  const f = check(bad);
  assert.deepEqual(msgs(f, "landskapet"), [
    `${L}/Notater.md: ${L}/ har README.md, malene.md og én fil per område (<omrade>.md, små bokstaver og bindestrek), uten mapper. Det som ikke har en form, finnes ikke. Flytt innholdet inn i en av dem, og ta bort Notater.md`,
    `${L}/annet.md: «## Notater» er verken en kandidat eller en seksjon i formen. En kandidat er «## <id> <tittel>» med en yaml-blokk rett under; før kandidatene kan «## Overlappet» og «## Sakstypene» stå. Gjør den til en kandidat, eller flytt innholdet dit det hører hjemme`,
    `${L}/annet.md: «## Sakstypene» står etter kandidatene. Innledningen (Overlappet, Sakstypene) står før den første kandidaten. Flytt den opp`,
    `${L}/byggesak.md: Kandidaten pipefornyelse står også i ${L}/annet.md. En kandidat står ett sted; gi den ene en ny id`,
    `${L}/byggesak.md: pipefornyelse: blir mangler: hvilken sakstype eller familie kandidaten blir. Legg det inn i yaml-blokken (blir: <sakstypen eller familien>)`,
    `${L}/byggesak.md: pipefornyelse: løsningen finnes-ikke finnes ikke (losninger/finnes-ikke/losning.yaml). Rett navnet, eller ta bort losning til løsningen er laget`,
    `${L}/malene.md: K9 står ikke i registeret (felles/kilder/kilder.md). Rett id-en, eller legg kilden inn i registeret`,
    `${L}/malene.md: Påstanden viser ikke til en kilde: «Byggesakene tar for lang tid.». Vis til kilden i felles/kilder/kilder.md ([K1], [E1]), eller flytt den til «Hullene»`,
    `${L}/malene.md: Rekkefølgen viser til borte, som ikke er en kandidat i en områdefil. Rett id-en, eller skriv kandidaten`,
    `${L}/vedlegg: ${L}/ har README.md, malene.md og én fil per område (<omrade>.md, små bokstaver og bindestrek), uten mapper. Det som ikke har en form, finnes ikke. Flytt innholdet inn i en av dem, og ta bort vedlegg`,
  ]);
  assert.deepEqual(msgs(f, "repo"), ["losninger/parkering/landskapet: Landskapet står bare i felles/landskapet/: det gjelder hele repoet, og en løsning bygger på vurderingen der. Flytt filene dit, og ta bort mappa"]);
  rmSync(bad, { recursive: true });
});

test("personaene: identitetene er testidentiteter eller personens egen innlogging", () => {
  // 01818012345 har måneden + 80 (Tenor); 01017012345 ser ut som et ekte fødselsnummer, og 01418012345 er et H-nummer
  // (måneden + 40), som er en ekte person. 310000000 er oppdiktet.
  const root = repo({
    ...GOOD(),
    "test/personaer/oppsett.yaml": [
      "navn: Den som setter opp",
      "rolle: administrator",
      "identiteter:",
      "  neo: { epost: a@test.example }",
      "  samarbeidsportalen: { miljo: test, innlogging: egen, handler-for: \"<organisasjonsnummeret>\", rettighet: Selvbetjening av klienter }",
      "  fiks-forvaltning: { miljo: test, innlogging: testid, fnr: \"01818012345\", handler-for: \"310000000\" }",
      "  ansattporten: { miljo: test, fnr: \"<syntetisk fra Tenor>\" }",
      "",
    ].join("\n"),
    "test/personaer/feil.yaml": [
      "navn: Feil",
      "rolle: saksbehandler",
      "identiteter:",
      "  altinn: { innlogging: egen, fnr: \"01818012345\" }",
      "  idporten: { innlogging: bankid, fnr: \"01017012345\" }",
      "  ansattporten: { innlogging: testid, fnr: \"01418012345\" }",
      "  fiks-forvaltning: { handler-for: \"123456789\" }",
      "  samarbeidsportal: { miljo: test }",
      "",
    ].join("\n"),
  });
  const f = check(root).filter((x) => x.check === "persona");
  assert.ok(!f.some((x) => x.file === "test/personaer/oppsett.yaml"), JSON.stringify(f));
  assert.deepEqual(f.filter((x) => x.level === "fail").map((x) => x.message.split(":")[0].split(". Måneden")[0]).sort(), [
    "identiteter.altinn",
    "identiteter.ansattporten.fnr er ikke et syntetisk fødselsnummer (måneden + 80, fra Tenor)",
    "identiteter.fiks-forvaltning.handler-for er organisasjonsnummeret identiteten handler for",
    "identiteter.idporten.fnr er ikke et syntetisk fødselsnummer (måneden + 80, fra Tenor)",
    "identiteter.idporten.innlogging må være egen eller testid",
  ]);
  assert.deepEqual(f.filter((x) => x.level === "warn").map((x) => x.message.split(":")[0]), ["identiteter.samarbeidsportal"]);
  rmSync(root, { recursive: true });
});

test("lista over det kunden må gjøre sier miljøet: et steg står én gang, med statusen per miljø, og et steg som ikke gjelder i miljøet, er ikke med", () => {
  const steg = (id, tittel, rest) => `## ${id} ${tittel}\n\n\`\`\`yaml\nhvem: IT\ngjor: menneske\n${rest}\`\`\`\n`;
  const root = repo({
    ".claude/neo.config.json": CONFIG,
    ".claude/settings.json": JSON.stringify({ extraKnownMarketplaces: { "neo-forvaltning": { source: { source: "github", repo: "eier/plugins" } } } }),
    "integrasjoner/maskinporten/hos-kunden.md": [
      steg("portalen", "Bli med i Samarbeidsportalen", "miljo:\n  sandkasse: { status: gjelder-ikke, hvorfor: Piloten bruker en testorganisasjon }\n"),
      steg("rettighet", "Gi rettigheten", "etter: [portalen]\nmiljo:\n  sandkasse: { status: ferdig, bevis: { dato: 2027-01-12, hvordan: ui, hva: Valget for ny integrasjon vises } }\n"),
      steg("signer", "Signer vilkårene", "etter: [rettighet]\n"),
    ].join("\n"),
  });
  const md = render(root);
  const [, sandkasse, produksjon] = md.split(/^## /m);
  assert.match(sandkasse, /^Sandkasse\n/);
  assert.doesNotMatch(sandkasse, /Bli med i Samarbeidsportalen/, "steget gjelder ikke i sandkassen");
  assert.match(sandkasse, /### Nå\n\n.*\n.*\n\| maskinporten \| \[Signer vilkårene\]/, "det som ikke gjelder, og det som er ferdig, holder ikke neste steg tilbake");
  assert.match(sandkasse, /1 av 2 oppgaver er ferdige i sandkasse/);
  assert.match(produksjon, /^Produksjon\n/);
  assert.match(produksjon, /### Nå\n\n.*\n.*\n\| maskinporten \| \[Bli med i Samarbeidsportalen\].*\| ikke-startet \|/, "et miljø som ikke står på steget, er ikke startet");
  assert.match(produksjon, /### Senere\n\n.*\n.*\n\| maskinporten \| \[Gi rettigheten\].*\n\| maskinporten \| \[Signer vilkårene\]/);
  assert.match(produksjon, /0 av 3 oppgaver er ferdige i produksjon/);
  assert.doesNotMatch(md, /sier ikke hvilket miljø/);
  assert.throws(() => render(root, { miljo: "test" }), /«test» er ikke et miljø i Neo/);
  rmSync(root, { recursive: true });
});

test("oppgavene hos kunden per miljø: statusen og beviset står under miljo, og den gamle formen er gul, ikke rød", () => {
  const steg = (id, rest) => `## ${id} Steget\n\n\`\`\`yaml\nhvem: IT\ngjor: agent\n${rest}\`\`\`\n`;
  const root = repo({
    ...GOOD(),
    "integrasjoner/fiks/hos-kunden.md": [
      steg("ok", "miljo:\n  sandkasse: { status: ferdig, bevis: { dato: 2027-01-12, hvordan: ui, hva: Lest av siden, org: o/k, verdier: [fiks.integrasjon@3f2a9c41d07b] } }\n  produksjon: { status: ikke-startet }\n"),
      steg("ikke-startet", ""),
      steg("uten-bevis", "miljo:\n  sandkasse: { status: ferdig }\n"),
      steg("to-steder", "status: ferdig\nmiljo:\n  sandkasse: { status: ferdig, bevis: { dato: 2027-01-12, hvordan: ui, hva: Lest, org: o/k } }\n"),
      steg("feil", "miljo:\n  test: { status: ferdig, bevis: { dato: 2027-01-12, hvordan: ui, hva: Lest, org: o/k } }\n  sandkasse: { status: gjelder-ikke }\n  produksjon: { status: snart, bevis: { dato: 2027-01-12, hvordan: ui, hva: Lest, org: o/k, verdier: fiks.integrasjon } }\n"),
      steg("liste", "miljo: [sandkasse]\n"),
    ].join("\n"),
    "integrasjoner/krr/hos-kunden.md": steg("gammel", "status: ikke-startet\n") + "\n" + steg("gammel-to", "status: i-gang\n"),
  });
  const f = check(root).filter((x) => x.check === "integrasjon");
  assert.deepEqual(f.filter((x) => x.level === "warn").map((x) => `${x.file.split("/")[1]}: ${x.message.split(".")[0]}`), ["fiks: uten-bevis, miljo", "krr: Stegene sier ikke hvilket miljø i Neo statusen og beviset gjelder"], "den gamle formen gir én gul rad per fil");
  assert.deepEqual(f.filter((x) => x.level === "fail").map((x) => x.message.split(". ")[0].split(": {")[0]), [
    "to-steder: status står både på steget og under miljo",
    "feil: test er ikke et miljø i Neo (sandkasse, produksjon)",
    "feil, miljo.sandkasse: gjelder-ikke trenger hvorfor: grunnen til at steget ikke trengs i sandkasse",
    "feil, miljo.produksjon: status må være ikke-startet, i-gang, ferdig, gjelder-ikke",
    "feil, miljo.produksjon: bevis.verdier er en liste over stiene i config-fila som ble lest tilbake fra systemet i dette steget, med fingeravtrykket av verdien, for eksempel [fiks.integrasjon@3f2a9c41d07b]",
    "liste: miljo er et kart per miljø i Neo",
  ]);
  rmSync(root, { recursive: true });
});

test("config-fila: det et system har per miljø, står under <system>.byEnv.<miljø>, med et miljø Neo har", () => {
  const med = (del) => repo({ ...GOOD(), ".claude/neo.config.json": JSON.stringify({ ...JSON.parse(CONFIG), ...del }) });
  const ok = med({ fiks: { byEnv: { sandkasse: { miljo: "test", integrasjon: "i" }, produksjon: { miljo: "produksjon" } } }, maskinporten: { klienter: { fiks: { clientId: "c" } } } });
  assert.deepEqual(check(ok).filter((x) => x.check === "config"), []);
  const feil = med({ fiks: { byEnv: { test: { miljo: "test" } } }, krr: { byEnv: ["sandkasse"] } });
  assert.deepEqual(msgs(check(feil), "config", "fail").map((m) => m.split(". ")[0]), [
    ".claude/neo.config.json: fiks.byEnv.test er ikke et miljø i neo.environments",
    ".claude/neo.config.json: krr.byEnv er et kart per miljø i Neo, med det krr har i miljøet: { \"sandkasse\": { … } }",
  ]);
  for (const r of [ok, feil]) rmSync(r, { recursive: true });
});

test("oppgavene hos kunden: hvem som gjør steget, og en ferdig oppgave har beviset", () => {
  const root = repo({
    ...GOOD(),
    "integrasjoner/fiks/hos-kunden.md": [
      "## tilgang Sjekk tilgangen\n\n```yaml\nstatus: ferdig\nhvem: Agenten\ngjor: agent\nbevis: { dato: 2027-01-12, hvordan: api, hva: \"token med ks:fiks\" }\n```\n",
      "## konto Lag kontoen\n\n```yaml\nstatus: ferdig\nhvem: Administratoren i Fiks forvaltning\ngjor: menneske\n```\n",
      "## rolle Rollen\n\n```yaml\nstatus: i-gang\nhvem: Administratoren\nbevis: { dato: i dag, hvordan: sett, hva: \"\", org: o }\n```\n",
      "## sertifikat Sertifikatet\n\n```yaml\nstatus: ikke-startet\nhvem: IT\ngjor: robot\n```\n",
    ].join("\n"),
  });
  const f = check(root).filter((x) => x.check === "integrasjon");
  assert.deepEqual(f.filter((x) => x.level === "warn").map((x) => x.message.split(".")[0]), ["tilgang: beviset mangler org, organisasjonen i Neo det ble ført i, og gjelder ikke uten", "konto: ferdig uten bevis", "rolle: gjor mangler", "Stegene sier ikke hvilket miljø i Neo statusen og beviset gjelder"]);
  assert.deepEqual(f.filter((x) => x.level === "fail").map((x) => x.message.split(",")[0].split(":").slice(0, 2).join(":")).sort(), [
    "rolle: bevis.dato er datoen steget ble verifisert",
    "rolle: bevis.hva mangler",
    "rolle: bevis.hvordan må være api",
    "sertifikat: gjor må være agent eller menneske. Sett den som gjelder",
  ]);
  rmSync(root, { recursive: true });
});

test("kravene: et steg har statusen og beviset per miljø, beviset sier hva det dekker, og et steg kan følge en rad", () => {
  const steg = (miljo) => krav("frist", `blir:\n  - fil: oppsett/case-types/parkering.yaml\n  - steg: Veiviseren publiseres i sandkassen\n    hvorfor: Gjennomføringen skriver utkastet\n${miljo}`);
  const dekker = '["kartkilder:oppsett/workflows/inntak.yaml@0123456789ab"]';
  const god = repo({ ...GOOD(), "losninger/parkering/krav/forlop.md": steg(`    folger: ["flyt:Parkering – inntak", "strom:Innsendt", "veiviser:parkering"]\n    miljo:\n      sandkasse:\n        status: ferdig\n        bevis: { dato: 2025-01-15, hvordan: ui, hva: "Veiviseren står som publisert", org: org-1/kloning-1, dekker: ${dekker} }\n      produksjon: { status: gjelder-ikke, hvorfor: Promoteres fra sandkassen }\n`) });
  assert.deepEqual(check(god), []);
  assert.deepEqual(kravSteg(god).map((s) => [s.krav, s.sted, s.felles, s.steg, s.fields.folger.length, iMiljo(s.fields, "sandkasse").status, iMiljo(s.fields, "sandkasse").bevis.dekker.length]), [["frist", "parkering", false, "Veiviseren publiseres i sandkassen", 3, "ferdig", 1]]);
  // Med organisasjonen det måles mot, gjelder beviset bare i den.
  const [{ fields }] = kravSteg(god);
  assert.ok(iMiljo(fields, "sandkasse", "org-1/kloning-1").bevis);
  assert.deepEqual([iMiljo(fields, "sandkasse", "org-1/kloning-2").bevis, iMiljo(fields, "sandkasse", "org-1/kloning-2").status], [undefined, "ferdig"]);
  assert.match(iMiljo(fields, "sandkasse", null).utgatt, /ikke lest/);
  assert.match(iMiljo({ miljo: { sandkasse: { status: "ferdig", bevis: "sett i UI" } } }, "sandkasse", "org-1").utgatt, /ikke hvilken organisasjon/);
  rmSync(god, { recursive: true });

  const feil = repo({ ...GOOD(), "losninger/parkering/krav/forlop.md": steg('    status: ferdig\n    folger: ["veiviser:parkering@0123456789ab"]\n    miljo:\n      test: { status: ferdig }\n      sandkasse:\n        status: ferdig\n        bevis: { dato: 2025-01-15, hvordan: ui, hva: x, org: "a/b/c", dekker: ["kartkilder:a.yaml", "veiviser:parkering", "flyt:Inntak"] }\n') });
  const f = check(feil);
  assert.deepEqual(msgs(f, "krav", "fail"), [
    "losninger/parkering/krav/forlop.md: frist: blir.steg har bare steg, hvorfor, miljo og folger. Ta bort de andre feltene",
    "losninger/parkering/krav/forlop.md: frist: blir.steg «Veiviseren publiseres i sandkassen», miljo.sandkasse: bevis.dekker er en liste over nøklene beviset dekker: det som ikke kan måles, skrevet nøyaktig slik etablert.mjs i pluginen forvaltning viser dem (kartkilder:<fil>@<fingeravtrykket>). Fingeravtrykket er tolv tegn, og gjør at beviset ikke gjelder etter at fila er endret. Det skriptet måler selv (integrasjon, strom, flyt, kartkilde, evne, veiviser), trenger ikke et bevis: ta det bort. Rett \"kartkilder:a.yaml\", \"veiviser:parkering\", \"flyt:Inntak\"",
    "losninger/parkering/krav/forlop.md: frist: blir.steg «Veiviseren publiseres i sandkassen», miljo.sandkasse: bevis.org er organisasjonen i Neo beviset ble ført i, slik etablert.mjs i pluginen forvaltning skriver den: id-en, og for en sandkasse kloningen den er laget av (<id>/<kloning>)",
    "losninger/parkering/krav/forlop.md: frist: blir.steg «Veiviseren publiseres i sandkassen»: test er ikke et miljø i Neo (sandkasse, produksjon). Rett navnet under miljo",
    "losninger/parkering/krav/forlop.md: frist: blir.steg.folger er en liste over radene i etablert.mjs steget følger, med nøkkelen raden har (integrasjon:<navn>, strom:<navn>, flyt:<navn>, kartkilde:<navn>, evne:<navn>, veiviser:<navn>, kartkilder:<navn>), uten fingeravtrykk. Steget har da statusen til radene, og trenger ikke eget bevis",
  ]);
  assert.deepEqual(msgs(f, "krav", "warn"), ["losninger/parkering/krav/forlop.md: frist: blir.steg «Veiviseren publiseres i sandkassen», miljo.test: ferdig uten bevis. Verifiser steget i Neo: les at det er gjort, og før bevis: { dato, hvordan, hva, org }"]);
  rmSync(feil, { recursive: true });
});
