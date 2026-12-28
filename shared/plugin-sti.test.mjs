import { test } from "node:test";
import assert from "node:assert/strict";
import { installasjonen, main, under, Usage } from "./plugin-sti.mjs";

// Installasjonslista slik Claude Code gir den: flere versjoner av samme plugin side om side.
const CACHE = "/hjem/.claude/plugins/cache/neo-forvaltning";
const inst = (plugin, version, scope, projectPath, mer = {}) => ({ id: `${plugin}@neo-forvaltning`, version, scope, enabled: true, installPath: `${CACHE}/${plugin}/${version}`, ...(projectPath ? { projectPath } : {}), ...mer });
const REPO = "/hjem/kode/kunderepo";
const LISTE = [
  inst("solution", "0.9.0", "project", "/hjem/kode/et-annet-repo"),
  inst("solution", "0.13.5", "project", REPO),
  inst("solution", "0.9.2", "user"),
  inst("forvaltning", "0.9.0", "user"),
  inst("forvaltning", "0.13.0", "user"),
  { id: "solution@en-annen-markedsplass", version: "9.9.9", scope: "user", enabled: true, installPath: "/hjem/annet" },
];
const finn = (plugin, o = {}) => installasjonen({ liste: LISTE, plugin, roots: [REPO], finnes: () => true, ...o });

test("installasjonen som gjelder repoet, ikke den siste mappa i en sortert liste", () => {
  // 0.9.0 står etter 0.13.5 når mappene sorteres som tekst. Repoet har 0.13.5.
  assert.deepEqual(["0.13.5", "0.9.0", "0.9.2"].sort().at(-1), "0.9.2");
  assert.deepEqual(finn("solution"), { plugin: "solution", versjon: "0.13.5", scope: "project", sti: `${CACHE}/solution/0.13.5`, andre: [{ versjon: "0.9.2", scope: "user" }] });
  // Installasjonen i et annet repo gjelder ikke her, selv om den er den eneste for et prosjekt.
  assert.equal(finn("solution", { roots: ["/hjem/kode/et-tredje-repo"] }).versjon, "0.9.2");
  // To for personen: den nyeste versjonen, sammenlignet som versjon og ikke som tekst.
  assert.deepEqual([finn("forvaltning").versjon, finn("forvaltning").andre], ["0.13.0", [{ versjon: "0.9.0", scope: "user" }]]);
  // Et worktree: pluginen står på hovedrepoet.
  assert.equal(installasjonen({ liste: LISTE, plugin: "solution", roots: ["/hjem/kode/kunderepo-wt", REPO], finnes: () => true }).versjon, "0.13.5");
  // Samme plugin i flere scope: local går foran project, project foran user, og managed foran alle.
  const flere = [inst("data", "0.5.0", "user"), inst("data", "0.6.0", "project", REPO), inst("data", "0.5.9", "local", REPO)];
  const valgt = (l) => installasjonen({ liste: l, plugin: "data", roots: [REPO], finnes: () => true });
  assert.deepEqual([valgt(flere).scope, valgt(flere).versjon, valgt(flere).andre], ["local", "0.5.9", [{ versjon: "0.6.0", scope: "project" }, { versjon: "0.5.0", scope: "user" }]]);
  assert.equal(valgt([...flere].reverse()).scope, "local", "uansett rekkefølgen i lista");
  assert.equal(valgt(flere.slice(0, 2)).scope, "project");
  assert.equal(valgt([...flere, inst("data", "0.4.0", "managed")]).scope, "managed");
  // En installasjon som er slått av, gjelder ikke.
  assert.equal(installasjonen({ liste: [inst("solution", "0.14.0", "project", REPO, { enabled: false }), ...LISTE], plugin: "solution", roots: [REPO], finnes: () => true }).versjon, "0.13.5");
});

test("feiltilfellene: ikke installert, mappa mangler, og en sti ut av pluginen", () => {
  assert.equal(finn("krr").feil, "krr@neo-forvaltning er ikke installert for dette repoet. Installer den med «claude plugin install krr@neo-forvaltning --scope project», og kjør på nytt");
  assert.match(finn("solution", { finnes: () => false }).feil, /^solution@neo-forvaltning 0\.13\.5 står i installasjonslista, men mappa \/hjem\/\.claude\/plugins\/cache\/neo-forvaltning\/solution\/0\.13\.5 finnes ikke\. Installer pluginen på nytt/);
  assert.equal(under("/p", "docs/oppskrift.md"), "/p/docs/oppskrift.md");
  for (const del of ["../annen/0.9.0", "/etc/passwd", "docs/../../x", ".."]) assert.throws(() => under("/p", del), Usage, del);
});

test("kommandoen: stien, en fil i pluginen, og installasjonen som JSON", () => {
  const kjor = (argv, finnes = () => true) => {
    const ut = [];
    const kode = main(argv, { log: (l) => ut.push(l), probe: { liste: () => LISTE, roots: [REPO], finnes } });
    return [kode, ut.join("\n")];
  };
  assert.deepEqual(kjor(["solution"]), [0, `${CACHE}/solution/0.13.5`]);
  assert.deepEqual(kjor(["solution", "docs/monstre/README.md"]), [0, `${CACHE}/solution/0.13.5/docs/monstre/README.md`]);
  assert.deepEqual(JSON.parse(kjor(["solution", "--json"])[1]).versjon, "0.13.5");
  assert.throws(() => kjor(["solution", "docs/finnes-ikke.md"], (p) => !p.endsWith("finnes-ikke.md")), /^Error: docs\/finnes-ikke\.md finnes ikke i solution 0\.13\.5/);
  assert.throws(() => kjor(["krr"]), /er ikke installert for dette repoet/);
  assert.throws(() => kjor([]), Usage);
  assert.throws(() => kjor(["solution", "a", "b"]), Usage);
  assert.throws(() => main(["solution"], { probe: { liste: () => { throw new Error("spawn claude ENOENT"); }, roots: [REPO] } }), /claude plugin list svarte ikke: spawn claude ENOENT/);
});
