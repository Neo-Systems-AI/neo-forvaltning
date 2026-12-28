import { test } from "node:test";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { enabled, host, likeAdresser, render, report, rows, tokenFeil, trappa } from "./check-setup.mjs";

// Manifestene leses fra pluginene i dette repoet, ikke fra markedsplassen på maskinen.
process.env.NEO_FORVALTNING_MANIFESTER = fileURLToPath(new URL("../..", import.meta.url));

const repo = (files) => {
  const root = mkdtempSync(join(tmpdir(), "oppsett-"));
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), typeof t === "string" ? t : JSON.stringify(t));
  }
  return root;
};

test("pluginene som er på, er de fra markedsplassen i settings.json og settings.local.json", () => {
  const root = repo({
    ".claude/settings.json": { enabledPlugins: { "forvaltning@neo-forvaltning": true, "krr@neo-forvaltning": true, "annen@et-annet-sted": true } },
    ".claude/settings.local.json": { enabledPlugins: { "krr@neo-forvaltning": false, "data@neo-forvaltning": true } },
  });
  assert.deepEqual(enabled(root), ["data", "forvaltning"]);
});

test("hver nøkkel med kilden, MCP-serveren eller maskinklienten, klienten en plugin viser til, og nøklene i hvelvet med de faste navnene; det påkrevde som mangler, er rødt", () => {
  const root = repo({ ".mcp.json": { mcpServers: { "neo-sandkasse": {}, "neo-produksjon": {} } } });
  const neo = { environments: ["sandkasse", "produksjon"], defaultEnv: "sandkasse", byEnv: { sandkasse: { mcpServer: "neo-sandkasse", url: "https://neo.test" }, produksjon: { mcpServer: "neo-produksjon", url: "https://<neo-adresse>" } } };
  const data = { version: 1, hvelv: "kv-kunde", neo, krr: { miljo: "test", klient: "krr" }, maskinporten: { miljo: "test", klienter: { krr: { clientId: "c" }, fiks: { clientId: "f" } } } };
  const bad = (plugin, d = data) => rows(d, plugin).filter((x) => !x.ok).map((x) => x.path);
  // Det som står på en type, er påkrevd når typen er i bruk: en peker i oppsettet, eller neo.iBruk i config-fila.
  const bruker = (typer, d = data) => ({ ...d, neo: { ...neo, iBruk: { integrasjoner: typer } } });
  assert.deepEqual(bad("krr"), []);
  assert.deepEqual(bad("krr", bruker(["KRR"])), ["maskinporten.klienter.krr.scopes"], "klienten i config-fila mangler scopene manifestet krever");
  assert.match(rows(bruker(["KRR"]), "krr").find((x) => x.scopes).doc, /Klienten mangler scopene krr:global\/kontaktinformasjon\.read, krr:global\/digitalpost\.read, som KRR krever/);
  const medScopes = { ...data, maskinporten: { miljo: "test", klienter: { krr: { clientId: "c", scopes: ["krr:global/kontaktinformasjon.read", "krr:global/digitalpost.read"] } } } };
  assert.deepEqual(bad("krr", bruker(["KRR"], medScopes)), []);
  assert.deepEqual(rows(data, "maskinporten").filter((x) => x.nokkel).map((x) => [x.nokkel, x.required, x.formal]), [["maskinporten--krr-nokkel", false, "feilsoking"], ["maskinporten--fiks-nokkel", false, "feilsoking"]], "feilsøkingsnøkkelen per klient er valgfri");
  assert.deepEqual(bad("krr", { ...data, krr: { miljo: "test", klient: "borte" } }), ["maskinporten.klienter.borte"]);
  assert.deepEqual(bad("documaster"), [], "en plugin som er på, er ikke i bruk av den grunn");
  assert.deepEqual(bad("documaster", bruker(["DOCUMASTER"])), ["documaster.utsteder", "documaster.apiUrl", "documaster.clientId", "documaster.scope"], "token-adressen kreves først når utstederen er Documaster selv");
  assert.deepEqual(bad("documaster", bruker(["DOCUMASTER"], { ...data, documaster: { utsteder: "documaster" } })), ["documaster.apiUrl", "documaster.tokenUrl", "documaster.clientId", "documaster.scope"]);
  assert.deepEqual(bad("documaster", bruker(["DOCUMASTER"], { ...data, documaster: { utsteder: "entra" } })), ["documaster.apiUrl", "documaster.clientId", "documaster.scope"]);
  assert.deepEqual(bad("entra", bruker(["DOCUMASTER"], { ...data, documaster: { utsteder: "entra" } })), ["entra.tenantId"], "tenanten er påkrevd hos utstederen når en klient i bruk er utstedt der");
  assert.deepEqual(bad("entra"), [], "og ikke ellers");
  assert.deepEqual(bad("fiks", { ...data, fiks: { miljo: "test", integrasjon: "i" } }), [], "en verdi som er satt, gjør ikke typen til i bruk");
  assert.deepEqual(bad("fiks", bruker(["KS_FIKS"], { ...data, fiks: { miljo: "test" } })), ["fiks.klient"], "KS_FIKS er i bruk, så klienten til typen er påkrevd");
  assert.deepEqual(bad("documaster", bruker(["DOCUMASTER"], { ...data, hvelv: undefined })).at(-1), "nøkkel documaster--client-secret", "uten hvelv kan nøkkelen ikke finnes");
  assert.deepEqual(bad("altinn", { ...data, hvelv: undefined }), [], "en valgfri nøkkel kan mangle");
  assert.deepEqual(bad("finnes-ikke"), ["finnes-ikke"]);
  assert.equal(rows(data, "monitoring").find((x) => x.path === "monitoring.window").source, "plugin-standard");
  assert.deepEqual(rows(data, "forvaltning").filter((x) => x.path.startsWith("forvaltning.")).map((x) => [x.path, x.value]), [["forvaltning.oppsettDir", "oppsett"], ["forvaltning.snapshotDir", "snapshots"], ["forvaltning.reportsDir", "reports"]]);
  assert.deepEqual(bad("monitoring", { ...data, neo: { ...neo, byEnv: { sandkasse: { mcpServer: "neo-sandkasse" }, produksjon: { url: "https://neo.test" } } } }), ["neo.byEnv.produksjon.mcpServer"], "monitoring går gjennom MCP");
  assert.deepEqual(bad("solution"), ["neo.byEnv.sandkasse.apiClient.clientId"], "solution kaller Neo med maskinklienten i sandkassen, ikke MCP");
  const medKlient = { ...data, neo: { ...neo, byEnv: { ...neo.byEnv, sandkasse: { url: "https://neo.test", apiClient: { clientId: "k" } } } } };
  assert.deepEqual(bad("forvaltning", medKlient), []);
  assert.equal(rows(medKlient, "forvaltning").find((x) => x.nokkel).value, "kv-kunde/neo--sandkasse-klient");
  assert.equal(rows(data, "solution").find((x) => x.path === "neo.byEnv.produksjon.url").source, "usatt", "en plassholder er ikke en adresse");
  const r = report(root, { data, plugins: ["solution"] });
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.miljoer.map((m) => [m.miljo, m.mcpServer, m.iRepoet]), [["sandkasse", "neo-sandkasse", true], ["produksjon", "neo-produksjon", true]]);
  const annen = { version: 1, neo: { environments: ["sandkasse"], byEnv: { sandkasse: { mcpServer: "annen" } } } };
  assert.equal(report(root, { data: annen, plugins: [] }).problems.length, 1, "ingen plugins er på");
  assert.deepEqual(report(root, { data: annen, plugins: ["forvaltning", "solution"] }).problems, [], "forvaltning og solution trenger ikke MCP-serveren");
  assert.match(report(root, { data: annen, plugins: ["monitoring"] }).problems[0], /MCP-serveren annen \(sandkasse\) står ikke i .mcp.json/);
});

