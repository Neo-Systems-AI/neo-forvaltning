import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { dytt } from "./dytt.mjs";
import { bak, loggPlugin, planMal, render, skriv, treveis, undersok } from "./oppdater.mjs";
import { avvik, linje, nyeste, pluginFunn, sammenlign, settVerktoy, verktoy } from "./versjoner.mjs";

const tmp = () => mkdtempSync(join(tmpdir(), "oppdater-test-"));
const skrivFiler = (root, filer) => {
  for (const [f, t] of Object.entries(filer)) {
    if (t === null) rmSync(join(root, f), { force: true });
    else {
      mkdirSync(dirname(join(root, f)), { recursive: true });
      writeFileSync(join(root, f), t);
    }
  }
};
const g = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

// En kunstig mal med to versjoner, hver med sin tag.
const KUNDE = (mal, forv, navn = "Eksempel kommune") => `type: kunde\nkunde:\n  navn: "${navn}"\n\n# Versjonene repoet er laget for.\nverktoy:\n  mal: "${mal}"\n  forvaltning: "${forv}"\n`;
const LAS = (v) => `{ "check": "curl …/sjekk-v${v}/sjekk.mjs" }\n`;
const README = (linjer) => `${linjer.join("\n")}\n`;
const V1 = {
  VERSION: "1.0.0\n",
  "kunde.yaml": KUNDE("1.0.0", "0.1.0"),
  ".claude/method.json": LAS("4.0.0"),
  "README.md": README(["# Malen", "", "Første avsnitt.", "", "Andre avsnitt.", "", "Tredje avsnitt."]),
  "felles/kilder/kilder.md": "| Id | Hva |\n|---|---|\n",
  "uendret.md": "lik\n",
  "gammel.md": "fjernes i 1.1.0\n",
  "gammel-endret.md": "fjernes i 1.1.0\n",
  "endret-borte.md": "malen endrer denne\n",
};
const V2 = {
  ...V1,
  VERSION: "1.1.0\n",
  "kunde.yaml": KUNDE("1.1.0", "0.2.0"),
  ".claude/method.json": LAS("4.1.0"),
  "README.md": README(["# Malen", "", "Første avsnitt, rettet.", "", "Andre avsnitt.", "", "Tredje avsnitt."]),
  "felles/kilder/kilder.md": "| Id | Hva | Eier |\n|---|---|---|\n",
  "felles/landskapet/README.md": "# Landskapet\n",
  "gammel.md": null,
  "gammel-endret.md": null,
  "endret-borte.md": "malen endret denne\n",
};

function lagMal() {
  const dir = tmp();
  g(dir, "init", "-q", "-b", "main");
  skrivFiler(dir, V1);
  g(dir, "add", "-A");
  g(dir, "commit", "-qm", "Første versjon");
  g(dir, "tag", "v1.0.0");
  skrivFiler(dir, V2);
  g(dir, "add", "-A");
  g(dir, "commit", "-qm", "Landskapet og eieren av kildene");
  g(dir, "tag", "v1.1.0");
  return dir;
}

// Et kunderepo laget fra 1.0.0, med kundens egne endringer.
function lagKunde() {
  const root = tmp();
  skrivFiler(root, {
    ...Object.fromEntries(Object.entries(V1).filter(([, t]) => t !== null)),
    VERSION: "0.9.0\n",
    "kunde.yaml": KUNDE("1.0.0", "0.1.0", "Testby kommune"),
    "README.md": README(["# Malen", "", "Første avsnitt.", "", "Andre avsnitt.", "", "Tredje avsnitt, med vårt tillegg."]),
    "felles/kilder/kilder.md": "| Id | Hva |\n|---|---|\n| E1 | Intervjuet |\n",
    "gammel-endret.md": "vi har endret denne\n",
    "endret-borte.md": null,
    "egen.md": "bare vår\n",
  });
  return root;
}

const bare = (dir) => {
  const b = join(tmp(), "mal.git");
  execFileSync("git", ["clone", "-q", "--bare", dir, b]);
  return b;
};

test("versjonene sammenlignes som tall, ikke som tekst", () => {
  assert.equal(sammenlign("0.9.3", "0.10.0"), -1);
  assert.equal(sammenlign("1.0.0", "1.0.0"), 0);
  assert.equal(sammenlign("2.0.0", "1.99.99"), 1);
  assert.equal(nyeste(["0.9.3", "0.10.0", "0.2.0", "rot"]), "0.10.0");
  assert.throws(() => sammenlign("0.9", "1.0.0"), /x\.y\.z/);
});

