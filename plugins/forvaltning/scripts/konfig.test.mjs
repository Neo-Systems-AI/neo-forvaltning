import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { applyApproved, configVersion, forskjell, main, planAll, taInn, Usage, visForskjell, yamlFiles } from "./konfig.mjs";
import { summary } from "./planrapport.mjs";
import { NeoApiError } from "./lib/neo-api.mjs";

const oppsett = () => {
  const dir = mkdtempSync(join(tmpdir(), "konfig-"));
  mkdirSync(join(dir, "case-types"));
  mkdirSync(join(dir, "task-template-sets"));
  writeFileSync(join(dir, "case-types/byggesak.yaml"), "kind: caseType\n");
  writeFileSync(join(dir, "task-template-sets/standard.yaml"), "kind: taskTemplateSet\n");
  return dir;
};

// Rekkefølgen Neo gir svaret i (applyOrder): settene før sakstypene.
const rank = (path) => (path.startsWith("task-template-sets/") ? 0 : 1);

// En attrapp av Neo: planen for settet og for én fil, apply, og hva som ble kalt. Settets steg er utsatt til en
// sakstype er skrevet.
const fakeApi = (planFor, { applyError } = {}) => {
  const calls = [];
  return {
    calls,
    settings: { url: "https://neo.example" },
    get: async () => ({}),
    post: async (path, body) => {
      calls.push([path, body.files?.map((f) => f.path) ?? body.file?.path ?? body.paths, body.planHash]);
      if (path === "/api/config/plan-set") {
        const ordered = [...body.files].sort((a, b) => rank(a.path) - rank(b.path));
        return { files: ordered.map((f) => ({ path: f.path, ...planFor(f.path, "sett") })) };
      }
      if (path === "/api/config/plan") return { path: body.file.path, ...planFor(body.file.path, "en") };
      if (path === "/api/config/not-in-files") return { objects: [], problems: [] };
      if (path === "/api/config/apply") {
        if (applyError) throw applyError;
        const caseTypeWritten = calls.some(([p, f]) => p === "/api/config/apply" && String(f).startsWith("case-types"));
        return { action: "update", path: body.file.path, deferredSteps: body.file.path.startsWith("task-template-sets") && !caseTypeWritten };
      }
      throw new Error(path);
    },
  };
};

const changed = (path, via) => ({ action: "update", changes: [{ path: "name", before: "a", after: "b" }], planHash: `${via}:${path}` });
const quiet = { log: () => {} };

test("planen er ett kall med alle filene og teksten deres, i rekkefølgen Neo gir, og ikke-styrt med de stiene", async () => {
  const api = fakeApi(changed);
  const { paths, plans } = await planAll(api, oppsett());
  assert.equal(api.calls[0][0], "/api/config/plan-set");
  assert.deepEqual([...api.calls[0][1]].sort(), ["case-types/byggesak.yaml", "task-template-sets/standard.yaml"]);
  assert.deepEqual(paths, ["task-template-sets/standard.yaml", "case-types/byggesak.yaml"]);
  assert.equal(plans.length, 2);
  assert.deepEqual(api.calls.at(-1), ["/api/config/not-in-files", paths, undefined]);
  assert.equal(api.calls.some(([p]) => p === "/api/config/plan"), false);
});

test("apply skriver i planens rekkefølge med hashene fra settet, og et sett med utsatte steg skrives én gang til med en ny plan", async () => {
  const dir = oppsett();
  const approved = summary((await planAll(fakeApi(changed), dir)).plans);
  const api = fakeApi(changed);
  const result = await applyApproved(api, dir, approved, quiet);
  assert.equal(result.ok, true);
  assert.deepEqual(
    api.calls.filter(([p]) => p === "/api/config/apply").map(([, path, hash]) => [path, hash]),
    [
      ["task-template-sets/standard.yaml", "sett:task-template-sets/standard.yaml"],
      ["case-types/byggesak.yaml", "sett:case-types/byggesak.yaml"],
      ["task-template-sets/standard.yaml", "en:task-template-sets/standard.yaml"],
    ],
  );
});