// Trappa med verden byttet ut: verktøyene, innloggingene, hvelvet og Neo svarer det testen sier.
const verden = ({ mangler = [], ute = [], nokler = ["neo--sandkasse-klient"], origin = "git@ghe.eksempel.test:kunde/oppsett.git", token = true, installert = null, malen = { mal: "0.10.0", sjekk: "4.5.0" } } = {}) => {
  const kall = [];
  return {
    kall,
    probe: {
      cmd: (name, args) => {
        kall.push([name, ...args]);
        if (mangler.includes(name)) return { ok: false, out: "ENOENT" };
        if (name === "git" && args.includes("get-url")) return origin ? { ok: true, out: origin } : { ok: false, out: "No such remote" };
        if (name === "gh" && args[0] === "auth") return ute.includes("gh") ? { ok: false, out: "not logged in" } : { ok: true, out: "  ✓ Logged in to ghe.eksempel.test account forvalter" };
        return { ok: true, out: `${name} 1.0` };
      },
      az: (args) => (mangler.includes("az") ? { ok: false, out: "ENOENT" } : args[0] === "account" && ute.includes("az") ? { ok: false, out: "Please run az login" } : { ok: true, out: args[0] === "account" ? "forvalter@eksempel.test" : "2.80.0" }),
      keyNames: () => new Set(nokler),
      token: async () => {
        if (!token) throw new Error("Neo avslo tokenet");
        return { scope: "workflow:read" };
      },
      environment: async () => ({ integrations: [], mailboxes: [] }),
      node: () => "22.1.0",
      plugins: () => ({ liste: installert ?? ["forvaltning", "solution"].map((p) => ({ id: `${p}@neo-forvaltning`, version: "1.0.0", scope: "user" })), marked: { forvaltning: "1.0.0", solution: "1.0.0" } }),
      malen: () => malen,
    },
  };
};

