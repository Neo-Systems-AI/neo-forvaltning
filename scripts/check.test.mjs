import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkMalen, checkMalenJson, run } from "./check.mjs";

const repo = (plugin = {}, extra = {}) => {
  const root = mkdtempSync(join(tmpdir(), "check-"));
  mkdirSync(join(root, ".claude-plugin"));
  mkdirSync(join(root, "plugins/p/.claude-plugin"), { recursive: true });
  writeFileSync(join(root, ".claude-plugin/marketplace.json"), JSON.stringify({ name: "m", owner: {}, plugins: [{ name: "p", source: "./plugins/p", version: "1.0.0" }] }));
  writeFileSync(join(root, "plugins/p/.claude-plugin/plugin.json"), JSON.stringify({ name: "p", description: "d", version: "1.0.0", license: "MIT", ...plugin }));
  writeFileSync(join(root, "plugins/p/neo-config.keys.json"), JSON.stringify({ plugin: "p", keys: [] }));
  for (const [f, t] of Object.entries(extra)) writeFileSync(join(root, f), t);
  return root;
};

test("nøkkelfila beskriver bare nøkler, og kopiene fra shared/ er de importene krever, like shared/", () => {
  const root = repo();
  writeFileSync(join(root, "plugins/p/neo-config.keys.json"), JSON.stringify({ plugin: "q", neo: true, env: {}, keys: [{ path: "x" }] }));
  mkdirSync(join(root, "shared"), { recursive: true });
  mkdirSync(join(root, "plugins/p/scripts/lib"), { recursive: true });
  writeFileSync(join(root, "shared/a.mjs"), 'import { b } from "./b.mjs";\n');
  writeFileSync(join(root, "shared/b.mjs"), "export const b = 1;\n");
  writeFileSync(join(root, "plugins/p/scripts/x.mjs"), 'import { b } from "./lib/a.mjs";\nimport "./lib/borte.mjs";\n');
  writeFileSync(join(root, "plugins/p/scripts/lib/a.mjs"), "// gammel\n");
  writeFileSync(join(root, "plugins/p/scripts/lib/ubrukt.mjs"), "// ingen importerer den\n");
  const msgs = run(root).filter((x) => x.check === "config").map((x) => `${x.file}: ${x.message}`).sort();
  assert.deepEqual(msgs, [
    "plugins/p/neo-config.keys.json: Hver nøkkel har path og doc: {\"path\":\"x\"}",
    "plugins/p/neo-config.keys.json: Nøkkelfila beskriver bare nøkler (neo, neoApi, keys, nokler), ikke env",
    "plugins/p/neo-config.keys.json: plugin er «q», mappa er «p»",
    "plugins/p/scripts/lib/a.mjs: Ikke lik shared/a.mjs. Kjør node scripts/sync-shared.mjs",
    "plugins/p/scripts/lib/b.mjs: Ikke lik shared/b.mjs. Kjør node scripts/sync-shared.mjs",
    "plugins/p/scripts/lib/ubrukt.mjs: Ingen skript eller skill i pluginen bruker den. Kjør node scripts/sync-shared.mjs",
    "plugins/p: Importerer lib/borte.mjs, som ikke finnes i shared/",
  ]);
});

test("beskrivelsen står ett sted: i plugin.json, ikke i marketplace.json", () => {
  const root = repo();
  writeFileSync(join(root, ".claude-plugin/marketplace.json"), JSON.stringify({ name: "m", owner: {}, plugins: [{ name: "p", source: "./plugins/p", description: "d", version: "1.0.0" }] }));
  assert.deepEqual(run(root).map((x) => x.message), ["p: beskrivelsen står i plugin.json; ta den bort fra marketplace.json, så den står ett sted"]);
});

