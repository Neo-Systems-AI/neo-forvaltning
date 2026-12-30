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

test("utskriften sier tilstanden rett ut, og rekkefølgen ved gjenoppbygging: integrasjonene filene bruker, planen, og Neo-UI", () => {
  const filer = ["case-types/parkering.yaml", "workflows/inntak.yaml", "workflows/vedtak.yaml"];
  const ut = visTilstand(tilstanden({ repo: filer, neo: STANDARD, losninger: ["parkering"], refs: [REF], environment: { integrations: [], mailboxes: [] } }));
  assert.match(ut, /^# Tilstanden\n\nRepoet: 3 filer i oppsett\/, og løsningen parkering\.\nSandkassen \(sandkasse\): 2 filer, ingen av dem i oppsett\/\.\n\nTilstand: gjenoppbygging\. Sandkassen har ingen av de 3 filene i oppsett\/ \(workflows 2, case-types 1\): den er laget på nytt, eller oppsettet er aldri gjennomført der\. De 2 filene den har, er ikke fra repoet: standardoppsettet/);
  assert.doesNotMatch(ut, /\btom\b/, "en sandkasse har standardoppsettet, så den er ikke tom");
  assert.match(ut, /1\. Integrasjonene filene bruker\..*\n   - KS_FIKS «Fiks»: mangler i sandkassen\. oppsett\/workflows\/inntak\.yaml peker på den\n   Hva hver trenger, og neste steg: oversikten over integrasjonene, integrasjoner\.mjs/);
  assert.match(ut, /\n2\. Plan og gjennomføring av oppsett\/.*\n3\. Det som gjøres i Neo-UI/);
  assert.match(visTilstand(tilstanden({ repo: filer, neo: [], losninger: ["parkering"] })), /1\. Integrasjonene: ingen fil i oppsett\/ bruker en integrasjon eller en postboks/);
  const ny = visTilstand(tilstanden({ repo: [], neo: STANDARD, losninger: [] }));
  assert.match(ny, /Repoet: 0 filer i oppsett\/, og ingen løsning\.\nSandkassen \(sandkasse\): 2 filer\.\n\nTilstand: ny\..*\n\nEtableringen: oppsett\/ har ingen filer, så den merges når trappa er grønn og intervjuet er ført[^\n]*Det som kommer etterpå, starter på sin egen grein fra main\.\n\nNeste: forklar det sandkassen har \(2 filer, i snapshotet\), og legg fram veivalget\./);
  assert.doesNotMatch(ny, /ta snapshotet/, "snapshotet er tatt før tilstanden leses");
  const bak = visTilstand(tilstanden({ repo: filer, neo: ["case-types/parkering.yaml", ...STANDARD], losninger: ["parkering"], refs: [REF], environment: { integrations: [], mailboxes: [] } }));
  assert.match(bak, /Sandkassen \(sandkasse\): 3 filer, 1 av dem i oppsett\/\.\n\nTilstand: fortsett\. Sandkassen er bak repoet: den har 1 av 3 filer i oppsett\/, og mangler 2 \(workflows 2\)\. Det er løkka etter bygg, ikke en gjenoppbygging\.\n\nNeste: fortsett der arbeidet står: overleveringen i løsningens push\/, og åpne PR-er\. Planen \(\/forvaltning:plan\) viser det som mangler/);
  assert.match(bak, /Før planen, integrasjonene filene bruker, som ikke finnes i sandkassen eller ikke er avgjort:\n   - KS_FIKS «Fiks»: mangler i sandkassen/);
  // En type som er i bruk gjennom stegene, uten en peker: samme liste, og en integrasjon av typen er nok.
  const STEG = { kind: "steg", ref: "steg:DOCUMASTER", type: "DOCUMASTER", app: "DOCUMASTER", system: "documaster", stegtyper: ["DocumasterOpprettJournalpost"], org: true, files: ["oppsett/workflows/vedtak.yaml"] };
  const medSteg = (integrations) => visTilstand(tilstanden({ repo: filer, neo: STANDARD, losninger: ["parkering"], refs: [STEG], environment: { integrations, mailboxes: [] } }));
  assert.match(medSteg([]), /\n   - DOCUMASTER, koblet i organisasjonen: mangler i sandkassen\. oppsett\/workflows\/vedtak\.yaml har steget DocumasterOpprettJournalpost, som kaller med typen\. Ingen peker: koblingen til integrasjonen settes i organisasjonen \(integrationId: org\)\n/);
  assert.match(medSteg([{ appName: "DOCUMASTER", name: "Arkivet", ref: "ref:integration:DOCUMASTER/Arkivet" }]), /DOCUMASTER, koblet i organisasjonen: finnes i sandkassen\./);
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
    // Sandkassen har en annen av typen: planen sier om den brukes i stedet. Svarer ikke planen, er det ikke kjent.
    const annen = { integrations: [{ appName: "KS_FIKS", name: "Fiks test", ref: "ref:integration:KS_FIKS/Fiks test" }], mailboxes: [] };
    const medPlan = async (post) => (await kjor([], { ...api({ ok: true, files: [] }, annen), post })).ut;
    assert.match(await medPlan(async () => ({ files: [{ path: "workflows/inntak.yaml", action: "create", sandboxBindings: [{ nodeId: "n", wanted: "ref:integration:KS_FIKS/Fiks", binding: "ref:integration:KS_FIKS/Fiks test" }] }] })), /KS_FIKS «Fiks»: finnes i sandkassen/);
    assert.match(await medPlan(async () => ({ files: [{ path: "workflows/inntak.yaml", action: "rejected" }] })), /KS_FIKS «Fiks»: mangler i sandkassen/);
    assert.match(await medPlan(async () => { throw new Error("403 Forbidden"); }), /KS_FIKS «Fiks»: ikke avgjort: planen er ikke lest \(403 Forbidden\)/);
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
const KUNDE = { forvalter: { navn: "Kari Forvalter", github: "kari-forvalter" }, losningseier: { navn: "Gro", github: "gro-eier" } };

test("hvem personen er: forvalteren i kunde.yaml og dem under «De som forvalter oppsettet»; start spør bare når ingen av dem stemmer", () => {
  assert.equal(under(ROLLER).trim(), "- `kari-forvalter` er forvalteren. Hun kan GitHub og terminalen, ikke Neo. [E1]");
  assert.equal(under("# Roller\n"), null);
  const kjent = hvem({ login: "Kari-Forvalter", kunde: KUNDE, roller: ROLLER });
  assert.deepEqual([kjent.rolle, kjent.overskriften, kjent.spor], ["forvalteren", "staar", false]);
  assert.match(visHvem(kjent, { vert: "ghe.eksempel.test" }), /^Innlogget i gh på ghe\.eksempel\.test: Kari-Forvalter\n.*\n.*\n\n→ Spør ikke om hvem personen er: repoet vet det\.$/);
  const utenOverskrift = hvem({ login: "kari-forvalter", kunde: KUNDE, roller: "# Roller\n" });
  assert.deepEqual([utenOverskrift.spor, utenOverskrift.overskriften], [false, "mangler"]);
  assert.match(visHvem(utenOverskrift, { vert: "github.com" }), /→ Spør ikke om hvem personen er: kunde\.yaml sier at kari-forvalter er forvalteren\. Lag overskriften «De som forvalter oppsettet» i felles\/forstaelse\/roller-og-tilgang\.md, og skriv kari-forvalter inn, med rollen fra kunde\.yaml\./);
  assert.equal(hvem({ login: "gro-eier", kunde: KUNDE, roller: null }).rolle, "løsningseieren");
  const annen = hvem({ login: "ola-saksbehandler", kunde: KUNDE, roller: ROLLER });
  assert.deepEqual([annen.spor, annen.overskriften], [true, "staar-ikke"], "å stå et annet sted i fila er ikke å forvalte oppsettet");
  assert.match(visHvem(annen, { vert: "github.com" }), /→ Spør én gang om rollen, og hva personen kan fra før: ola-saksbehandler er ikke forvalteren \(kari-forvalter\) eller løsningseieren i kunde\.yaml/);
  assert.match(hvem({ login: "kari", kunde: {}, roller: ROLLER }).hvorfor, /forvalter\.github står ikke i kunde\.yaml/, "kari er ikke kari-forvalter");
});

test("CLI: gh kalles alltid med verten til repoets origin", () => {
  const root = repo({ "kunde.yaml": "type: kunde\nkunde: { navn: Oppdiktet kommune, organisasjonsnummer: \"\" }\nlosningseier: { navn: \"\", github: \"\" }\nforvalter: { navn: Kari Forvalter, github: kari-forvalter }\nverktoy: { mal: \"0.13.0\", forvaltning: \"0.14.0\" }\n" });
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

test("versjonen av oppsettet: åpne PR-er som endrer oppsett/, står med greina, og økta velger før planen", async () => {
  const { lesPrs, origin, versjonene, visVersjonene } = await import("./tilstand.mjs");
  assert.deepEqual(origin("git@github.com:eier/repo.git"), { vert: "github.com", repo: "eier/repo" });
  assert.deepEqual(origin("https://ghe.example.no/eier/repo"), { vert: "ghe.example.no", repo: "eier/repo" });
  assert.equal(origin("repo"), null);

  const prs = [
    { number: 7, title: "Rydder README", head: "rydd", url: "https://github.com/eier/repo/pull/7", filer: ["README.md"] },
    { number: 5, title: "Ny runde", head: "parkering/runde-2", url: "https://github.com/eier/repo/pull/5", filer: ["oppsett/workflows/inntak.yaml", "oppsett/case-types/parkering.yaml", "losninger/parkering/krav/forlop.md"] },
  ];
  const v = versjonene({ prs, grein: "main" });
  assert.deepEqual(v.prs.map((p) => [p.number, p.head, p.filer, p.her]), [[5, "parkering/runde-2", ["oppsett/case-types/parkering.yaml", "oppsett/workflows/inntak.yaml"], false]], "bare PR-ene som endrer oppsett/");
  const ut = visVersjonene(v).join("\n");
  assert.match(ut, /Åpne PR-er som endrer oppsett\/:\n   - #5 «Ny runde», greina parkering\/runde-2: 2 filer i oppsett\/ \(oppsett\/case-types\/parkering\.yaml, oppsett\/workflows\/inntak\.yaml\)\. https:\/\/github\.com\/eier\/repo\/pull\/5\nVelg versjonen av oppsettet før planen: greina du står på \(main\), eller greina til en av PR-ene\./);
  assert.match(visVersjonene(versjonene({ prs, grein: "parkering/runde-2" })).join("\n"), /greina parkering\/runde-2 \(den du står på\).*\nDu står på greina til #5: det er den versjonen planen bygger\./);
  assert.deepEqual(visVersjonene(versjonene({ prs: [prs[0]], grein: "main" })), [], "ingen PR endrer oppsettet: ingen rad");
  // En PR fra en fork kan ha samme greinnavn: den er ikke greina økta står på. Og løs HEAD er ikke en grein.
  const fork = versjonene({ prs: [{ ...prs[1], repo: "annen/repo" }], grein: "parkering/runde-2", repo: "Eier/Repo" });
  assert.deepEqual([fork.prs[0].her, fork.prs[0].fork], [false, "annen/repo"]);
  assert.match(visVersjonene(fork).join("\n"), /greina parkering\/runde-2 i forken annen\/repo: 2 filer.*\nVelg versjonen av oppsettet før planen: greina du står på \(parkering\/runde-2\)/);
  assert.equal(versjonene({ prs: [{ ...prs[1], repo: "eier/repo" }], grein: "parkering/runde-2", repo: "Eier/Repo" }).prs[0].her, true, "samme repo, uansett store og små bokstaver");
  assert.match(visVersjonene(versjonene({ prs, grein: null })).join("\n"), /Velg versjonen av oppsettet før planen: commiten du står på \(økta står ikke på en grein\), eller greina til en av PR-ene/);
  assert.deepEqual(versjonene({ prs: [{ ...prs[1], filer: ["oppsettet/x.yaml"] }] }).prs, [], "en annen mappe som begynner likt, er ikke oppsettet");
  // Etableringen: greinene på origin står der, også når PR-en ikke endrer oppsett/, når greina ikke har en PR, og når
  // PR-ene ikke kunne leses. Da fortsetter økta på den, og greina hentes før økta bytter til den.
  const medPr = { grein: "etablering", status: "apen", pr: { number: 9, url: "https://github.com/eier/repo/pull/9" } };
  const apen = versjonene({ prs: [prs[0]], grein: "main", etableringer: [medPr] });
  assert.deepEqual([apen.prs, apen.etableringer], [[], [{ ...medPr, her: false }]]);
  assert.deepEqual(visVersjonene(apen), ["", "Etableringen er åpen: #9 på greina etablering. https://github.com/eier/repo/pull/9", "Fortsett på den greina (git fetch origin && git switch etablering): commit og push dit. Når den merges, står i «Etableringen» i docs/oppsettet.md."]);
  const paa = visVersjonene(versjonene({ prs: [{ number: 9, title: "Etablering", head: "etablering", url: "u", filer: ["oppsett/tables/arkiv.yaml"] }], grein: "etablering", etableringer: [medPr] })).join("\n");
  assert.match(paa, /^\nEtableringen er åpen: #9 på greina etablering \(den du står på\)\. [^\n]+\nFortsett på den greina: commit og push dit\.[^\n]+\n\nÅpne PR-er som endrer oppsett\/:\n   - #9 «Etablering», greina etablering \(den du står på\): 1 fil i oppsett\/[^\n]+\nDu står på greina til #9/);
  const utenPr = { grein: "etablering/ny-kunde", status: "apen", pr: null };
  assert.deepEqual(visVersjonene(versjonene({ grein: "main", etableringer: [utenPr] })), ["", "Etableringen er åpen: greina etablering/ny-kunde ligger på origin, uten en åpen PR. Åpne PR-en når du har pushet.", "Fortsett på den greina (git fetch origin && git switch etablering/ny-kunde): commit og push dit. Når den merges, står i «Etableringen» i docs/oppsettet.md."]);
  // gh svarte ikke: det kan ikke avgjøres om greina er merget. Raden sier «se etter», ikke «fortsett der».
  const uviss = visVersjonene(versjonene({ feil: "gh svarte ikke", grein: "main", etableringer: [{ grein: "etablering", status: "uviss", pr: null }] })).join("\n");
  assert.match(uviss, /^\nGreina etablering ligger på origin, og kan være merget: gh svarte ikke\. Se etter før du fortsetter der \(gh pr list --head etablering --state all\)\. Er PR-en merget, er etableringen ferdig\.\n\nÅpne PR-er som endrer oppsett\/: ikke lest/);
  assert.doesNotMatch(uviss, /Fortsett på den greina/);
  // Flere: alle vises, ingen avvises.
  assert.match(visVersjonene(versjonene({ grein: "main", etableringer: [medPr, { ...utenPr, grein: "etablering/x" }] })).join("\n"), /#9 på greina etablering\. [^\n]+\nEtableringen er åpen: greina etablering\/x ligger på origin, uten en åpen PR[^\n]+\nDet skal bare være én åpen etablering\./);
  // origin svarte ikke: en egen rad, også når ingen grein er funnet.
  assert.deepEqual(visVersjonene(versjonene({ grein: "main", fraOrigin: false })), ["", "origin svarte ikke innen 10 s, så en åpen etablering kan mangle her. Se etter når origin svarer: git ls-remote --heads origin etablering 'etablering/*'"]);
  assert.deepEqual(versjonene({ prs, grein: "main" }).etableringer, []);
  const ulest = versjonene({ feil: "gh: command not found" });
  assert.equal(ulest.lest, false);
  assert.match(visVersjonene(ulest).join("\n"), /Åpne PR-er som endrer oppsett\/: ikke lest \(gh: command not found\)\. Se etter dem selv før planen/);

  // gh kalles med verten til origin, og filene leses per PR.
  const kall = [];
  const cmd = (name, args) => {
    kall.push([name, ...args].join(" "));
    if (name === "git") return "https://ghe.example.no/eier/repo.git";
    return args[4].includes("/files") ? "oppsett/workflows/inntak.yaml\nREADME.md" : JSON.stringify({ number: 5, title: "Ny runde", head: "runde-2", repo: "eier/repo", url: "u" });
  };
  assert.deepEqual(lesPrs("/repo", { cmd }), [{ number: 5, title: "Ny runde", head: "runde-2", repo: "eier/repo", url: "u", filer: ["oppsett/workflows/inntak.yaml", "README.md"] }]);
  assert.ok(kall.slice(1).every((k) => k.startsWith("gh api --hostname ghe.example.no --paginate repos/eier/repo/pulls")), kall.join("\n"));

  // Skriptet sier det når gh ikke svarer, og tilstanden leses likevel.
  const root = repo({ ".claude/neo.config.json": CONFIG, "oppsett/workflows/inntak.yaml": FLYT });
  const api = { get: async (p) => (p === "/api/config/export" ? { ok: true, files: [{ path: "workflows/inntak.yaml" }] } : { integrations: [], mailboxes: [] }) };
  const cwd = process.cwd();
  process.chdir(root);
  try {
    const linjer = [];
    const kode = await tilstandMain([], { log: (l) => linjer.push(l), probe: { api, prs: () => { throw new Error("gh svarte ikke"); } } });
    assert.equal(kode, 0);
    assert.match(linjer.join("\n"), /Tilstand: fortsett\.[\s\S]*Åpne PR-er som endrer oppsett\/: ikke lest \(gh svarte ikke\)/);
    linjer.length = 0;
    await tilstandMain(["--json"], { log: (l) => linjer.push(l), probe: { api, prs: () => prs } });
    assert.deepEqual(JSON.parse(linjer.join("\n")).versjoner.prs.map((p) => p.number), [5]);
    // Greina leses som en grein, ikke som «HEAD»: uten en grein feiler kommandoen, og økta står på en commit.
    linjer.length = 0;
    const git = (name, args) => {
      if (args.includes("symbolic-ref")) throw new Error("fatal: ref HEAD is not a symbolic ref");
      return "https://github.com/eier/repo.git";
    };
    await tilstandMain(["--json"], { log: (l) => linjer.push(l), probe: { api, cmd: git, prs: () => [{ ...prs[1], head: "HEAD", repo: "eier/repo" }] } });
    assert.deepEqual([JSON.parse(linjer.join("\n")).versjoner.grein, JSON.parse(linjer.join("\n")).versjoner.prs[0].her], [null, false]);
  } finally {
    process.chdir(cwd);
    rmSync(root, { recursive: true });
  }
});