const ferdig = (extra = {}) => {
  const root = repo({
    ".claude/settings.json": { enabledPlugins: { "forvaltning@neo-forvaltning": true, "solution@neo-forvaltning": true } },
    ".claude/neo.config.json": { version: 1, hvelv: "kv-kunde", neo: { environments: ["sandkasse", "produksjon"], defaultEnv: "sandkasse", byEnv: { sandkasse: { url: "https://neo.test", apiClient: { clientId: "k" } }, produksjon: { url: "https://neo.test" } } } },
    "kunde.yaml": "type: kunde\nkunde: { navn: Oppdiktet kommune, organisasjonsnummer: \"\" }\nlosningseier: { navn: G, github: g }\nforvalter: { navn: F, github: f }\nverktoy: { mal: \"0.10.0\", forvaltning: \"0.9.0\" }\n",
    "felles/kilder/kilder.md": "| Id | Hva |\n|---|---|\n| E1 | Intervjuet ved start |\n",
    ...extra,
  });
  execFileSync("git", ["init", "-q", root]);
  return realpathSync(root);
};

test("trappa har trinnene i fast rekkefølge, og er grønn når alt er på plass; det skriptet ikke ser, sjekkes av start", async () => {
  const v = verden();
  const t = await trappa({ root: ferdig(), probe: v.probe });
  assert.deepEqual(t.map((x) => [x.nr, x.id, x.status]), [
    [1, "verktoy", "ok"],
    [2, "innlogging", "ok"],
    [3, "repo", "ok"],
    [4, "maskinklient", "ok"],
    [5, "mcp", "ok"],
    [6, "kilder", "ok"],
  ], "trappa slutter på kildene: integrasjonene er ikke et trinn");
  assert.deepEqual(t.flatMap((x) => x.rader.filter((r) => r.status === "start").map((r) => r.hva)), ["Neo i nettleseren", "Koblingene til kildene"]);
  assert.ok(v.kall.some((k) => k.join(" ") === "gh auth status --hostname ghe.eksempel.test"), "gh sjekkes mot verten der origin ligger");
  assert.match(render(t), /Trappa er grønn: repoet er klart til å jobbe i\./);
});

test("et rødt trinn har én neste handling, fra den første røde raden", async () => {
  const t = await trappa({ root: ferdig(), probe: verden({ mangler: ["gh"], ute: ["az"] }).probe });
  const by = Object.fromEntries(t.map((x) => [x.id, x]));
  assert.equal(by.verktoy.status, "rod");
  assert.match(by.verktoy.neste, /^Installer gh: https:\/\/cli\.github\.com/);
  assert.match(by.innlogging.neste, /Installer gh først/);
  assert.equal(by.maskinklient.neste, "az login, i tenanten til hvelvet kv-kunde", "az venter til hvelvet er kjent, i trinn 4");
  assert.ok(!by.innlogging.rader.some((r) => r.hva === "az"));
  assert.match(render(t), /Første røde trinn: 1\. Verktøyene/);
  const ute = await trappa({ root: ferdig(), probe: verden({ ute: ["gh"] }).probe });
  assert.equal(ute.find((x) => x.id === "innlogging").neste, "gh auth login --hostname ghe.eksempel.test");
});

