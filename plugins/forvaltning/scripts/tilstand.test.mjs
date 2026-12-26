import { test } from "node:test";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { FORTSETT, GJENOPPBYGGING, IKKE_LEST, main as tilstandMain, NY, render as visTilstand, tilstanden, Usage } from "./tilstand.mjs";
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

const STANDARD = ["inbox-tags/haster.yaml", "task-status-groups/apen.yaml"];

test("tilstanden: ny når repoet er tomt, gjenoppbygging når sandkassen ikke har én av filene i oppsettet, ellers fortsett", () => {
  const filer = ["case-types/parkering.yaml", "workflows/inntak.yaml", "workflows/vedtak.yaml"];
  assert.equal(tilstanden({ repo: [], neo: STANDARD, losninger: [] }).tilstand, NY);
  assert.equal(tilstanden({ repo: [], neo: STANDARD, losninger: ["parkering"] }).tilstand, FORTSETT, "en løsning som ikke er bygget ennå, har ingenting å bygge opp igjen");
  const ingen = tilstanden({ repo: filer, neo: STANDARD, losninger: ["parkering"], refs: [REF], environment: { integrations: [], mailboxes: [] } });
  assert.deepEqual([ingen.tilstand, ingen.bak, ingen.mangler.length, ingen.integrasjoner[0].iSandkassen], [GJENOPPBYGGING, false, 3, false], "standardoppsettet gjør ikke sandkassen bygget");
  const bak = tilstanden({ repo: filer, neo: ["case-types/parkering.yaml", "workflows/inntak.yaml", ...STANDARD], losninger: ["parkering"] });
  assert.deepEqual([bak.tilstand, bak.bak, bak.mangler, bak.bareINeo], [FORTSETT, true, ["workflows/vedtak.yaml"], STANDARD], "noen filer mangler: løkka etter bygg, ikke en gjenoppbygging");
  assert.deepEqual([tilstanden({ repo: filer, neo: ["case-types/parkering.yaml"] }).tilstand, tilstanden({ repo: filer, neo: ["case-types/parkering.yaml"] }).bak], [FORTSETT, true], "én felles fil er nok til at oppsettet har vært gjennomført");
  const lik = tilstanden({ repo: filer, neo: [...filer, ...STANDARD], losninger: ["parkering"], refs: [REF], environment: { integrations: [{ ref: REF.ref }], mailboxes: [] } });
  assert.deepEqual([lik.tilstand, lik.bak, lik.mangler, lik.integrasjoner[0].iSandkassen], [FORTSETT, false, [], true]);
  assert.equal(tilstanden({ repo: filer, neo: filer, refs: [REF] }).integrasjoner[0].iSandkassen, null, "uten svar fra sandkassen er det ukjent");
  const feil = tilstanden({ repo: filer, neo: filer, refs: [REF], environment: { feil: "403 Forbidden" } });
  assert.deepEqual([feil.tilstand, feil.integrasjoner[0].iSandkassen, feil.integrasjonerFeil], [FORTSETT, null, "403 Forbidden"]);
  assert.deepEqual([tilstanden({ repo: filer, feil: "fetch failed" }).tilstand, tilstanden({ repo: filer, feil: "fetch failed" }).feil], [IKKE_LEST, "fetch failed"]);
});