test("en plan som ikke er den committede, stopper før noe skrives", async () => {
  const dir = oppsett();
  const approved = summary((await planAll(fakeApi(changed), dir)).plans);
  const api = fakeApi((path) => ({ action: "update", changes: [{ path: "name", before: "a", after: "c" }], planHash: path }));
  const result = await applyApproved(api, dir, approved, quiet);
  assert.equal(result.ok, false);
  assert.match(result.reason, /ikke den som er committet/);
  assert.equal(api.calls.some(([p]) => p === "/api/config/apply"), false);
});

test("en 409 fra Neo stopper, og sier at planen må lages på nytt", async () => {
  const dir = oppsett();
  const approved = summary((await planAll(fakeApi(changed), dir)).plans);
  const api = fakeApi(changed, { applyError: new NeoApiError("POST", "/api/config/apply", 409, { message: "PLAN_STALE" }) });
  const result = await applyApproved(api, dir, approved, quiet);
  assert.equal(result.ok, false);
  assert.match(result.reason, /409[\s\S]*Lag planen på nytt/);
});

test("filene i oppsettet er .yaml-filene i alle undermappene", () => {
  assert.deepEqual(yamlFiles(oppsett()).sort(), ["case-types/byggesak.yaml", "task-template-sets/standard.yaml"]);
});

test("konfigversjonen er commiten og greina, og filer som ikke er committet, stopper gjennomføringen", () => {
  const root = mkdtempSync(join(tmpdir(), "konfigversjon-"));
  const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8" });
  git("init", "-q", "-b", "skolestart/frist");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  mkdirSync(join(root, "oppsett"));
  writeFileSync(join(root, "oppsett", "a.yaml"), "a: 1\n");
  git("add", "-A");
  git("commit", "-qm", "første");
  const v = configVersion(["oppsett"], { cwd: root });
  assert.equal(v.branch, "skolestart/frist");
  assert.equal(v.sha, git("rev-parse", "HEAD").trim());
  writeFileSync(join(root, "oppsett", "a.yaml"), "a: 2\n");
  assert.throws(() => configVersion(["oppsett"], { cwd: root }), /ikke committet/);
  rmSync(root, { recursive: true });
});

// Forskjellen mellom oppsettet og sandkassen, og filene som tas inn fra snapshotet.

const mappe = (filer) => {
  const dir = mkdtempSync(join(tmpdir(), "konfig-"));
  for (const [p, t] of Object.entries(filer)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), t);
  }
  return dir;
};