test("en henvisning til en skill som ikke finnes, stoppes i alle filer, også i skriptene; et scope er ikke en skill", () => {
  const root = repo();
  mkdirSync(join(root, "plugins/p/skills/finnes"), { recursive: true });
  mkdirSync(join(root, "plugins/p/scripts"), { recursive: true });
  mkdirSync(join(root, "plugins/p/docs"), { recursive: true });
  writeFileSync(join(root, "plugins/p/skills/finnes/SKILL.md"), "# Finnes\n");
  writeFileSync(join(root, "plugins/p/scripts/x.mjs"), 'throw new Error("Se /p:env");\nconst ok = "/p:finnes";\n');
  writeFileSync(join(root, "plugins/p/README.md"), "| `p:finnes` | ok |\n| `p:borte` | borte |\n");
  writeFileSync(join(root, "plugins/p/docs/a.md"), "Scopet `p:serviceowner` og `p:events.subscribe` er ikke skills.\n");
  const msgs = run(root).filter((x) => x.check === "skills").map((x) => `${x.file}:${x.line} ${x.message}`).sort();
  assert.deepEqual(msgs, ["plugins/p/README.md:2 Viser til p:borte, som ikke er en skill i p", "plugins/p/scripts/x.mjs:1 Viser til p:env, som ikke er en skill i p"]);
});

test("et rent repo har ingen funn", () => assert.deepEqual(run(repo()), []));
test("ulik versjon og manglende lisens stoppes", () => {
  const checks = run(repo({ version: "1.1.0", license: undefined })).map((x) => x.check).sort();
  assert.deepEqual(checks, ["manifests", "versions"]);
});
test("en intern vert stoppes med linja", () => {
  const [x] = run(repo({}, { "README.md": "ok\nse https://example.ghe.com/x\n" }));
  assert.equal(x.check, "public");
  assert.equal(x.line, 2);
});

test("en lenke eller en regel i dokumentasjonen til en plugin som ikke finnes, stoppes", () => {
  const root = repo();
  mkdirSync(join(root, "plugins/solution/docs/monstre"), { recursive: true });
  mkdirSync(join(root, "plugins/p/docs"), { recursive: true });
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, "plugins/p/docs/a.md"), "# A\n\n## Det som legges i hvelvet\n");
  writeFileSync(join(root, "docs/README.md"), "[A](../plugins/p/docs/a.md) og [X](../plugins/x/docs/x.md)\n");
  writeFileSync(join(root, "plugins/solution/docs/monstre/01-sak.md"), "## en-regel Regelen\n\n```yaml\nid: en-regel\n```\n");
  writeFileSync(join(root, "plugins/solution/docs/monstre/02-status.md"), [
    "krever: [01-sak.md#en-regel, 01-sak.md#borte]",
    "Se [A](../../../p/docs/a.md#det-som-legges-i-hvelvet) og [B](../../../p/docs/b.md) og [C](../../../p/docs/a.md#mangler).",
  ].join("\n"));
  const msgs = run(root).filter((x) => x.check === "docs").map((x) => x.message);
  assert.deepEqual(msgs.sort(), [
    "Lenken peker på #mangler, som ikke er en overskrift i ../../../p/docs/a.md",
    "Lenken peker på ../../../p/docs/b.md, som ikke finnes",
    "Lenken peker på ../plugins/x/docs/x.md, som ikke finnes",
    "Regelen 01-sak.md#borte finnes ikke",
  ]);
});

test("en skill med en dato stoppes; en henvisning til en annen skill er lov", () => {
  const root = repo();
  mkdirSync(join(root, "plugins/p/skills/a"), { recursive: true });
  mkdirSync(join(root, "plugins/p/skills/b"), { recursive: true });
  writeFileSync(join(root, "plugins/p/skills/b/SKILL.md"), "# B\n");
  writeFileSync(join(root, "plugins/p/skills/a/SKILL.md"), "Kjør /p:b etterpå.\nSe p:a og x:b, og mcp__neo:verktoy.\nAvgjort 2026-11-25.\n");
  const msgs = run(root).filter((x) => x.check === "skills").map((x) => `${x.line}: ${x.message}`);
  assert.equal(msgs.length, 1);
  assert.match(msgs[0], /^3: En dato/);
});