test("utskriften sier tilstanden rett ut, og rekkefølgen ved gjenoppbygging: integrasjonene filene peker på, planen, og Neo-UI", () => {
  const filer = ["case-types/parkering.yaml", "workflows/inntak.yaml", "workflows/vedtak.yaml"];
  const ut = visTilstand(tilstanden({ repo: filer, neo: STANDARD, losninger: ["parkering"], refs: [REF], environment: { integrations: [], mailboxes: [] } }));
  assert.match(ut, /^# Tilstanden\n\nRepoet: 3 filer i oppsett\/, og løsningen parkering\.\nSandkassen \(sandkasse\): 2 filer, ingen av dem i oppsett\/\.\n\nTilstand: gjenoppbygging\. Sandkassen har ingen av de 3 filene i oppsett\/ \(workflows 2, case-types 1\): den er satt opp på nytt, eller oppsettet er aldri gjennomført der\. De 2 filene den har, er ikke fra repoet: standardoppsettet/);
  assert.doesNotMatch(ut, /\btom\b/, "en sandkasse har standardoppsettet, så den er ikke tom");
  assert.match(ut, /1\. Integrasjonene filene peker på\..*\n   - KS_FIKS «Fiks»: mangler i sandkassen\. oppsett\/workflows\/inntak\.yaml peker på den\n   Hva hver trenger, og neste steg: oversikten over integrasjonene, integrasjoner\.mjs/);
  assert.match(ut, /\n2\. Plan og gjennomføring av oppsett\/.*\n3\. Det som gjøres i Neo-UI/);
  assert.match(visTilstand(tilstanden({ repo: filer, neo: [], losninger: ["parkering"] })), /1\. Integrasjonene: ingen fil i oppsett\/ peker på en integrasjon eller en postboks/);
  const ny = visTilstand(tilstanden({ repo: [], neo: STANDARD, losninger: [] }));
  assert.match(ny, /Repoet: 0 filer i oppsett\/, og ingen løsning\.\nSandkassen \(sandkasse\): 2 filer\.\n\nTilstand: ny\..*\n\nNeste: forklar det sandkassen har \(2 filer, i snapshotet\), og legg fram veivalget\./);
  assert.doesNotMatch(ny, /ta snapshotet/, "snapshotet er tatt før tilstanden leses");
  const bak = visTilstand(tilstanden({ repo: filer, neo: ["case-types/parkering.yaml", ...STANDARD], losninger: ["parkering"], refs: [REF], environment: { integrations: [], mailboxes: [] } }));
  assert.match(bak, /Sandkassen \(sandkasse\): 3 filer, 1 av dem i oppsett\/\.\n\nTilstand: fortsett\. Sandkassen er bak repoet: den har 1 av 3 filer i oppsett\/, og mangler 2 \(workflows 2\)\. Det er løkka etter bygg, ikke en gjenoppbygging\.\n\nNeste: fortsett der arbeidet står: overleveringen i løsningens push\/, og åpne PR-er\. Planen \(\/forvaltning:plan\) viser det som mangler/);
  assert.match(bak, /Før planen, integrasjonene filene peker på, som ikke finnes i sandkassen:\n   - KS_FIKS «Fiks»: mangler i sandkassen/);
  const fortsett = visTilstand(tilstanden({ repo: filer, neo: [...filer, "inbox-tags/haster.yaml"], losninger: ["parkering"] }));
  assert.match(fortsett, /Tilstand: fortsett\. Sandkassen har alle 3 filene i oppsett\/\./);
  assert.match(fortsett, /Sandkassen har 1 filer som ikke står i oppsett\/ \(inbox-tags 1\): standardoppsettet, eller noe som er laget i Neo/);
  assert.match(visTilstand(tilstanden({ repo: [], neo: [], losninger: ["parkering"] })), /Tilstand: fortsett\. Løsningen parkering har ingen filer i oppsett\/ ennå\./);
  assert.match(visTilstand(tilstanden({ repo: filer, neo: filer, refs: [REF], environment: { feil: "403 Forbidden" } })), /Tilstand: fortsett\. Sandkassen har alle 3 filene/);
  assert.match(visTilstand(tilstanden({ repo: filer, neo: [], refs: [REF], environment: { feil: "403 Forbidden" } })), /KS_FIKS «Fiks»: sandkassen er ikke lest \(403 Forbidden\)/);
  assert.match(visTilstand(tilstanden({ repo: filer, feil: "fetch failed" })), /Sandkassen \(sandkasse\): ikke lest\.\n\nTilstand: ikke-lest\. Neo svarte ikke med filene for sandkasse: fetch failed\.\n\nNeste: velg ingen vei ennå\./);
});

test("CLI: leser oppsettet i repoet og filene Neo skriver for sandkassen; et kall som feiler, gir en tilstand med grunnen", async () => {
  const root = repo({ ".claude/neo.config.json": CONFIG, "oppsett/workflows/inntak.yaml": FLYT, "oppsett/README.md": "# Oppsettet\n", "losninger/parkering/losning.yaml": "status: i-test\n" });
  const cwd = process.cwd();
  process.chdir(root);
  try {
    const kall = [];
    const api = (eksport, miljoet = { integrations: [], mailboxes: [] }) => ({
      get: async (path) => {
        kall.push(path);
        const svar = path === "/api/config/export" ? eksport : miljoet;
        if (svar instanceof Error) throw svar;
        return svar;
      },
    });
    const kjor = async (argv, a) => {
      const linjer = [];
      const kode = await tilstandMain(argv, { log: (l) => linjer.push(l), probe: { api: a } });
      return { kode, ut: linjer.join("\n") };
    };
    const tom = await kjor([], api({ ok: true, files: [{ path: "inbox-tags/haster.yaml", text: "" }] }));
    assert.equal(tom.kode, 0);
    assert.deepEqual(kall, ["/api/config/export", "/api/config/environment"]);
    assert.match(tom.ut, /Tilstand: gjenoppbygging\. Sandkassen har ingen av de 1 filene i oppsett\//);
    assert.match(tom.ut, /KS_FIKS «Fiks»: mangler i sandkassen\. oppsett\/workflows\/inntak\.yaml peker på den/);
    const json = await kjor(["--json"], api({ ok: true, files: [{ path: "workflows/inntak.yaml", text: FLYT }] }));
    assert.deepEqual([JSON.parse(json.ut).tilstand, JSON.parse(json.ut).miljo], [FORTSETT, "sandkasse"]);
    const utenMiljoet = await kjor([], api({ ok: true, files: [] }, new Error("GET /api/config/environment → 403 Forbidden")));
    assert.equal(utenMiljoet.kode, 0, "filene er lest, så tilstanden står");
    assert.match(utenMiljoet.ut, /Tilstand: gjenoppbygging/);
    assert.match(utenMiljoet.ut, /KS_FIKS «Fiks»: sandkassen er ikke lest \(GET \/api\/config\/environment → 403 Forbidden\)/);
    const nede = await kjor([], api(new Error("fetch failed")));
    assert.equal(nede.kode, 1);
    assert.match(nede.ut, /Tilstand: ikke-lest\. Neo svarte ikke med filene for sandkasse: fetch failed\./);
    const kanIkke = await kjor(["--json"], api({ ok: false, problems: [] }));
    assert.deepEqual([kanIkke.kode, JSON.parse(kanIkke.ut).tilstand], [1, IKKE_LEST]);
    assert.match(JSON.parse(kanIkke.ut).feil, /Neo kan ikke skrive oppsettet i sandkasse som filer/);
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