test("node under 22 er rødt", async () => {
  const v = verden();
  const t = await trappa({ root: ferdig(), probe: { ...v.probe, node: () => "20.11.0" } });
  assert.match(t[0].neste, /Node\.js 22/);
});

test("uten repo er trinn 3 rødt, og trinnene som bygger på det, sier det", async () => {
  const t = await trappa({ root: null, probe: verden().probe });
  const by = Object.fromEntries(t.map((x) => [x.id, x]));
  assert.match(by.repo.neste, /\/forvaltning:start/);
  assert.equal(by.maskinklient.neste, "Rett trinn 3 først");
  assert.equal(by.kilder.status, "rod");
  assert.equal(by.innlogging.rader[0].hva, "gh", "uten origin er det ingen vert å sjekke mot");
});

test("kunde.yaml fra malen, uten origin og uten kilder, er rødt med det som retter det", async () => {
  const root = ferdig({ "kunde.yaml": "type: kunde\nkunde: { navn: Eksempel kommune }\nlosningseier: { navn: G }\nforvalter: { navn: F }\nverktoy: { mal: \"0.10.0\", forvaltning: \"0.9.0\" }\n", "felles/kilder/kilder.md": "| Id | Hva |\n|---|---|\n" });
  const t = await trappa({ root, probe: verden({ origin: null }).probe });
  const by = Object.fromEntries(t.map((x) => [x.id, x]));
  assert.match(by.repo.neste, /^git remote add origin/);
  assert.equal(by.repo.rader.find((r) => r.hva === "kunde.yaml er fylt ut").verdi, "kunde.navn er ikke fylt ut");
  assert.match(by.kilder.neste, /Intervjuet er den første kilden/);
});

test("et repo med det gamle feltet godkjenner sendes til oppdateringen, ikke til intervjuet", async () => {
  const gammelt = "type: kunde\nkunde: { navn: Oppdiktet kommune }\ngodkjenner: { navn: G, github: g }\nforvalter: { navn: F, github: f }\nverktoy: { mal: \"0.10.0\", forvaltning: \"0.9.0\" }\n";
  const rad = (await trappa({ root: ferdig({ "kunde.yaml": gammelt }), probe: verden().probe })).find((x) => x.id === "repo").rader.find((r) => r.hva === "kunde.yaml er fylt ut");
  assert.equal(rad.status, "rod");
  assert.match(rad.verdi, /godkjenner|losningseier/);
  assert.equal(rad.handling, "Repoet er på en eldre mal: /forvaltning:oppdater tar inn malen, og gir feltet det nye navnet");
  // Et felt som bare mangler en verdi, er fortsatt intervjuets.
  const tomt = (await trappa({ root: ferdig({ "kunde.yaml": "type: kunde\nkunde: { navn: Eksempel kommune }\nlosningseier: { navn: G }\nforvalter: { navn: F }\nverktoy: { mal: \"0.10.0\", forvaltning: \"0.9.0\" }\n" }), probe: verden().probe })).find((x) => x.id === "repo").rader.find((r) => r.hva === "kunde.yaml er fylt ut");
  assert.equal(tomt.handling, "Intervjuet fyller ut kunde.yaml: /forvaltning:start");
});

