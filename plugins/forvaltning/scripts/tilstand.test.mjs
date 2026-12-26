import { test } from "node:test";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { FORTSETT, GJENOPPBYGGING, main as tilstandMain, NY, render as visTilstand, tilstanden, Usage } from "./tilstand.mjs";
import { hvem, main as hvemMain, render as visHvem, under } from "./hvem.mjs";

// Manifestene leses fra pluginene i dette repoet, ikke fra markedsplassen på maskinen.
process.env.NEO_FORVALTNING_MANIFESTER = fileURLToPath(new URL("../..", import.meta.url));

const repo = (files) => {
  const root = mkdtempSync(join(tmpdir(), "tilstand-"));
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), typeof t === "string" ? t : JSON.stringify(t));
  }
  execFileSync("git", ["init", "-q", root]);
  return root;
};
const CONFIG = { version: 1, hvelv: "kv-kunde", neo: { environments: ["sandkasse", "produksjon"], defaultEnv: "sandkasse", byEnv: { sandkasse: { url: "https://neo.example", apiClient: { clientId: "k" } } } } };
const FLYT = 'apiVersion: neo-config/v1\nkind: workflow\nspec:\n  nodes:\n    - integrationId: "ref:integration:KS_FIKS/Fiks"\n';
const REF = { kind: "integration", ref: "ref:integration:KS_FIKS/Fiks", app: "KS_FIKS", name: "Fiks", system: "fiks", files: ["oppsett/workflows/inntak.yaml"] };

test("tilstanden: ny når repoet er tomt, gjenoppbygging når sandkassen mangler filer oppsettet har, ellers fortsett", () => {
  const filer = ["case-types/parkering.yaml", "workflows/inntak.yaml", "workflows/vedtak.yaml"];
  assert.equal(tilstanden({ repo: [], neo: [], losninger: [] }).tilstand, NY);
  assert.equal(tilstanden({ repo: [], neo: ["case-types/annet.yaml"], losninger: [] }).tilstand, NY, "det sandkassen har fra før, forklares i snapshotet; repoet er fortsatt nytt");
  assert.equal(tilstanden({ repo: [], neo: [], losninger: ["parkering"] }).tilstand, FORTSETT, "en løsning som ikke er bygget ennå, har ingenting å bygge opp igjen");
  const tom = tilstanden({ repo: filer, neo: [], losninger: ["parkering"], refs: [REF], environment: { integrations: [], mailboxes: [] } });
  assert.deepEqual([tom.tilstand, tom.mangler.length, tom.integrasjoner[0].iSandkassen], [GJENOPPBYGGING, 3, false]);
  const bak = tilstanden({ repo: filer, neo: ["case-types/parkering.yaml", "workflows/inntak.yaml", "inbox-tags/haster.yaml"], losninger: ["parkering"] });
  assert.deepEqual([bak.tilstand, bak.mangler, bak.bareINeo], [GJENOPPBYGGING, ["workflows/vedtak.yaml"], ["inbox-tags/haster.yaml"]], "én fil som mangler, er nok");
  const lik = tilstanden({ repo: filer, neo: [...filer, "inbox-tags/haster.yaml"], losninger: ["parkering"], refs: [REF], environment: { integrations: [{ ref: REF.ref }], mailboxes: [] } });
  assert.deepEqual([lik.tilstand, lik.mangler, lik.integrasjoner[0].iSandkassen], [FORTSETT, [], true]);
  assert.equal(tilstanden({ repo: filer, neo: filer, refs: [REF] }).integrasjoner[0].iSandkassen, null, "uten svar fra sandkassen er det ukjent");
});

