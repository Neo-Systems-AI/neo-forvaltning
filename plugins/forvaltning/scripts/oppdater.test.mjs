import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { dytt } from "./dytt.mjs";
import { bak, jsonSammen, jsonTreveis, loggPlugin, markorer, planMal, render, skriv, treveis, undersok } from "./oppdater.mjs";
import { avvik, linje, nyeste, pluginFunn, rotene, sammenlign, settVerktoy, verktoy } from "./versjoner.mjs";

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
  assert.deepEqual(r.funn.map((f) => [f.type, f.tekst]), [
    ["bak", "forvaltning@neo-forvaltning er 0.9.0 (project), markedsplassen har 0.10.0"],
    ["bak", "altinn@neo-forvaltning er 0.10.0 (project), markedsplassen har 0.10.1"],
    ["ikke-installert", "solution@neo-forvaltning er på i .claude/settings.json, men står ikke i installasjonslista (claude plugin list)"],
    ["ulike", "altinn@neo-forvaltning er installert flere steder med ulike versjoner: 0.10.1 (user), 0.10.0 (project)"],
  ]);
  assert.deepEqual(r.kommandoer, [
    "claude plugin marketplace update neo-forvaltning",
    "claude plugin update forvaltning@neo-forvaltning --scope project",
    "claude plugin update altinn@neo-forvaltning --scope project",
    "claude plugin install solution@neo-forvaltning --scope project",
  ]);
  const managed = pluginFunn({ liste: [{ id: "forvaltning@neo-forvaltning", version: "0.9.0", scope: "managed" }], root, paa: ["forvaltning"], marked: { forvaltning: "0.10.0" } });
  assert.deepEqual(managed.kommandoer, [], "det organisasjonen har installert, oppdateres der");
  assert.match(managed.funn[0].tekst, /installert av organisasjonen/);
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
  assert.deepEqual(r.plugins.funn.map((f) => f.tekst), ["Markedsplassen neo-forvaltning på maskinen er ikke oppdatert (forvaltning 0.9.0, kilden har 0.10.0)", "forvaltning@neo-forvaltning er 0.9.0 (project), markedsplassen har 0.10.0"]);
  assert.deepEqual(r.logg.plugins.forvaltning.meldinger, ["forvaltning 0.10.0", "Skillen oppdater"]);
  assert.deepEqual(r.mal.logg, ["Landskapet og eieren av kildene"]);
  assert.deepEqual([r.mal.fra, r.mal.til], ["1.0.0", "1.1.0"]);
  const tekst = render(r);
  assert.match(tekst, /\| `felles\/kilder\/kilder\.md` \| endret hos dere \(base 1\.0\.0\) \| konflikt/);
  assert.match(tekst, /Den låste sjekken: sjekk-v4\.0\.0 → sjekk-v4\.1\.0/);
  assert.match(tekst, /## forvaltning 0\.9\.0 → 0\.10\.0\n\n- forvaltning 0\.10\.0\n- Skillen oppdater/);
  assert.equal(loggPlugin(bare(kilde), "forvaltning", "0.1.0"), null, "en versjon som ikke finnes i historikken, gir ingen logg");
});