test("verktoy leses og settes i blokkform og på én linje, og resten av fila står", () => {
  const blokk = KUNDE("1.0.0", "0.1.0", "Testby kommune");
  assert.deepEqual(verktoy(blokk), { mal: "1.0.0", forvaltning: "0.1.0" });
  assert.equal(settVerktoy(blokk, { mal: "1.1.0", forvaltning: "0.2.0" }), KUNDE("1.1.0", "0.2.0", "Testby kommune"));
  const linje = 'type: kunde\nverktoy: { mal: "0.5.0", forvaltning: "0.3.0" }\n';
  assert.deepEqual(verktoy(linje), { mal: "0.5.0", forvaltning: "0.3.0" });
  assert.equal(settVerktoy(linje, { mal: "0.6.0" }), 'type: kunde\nverktoy: { mal: "0.6.0", forvaltning: "0.3.0" }\n');
  assert.equal(verktoy("type: kunde\n"), null);
});

test("repoet og pluginen: malen først, så sjekken, i begge retninger, og ingenting når de er i takt", () => {
  const plugin = { mal: "0.10.1", sjekk: "4.5.0" };
  assert.equal(linje(avvik({ mal: "0.9.3", sjekk: "4.4.1" }, plugin)), "Repoet er på malen 0.9.3, pluginen er laget for 0.10.1. Kjør `/forvaltning:oppdater`");
  assert.equal(linje(avvik({ mal: "0.10.1", sjekk: "4.4.1" }, plugin)), "Repoet er på sjekken 4.4.1, pluginen er laget for 4.5.0. Kjør `/forvaltning:oppdater`");
  assert.match(linje(avvik({ mal: "0.11.0", sjekk: "4.5.0" }, plugin)), /^Pluginen er laget for malen 0\.10\.1, repoet er på 0\.11\.0/);
  assert.equal(avvik({ mal: "0.10.1", sjekk: "4.5.0" }, plugin), null);
  assert.equal(avvik({ mal: null, sjekk: null }, plugin), null, "det som ikke kan leses, gir ingen linje");
});

test("dytten finner repoet fra en undermappe, og sier ingenting utenfor et kunderepo", () => {
  const root = lagKunde();
  mkdirSync(join(root, ".git"));
  mkdirSync(join(root, "felles/krav"), { recursive: true });
  assert.equal(dytt(join(root, "felles/krav"), { mal: "1.1.0", sjekk: "4.0.0" }), "Repoet er på malen 1.0.0, pluginen er laget for 1.1.0. Kjør `/forvaltning:oppdater`");
  assert.equal(dytt(root, { mal: "1.0.0", sjekk: "4.0.0" }), null);
  const annet = tmp();
  mkdirSync(join(annet, ".git"));
  assert.equal(dytt(annet, { mal: "1.1.0", sjekk: "4.0.0" }), null);
});

test("treveis-sammenslåingen tar inn malens endring ved siden av kundens, og viser en konflikt", () => {
  const base = Buffer.from("a\n\nb\n\nc\n");
  assert.deepEqual(treveis(Buffer.from("a\n\nb\n\nc, vår\n"), base, Buffer.from("a, malens\n\nb\n\nc\n")), { tekst: Buffer.from("a, malens\n\nb\n\nc, vår\n"), konflikter: 0 });
  const k = treveis(Buffer.from("a, vår\n\nb\n\nc\n"), base, Buffer.from("a, malens\n\nb\n\nc\n"), { fra: "1.0.0", til: "1.1.0" });
  assert.equal(k.konflikter, 1);
  assert.match(k.tekst.toString(), /<<<<<<< repoet\na, vår\n=======\na, malens\n>>>>>>> malen 1\.1\.0/);
});