test("utskriften sier tilstanden rett ut, og rekkefølgen ved gjenoppbygging: integrasjonene filene peker på, planen, og Neo-UI", () => {
  const filer = ["case-types/parkering.yaml", "workflows/inntak.yaml", "workflows/vedtak.yaml"];
  const ut = visTilstand(tilstanden({ repo: filer, neo: [], losninger: ["parkering"], refs: [REF], environment: { integrations: [], mailboxes: [] } }));
  assert.match(ut, /^# Tilstanden\n\nRepoet: 3 filer i oppsett\/, og løsningen parkering\.\nSandkassen \(sandkasse\): tom\.\n\nTilstand: gjenoppbygging\. Sandkassen mangler 3 av 3 filer som står i oppsett\/ \(workflows 2, case-types 1\)\. Den er tom/);
  assert.match(ut, /1\. Integrasjonene filene peker på\..*\n   - KS_FIKS «Fiks»: mangler i sandkassen\. oppsett\/workflows\/inntak\.yaml peker på den\n   Hva hver trenger, og neste steg: integrasjoner\.mjs/);
  assert.match(ut, /\n2\. Plan og gjennomføring av oppsett\/.*\n3\. Det som gjøres i Neo-UI/);
  assert.match(visTilstand(tilstanden({ repo: filer, neo: [], losninger: ["parkering"] })), /1\. Integrasjonene: ingen fil i oppsett\/ peker på en integrasjon eller en postboks/);
  assert.match(visTilstand(tilstanden({ repo: [], neo: [], losninger: [] })), /Repoet: 0 filer i oppsett\/, og ingen løsning\.\n.*\n\nTilstand: ny\..*\n\nNeste: ta snapshotet \(sandkassen er tom\), og legg fram veivalget\./);
  assert.match(visTilstand(tilstanden({ repo: [], neo: ["case-types/a.yaml"], losninger: [] })), /forklar det sandkassen har \(1 filer\), og legg fram veivalget/);
  const fortsett = visTilstand(tilstanden({ repo: filer, neo: [...filer, "inbox-tags/haster.yaml"], losninger: ["parkering"] }));
  assert.match(fortsett, /Tilstand: fortsett\. Sandkassen har alle 3 filene i oppsett\/\./);
  assert.match(fortsett, /Sandkassen har 1 filer som ikke står i oppsett\/ \(inbox-tags 1\)/);
  assert.match(visTilstand(tilstanden({ repo: [], neo: [], losninger: ["parkering"] })), /Tilstand: fortsett\. Løsningen parkering har ingen filer i oppsett\/ ennå\./);
});

test("CLI: leser oppsettet i repoet og filene Neo skriver for sandkassen, og sier fra når Neo ikke kan skrive dem", async () => {
  const root = repo({ ".claude/neo.config.json": CONFIG, "oppsett/workflows/inntak.yaml": FLYT, "oppsett/README.md": "# Oppsettet\n", "losninger/parkering/losning.yaml": "status: i-test\n" });
  const cwd = process.cwd();
  process.chdir(root);
  try {
    const kall = [];
    const api = (eksport) => ({ get: async (path) => (kall.push(path), path === "/api/config/export" ? eksport : { integrations: [], mailboxes: [] }) });
    const linjer = [];
    assert.equal(await tilstandMain([], { log: (l) => linjer.push(l), probe: { api: api({ ok: true, files: [] }) } }), 0);
    assert.deepEqual(kall, ["/api/config/export", "/api/config/environment"]);
    assert.match(linjer.join("\n"), /Tilstand: gjenoppbygging\. Sandkassen mangler 1 av 1 filer/);
    assert.match(linjer.join("\n"), /KS_FIKS «Fiks»: mangler i sandkassen\. oppsett\/workflows\/inntak\.yaml peker på den/);
    const json = [];
    await tilstandMain(["--json"], { log: (l) => json.push(l), probe: { api: api({ ok: true, files: [{ path: "workflows/inntak.yaml", text: FLYT }] }) } });
    assert.deepEqual([JSON.parse(json[0]).tilstand, JSON.parse(json[0]).miljo], [FORTSETT, "sandkasse"]);
    await assert.rejects(tilstandMain([], { log: () => {}, probe: { api: api({ ok: false, problems: [] }) } }), /Neo kan ikke skrive oppsettet i sandkasse som filer/);
    await assert.rejects(tilstandMain(["--ukjent"], {}), Usage);
  } finally {
    process.chdir(cwd);
    rmSync(root, { recursive: true });
  }
});

const ROLLER = "# Roller og tilgang\n\n## De som forvalter oppsettet\n\n- `kari-forvalter` er forvalteren. Hun kan GitHub og terminalen, ikke Neo. [E1]\n\n## Rollene i Neo\n\n- `ola-saksbehandler` er saksbehandler. [E1]\n";
const KUNDE = { forvalter: { navn: "Kari Forvalter", github: "kari-forvalter" }, godkjenner: { navn: "Gro", github: "gro-godkjenner" } };

test("hvem personen er: forvalteren i kunde.yaml og dem under «De som forvalter oppsettet»; start spør bare når ingen av dem stemmer", () => {
  assert.equal(under(ROLLER).trim(), "- `kari-forvalter` er forvalteren. Hun kan GitHub og terminalen, ikke Neo. [E1]");
  assert.equal(under("# Roller\n"), null);
  const kjent = hvem({ login: "Kari-Forvalter", kunde: KUNDE, roller: ROLLER });
  assert.deepEqual([kjent.rolle, kjent.overskriften, kjent.spor], ["forvalteren", "staar", false]);
  assert.match(visHvem(kjent, { vert: "ghe.eksempel.test" }), /^Innlogget i gh på ghe\.eksempel\.test: Kari-Forvalter\n.*\n.*\n\n→ Spør ikke om hvem personen er: repoet vet det\.$/);
  const utenOverskrift = hvem({ login: "kari-forvalter", kunde: KUNDE, roller: "# Roller\n" });
  assert.deepEqual([utenOverskrift.spor, utenOverskrift.overskriften], [false, "mangler"]);
  assert.match(visHvem(utenOverskrift, { vert: "github.com" }), /→ Spør ikke om hvem personen er: kunde\.yaml sier at kari-forvalter er forvalteren\. Lag overskriften «De som forvalter oppsettet» i felles\/forstaelse\/roller-og-tilgang\.md, og skriv kari-forvalter inn, med rollen fra kunde\.yaml\./);
  assert.equal(hvem({ login: "gro-godkjenner", kunde: KUNDE, roller: null }).rolle, "godkjenneren");
  const annen = hvem({ login: "ola-saksbehandler", kunde: KUNDE, roller: ROLLER });
  assert.deepEqual([annen.spor, annen.overskriften], [true, "staar-ikke"], "å stå et annet sted i fila er ikke å forvalte oppsettet");
  assert.match(visHvem(annen, { vert: "github.com" }), /→ Spør én gang om rollen, og hva personen kan fra før: ola-saksbehandler er ikke forvalteren \(kari-forvalter\) eller godkjenneren i kunde\.yaml/);
  assert.match(hvem({ login: "kari", kunde: {}, roller: ROLLER }).hvorfor, /forvalter\.github står ikke i kunde\.yaml/, "kari er ikke kari-forvalter");
});

test("CLI: gh kalles alltid med verten til repoets origin", () => {
  const root = repo({ "kunde.yaml": "type: kunde\nkunde: { navn: Oppdiktet kommune, organisasjonsnummer: \"\" }\ngodkjenner: { navn: \"\", github: \"\" }\nforvalter: { navn: Kari Forvalter, github: kari-forvalter }\nverktoy: { mal: \"0.13.0\", forvaltning: \"0.14.0\" }\n" });
  const kall = [];
  const cmd = (name, args) => {
    kall.push([name, ...args].join(" "));
    if (name === "git") return "git@ghe.eksempel.test:kunde/oppsett.git";
    return "kari-forvalter";
  };
  const linjer = [];
  assert.equal(hvemMain([], { log: (l) => linjer.push(l), cmd, cwd: root }), 0);
  assert.equal(kall.at(-1), "gh api user --hostname ghe.eksempel.test --jq .login");
  assert.match(linjer.join("\n"), /Innlogget i gh på ghe\.eksempel\.test: kari-forvalter\nForvalteren i kunde\.yaml: Kari Forvalter \(kari-forvalter\)\. kari-forvalter er forvalteren\n«De som forvalter oppsettet» i felles\/forstaelse\/roller-og-tilgang\.md: fila mangler/);
  assert.throws(() => hvemMain([], { log: () => {}, cwd: root, cmd: (name) => { if (name === "git") throw new Error("No such remote 'origin'"); } }), /Fant ikke origin for repoet/);
  assert.throws(() => hvemMain([], { log: () => {}, cwd: root, cmd: (name) => { if (name === "git") return "https://github.com/kunde/oppsett.git"; throw Object.assign(new Error("x"), { stderr: "HTTP 401: Bad credentials" }); } }), /gh svarte ikke for github\.com: HTTP 401: Bad credentials\. Logg inn med gh auth login --hostname github\.com/);
  rmSync(root, { recursive: true });
});