test("når malen ikke kan leses, står feilen i r.mal.feil, og pluginene vises likevel; uten verktoy.mal gis neste steg", () => {
  const mal = tmp();
  g(mal, "init", "-q", "-b", "main");
  skrivFiler(mal, V1);
  g(mal, "add", "-A");
  g(mal, "commit", "-qm", "uten tag");
  const kilde = lagMal();
  const probe = { claude: () => [], malen: () => ({ mal: "1.1.0" }) };
  const root = lagKunde();
  const r = undersok({ root, mal, kilde, probe });
  assert.match(r.mal.feil, /har ingen tagger/);
  assert.ok(r.plugins, "pluginene er undersøkt");
  assert.match(render(r), /# Pluginene[\s\S]*❌ Malen .* har ingen tagger/);
  skrivFiler(root, { "kunde.yaml": "type: kunde\nkunde:\n  navn: \"Testby kommune\"\n" });
  const uten = undersok({ root, mal: lagMal(), kilde, probe });
  assert.equal(uten.mal.fra, "1.0.0", "filene står på 1.0.0");
  assert.match(uten.mal.notater.join("\n"), /verktoy\.mal mangler i kunde\.yaml/);
  assert.deepEqual(verktoy(uten.mal.endringer.find((e) => e.fil === "kunde.yaml").tekst.toString()), { mal: "1.1.0", forvaltning: "0.2.0" }, "verktoy kommer inn fra malen");
});

test("en versjon uten tag: basen er den nærmeste taggen under, og det står hva det betyr; en plugin nyere enn malen sies rett ut", () => {
  const root = lagKunde();
  skrivFiler(root, { "kunde.yaml": KUNDE("1.0.5", "0.1.0", "Testby kommune") });
  const r = undersok({ root, mal: lagMal(), kilde: lagMal(), probe: { claude: () => [], malen: () => ({ mal: "1.2.0" }) } });
  assert.equal(r.mal.base, "1.0.0");
  assert.match(r.notater.join("\n"), /Malen har ingen tag v1\.0\.5\. Basen er v1\.0\.0, den nærmeste under/);
  assert.match(r.notater.join("\n"), /Pluginen er laget for malen 1\.2\.0, men den nyeste taggen i malen er v1\.1\.0/);
});

test("et felt i kunde.yaml som har fått nytt navn i malen, byttes hos kunden med verdiene den har", () => {
  const fil = (felt, navn, github, mal, forv, kommentar) => `type: kunde\nkunde:\n  navn: "Eksempel kommune"\n\n# ${kommentar}\n${felt}:\n  navn: "${navn}"\n  github: "${github}"\n\n# Den som forvalter.\nforvalter:\n  navn: ""\n\nverktoy:\n  mal: "${mal}"\n  forvaltning: "${forv}"\n`;
  const mal = lagMal();
  const versjon = (v, forv, felt, kommentar) => {
    skrivFiler(mal, { VERSION: `${v}\n`, "kunde.yaml": fil(felt, "", "", v, forv, kommentar) });
    g(mal, "add", "-A");
    g(mal, "commit", "-qm", `Malen ${v}`);
    g(mal, "tag", `v${v}`);
  };
  versjon("1.2.0", "0.3.0", "godkjenner", "Den som godkjenner.");
  versjon("1.3.0", "0.4.0", "losningseier", "Løsningseieren: den som eier valgene.");
  const root = tmp();
  // Kunden har fylt ut feltet. Linjene med verdiene står rett under linja malen endrer.
  skrivFiler(root, { ...Object.fromEntries(Object.entries(V2).filter(([, t]) => t !== null)), VERSION: "1.2.0\n", "kunde.yaml": fil("godkjenner", "Kari Eier", "kari-eier", "1.2.0", "0.3.0", "Den som godkjenner.") });
  const r = undersok({ root, mal, kilde: lagMal(), probe: { claude: () => [] } });
  assert.equal(r.mal.feil, undefined, r.mal.feil);
  const kunde = r.mal.endringer.find((e) => e.fil === "kunde.yaml");
  assert.equal(kunde.handling, "slås sammen", "ingen konflikt");
  assert.equal(kunde.tekst.toString(), fil("losningseier", "Kari Eier", "kari-eier", "1.3.0", "0.4.0", "Løsningseieren: den som eier valgene."), "navnet og kommentaren er malens, verdiene er kundens");
  // Et repo som alt har det nye navnet, slås sammen som før.
  skrivFiler(root, { "kunde.yaml": fil("losningseier", "Kari Eier", "kari-eier", "1.2.0", "0.3.0", "Den som godkjenner.") });
  assert.doesNotMatch(undersok({ root, mal, kilde: lagMal(), probe: { claude: () => [] } }).mal.endringer.find((e) => e.fil === "kunde.yaml").tekst.toString(), /godkjenner:/);
});

test("filene står på ulike versjoner: hver fil har basen sin, og filene fra eldre versjoner kommer med", () => {
  const mal = lagMal();
  // 1.2.0 endrer bare README-en; repoet sier 1.1.0, men noen filer står igjen på 1.0.0.
  skrivFiler(mal, { VERSION: "1.2.0\n", "kunde.yaml": KUNDE("1.2.0", "0.3.0"), "README.md": README(["# Malen", "", "Første avsnitt, rettet.", "", "Andre avsnitt, nytt.", "", "Tredje avsnitt."]) });
  g(mal, "add", "-A");
  g(mal, "commit", "-qm", "1.2.0");
  g(mal, "tag", "v1.2.0");
  const root = tmp();
  skrivFiler(root, {
    ...Object.fromEntries(Object.entries(V2).filter(([, t]) => t !== null)),
    "kunde.yaml": KUNDE("1.1.0", "0.2.0", "Testby kommune"),
    ".claude/method.json": LAS("4.0.0"),
    "felles/kilder/kilder.md": V1["felles/kilder/kilder.md"],
  });
  const plan = planMal({ root, malDir: bare(mal), fra: "1.1.0", til: "1.2.0" });
  const h = Object.fromEntries(plan.endringer.map((e) => [e.fil, [e.versjon, e.handling]]));
  assert.deepEqual(h[".claude/method.json"], ["1.0.0", "byttes"], "låsen fra 1.0.0 er bak, også når malen ikke endret den i 1.2.0");
  assert.deepEqual(h["felles/kilder/kilder.md"], ["1.0.0", "byttes"]);
  assert.deepEqual(h["README.md"], ["1.1.0", "byttes"]);
  assert.deepEqual(plan.sjekk, { fra: "4.0.0", til: "4.1.0" });
  assert.match(render({ plugins: { rader: [], funn: [], kommandoer: [] }, notater: [], mal: { ...plan, base: plan.fra } }), /\| `\.claude\/method\.json` \| 1\.0\.0 \| byttes med malens \|/);
});

test("bare sjekken er bak: låsen tas inn alene", () => {
  const malDir = bare(lagMal());
  const root = tmp();
  skrivFiler(root, { ...Object.fromEntries(Object.entries(V2).filter(([, t]) => t !== null)), "kunde.yaml": KUNDE("1.1.0", "0.2.0", "Testby kommune"), ".claude/method.json": LAS("4.0.0") });
  const plan = planMal({ root, malDir, fra: "1.1.0", til: "1.1.0" });
  assert.deepEqual(plan.endringer.map((e) => [e.fil, e.handling]), [[".claude/method.json", "byttes"]]);
});

test("en fil malen har flyttet, slås sammen mot den nye stien, og den gamle tas bort", () => {
  const mal = lagMal();
  g(mal, "mv", "README.md", "LESMEG.md");
  skrivFiler(mal, { VERSION: "1.2.0\n" });
  g(mal, "add", "-A");
  g(mal, "commit", "-qm", "flyttet");
  g(mal, "tag", "v1.2.0");
  const root = lagKunde();
  const plan = planMal({ root, malDir: bare(mal), fra: "1.0.0", til: "1.2.0" });
  const e = plan.endringer.find((x) => x.fil === "LESMEG.md");
  assert.deepEqual([e.fra, e.handling, e.konflikter], ["README.md", "flyttet", 0]);
  assert.equal(plan.endringer.some((x) => x.fil === "README.md"), false);
  skriv(root, plan);
  assert.equal(readFileSync(join(root, "LESMEG.md"), "utf8"), README(["# Malen", "", "Første avsnitt, rettet.", "", "Andre avsnitt.", "", "Tredje avsnitt, med vårt tillegg."]));
  assert.equal(existsSync(join(root, "README.md")), false);
});

test("en binærfil repoet har endret, skrives ikke, og en tom tekst skriver aldri over innhold", () => {
  assert.deepEqual(treveis(Buffer.from("a\0b"), Buffer.from("a"), Buffer.from("c")), { binar: true, konflikter: 0 });
  const mal = lagMal();
  skrivFiler(mal, { "felles/logo.png": Buffer.from([0x89, 0x50, 0, 1, 2]), VERSION: "1.2.0\n" });
  g(mal, "add", "-A");
  g(mal, "commit", "-qm", "logo");
  g(mal, "tag", "v1.2.0");
  skrivFiler(mal, { "felles/logo.png": Buffer.from([0x89, 0x50, 0, 9, 9]), VERSION: "1.3.0\n" });
  g(mal, "add", "-A");
  g(mal, "commit", "-qm", "ny logo");
  g(mal, "tag", "v1.3.0");
  const root = lagKunde();
  skrivFiler(root, { "felles/logo.png": Buffer.from([0x89, 0x50, 0, 7, 7]), "kunde.yaml": KUNDE("1.2.0", "0.1.0", "Testby kommune") });
  const plan = planMal({ root, malDir: bare(mal), fra: "1.2.0", til: "1.3.0" });
  assert.equal(plan.endringer.find((e) => e.fil === "felles/logo.png").handling, "binær");
  const apne = skriv(root, { endringer: [...plan.endringer, { fil: "egen.md", handling: "slås sammen", tekst: Buffer.alloc(0) }] });
  assert.deepEqual(readFileSync(join(root, "felles/logo.png")), Buffer.from([0x89, 0x50, 0, 7, 7]));
  assert.equal(readFileSync(join(root, "egen.md"), "utf8"), "bare vår\n");
  assert.deepEqual(apne.filter((e) => ["binær", "tom"].includes(e.handling)).map((e) => e.fil), ["felles/logo.png", "egen.md"]);
});

test("snapshots/ og reports/ røres aldri, bare README-ene der", () => {
  const mal = lagMal();
  skrivFiler(mal, { "snapshots/README.md": "# Snapshots\n", "snapshots/sandkasse/x.yaml": "fra malen\n", VERSION: "1.2.0\n" });
  g(mal, "add", "-A");
  g(mal, "commit", "-qm", "snapshots");
  g(mal, "tag", "v1.2.0");
  const root = lagKunde();
  const plan = planMal({ root, malDir: bare(mal), fra: "1.0.0", til: "1.2.0" });
  assert.ok(plan.endringer.some((e) => e.fil === "snapshots/README.md"));
  assert.equal(plan.endringer.some((e) => e.fil.startsWith("snapshots/sandkasse")), false);
});

test("konfliktmarkørene stopper før commit; en overskrift med === gjør det ikke", () => {
  const root = tmp();
  g(root, "init", "-q", "-b", "main");
  skrivFiler(root, { "a.md": "Tittel\n======\n", "b.md": "x\n" });
  g(root, "add", "-A");
  g(root, "commit", "-qm", "start");
  skrivFiler(root, { "b.md": "<<<<<<< repoet\nx\n=======\ny\n>>>>>>> malen 1.1.0\n", "c.md": "ny\n" });
  assert.deepEqual(markorer(root), ["b.md"]);
});

test("et worktree regnes som repoet: en plugin installert i hovedrepoet gjelder der", () => {
  const hoved = realpathSync(tmp());
  g(hoved, "init", "-q", "-b", "main");
  g(hoved, "commit", "-q", "--allow-empty", "-m", "start");
  const wt = join(realpathSync(tmp()), "wt");
  g(hoved, "worktree", "add", "-q", "-b", "gren", wt);
  const roots = rotene(wt);
  assert.deepEqual(roots, [realpathSync(wt), hoved]);
  const r = pluginFunn({ liste: [{ id: "solution@neo-forvaltning", version: "1.0.0", scope: "project", projectPath: hoved }], root: wt, roots, paa: ["solution"], marked: { solution: "1.0.0" } });
  assert.deepEqual(r.funn, []);
});

test("dytten er stille i malen selv", () => {
  const root = lagKunde();
  g(root, "init", "-q", "-b", "main");
  g(root, "remote", "add", "origin", "https://github.com/Neo-Systems-AI/neo-forvaltning-mal.git");
  assert.equal(dytt(root, { mal: "9.9.9", sjekk: "9.9.9" }), null);
});

// Config-fila slik malen hadde den, slik malen har den nå (adressen i nettleseren er ny, og produksjonen står tom),
// og slik en kunde har fylt den ut.
const CONFIG_FOR = `{
  "version": 1,
  "hvelv": "<hvelv>",
  "neo": {
    "environments": ["sandkasse", "produksjon"],
    "defaultEnv": "sandkasse",
    "byEnv": {
      "sandkasse": {
        "mcpServer": "neo-sandkasse",
        "url": "https://<neo-adresse>",
        "apiClient": { "clientId": "<klient-id for maskinklienten i sandkassen>" }
      },
      "produksjon": { "mcpServer": "neo-produksjon", "url": "https://<neo-adresse>" }
    }
  }
}
`;
const CONFIG_NAA = `{
  "version": 1,
  "hvelv": "<hvelv>",
  "neo": {
    "environments": ["sandkasse", "produksjon"],
    "defaultEnv": "sandkasse",
    "byEnv": {
      "sandkasse": {
        "mcpServer": "neo-sandkasse",
        "url": "https://<adressen til API-et i Neo>",
        "webUrl": "https://<adressen til Neo i nettleseren>",
        "apiClient": { "clientId": "<klient-id for maskinklienten i sandkassen>" }
      },
      "produksjon": { "mcpServer": "neo-produksjon", "url": "", "webUrl": "" }
    }
  }
}
`;
const CONFIG_KUNDE = `{
  "version": 1,
  "hvelv": "kv-kunde",
  "nokkelPrefiks": "oppdiktet",
  "neo": {
    "environments": ["sandkasse", "produksjon"],
    "defaultEnv": "sandkasse",
    "byEnv": {
      "sandkasse": {
        "mcpServer": "neo-sandkasse",
        "url": "https://api.neo.test",
        "apiClient": { "clientId": "abc123" }
      },
      "produksjon": { "mcpServer": "neo-produksjon", "url": "https://api.neo.test" }
    },
    "iBruk": { "innlogging": ["ENTRA_ID"] }
  },
  "fiks": {
    "miljo": "test",
    "integrasjonId": "00000000-0000-0000-0000-000000000000"
  }
}
`;

test("config-fila slås sammen nøkkel for nøkkel: kundens verdier står, det nye fra malen kommer inn, og ingen konflikt", () => {
  const m = jsonTreveis(Buffer.from(CONFIG_KUNDE), Buffer.from(CONFIG_FOR), Buffer.from(CONFIG_NAA));
  assert.equal(m.konflikter, 0);
  assert.equal(m.tekst.toString("utf8"), `{
  "version": 1,
  "hvelv": "kv-kunde",
  "nokkelPrefiks": "oppdiktet",
  "neo": {
    "environments": ["sandkasse", "produksjon"],
    "defaultEnv": "sandkasse",
    "byEnv": {
      "sandkasse": {
        "mcpServer": "neo-sandkasse",
        "url": "https://api.neo.test",
        "webUrl": "https://<adressen til Neo i nettleseren>",
        "apiClient": { "clientId": "abc123" }
      },
      "produksjon": { "mcpServer": "neo-produksjon", "url": "https://api.neo.test", "webUrl": "" }
    },
    "iBruk": { "innlogging": ["ENTRA_ID"] }
  },
  "fiks": {
    "miljo": "test",
    "integrasjonId": "00000000-0000-0000-0000-000000000000"
  }
}
`, "kundens adresse for produksjonen står, også når den er lik sandkassens: trappa sier fra om det, ikke oppdater");
  // En kunde som ikke har rørt produksjonen, får malens tomme adresse.
  const urort = JSON.parse(jsonTreveis(Buffer.from(CONFIG_KUNDE.replace('"produksjon": { "mcpServer": "neo-produksjon", "url": "https://api.neo.test" }', '"produksjon": { "mcpServer": "neo-produksjon", "url": "https://<neo-adresse>" }')), Buffer.from(CONFIG_FOR), Buffer.from(CONFIG_NAA)).tekst);
  assert.deepEqual(urort.neo.byEnv.produksjon, { mcpServer: "neo-produksjon", url: "", webUrl: "" });
  const egen = '{"version":1,\n "egen": true}\n';
  assert.equal(jsonTreveis(Buffer.from(egen), Buffer.from('{ "version": 1 }'), Buffer.from('{\n  "version": 1\n}\n')).tekst.toString("utf8"), egen, "endrer malen ingenting, står kundens fil som den er");
  assert.equal(jsonTreveis(Buffer.from("{ ikke json"), Buffer.from(CONFIG_FOR), Buffer.from(CONFIG_NAA)), null, "en fil som ikke er JSON, slås sammen linje for linje");
});

test("nøklene i en JSON-fil: fjernet i malen står når kunden har satt den, og en nøkkel kunden har tatt bort, kommer ikke tilbake", () => {
  assert.deepEqual(jsonSammen({ a: 1, gammel: "satt", urort: "x" }, { a: 1, gammel: "før", urort: "x", tattBort: true }, { a: 2, ny: 3, tattBort: true }), { a: 2, gammel: "satt", ny: 3 });
  assert.deepEqual(jsonSammen({ a: "kundens" }, undefined, { a: "malens", b: 1 }), { a: "kundens", b: 1 }, "uten en base står alt kunden har");
  assert.deepEqual(jsonSammen(["a", "kundens"], ["a", "ut"], ["a", "ny"]), ["a", "kundens", "ny"]);
  assert.deepEqual(jsonSammen(["a", "ut"], ["a", "ut"], ["a"]), ["a"]);
  // Innstillingene: kundens plugins står, og en plugin malen legger til, kommer inn.
  const inn = (plugins) => ({ enabledPlugins: Object.fromEntries(plugins.map((x) => [`${x}@neo-forvaltning`, true])) });
  assert.deepEqual(Object.keys(jsonSammen(inn(["forvaltning", "solution", "fiks"]), inn(["forvaltning", "solution"]), inn(["forvaltning", "solution", "monitoring"])).enabledPlugins), ["forvaltning@neo-forvaltning", "solution@neo-forvaltning", "fiks@neo-forvaltning", "monitoring@neo-forvaltning"]);
});

test("planen for malen: config-fila kunden har fylt ut, slås sammen uten konflikt", () => {
  const mal = tmp();
  g(mal, "init", "-q", "-b", "main");
  skrivFiler(mal, { ...V1, ".claude/neo.config.json": CONFIG_FOR });
  g(mal, "add", "-A");
  g(mal, "commit", "-qm", "v1");
  g(mal, "tag", "v1.0.0");
  skrivFiler(mal, { VERSION: "1.1.0\n", "kunde.yaml": KUNDE("1.1.0", "0.2.0"), ".claude/neo.config.json": CONFIG_NAA });
  g(mal, "add", "-A");
  g(mal, "commit", "-qm", "v2");
  g(mal, "tag", "v1.1.0");
  const root = tmp();
  skrivFiler(root, { ...V1, "kunde.yaml": KUNDE("1.0.0", "0.1.0", "Oppdiktet kommune"), ".claude/neo.config.json": CONFIG_KUNDE });
  const plan = planMal({ root, malDir: join(mal, ".git"), fra: "1.0.0", til: "1.1.0" });
  const e = plan.endringer.find((x) => x.fil === ".claude/neo.config.json");
  assert.equal(e.handling, "slås sammen");
  assert.ok(!plan.endringer.some((x) => x.konflikter), "ingen konflikter");
  assert.equal(JSON.parse(e.tekst).neo.byEnv.sandkasse.apiClient.clientId, "abc123");
  rmSync(mal, { recursive: true });
  rmSync(root, { recursive: true });
});