test("planen for malen: uendret byttes, endret slås sammen, konflikter og fjernede filer vises, nye kommer med", () => {
  const malDir = bare(lagMal());
  const root = lagKunde();
  const plan = planMal({ root, malDir, fra: "1.0.0", til: "1.1.0" });
  const h = Object.fromEntries(plan.endringer.map((e) => [e.fil, e.handling]));
  assert.deepEqual(h, {
    ".claude/method.json": "byttes",
    "README.md": "slås sammen",
    VERSION: "byttes",
    "endret-borte.md": "borte",
    "felles/kilder/kilder.md": "konflikt",
    "felles/landskapet/README.md": "ny",
    "gammel-endret.md": "står",
    "gammel.md": "fjernes",
    "kunde.yaml": "slås sammen",
  });
  assert.deepEqual(plan.sjekk, { fra: "4.0.0", til: "4.1.0" });
  assert.deepEqual(plan.verktoy, { mal: "1.1.0", forvaltning: "0.2.0" });
  const tekst = (f) => plan.endringer.find((e) => e.fil === f).tekst.toString();
  assert.equal(tekst("README.md"), README(["# Malen", "", "Første avsnitt, rettet.", "", "Andre avsnitt.", "", "Tredje avsnitt, med vårt tillegg."]));
  assert.equal(tekst("kunde.yaml"), KUNDE("1.1.0", "0.2.0", "Testby kommune"), "kundens navn står, og verktoy følger malen");

  const apne = skriv(root, plan);
  assert.deepEqual(apne.map((e) => e.fil).sort(), ["endret-borte.md", "felles/kilder/kilder.md", "gammel-endret.md"]);
  assert.equal(existsSync(join(root, "gammel.md")), false);
  assert.equal(existsSync(join(root, "gammel-endret.md")), true, "en fil kunden har endret, fjernes ikke");
  assert.equal(existsSync(join(root, "endret-borte.md")), false, "en fil kunden har fjernet, kommer ikke tilbake");
  assert.equal(readFileSync(join(root, "felles/landskapet/README.md"), "utf8"), "# Landskapet\n");
  assert.equal(readFileSync(join(root, ".claude/method.json"), "utf8"), LAS("4.1.0"));
  assert.equal(readFileSync(join(root, "VERSION"), "utf8"), "1.1.0\n", "VERSION er malens");
  assert.equal(readFileSync(join(root, "egen.md"), "utf8"), "bare vår\n", "det malen ikke har, røres ikke");
  assert.match(readFileSync(join(root, "felles/kilder/kilder.md"), "utf8"), /<<<<<<< repoet/);
});

test("en fil som er lik malen nå, står utenfor planen", () => {
  const malDir = bare(lagMal());
  const root = lagKunde();
  skrivFiler(root, { ".claude/method.json": LAS("4.1.0") });
  assert.equal(planMal({ root, malDir, fra: "1.0.0", til: "1.1.0" }).endringer.some((e) => e.fil === ".claude/method.json"), false);
});

const LISTE = (root) => [
  { id: "forvaltning@neo-forvaltning", version: "0.9.0", scope: "project", projectPath: root },
  { id: "altinn@neo-forvaltning", version: "0.10.1", scope: "user" },
  { id: "altinn@neo-forvaltning", version: "0.10.0", scope: "project", projectPath: root },
  { id: "altinn@neo-forvaltning", version: "0.4.1", scope: "project", projectPath: "/et/annet/repo" },
  { id: "annen@et-annet-sted", version: "1.0.0", scope: "user" },
];

test("pluginene: bak markedsplassen, på uten å være installert, og ulike versjoner i flere scopes; andre repoer telles ikke", () => {
  const root = tmp();
  const r = pluginFunn({ liste: LISTE(root), root, paa: ["forvaltning", "solution", "altinn"], marked: { forvaltning: "0.10.0", solution: "0.12.0", altinn: "0.10.1" } });
  assert.deepEqual(r.rader.map((x) => `${x.id} ${x.scope} ${x.status}`), ["forvaltning@neo-forvaltning project bak", "altinn@neo-forvaltning user ok", "altinn@neo-forvaltning project bak"]);
  assert.deepEqual(r.funn, [
    "forvaltning@neo-forvaltning er 0.9.0 (project), markedsplassen har 0.10.0",
    "altinn@neo-forvaltning er 0.10.0 (project), markedsplassen har 0.10.1",
    "solution@neo-forvaltning er på i .claude/settings.json, men er ikke installert",
    "altinn@neo-forvaltning er installert flere steder med ulike versjoner: 0.10.1 (user), 0.10.0 (project)",
  ]);
  assert.deepEqual(r.kommandoer, [
    "claude plugin marketplace update neo-forvaltning",
    "claude plugin update forvaltning@neo-forvaltning --scope project",
    "claude plugin update altinn@neo-forvaltning --scope project",
    "claude plugin install solution@neo-forvaltning --scope project",
  ]);
  const ok = pluginFunn({ liste: [{ id: "forvaltning@neo-forvaltning", version: "0.10.0", scope: "user" }], root, paa: ["forvaltning"], marked: { forvaltning: "0.10.0" } });
  assert.deepEqual([ok.funn, ok.kommandoer], [[], []]);
});