test("forskjellen: planen fra Neo avgjør hva som er ulikt, ikke teksten i filene", () => {
  const snapshot = mappe({ "tables/arkiv.yaml": "kind: table\n" });
  const plans = [
    { path: "case-types/byggesak.yaml", action: "unchanged" },
    { path: "workflows/inntak.yaml", action: "update", changes: [{ path: "spec.name", before: "a", after: "b" }, { path: "spec.definition.nodes[2]", before: 1, after: 2 }] },
    { path: "tasks/ny.yaml", action: "create" },
    { path: "workflows/feil.yaml", action: "rejected", reasons: ["strømmen finnes ikke"] },
    { path: "workflows/rar.yaml", action: "delete" },
  ];
  const notInFiles = { objects: [{ kind: "table", key: "Arkiv", path: "tables/arkiv.yaml" }, { kind: "workflow", key: "Laget i Neo", path: "workflows/laget-i-neo.yaml" }], problems: [{ kind: "table", key: "X", problem: "kan ikke skrives som fil" }] };
  const f = forskjell({ plans, notInFiles, snapshot });
  assert.deepEqual(f, {
    bareSandkassen: [{ kind: "table", key: "Arkiv", path: "tables/arkiv.yaml", iSnapshotet: true }, { kind: "workflow", key: "Laget i Neo", path: "workflows/laget-i-neo.yaml", iSnapshotet: false }],
    bareOppsettet: ["tasks/ny.yaml"],
    ulikt: [{ path: "workflows/inntak.yaml", endringer: ["spec.name", "spec.definition.nodes[2]"] }],
    avvist: [{ path: "workflows/feil.yaml", grunner: ["strømmen finnes ikke"] }],
    ukjent: [{ path: "workflows/rar.yaml", action: "delete" }],
    uendret: 1,
    problemer: ["table «X»: kan ikke skrives som fil"],
  });
  const ut = visForskjell(f, { oppsett: "oppsett", snapshot: "snapshots/sandkasse", miljo: "sandkasse" });
  assert.match(ut, /^# Forskjellen mellom oppsett\/ og sandkasse\n\n1 fil er lik i oppsett\/ og i sandkasse, etter planen fra Neo\.\n\n## Bare i sandkasse \(2\)\n/);
  assert.match(ut, /\n- table «Arkiv»: `tables\/arkiv\.yaml`\n- workflow «Laget i Neo»: `workflows\/laget-i-neo\.yaml` \(ikke i snapshots\/sandkasse\/: ta snapshot med «node konfig\.mjs export»; mangler den etterpå, sier ikke-med\.md der hvorfor\)\n- ⚠️ table «X»: kan ikke skrives som fil\n/);
  assert.match(ut, /\n## Bare i oppsett\/ \(1\)\n\nPlanen lager dette i sandkasse når den gjennomføres\.\n\n- `tasks\/ny\.yaml`\n/);
  assert.match(ut, /\n## Ulikt i oppsett\/ og i sandkasse \(1\)\n\n[^\n]+\n\n- `workflows\/inntak\.yaml`: spec\.name, spec\.definition\.nodes\[2\]\n/);
  assert.match(ut, /\n## Kan ikke avgjøres \(2\)\n\n- `workflows\/feil\.yaml` er avvist i planen: strømmen finnes ikke\n- `workflows\/rar\.yaml`: planen svarte «delete», som skriptet ikke kjenner\n\noppsett\/ og sandkasse er ikke like\.$/);
  // Alt likt: det sandkassen har uten fil, gjør ikke oppsettet ulikt.
  const likt = visForskjell(forskjell({ plans: [plans[0]], notInFiles: { objects: [notInFiles.objects[0]], problems: [] }, snapshot }), { oppsett: "oppsett", snapshot: "snapshots/sandkasse", miljo: "sandkasse" });
  assert.match(likt, /Ingen fil har et annet innhold enn sandkassen\.\n\noppsett\/ og sandkasse er like for filene i oppsett\/\.$/);
  assert.match(visForskjell(forskjell({ plans: [], notInFiles: { objects: [], problems: [] }, snapshot }), { oppsett: "oppsett", snapshot: "s", miljo: "sandkasse" }), /Alt sandkasse har som fil, står i oppsett\/\./);
  rmSync(snapshot, { recursive: true });
});

test("ta-inn kopierer bare de navngitte filene, og stopper før noe skrives når en av dem ikke kan tas inn", () => {
  const rot = mappe({
    "snapshots/sandkasse/tables/arkiv.yaml": "kind: table\nspec: { name: Arkiv }\n",
    "snapshots/sandkasse/tables/annen.yaml": "kind: table\nspec: { name: Annen }\n",
    "snapshots/sandkasse/workflows/inntak.yaml": "kind: workflow\nspec: { name: Inntak, v: 2 }\n",
    "snapshots/sandkasse/ikke-med.md": "# Ikke med\n",
    "oppsett/workflows/inntak.yaml": "# Vår kommentar\nkind: workflow\nspec: { name: Inntak, v: 1 }\n",
    "utenfor.yaml": "kind: hemmelig\n",
  });
  const snapshot = join(rot, "snapshots/sandkasse");
  const oppsett = join(rot, "oppsett");
  const les = (p) => (existsSync(join(rot, p)) ? readFileSync(join(rot, p), "utf8") : null);
  const ta = (stier, erstatt) => taInn({ snapshot, oppsett, stier, erstatt });

  // Én navngitt fil: bare den kommer inn.
  assert.deepEqual(ta(["tables/arkiv.yaml"]), { ok: true, feil: [], skrevet: [{ sti: "tables/arkiv.yaml", til: join(oppsett, "tables/arkiv.yaml"), handling: "ny" }] });
  assert.equal(les("oppsett/tables/arkiv.yaml"), "kind: table\nspec: { name: Arkiv }\n");
  assert.equal(les("oppsett/tables/annen.yaml"), null, "aldri alt på én gang");
  assert.equal(ta(["tables/arkiv.yaml"]).skrevet[0].handling, "uendret");
  assert.throws(() => ta([]), Usage);

  // Fila mangler i snapshotet: ingenting skrives, heller ikke den andre.
  const mangler = ta(["tables/annen.yaml", "tables/finnes-ikke.yaml"]);
  assert.deepEqual([mangler.ok, mangler.skrevet, les("oppsett/tables/annen.yaml")], [false, [], null]);
  assert.match(mangler.feil[0], /tables\/finnes-ikke\.yaml finnes ikke\. Ta snapshot først \(«node konfig\.mjs export»\)/);
  // Stien går ut av mappa, er absolutt, eller er ikke en .yaml-fil.
  for (const sti of ["../../utenfor.yaml", "tables/../../../utenfor.yaml", join(rot, "utenfor.yaml"), "ikke-med.md", "tables"]) {
    const r = ta([sti, "tables/annen.yaml"]);
    assert.deepEqual([r.ok, r.skrevet.length, r.feil.length], [false, 0, 1], sti);
    assert.match(r.feil[0], /er ikke en (relativ sti under mappa|\.yaml-fil)$/, sti);
  }
  assert.equal(les("oppsett/tables/annen.yaml"), null);

  // Fila finnes fra før: skriptet sier hva som erstattes, og krever flagget.
  const finnes = ta(["workflows/inntak.yaml", "tables/annen.yaml"]);
  assert.deepEqual([finnes.ok, finnes.skrevet], [false, []]);
  assert.equal(finnes.feil[0], `${join(oppsett, "workflows/inntak.yaml")} finnes fra før, og erstattes av fila slik Neo skriver den: kommentarene og rekkefølgen i fila går tapt. Kjør med --erstatt når det er det du vil`);
  assert.equal(les("oppsett/workflows/inntak.yaml"), "# Vår kommentar\nkind: workflow\nspec: { name: Inntak, v: 1 }\n");
  assert.equal(les("oppsett/tables/annen.yaml"), null);
  const erstattet = ta(["workflows/inntak.yaml", "tables/annen.yaml"], true);
  assert.deepEqual(erstattet.skrevet.map((x) => [x.sti, x.handling]), [["workflows/inntak.yaml", "erstattes"], ["tables/annen.yaml", "ny"]]);
  assert.equal(les("oppsett/workflows/inntak.yaml"), "kind: workflow\nspec: { name: Inntak, v: 2 }\n");
  rmSync(rot, { recursive: true });
});

test("kommandoene: forskjell leser bare, og ta-inn kaller ikke Neo", async () => {
  const rot = mappe({
    ".claude/neo.config.json": JSON.stringify({ version: 1, neo: { environments: ["sandkasse"], defaultEnv: "sandkasse" } }),
    "snapshots/sandkasse/tables/arkiv.yaml": "kind: table\n",
    "oppsett/case-types/byggesak.yaml": "kind: caseType\n",
  });
  execFileSync("git", ["init", "-q", rot]);
  const cwd = process.cwd();
  process.chdir(rot);
  try {
    const ut = [];
    const feil = [];
    const io = { log: (l) => ut.push(l), err: (l) => feil.push(l) };
    // Med stien fra roten av repoet, slik forskjellen og snapshotet viser den.
    assert.equal(await main(["ta-inn", "snapshots/sandkasse/tables/arkiv.yaml"], io), 0);
    assert.deepEqual(ut, ["Tatt inn: oppsett/tables/arkiv.yaml (fra snapshots/sandkasse/tables/arkiv.yaml)", "Les filene, lag planen (/forvaltning:plan), og ta dem med i PR-en."]);
    assert.equal(readFileSync("oppsett/tables/arkiv.yaml", "utf8"), "kind: table\n");
    assert.equal(await main(["ta-inn", "tables/borte.yaml"], io), 1);
    assert.match(feil.join("\n"), /snapshots\/sandkasse\/tables\/borte\.yaml finnes ikke\.[^\n]*\nIngenting er skrevet\.$/);
    await assert.rejects(() => main(["ta-inn"], io), Usage);
    await assert.rejects(() => main(["alt"], io), /forskjell \| ta-inn <sti>/);
  } finally {
    process.chdir(cwd);
    rmSync(rot, { recursive: true });
  }
});