test("en åpen etablering står i trappa før den er grønn: greina på origin, med eller uten PR", async () => {
  const { etableringsgreinene, erEtablering } = await import("./check-setup.mjs");
  assert.deepEqual(["etablering", "etablering/runde-2", "etableringen", "x/etablering", "etablering/", "main"].filter(erEtablering), ["etablering", "etablering/runde-2"]);
  const A = "a".repeat(40);
  const B = "b".repeat(40);
  const C = "c".repeat(40);
  // origin svarer: greinene derfra. En grein som alt er merget inn i main, er ikke åpen.
  const git = ({ fjern = true, merget = [] } = {}) => (name, args) => {
    if (args.includes("ls-remote")) return fjern ? { ok: true, out: `${A}\trefs/heads/etablering/ny-kunde\n${B}\trefs/heads/etablering/ferdig` } : { ok: false, out: "Could not resolve host" };
    if (args.includes("for-each-ref")) return { ok: true, out: `${C} refs/remotes/origin/etablering\n${C} refs/remotes/origin/etablering-gammel` };
    if (args.includes("merge-base")) return { ok: merget.includes(args[args.indexOf("--is-ancestor") + 1]), out: "" };
    return { ok: true, out: "" };
  };
  assert.deepEqual(etableringsgreinene("/repo", git()), { fraOrigin: true, greiner: ["etablering/ferdig", "etablering/ny-kunde"] });
  assert.deepEqual(etableringsgreinene("/repo", git({ merget: [B] })).greiner, ["etablering/ny-kunde"]);
  // origin svarer ikke: det som sist ble hentet.
  assert.deepEqual(etableringsgreinene("/repo", git({ fjern: false })), { fraOrigin: false, greiner: ["etablering"] });

  // Trappa: raden er gul med greina å bytte til, også når kunde.yaml ikke er fylt ut ennå.
  const v = verden();
  const cmd = (name, args) => {
    if (name === "git" && args.includes("ls-remote")) return { ok: true, out: `${A}\trefs/heads/etablering/ny-kunde` };
    if (name === "git" && args.includes("merge-base")) return { ok: false, out: "" };
    if (name === "git" && args.includes("symbolic-ref")) return { ok: true, out: "main" };
    return v.probe.cmd(name, args);
  };
  const ny = ferdig({ "kunde.yaml": "type: kunde\nkunde: { navn: Eksempel kommune }\nlosningseier: { navn: G }\nforvalter: { navn: F }\nverktoy: { mal: \"0.10.0\", forvaltning: \"0.9.0\" }\n" });
  const repoTrinn = (await trappa({ root: ny, probe: { ...v.probe, cmd } })).find((x) => x.id === "repo");
  const rad = repoTrinn.rader.find((r) => r.hva.startsWith("Etableringen er åpen"));
  assert.deepEqual([rad.hva, rad.status, rad.handling], ["Etableringen er åpen på greina etablering/ny-kunde", "gul", "Fortsett der: git switch etablering/ny-kunde"]);
  assert.equal(repoTrinn.status, "rod", "trappa er ikke grønn ennå, og raden står der likevel");
  // Står økta på greina, er raden grønn.
  const paa = (await trappa({ root: ferdig(), probe: { ...v.probe, cmd: (n, a) => (n === "git" && a.includes("symbolic-ref") ? { ok: true, out: "etablering/ny-kunde" } : cmd(n, a)) } })).find((x) => x.id === "repo").rader.find((r) => r.hva === "Etableringen er åpen");
  assert.deepEqual([paa.status, paa.verdi], ["ok", "du står på greina etablering/ny-kunde"]);
  // Ingen grein: ingen rad.
  assert.equal((await trappa({ root: ferdig(), probe: v.probe })).find((x) => x.id === "repo").rader.some((r) => r.hva.startsWith("Etableringen")), false);
});

test("maskinklienten og nøklene: det som mangler i hvelvet, og et token Neo avslår, er rødt", async () => {
  const mangler = await trappa({ root: ferdig(), probe: verden({ nokler: [] }).probe });
  const mk = mangler.find((x) => x.id === "maskinklient");
  assert.equal(mk.rader.find((r) => r.hva === "Nøklene i hvelvet").verdi, "mangler neo--sandkasse-klient");
  assert.match(mk.neste, /^Personen limer inn verdien i en terminal: node "\/.+\/scripts\/nokler\.mjs" sett neo--sandkasse-klient/, "kommandoen har den absolutte stien");
  assert.ok(!mk.rader.some((r) => r.hva === "Neo godtar maskinklienten"), "uten nøkkelen spørres ikke Neo");
  const avslatt = await trappa({ root: ferdig(), probe: verden({ token: false }).probe });
  assert.equal(avslatt.find((x) => x.id === "maskinklient").rader.at(-1).verdi, "Neo avslo tokenet");
});

test("integrasjonene er ikke et trinn: et system som mangler alt, gjør ikke trappa rød, og trinn 4 krever bare nøkkelen til maskinklienten", async () => {
  const root = ferdig({
    ".claude/settings.json": { enabledPlugins: { "forvaltning@neo-forvaltning": true, "solution@neo-forvaltning": true, "documaster@neo-forvaltning": true } },
    "oppsett/workflows/a.yaml": "steps:\n  - integration: \"ref:integration:DOCUMASTER/Arkiv\"\n",
  });
  const t = await trappa({ root, probe: verden().probe });
  assert.deepEqual(t.map((x) => x.status), ["ok", "ok", "ok", "ok", "ok", "ok"], "documaster--client-secret, verdiene og integrasjonen mangler, men det viser integrasjonene");
  assert.ok(!t.some((x) => x.id === "systemer"));
  assert.doesNotMatch(render(t), /trinn 7|Documaster/);
});