test("hele undersøkelsen mot kunstige kilder: pluginene, malen og endringsloggen", () => {
  const mal = lagMal();
  const kilde = tmp();
  g(kilde, "init", "-q", "-b", "main");
  const manifest = (v) => skrivFiler(kilde, { "plugins/forvaltning/.claude-plugin/plugin.json": JSON.stringify({ name: "forvaltning", version: v }), ".claude-plugin/marketplace.json": JSON.stringify({ plugins: [{ name: "forvaltning", version: v }] }) });
  manifest("0.9.0");
  g(kilde, "add", "-A");
  g(kilde, "commit", "-qm", "forvaltning 0.9.0");
  skrivFiler(kilde, { "plugins/forvaltning/skills/oppdater/SKILL.md": "# Oppdater\n" });
  g(kilde, "add", "-A");
  g(kilde, "commit", "-qm", "Skillen oppdater");
  manifest("0.10.0");
  g(kilde, "add", "-A");
  g(kilde, "commit", "-qm", "forvaltning 0.10.0");

  const root = lagKunde();
  skrivFiler(root, { ".claude/settings.json": JSON.stringify({ enabledPlugins: { "forvaltning@neo-forvaltning": true } }) });
  const markedsplass = tmp();
  skrivFiler(markedsplass, { ".claude-plugin/marketplace.json": JSON.stringify({ plugins: [{ name: "forvaltning", version: "0.9.0" }] }) });
  const probe = {
    claude: (args) => (args[1] === "list" ? [{ id: "forvaltning@neo-forvaltning", version: "0.9.0", scope: "project", projectPath: root }] : [{ name: "neo-forvaltning", installLocation: markedsplass }]),
  };
  const r = undersok({ root, mal, kilde, probe });
  assert.equal(bak(r), true);
  assert.deepEqual(r.plugins.funn, ["Markedsplassen neo-forvaltning på maskinen er ikke oppdatert (forvaltning 0.9.0, kilden har 0.10.0)", "forvaltning@neo-forvaltning er 0.9.0 (project), markedsplassen har 0.10.0"]);
  assert.deepEqual(r.logg.plugins.forvaltning.meldinger, ["forvaltning 0.10.0", "Skillen oppdater"]);
  assert.deepEqual(r.logg.mal, ["Landskapet og eieren av kildene"]);
  assert.deepEqual([r.mal.fra, r.mal.til], ["1.0.0", "1.1.0"]);
  assert.deepEqual(r.notater, ["VERSION sier 0.9.0, kunde.yaml sier 1.0.0. Sammenslåingen bruker kunde.yaml, og VERSION følger malen etterpå"]);
  const tekst = render(r);
  assert.match(tekst, /\| `felles\/kilder\/kilder\.md` \| konflikt/);
  assert.match(tekst, /Den låste sjekken: sjekk-v4\.0\.0 → sjekk-v4\.1\.0/);
  assert.match(tekst, /## forvaltning 0\.9\.0 → 0\.10\.0\n\n- forvaltning 0\.10\.0\n- Skillen oppdater/);
  assert.equal(loggPlugin(bare(kilde), "forvaltning", "0.1.0"), null, "en versjon som ikke finnes i historikken, gir ingen logg");
});

test("en mal uten tagger, og et repo uten verktoy.mal, stopper med det som mangler", () => {
  const mal = tmp();
  g(mal, "init", "-q", "-b", "main");
  skrivFiler(mal, V1);
  g(mal, "add", "-A");
  g(mal, "commit", "-qm", "uten tag");
  const kilde = lagMal();
  const probe = { claude: (args) => (args[1] === "list" ? [] : []) };
  const root = lagKunde();
  assert.throws(() => undersok({ root, mal, kilde, probe }), /har ingen tagger/);
  skrivFiler(root, { "kunde.yaml": "type: kunde\n" });
  assert.throws(() => undersok({ root, mal: lagMal(), kilde, probe }), /verktoy\.mal i kunde\.yaml er ikke satt/);
});
