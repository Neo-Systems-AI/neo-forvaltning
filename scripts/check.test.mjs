import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkMalen, checkMalenJson, checkManifest, checkModell, checkOppskrifter, run } from "./check.mjs";

const repo = (plugin = {}, extra = {}) => {
  const root = mkdtempSync(join(tmpdir(), "check-"));
  mkdirSync(join(root, ".claude-plugin"));
  mkdirSync(join(root, "plugins/p/.claude-plugin"), { recursive: true });
  writeFileSync(join(root, ".claude-plugin/marketplace.json"), JSON.stringify({ name: "m", owner: {}, plugins: [{ name: "p", source: "./plugins/p", version: "1.0.0" }] }));
  writeFileSync(join(root, "plugins/p/.claude-plugin/plugin.json"), JSON.stringify({ name: "p", description: "d", version: "1.0.0", license: "MIT", ...plugin }));
  writeFileSync(join(root, "plugins/p/neo-plugin.json"), JSON.stringify({ plugin: "p" }));
  for (const [f, t] of Object.entries(extra)) writeFileSync(join(root, f), t);
  return root;
};

test("manifestet har bare det modellen har, og kopiene fra shared/ er de importene krever, like shared/", () => {
  const root = repo();
  writeFileSync(join(root, "plugins/p/neo-plugin.json"), JSON.stringify({ plugin: "q", neo: true, env: {}, verdier: [{ path: "x" }] }));
  mkdirSync(join(root, "shared"), { recursive: true });
  mkdirSync(join(root, "plugins/p/scripts/lib"), { recursive: true });
  writeFileSync(join(root, "shared/a.mjs"), 'import { b } from "./b.mjs";\n');
  writeFileSync(join(root, "shared/b.mjs"), "export const b = 1;\n");
  writeFileSync(join(root, "plugins/p/scripts/x.mjs"), 'import { b } from "./lib/a.mjs";\nimport "./lib/borte.mjs";\n');
  writeFileSync(join(root, "plugins/p/scripts/lib/a.mjs"), "// gammel\n");
  writeFileSync(join(root, "plugins/p/scripts/lib/ubrukt.mjs"), "// ingen importerer den\n");
  const msgs = run(root).filter((x) => x.check === "config").map((x) => `${x.file}: ${x.message}`).sort();
  assert.deepEqual(msgs, [
    "plugins/p/neo-plugin.json: Manifestet har plugin, neo, neoApi, system, utsteder, verdier, hemmeligheter og slagene (integrasjoner, postbokser, innlogging, provisjonering), ikke env",
    "plugins/p/neo-plugin.json: plugin er «q», mappa er «p»",
    "plugins/p/neo-plugin.json: pluginen: hver verdi har path og doc: {\"path\":\"x\"}",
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

test("en hemmelighet har et fast navn (<system>--<navn>) og doc, og en hemmelighet til feilsøking er valgfri", () => {
  const root = repo();
  const hemmeligheter = [
    { navn: "p--a", doc: "d" },
    { navn: "p--<klient>-nokkel", fil: true, valgfri: true, formal: "feilsoking", doc: "d" },
    { navn: "p.b", doc: "d" },
    { navn: "p--c", formal: "feilsoking", doc: "d" },
  ];
  writeFileSync(join(root, "plugins/p/neo-plugin.json"), JSON.stringify({ plugin: "p", hemmeligheter }));
  const tekst = 'pluginen: hver hemmelighet har navn (<system>--<navn>, med <klient> eller <miljø> der det varierer) og doc, og ellers bare valgfri, fil og formal (bare "feilsoking", og da er den valgfri): ';
  assert.deepEqual(run(root).map((x) => x.message), [`${tekst}{"navn":"p.b","doc":"d"}`, `${tekst}{"navn":"p--c","formal":"feilsoking","doc":"d"}`]);
});

// Et lite repo etter modellen: utstederen «porten», og systemet «brev» med to typer, én med klient og én uten.
const OPPSKRIFT = (steg = "") => `# Brev\n\n## Tilgangen\n\n| Tilgangen | Sjekken | Mangler den |\n|---|---|---|\n| Avtalen | Agenten ser tjenesten | [Signer](#signer) |\n\n## Oppgavene\n\n### Signer\n\n- **Hvem:** et menneske hos kunden.\n- **Leser tilbake:** ID-en til \`brev.konto\`.\n- **Ferdig når** avtalen er signert. Passordet er \`brev--passord\`, klienten står i \`brev.klient\`.\n- **Verifiseres:** agenten ser tjenesten (\`ui\`).\n${steg}`;
const PORTEN = { plugin: "porten", utsteder: { navn: "Porten", oppskrift: "docs/porten.md#oppgavene", klienter: "klienter", verdier: [{ path: "klienter", doc: "Klientene med navn" }] } };
const BREV = {
  plugin: "brev",
  system: "Brevtjenesten",
  integrasjoner: [
    { type: "BREV_UT", klient: { utstedere: ["porten"], scopes: ["brev:ut"], verdier: [{ path: "klient", klient: true, doc: "Klienten hos Porten" }] }, verdier: [{ path: "konto", doc: "Kontoen" }], hemmeligheter: [{ navn: "brev--passord", doc: "Passordet" }], oppskrift: "docs/brev.md#oppgavene" },
    { type: "BREV_INN", klient: null, oppskrift: "docs/brev.md#signer" },
  ],
};
const TYPENE = { slag: { integrasjoner: { typer: ["BREV_UT", "BREV_INN", "GAMMEL"], udekket: { GAMMEL: "Ingen kunde bruker den ennå." } }, postbokser: { typer: [] }, innlogging: { typer: [] }, provisjonering: { typer: [] } } };
const modell = ({ brev = BREV, porten = PORTEN, typer = TYPENE, oppskrift = OPPSKRIFT() } = {}) => {
  const root = mkdtempSync(join(tmpdir(), "modell-"));
  for (const [p, m] of Object.entries({ brev, porten })) {
    if (!m) continue;
    mkdirSync(join(root, `plugins/${p}/docs`), { recursive: true });
    writeFileSync(join(root, `plugins/${p}/neo-plugin.json`), JSON.stringify(m));
  }
  writeFileSync(join(root, "plugins/brev/docs/brev.md"), oppskrift);
  if (porten) writeFileSync(join(root, "plugins/porten/docs/porten.md"), "# Porten\n\n## Tilgangen\n\n| Tilgangen | Sjekken | Mangler den |\n|---|---|---|\n| Med i portalen | Agenten ser organisasjonen | Bli med |\n\n## Oppgavene\n\n### Lag klienten\n\n- **Hvem:** agenten.\n- **Leser tilbake:** klient-ID-en til `porten.klienter.<klient>.clientId`.\n- **Ferdig når** klienten finnes.\n- **Verifiseres:** agenten leser klienten (`ui`).\n");
  if (typer) writeFileSync(join(root, "neo-typer.json"), JSON.stringify(typer));
  return root;
};
const funn = (root) => [...Object.entries({ brev: "brev", porten: "porten" }).flatMap(([p]) => { try { return checkManifest(root, p, JSON.parse(readFileSync(join(root, `plugins/${p}/neo-plugin.json`), "utf8"))); } catch { return []; } }), ...checkModell(root), ...checkOppskrifter(root)].map((x) => x.message);

test("modellen: et system med to typer, én med klient hos en utsteder og én uten, er grønt", () => {
  assert.deepEqual(funn(modell()), []);
});

test("en type i Neo uten plugin er rød, med mindre den står som bevisst udekket med en grunn; en type Neo ikke har, er rød", () => {
  const ny = { slag: { ...TYPENE.slag, integrasjoner: { typer: ["BREV_UT", "BREV_INN", "GAMMEL", "NY"], udekket: { GAMMEL: "" } } } };
  assert.deepEqual(funn(modell({ typer: ny })).map((m) => m.slice(0, 62)), ["integrasjoner: GAMMEL står som unntak uten grunn. Si hvorfor t", "integrasjoner: NY er en type i Neo uten plugin. Legg typen inn"]);
  const uten = { slag: { ...TYPENE.slag, integrasjoner: { typer: ["BREV_UT"], udekket: { BREV_UT: "Dekkes senere." } } } };
  assert.deepEqual(funn(modell({ typer: uten })), [
    "integrasjoner: BREV_UT har en plugin (brev), og står likevel som unntak. Ta den bort fra unntakene",
    "integrasjoner: BREV_INN er ikke en type i Neo (neo-typer.json). Bruk navnet Neo har, eller legg typen inn i lista når Neo har fått den",
  ]);
});

test("en utsteder som nevnes, har en utstederplugin; en ny utsteder er en ny plugin, og systemet nevner den bare", () => {
  assert.match(funn(modell({ porten: null })).join("\n"), /BREV_UT nevner utstederen «porten», som ikke har en utstederplugin/);
  // To tillatte utstedere: kunderepoet må si hvilken, i en verdi merket "utsteder".
  const to = structuredClone(BREV);
  to.integrasjoner[0].klient.utstedere = ["porten", "brev"];
  to.utsteder = { navn: "Brevtjenestens egen pålogging", oppskrift: "docs/brev.md#signer" };
  assert.match(funn(modell({ brev: to })).join("\n"), /klienten kan ha flere utstedere \(porten, brev\), så kunderepoet må si hvilken/);
  to.integrasjoner[0].klient.verdier.push({ path: "utsteder", utsteder: true, required: true, doc: "Utstederen" });
  assert.deepEqual(funn(modell({ brev: to, oppskrift: OPPSKRIFT("\nUtstederen står i `brev.utsteder`.\n") })).filter((m) => !/har ingen klienter med navn/.test(m)), []);
});

test("formen på manifestet: klient på hver integrasjon, system bare med typer, og hver verdi ett sted", () => {
  const m = structuredClone(BREV);
  delete m.integrasjoner[1].klient;
  m.integrasjoner[0].byggerPa = "porten";
  m.verdier = [{ path: "konto", doc: "Kontoen, en gang til" }];
  const root = modell({ brev: m });
  assert.deepEqual(checkManifest(root, "brev", m).map((x) => x.message), [
    "integrasjoner: BREV_UT har byggerPa. En oppføring har type, klient, verdier, hemmeligheter og oppskrift",
    "integrasjoner: BREV_UT: verdien konto står også under pluginen. En verdi står ett sted",
    "integrasjoner: BREV_INN: klient mangler. En integrasjon sier klienten den logger inn med ({ utstedere, scopes }), eller null når den ikke har en (sertifikat eller passord direkte)",
  ]);
  assert.match(checkManifest(root, "brev", { plugin: "brev", system: "Brevtjenesten" })[0].message, /En systemplugin lister det Neo har mot systemet/);
  assert.match(checkManifest(root, "brev", { plugin: "brev", integrasjoner: [] })[0].message, /integrasjoner står bare i en systemplugin/);
});

test("oppskriften: ankeret finnes og har steg, tilgangen står, hvert steg har hvem, ferdig når og verifiseringen med kanalen, og verdiene står i manifestet", () => {
  const m = structuredClone(BREV);
  m.integrasjoner[1].oppskrift = "docs/brev.md#finnes-ikke";
  assert.match(funn(modell({ brev: m })).join("\n"), /BREV_INN: #finnes-ikke er ikke en overskrift i docs\/brev\.md/);
  const utenSteg = structuredClone(BREV);
  utenSteg.integrasjoner[1].oppskrift = "docs/brev.md#tilgangen";
  assert.match(funn(modell({ brev: utenSteg })).join("\n"), /docs\/brev\.md#tilgangen har ingen steg/);
  const darlig = "# Brev\n\n## Oppgavene\n\n### Signer\n\nSigner avtalen. Kontoen står i `brev.konto`, klienten i `brev.klient`, passordet er `brev--passord`.\n\n- **Leser tilbake:** ID-en til `brev.finnesIkke`.\n- **Verifiseres:** agenten ser tjenesten.\n";
  assert.deepEqual(funn(modell({ oppskrift: darlig })), [
    "Delen «## Tilgangen» mangler: hvordan tilgangen sjekkes med systemets eget svar, før noe bygges",
    "Steget «Signer» mangler «- **Hvem:**»: hvem som gjør steget",
    "Steget «Signer» mangler «- **Ferdig når**»: når steget er ferdig",
    "Steget «Signer»: «Verifiseres» sier kanalen beviset føres med: (`api`), (`ui`), (`bruker`) eller (`kan-ikke`)",
    "Steget «Signer» leser tilbake til brev.finnesIkke, som ikke er en verdi i manifestet til brev",
  ]);
  const uten = "# Brev\n\n## Tilgangen\n\n| Tilgangen | Sjekken | Mangler den |\n|---|---|---|\n| A | B | C |\n\n## Oppgavene\n\n### Signer\n\n- **Hvem:** et menneske.\n- **Ferdig når** signert.\n- **Verifiseres:** agenten ser tjenesten (`ui`).\n";
  assert.deepEqual(funn(modell({ oppskrift: uten })).map((x) => x.slice(0, 40)), ["Verdien brev.konto står ikke i en oppskr", "Hemmeligheten brev--passord står ikke i ", "Verdien brev.klient står ikke i en oppsk"]);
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