test("et skript som sammenligner process.argv[1] med seg selv uten å løse opp symlenkene, stoppes", () => {
  const root = repo();
  mkdirSync(join(root, "plugins/p/scripts"), { recursive: true });
  writeFileSync(join(root, "plugins/p/scripts/a.mjs"), "if (process.argv[1] === fileURLToPath(import.meta.url)) main();\n");
  writeFileSync(join(root, "plugins/p/scripts/b.mjs"), "if (import.meta.url === `file://${process.argv[1]}`) main();\n");
  writeFileSync(join(root, "plugins/p/scripts/c.mjs"), "if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) main();\n");
  assert.deepEqual(run(root).filter((x) => x.check === "inngang").map((x) => `${x.file}:${x.line}`), ["plugins/p/scripts/a.mjs:1", "plugins/p/scripts/b.mjs:1"]);
});

test("en nøkkel i hvelvet har et fast navn (<system>--<navn>) og doc, og en nøkkel til feilsøking er valgfri", () => {
  const root = repo();
  const nokler = [
    { navn: "p--a", doc: "d" },
    { navn: "p--<klient>-nokkel", fil: true, valgfri: true, formal: "feilsoking", doc: "d" },
    { navn: "p.b", doc: "d" },
    { navn: "p--c", formal: "feilsoking", doc: "d" },
  ];
  writeFileSync(join(root, "plugins/p/neo-config.keys.json"), JSON.stringify({ plugin: "p", keys: [], nokler }));
  const tekst = 'Hver nøkkel i hvelvet har navn (<system>--<navn>, med <klient> eller <miljø> der det varierer) og doc, og ellers bare valgfri, fil og formal (bare "feilsoking", og da er den valgfri): ';
  assert.deepEqual(run(root).map((x) => x.message), [`${tekst}{"navn":"p.b","doc":"d"}`, `${tekst}{"navn":"p--c","formal":"feilsoking","doc":"d"}`]);
});

test("malen.json er ikke eldre enn malen på main, og sjekken finnes i check/", async () => {
  const root = repo();
  mkdirSync(join(root, "plugins/forvaltning"), { recursive: true });
  mkdirSync(join(root, "check"), { recursive: true });
  writeFileSync(join(root, "check/package.json"), JSON.stringify({ version: "4.5.0" }));
  writeFileSync(join(root, "plugins/forvaltning/malen.json"), JSON.stringify({ mal: "0.10.1", sjekk: "4.6.0" }));
  assert.deepEqual(checkMalenJson(root).map((x) => x.message), ["sjekk er 4.6.0, men check/ er 4.5.0. Sett sjekk til versjonen malen låser"]);
  writeFileSync(join(root, "plugins/forvaltning/malen.json"), JSON.stringify({ mal: "0.10.1", sjekk: "4.4.1" }));
  const mal = (version, sjekk) => async (fil) => (fil === "VERSION" ? `${version}\n` : `{ "check": "…/sjekk-v${sjekk}/…" }`);
  assert.deepEqual((await checkMalen(root, mal("0.10.2", "4.5.0"))).map((x) => x.message), [
    "mal er 0.10.1, men malen er på 0.10.2. Sett mal til 0.10.2, og bump forvaltning",
    "sjekk er 4.4.1, men malen låser 4.5.0. Sett sjekk til 4.5.0, og bump forvaltning",
  ]);
  assert.deepEqual(await checkMalen(root, mal("0.10.0", "4.4.1")), [], "pluginen kan være laget for en mal som er på vei");
  assert.match((await checkMalen(root, mal("0.10.0", "4.4.1"), async (t) => t !== "v0.10.0"))[0].message, /taggen v0\.10\.0 finnes ikke/);
});