test("MCP-koblingen trengs bare for monitoring og data", async () => {
  const root = ferdig({
    ".claude/settings.json": { enabledPlugins: { "forvaltning@neo-forvaltning": true, "solution@neo-forvaltning": true, "monitoring@neo-forvaltning": true, "krr@neo-forvaltning": true } },
  });
  const t = await trappa({ root, probe: verden().probe });
  const by = Object.fromEntries(t.map((x) => [x.id, x]));
  assert.equal(by.mcp.status, "rod");
  assert.match(by.mcp.neste, /neo\.byEnv\.sandkasse\.mcpServer/);
  assert.ok(by.mcp.rader.some((r) => r.hva === "Innloggingen med /mcp" && r.status === "start"));
});

test("det som bør rettes ved kilden til manifestene, er en gul rad i trinn 3", async () => {
  const merknader = () => [{ tekst: "Markedsplassen på maskinen er eldre enn manifestene", handling: "/forvaltning:oppdater" }];
  const t = await trappa({ root: ferdig(), probe: { ...verden().probe, merknader } });
  const repoTrinn = t.find((x) => x.id === "repo");
  assert.equal(repoTrinn.status, "ok", "gult stopper ikke trappa");
  assert.deepEqual(repoTrinn.rader.filter((r) => r.status === "gul").map((r) => [r.hva, r.handling]), [["Markedsplassen på maskinen er eldre enn manifestene", "/forvaltning:oppdater"]]);
});

test("verten origin ligger på, fra https og ssh", () => {
  assert.equal(host("https://github.com/eier/repo.git"), "github.com");
  assert.equal(host("git@kunde.ghe.example:eier/repo.git"), "kunde.ghe.example");
  assert.equal(host("ssh://git@github.com/eier/repo"), "github.com");
  assert.equal(host(""), null);
});

test("trinn 3: det som er bak, og en plugin som ikke står i installasjonslista, er gult og sier hva som retter det", async () => {
  const root = ferdig();
  const installert = [
    { id: "forvaltning@neo-forvaltning", version: "0.9.0", scope: "project", projectPath: root },
    { id: "forvaltning@neo-forvaltning", version: "1.0.0", scope: "user" },
  ];
  const t = await trappa({ root, probe: verden({ installert, malen: { mal: "0.10.1", sjekk: "4.5.0" } }).probe });
  const repoTrinn = t.find((x) => x.id === "repo");
  assert.equal(repoTrinn.status, "ok", "gult alene gjør ikke trinnet rødt");
  assert.deepEqual(repoTrinn.rader.filter((r) => r.status === "gul").map((r) => [r.hva, r.verdi ?? null, r.handling]), [
    ["solution@neo-forvaltning er på i .claude/settings.json, men står ikke i installasjonslista (claude plugin list)", null, "claude plugin install solution@neo-forvaltning --scope project"],
    ["forvaltning@neo-forvaltning er 0.9.0 (project), markedsplassen har 1.0.0", null, "/forvaltning:oppdater"],
    ["forvaltning@neo-forvaltning er installert flere steder med ulike versjoner: 0.9.0 (project), 1.0.0 (user)", null, "/forvaltning:oppdater"],
    ["Repoet følger pluginen", "malen: repoet 0.10.0, pluginen 0.10.1", "/forvaltning:oppdater"],
  ]);
  assert.match(render(t), /⚠️ Repoet følger pluginen \(malen: repoet 0\.10\.0, pluginen 0\.10\.1\) → \/forvaltning:oppdater/);
  const iTakt = await trappa({ root, probe: verden().probe });
  assert.deepEqual(iTakt.find((x) => x.id === "repo").rader.slice(-2).map((r) => [r.hva, r.status]), [["Pluginene er oppdatert", "ok"], ["Repoet følger pluginen", "ok"]]);
  const uten = await trappa({ root, probe: { ...verden().probe, plugins: () => { throw new Error("command not found: claude"); } } });
  assert.match(uten.find((x) => x.id === "repo").rader.find((r) => r.hva === "Pluginene som er installert").handling, /claude --version/);
});

test("Neo avslår tokenet: svaret sier om klienten ikke finnes, er stengt, eller har feil hemmelighet", async () => {
  const neste = async (svar) => {
    const v = verden();
    const t = await trappa({ root: ferdig(), probe: { ...v.probe, token: async () => { throw new Error(`Neo avslo tokenet for maskinklienten (k): ${svar}`); } } });
    return t.find((x) => x.id === "maskinklient").neste;
  };
  const borte = await neste("401 invalid_client client not found");
  assert.match(borte, /^Klienten finnes ikke i sandkasse/);
  assert.match(borte, /API-klienter i Neo/);
  assert.match(borte, /typen «System»/);
  assert.ok(!/nokler\.mjs/.test(borte), "en klient som ikke finnes, rettes ikke med en ny hemmelighet i hvelvet");
  assert.equal(tokenFeil("401 invalid_client missing client", { env: "sandkasse" }).slag, "finnes-ikke");
  assert.match(await neste("401 invalid_client client is disabled"), /^Klienten er stengt i sandkasse\. Åpne den/);
  const feil = await neste("401 invalid_client invalid client_secret");
  assert.match(feil, /^Hemmeligheten i hvelvet er ikke den Neo har/);
  assert.match(feil, /node "\/.+\/scripts\/nokler\.mjs" sett neo--sandkasse-klient/);
  assert.equal(tokenFeil("500 noe annet", { env: "sandkasse" }).slag, "ukjent");
});

test("adressen til Neo i nettleseren: gul når den mangler, og vist når den står i config-fila", async () => {
  const rad = (t) => t.find((x) => x.id === "maskinklient").rader.find((r) => r.hva === "Neo i nettleseren, sandkasse");
  const uten = await trappa({ root: ferdig(), probe: verden().probe });
  assert.equal(rad(uten).status, "gul");
  assert.match(rad(uten).handling, /neo\.byEnv\.sandkasse\.webUrl/);
  assert.equal(uten.find((x) => x.id === "maskinklient").status, "ok", "gult stopper ikke trinnet");
  const config = { version: 1, hvelv: "kv-kunde", neo: { environments: ["sandkasse", "produksjon"], defaultEnv: "sandkasse", byEnv: { sandkasse: { url: "https://api.neo.test", webUrl: "https://neo.test", apiClient: { clientId: "k" } }, produksjon: { url: "" } } } };
  const med = await trappa({ root: ferdig({ ".claude/neo.config.json": config }), probe: verden().probe });
  assert.equal(rad(med).status, "ok");
  assert.equal(rad(med).verdi, "https://neo.test");
  assert.match(render(med), /Neo i nettleseren, sandkasse \(https:\/\/neo\.test\)/);
});

test("to miljøer med samme adresse er en opplysning, ikke noe som skal rettes; en tom adresse og en plassholder er ikke det", async () => {
  const miljoer = (byEnv) => ({ neo: { environments: ["sandkasse", "produksjon"], defaultEnv: "sandkasse", byEnv } });
  assert.deepEqual(likeAdresser(miljoer({ sandkasse: { url: "https://api.neo.test" }, produksjon: { url: "https://API.neo.test/" } })), [{ env: "produksjon", felt: "url", lik: "sandkasse", adresse: "https://API.neo.test/" }]);
  assert.deepEqual(likeAdresser(miljoer({ sandkasse: { url: "https://<neo-adresse>" }, produksjon: { url: "https://<neo-adresse>" } })), [], "plassholderne i malen er ikke en adresse");
  assert.deepEqual(likeAdresser(miljoer({ sandkasse: { url: "https://api.neo.test", webUrl: "https://neo.test" }, produksjon: { url: "", webUrl: "" } })), []);
  assert.deepEqual(likeAdresser(miljoer({ sandkasse: { url: "https://a.test", webUrl: "https://neo.test" }, produksjon: { url: "https://b.test", webUrl: "https://neo.test" } })).map((l) => l.felt), ["webUrl"]);
  const t = await trappa({ root: ferdig(), probe: verden().probe });
  const rad = t.find((x) => x.id === "maskinklient").rader.find((r) => r.hva === "produksjon har samme adresse som sandkasse");
  assert.equal(rad.status, "info");
  assert.equal(rad.handling, undefined, "ingen ber kunden tømme en verdi som finnes");
  assert.match(render(t), /ℹ️ produksjon har samme adresse som sandkasse \(neo\.byEnv\.produksjon\.url: https:\/\/neo\.test\. Hvert miljø i Neo har vanligvis sin egen adresse\)/);
});
