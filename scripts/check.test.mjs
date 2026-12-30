import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkMalen, checkMalenJson, checkManifest, checkModell, checkOppskrifter, run } from "./check.mjs";

const repo = (plugin = {}, extra = {}) => {
  const root = mkdtempSync(join(tmpdir(), "check-"));
  mkdirSync(join(root, ".claude-plugin"));
  mkdirSync(join(root, "plugins/p/.claude-plugin"), { recursive: true });
  writeFileSync(join(root, ".claude-plugin/marketplace.json"), JSON.stringify({ name: "m", owner: {}, plugins: [{ name: "p", source: "./plugins/p", version: "1.0.0" }] }));
  writeFileSync(join(root, "plugins/p/.claude-plugin/plugin.json"), JSON.stringify({ name: "p", description: "d", version: "1.0.0", license: "MIT", ...plugin }));
  writeFileSync(join(root, "plugins/p/neo-plugin.json"), JSON.stringify({ format: 1, plugin: "p" }));
  for (const [f, t] of Object.entries(extra)) writeFileSync(join(root, f), t);
  return root;
};

test("manifestet har bare det modellen har, og kopiene fra shared/ er de importene krever, like shared/", () => {
  const root = repo();
  writeFileSync(join(root, "plugins/p/neo-plugin.json"), JSON.stringify({ plugin: "q", neo: true, env: {}, verdier: [{ path: "x" }] }));
  assert.match(checkManifest(root, "p", { plugin: "p", format: 2 })[0].message, /^format er 2, og skal være 1/);
  mkdirSync(join(root, "shared"), { recursive: true });
  mkdirSync(join(root, "plugins/p/scripts/lib"), { recursive: true });
  writeFileSync(join(root, "shared/a.mjs"), 'import { b } from "./b.mjs";\n');
  writeFileSync(join(root, "shared/b.mjs"), "export const b = 1;\n");
  writeFileSync(join(root, "plugins/p/scripts/x.mjs"), 'import { b } from "./lib/a.mjs";\nimport "./lib/borte.mjs";\n');
  writeFileSync(join(root, "plugins/p/scripts/lib/a.mjs"), "// gammel\n");
  writeFileSync(join(root, "plugins/p/scripts/lib/ubrukt.mjs"), "// ingen importerer den\n");
  const msgs = run(root).filter((x) => x.check === "config").map((x) => `${x.file}: ${x.message}`).sort();
  assert.deepEqual(msgs, [
    "plugins/p/neo-plugin.json: Manifestet har format, plugin, neo, neoApi, system, utsteder, identiteter, verdier, hemmeligheter og slagene (integrasjoner, postbokser, innlogging, provisjonering), ikke env",
    "plugins/p/neo-plugin.json: format er undefined, og skal være 1: formatet på manifestet, så en eldre forvaltning ikke leser et format den ikke forstår",
    "plugins/p/neo-plugin.json: plugin er «q», mappa er «p»",
    "plugins/p/neo-plugin.json: pluginen: hver verdi har path og doc: {\"path\":\"x\"}",
    "plugins/p/scripts/lib/a.mjs: Ikke lik shared/a.mjs. Kjør node scripts/sync-shared.mjs",
    "plugins/p/scripts/lib/b.mjs: Ikke lik shared/b.mjs. Kjør node scripts/sync-shared.mjs",
    "plugins/p/scripts/lib/ubrukt.mjs: Ingen skript eller skill i pluginen bruker den. Kjør node scripts/sync-shared.mjs",
    "plugins/p: Importerer lib/borte.mjs, som ikke finnes i shared/",
  ]);
});

test("kopien av Neos typer i en plugin er lik neo-typer.json i roten, som er kilden", async () => {
  const { plan } = await import("./sync-shared.mjs");
  const root = repo();
  writeFileSync(join(root, "neo-typer.json"), JSON.stringify({ steg: { integrasjon: {}, kartkilde: {} } }));
  mkdirSync(join(root, "shared"));
  mkdirSync(join(root, "plugins/p/scripts/lib"), { recursive: true });
  writeFileSync(join(root, "plugins/p/scripts/les.mjs"), 'import { readFileSync } from "node:fs";\nexport const typer = JSON.parse(readFileSync(new URL("./lib/neo-typer.json", import.meta.url), "utf8"));\n');
  const kopien = () => plan(root).filter((i) => i.mod === "neo-typer.json").map((i) => [i.plugin, !!i.same, i.src === join(root, "neo-typer.json")]);
  assert.deepEqual(kopien(), [["p", false, true]], "skriptet leser kopien, og den mangler");
  assert.match(run(root).map((f) => f.message).join("\n"), /Ikke lik neo-typer\.json\. Kjør node scripts\/sync-shared\.mjs/);
  writeFileSync(join(root, "plugins/p/scripts/lib/neo-typer.json"), JSON.stringify({ steg: { integrasjon: {}, kartkilde: {} } }));
  assert.deepEqual(kopien(), [["p", true, true]]);
  writeFileSync(join(root, "neo-typer.json"), JSON.stringify({ steg: { integrasjon: { Ny: "X" }, kartkilde: {} } }));
  assert.deepEqual(kopien(), [["p", false, true]], "roten er endret: kopien har glidd");
  rmSync(root, { recursive: true });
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
  writeFileSync(join(root, "plugins/p/neo-plugin.json"), JSON.stringify({ format: 1, plugin: "p", hemmeligheter }));
  const tekst = 'pluginen: hver hemmelighet har navn (<system>--<navn>, med <klient> eller <miljø> der det varierer) og doc, og ellers bare valgfri, fil og formal (bare "feilsoking", og da er den valgfri): ';
  assert.deepEqual(run(root).map((x) => x.message), [`${tekst}{"navn":"p.b","doc":"d"}`, `${tekst}{"navn":"p--c","formal":"feilsoking","doc":"d"}`]);
});

// Et lite repo etter modellen: utstederen «porten», og systemet «brev», som også utsteder klienter selv. BREV_UT har to
// klienter (tjenesteklienten fra Porten med et scope, og brevtjenestens egen), BREV_INN et sertifikat kunden har med.
const OPPSKRIFT = (steg = "") => `# Brev\n\n## Tilgangen\n\n| Tilgangen | Sjekken | Mangler den |\n|---|---|---|\n| Avtalen | Agenten ser tjenesten | [Signer](#signer) |\n\n## Oppgavene\n\n### Signer\n\n- **Hvem:** et menneske hos kunden.\n- **Leser tilbake:** ID-en til \`brev.konto\`.\n- **Ferdig når** avtalen er signert. Passordet er \`brev--passord\`, klienten står i \`brev.klient\`.\n- **Verifiseres:** agenten ser tjenesten (\`ui\`).\n${steg}`;
const PORTEN = { format: 1, plugin: "porten", identiteter: [], utsteder: { navn: "Porten", neo: ["porten"], oppskrift: "docs/porten.md#oppgavene", klienter: "klienter", verdier: [{ path: "klienter", doc: "Klientene med navn" }] } };
const BREV = {
  format: 1,
  plugin: "brev",
  system: "Brevtjenesten",
  identiteter: [],
  utsteder: { navn: "Brevtjenesten", neo: ["brev"] },
  integrasjoner: [
    {
      type: "BREV_UT",
      klienter: [
        { rolle: "service", auth: "PRIVATE_KEY_JWT", utstedere: ["porten"], scopes: ["brev:ut"], verdier: [{ path: "klient", klient: true, doc: "Klienten hos Porten" }] },
        { rolle: "supplementary", auth: "CLIENT_SECRET", utstedere: ["brev"], hemmeligheter: [{ navn: "brev--passord", doc: "Passordet" }] },
      ],
      verdier: [{ path: "konto", doc: "Kontoen" }],
      evner: [],
      oppskrift: "docs/brev.md#oppgavene",
    },
    { type: "BREV_INN", klienter: [{ rolle: "service", auth: "CLIENT_CERTIFICATE", utstederUtenfor: "En utsteder av virksomhetssertifikater. Kunden har det med seg" }], evner: [], oppskrift: "docs/brev.md#signer" },
  ],
};
const TYPENE = {
  steg: { integrasjon: { BrevSend: "BREV_UT", BrevHent: "BREV_INN" }, kartkilde: { KartSok: "kilde" } },
  slag: { integrasjoner: { typer: ["BREV_UT", "BREV_INN", "GAMMEL"], udekket: { GAMMEL: "Ingen kunde bruker den ennå." } }, postbokser: { typer: [] }, innlogging: { typer: [] }, provisjonering: { typer: [] } },
  klienter: { roller: ["service", "user", "supplementary"], auth: ["CLIENT_SECRET", "PRIVATE_KEY_JWT", "NONE", "CLIENT_CERTIFICATE"] },
  utstedere: { typer: ["porten", "brev", "sertifikat"], utenfor: { sertifikat: "Kunden har sertifikatet med seg." } },
};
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
const funn = (root) => [...["brev", "porten"].flatMap((p) => { try { return checkManifest(root, p, JSON.parse(readFileSync(join(root, `plugins/${p}/neo-plugin.json`), "utf8"))); } catch { return []; } }), ...checkModell(root), ...checkOppskrifter(root)].map((x) => x.message);
const endret = (f) => {
  const m = structuredClone(BREV);
  f(m);
  return m;
};

test("modellen: et system med to typer, flere klienter på en type, en utsteder i en annen plugin og systemet som utsteder selv, er grønt", () => {
  assert.deepEqual(funn(modell()), []);
});

test("en type i Neo uten plugin er rød, med mindre den står som bevisst udekket med en grunn; en type Neo ikke har, er rød", () => {
  const ny = { ...TYPENE, slag: { ...TYPENE.slag, integrasjoner: { typer: ["BREV_UT", "BREV_INN", "GAMMEL", "NY"], udekket: { GAMMEL: "" } } } };
  assert.deepEqual(funn(modell({ typer: ny })).map((m) => m.slice(0, 62)), ["integrasjoner: GAMMEL står som unntak uten grunn. Si hvorfor t", "integrasjoner: NY er en type i Neo uten plugin. Legg typen inn"]);
  const uten = { ...TYPENE, steg: { ...TYPENE.steg, integrasjon: { BrevSend: "BREV_UT" } }, slag: { ...TYPENE.slag, integrasjoner: { typer: ["BREV_UT"], udekket: { BREV_UT: "Dekkes senere." } } } };
  assert.deepEqual(funn(modell({ typer: uten })), [
    "integrasjoner: BREV_UT har en plugin (brev), og står likevel som unntak. Ta den bort fra unntakene",
    "integrasjoner: BREV_INN er ikke en type i Neo (neo-typer.json). Bruk navnet Neo har, eller legg typen inn i lista når Neo har fått den",
  ]);
});

test("utstederne: hver utsteder Neo har, har en utstederplugin eller en grunn, og en utsteder som nevnes, har en plugin", () => {
  assert.match(funn(modell({ porten: null })).join("\n"), /BREV_UT, klienten service nevner utstederen «porten», som ikke har en utstederplugin/);
  assert.match(funn(modell({ porten: null })).join("\n"), /utstedere: porten er en utsteder i Neo uten plugin\. Lag en utstederplugin med utsteder\.neo: \["porten"\], eller før den under udekket med en grunn/);
  const ny = { ...TYPENE, utstedere: { typer: ["porten", "brev"], udekket: { brev: "" } } };
  assert.deepEqual(funn(modell({ typer: ny, brev: endret((m) => (m.utsteder.neo = ["brev", "ukjent"])) })), [
    "utstedere: brev står som unntak uten grunn. Si hvorfor utstederen ikke har en plugin",
    "utstedere: brev har en plugin (brev), og står likevel som unntak. Ta den bort fra unntakene",
    "utsteder.neo: ukjent er ikke en utsteder i Neo (neo-typer.json). Bruk navnet Neo har, eller legg den inn i lista når Neo har fått den",
  ]);
  // Rollen og autentiseringen er Neos.
  assert.deepEqual(funn(modell({ brev: endret((m) => Object.assign(m.integrasjoner[0].klienter[1], { rolle: "ekstra", auth: "PASSORD" })) })), [
    "integrasjoner: BREV_UT, klienten ekstra: «ekstra» er ikke en rolle en klient har i Neo (service, user, supplementary; neo-typer.json)",
    "integrasjoner: BREV_UT, klienten ekstra: auth «PASSORD» er ikke en måte en klient logger inn på i Neo (CLIENT_SECRET, PRIVATE_KEY_JWT, NONE, CLIENT_CERTIFICATE; neo-typer.json)",
  ]);
  // To tillatte utstedere: kunderepoet må si hvilken, i én påkrevd verdi merket "utsteder" på oppføringen.
  const to = endret((m) => (m.integrasjoner[0].klienter[0].utstedere = ["porten", "brev"]));
  assert.match(funn(modell({ brev: to })).join("\n"), /klienten kan ha flere utstedere \(porten, brev\), så kunderepoet må si hvilken/);
  to.integrasjoner[0].verdier.push({ path: "utsteder", utsteder: true, required: true, doc: "Utstederen" });
  to.integrasjoner[0].klienter[0].verdier.push({ path: "tokenUrl", required: true, bareFor: ["brev"], doc: "Token-adressen hos brevtjenesten" });
  assert.deepEqual(funn(modell({ brev: to, oppskrift: OPPSKRIFT("\nUtstederen står i `brev.utsteder`.\n\n### Les token-adressen\n\n- **Hvem:** agenten.\n- **Leser tilbake:** token-adressen til `brev.tokenUrl`.\n- **Ferdig når** adressen står i config-fila.\n- **Verifiseres:** agenten leser siden (`ui`).\n") })).filter((m) => !/har ingen klienter med navn/.test(m)), []);
});

test("formen på manifestet: klientene på hver integrasjon med rolle, auth og utsteder, system bare med typer, og hver verdi ett sted", () => {
  const m = structuredClone(BREV);
  delete m.integrasjoner[1].klienter;
  m.integrasjoner[0].byggerPa = "porten";
  m.integrasjoner[0].klient = null;
  m.verdier = [{ path: "konto", doc: "Kontoen, en gang til" }];
  const root = modell({ brev: m });
  assert.deepEqual(checkManifest(root, "brev", m).map((x) => x.message), [
    "integrasjoner: BREV_UT har byggerPa, klient. En oppføring har type, klienter, verdier, hemmeligheter, evner og oppskrift",
    "integrasjoner: BREV_UT: verdien konto står også under pluginen. En verdi står ett sted",
    "integrasjoner: BREV_INN: klienter mangler. En integrasjon lister klientene den logger inn med, slik Neo har dem: [{ rolle, auth, utstedere }]. Lista er tom bare når Neo ikke har en klient for typen",
  ]);
  const k = (endre) => checkManifest(root, "brev", endret((x) => endre(x.integrasjoner[0].klienter))).map((x) => x.message.replace(/^integrasjoner: BREV_UT, klienten \w+: /, ""));
  assert.match(k((ks) => (ks[1].utstederUtenfor = "Kunden"))[0], /^en klient har enten utstedere .* eller utstederUtenfor/);
  assert.match(k((ks) => delete ks[1].utstedere)[0], /^en klient har enten utstedere/);
  assert.match(k((ks) => delete ks[0].auth)[0], /^auth mangler/);
  assert.match(k((ks) => (ks[1].rolle = "service"))[0], /står to ganger\. En integrasjon har én klient i hver rolle/);
  assert.match(k((ks) => (ks[0].verdier[0].bareFor = ["brev"]))[0], /bareFor, som er utstederne verdien gjelder for, blant utstederne til klienten/);
  assert.deepEqual(checkManifest(root, "brev", endret((x) => (x.integrasjoner[1].klienter = []))), [], "en tom liste er lov: Neo har ikke en klient for typen");
  assert.match(checkManifest(root, "brev", { format: 1, plugin: "brev", system: "Brevtjenesten", identiteter: [] })[0].message, /En systemplugin lister det Neo har mot systemet/);
  assert.match(checkManifest(root, "brev", { format: 1, plugin: "brev", integrasjoner: [] })[0].message, /integrasjoner står bare i en systemplugin/);
  // En utsteder som ikke er et system, har sin egen oppskrift; et system som utsteder selv, har stegene i integrasjonens.
  assert.match(checkManifest(root, "porten", { ...PORTEN, utsteder: { navn: "Porten", neo: ["porten"] } })[0].message, /^utsteder\.oppskrift mangler/);
  assert.match(checkManifest(root, "porten", { ...PORTEN, utsteder: { ...PORTEN.utsteder, neo: undefined } })[0].message, /^utsteder\.neo mangler/);
});

test("identitetene stegene logger inn med, og evnene en integrasjon må være klar for, står uttrykkelig i manifestet til systemet", () => {
  const root = modell();
  const m = (endre) => checkManifest(root, "brev", endret(endre)).map((x) => x.message);
  const e = { id: "send_brev", navn: "sende brev", steg: ["BrevSend"], doc: "x" };
  assert.deepEqual(m((x) => { x.identiteter = ["altinn", ["samarbeidsportalen", "ansattporten"]]; x.integrasjoner[0].evner = [e]; }), []);
  assert.deepEqual(m((x) => (x.identiteter = ["portalen"])), ["identiteter har portalen, som ikke er et system personaene kjenner (neo, idporten, altinn, ansattporten, samarbeidsportalen, fiks-forvaltning, altinn-studio, entra, documaster, tenor)"]);
  assert.match(m((x) => (x.identiteter = "altinn"))[0], /^identiteter er en liste over systemene stegene i oppskriften logger inn i/);
  assert.match(m((x) => (x.identiteter = [[]]))[0], /^identiteter er en liste/);
  // Feltene står uttrykkelig, også som tom liste: et manifest uten dem er fra før feltet fantes, og sier ikke «ingen».
  assert.match(m((x) => delete x.identiteter)[0], /^identiteter mangler: systemene stegene i oppskriften logger inn i, slik personaene navngir dem, eller \[\] når ingen steg logger inn/);
  assert.match(m((x) => delete x.integrasjoner[1].evner)[0], /^integrasjoner: BREV_INN: evner mangler: evnene integrasjonen må være klar for utover «klar til bruk», eller \[\] når den ikke har noen/);
  for (const evner of [[{ ...e, steg: [] }], [{ ...e, strom: false }], [{ ...e, id: "Send" }], [{ id: "send_brev", navn: "n", steg: ["BrevSend"] }], [{ ...e, scopes: [] }]]) assert.match(m((x) => (x.integrasjoner[0].evner = evner))[0], /^integrasjoner: BREV_UT: evner er en liste med \{ id, navn, steg, doc, strom \}/, JSON.stringify(evner));
  assert.deepEqual(m((x) => (x.integrasjoner[0].evner = [e, e])), ["integrasjoner: BREV_UT: en evne står to ganger"]);

  // Stegene en evne nevner, holdes mot kopien av Neos steg: en skrivefeil, eller et steg som kaller med en annen type.
  const medEvne = (steg) => funn(modell({ brev: endret((x) => (x.integrasjoner[0].evner = [{ ...e, steg }])) }));
  assert.deepEqual(medEvne(["BrevSend"]), []);
  assert.deepEqual(medEvne(["BrevSende"]), ["integrasjoner: BREV_UT, evnen send_brev: BrevSende er ikke et steg i Neo som kaller med en integrasjon (neo-typer.json, steg.integrasjon). Bruk navnet slik Neo skriver det i fila (data.type)"]);
  assert.deepEqual(medEvne(["BrevHent"]), ["integrasjoner: BREV_UT, evnen send_brev: steget BrevHent kaller med BREV_INN, ikke BREV_UT. Evnen står på typen steget kaller med"]);
  const { steg: _, ...utenSteg } = TYPENE;
  assert.deepEqual(funn(modell({ typer: utenSteg })), ["steg.integrasjon mangler: stegtypene i en flyt som kaller med en integrasjon, med typen (NODE_CONNECTOR i Neo)", "steg.kartkilde mangler: stegtypene som slår opp i én kartkilde, med feltet i inputs som bærer nøkkelen"]);
  assert.deepEqual(funn(modell({ typer: { ...TYPENE, steg: { ...TYPENE.steg, integrasjon: { BrevSend: "FAKS" } } } })), ["steg.integrasjon: BrevSend kaller med FAKS, som ikke er en type i lista"]);
});

test("oppskriften: ankeret finnes og har steg, tilgangen står, hvert steg har hvem, ferdig når og verifiseringen med kanalen, og verdiene står i manifestet", () => {
  assert.match(funn(modell({ brev: endret((m) => (m.integrasjoner[1].oppskrift = "docs/brev.md#finnes-ikke")) })).join("\n"), /BREV_INN: #finnes-ikke er ikke en overskrift i docs\/brev\.md/);
  assert.match(funn(modell({ brev: endret((m) => (m.integrasjoner[1].oppskrift = "docs/brev.md#tilgangen")) })).join("\n"), /docs\/brev\.md#tilgangen har ingen steg/);
  const darlig = "# Brev\n\n## Oppgavene\n\n### Signer\n\nSigner avtalen. Kontoen står i `brev.konto`, klienten i `brev.klient`, passordet er `brev--passord`.\n\n- **Leser tilbake:** ID-en til `brev.finnesIkke`.\n- **Verifiseres:** agenten ser tjenesten.\n";
  assert.deepEqual(funn(modell({ oppskrift: darlig })), [
    "Delen «## Tilgangen» mangler: hvordan tilgangen sjekkes med systemets eget svar, før noe bygges",
    "Steget «Signer» mangler «- **Hvem:**»: hvem som gjør steget",
    "Steget «Signer» mangler «- **Ferdig når**»: når steget er ferdig",
    "Steget «Signer»: «Verifiseres» sier kanalen beviset føres med: (`api`), (`ui`), (`bruker`) eller (`kan-ikke`)",
    "Steget «Signer» leser tilbake til brev.finnesIkke, som ikke er en verdi i manifestet til brev",
    'Verdien brev.konto er verken et valg kunden tar ("valg": true) eller lest tilbake i et steg («- **Leser tilbake:**» med stien `brev.konto`). Uten det står den som ikke verifisert hos kunden for alltid',
  ]);
  const uten = "# Brev\n\n## Tilgangen\n\n| Tilgangen | Sjekken | Mangler den |\n|---|---|---|\n| A | B | C |\n\n## Oppgavene\n\n### Signer\n\n- **Hvem:** et menneske.\n- **Ferdig når** signert.\n- **Verifiseres:** agenten ser tjenesten (`ui`).\n";
  assert.deepEqual(funn(modell({ oppskrift: uten })).map((x) => x.slice(0, 40)), ["Verdien brev.konto står ikke i en oppskr", "Verdien brev.klient står ikke i en oppsk", "Hemmeligheten brev--passord står ikke i ", "Verdien brev.konto er verken et valg kun"]);
  // Et valg kunden tar, leses ikke tilbake: merket valg trenger ingen «Leser tilbake».
  const valgt = "# Brev\n\n## Tilgangen\n\n| Tilgangen | Sjekken | Mangler den |\n|---|---|---|\n| A | B | C |\n\n## Oppgavene\n\n### Signer\n\nKontoen står i `brev.konto`, klienten i `brev.klient`, passordet er `brev--passord`.\n\n- **Hvem:** et menneske.\n- **Ferdig når** signert.\n- **Verifiseres:** agenten ser tjenesten (`ui`).\n";
  assert.match(funn(modell({ oppskrift: valgt })).join("\n"), /^Verdien brev\.konto er verken et valg kunden tar/);
  assert.deepEqual(funn(modell({ oppskrift: valgt, brev: endret((m) => (m.integrasjoner[0].verdier[0].valg = true)) })), []);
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
  assert.deepEqual(await checkMalen(root, mal("0.10.0", "4.4.1")), [], "pluginen er laget for en nyere mal, og den er tagget");
  // Rekkefølgen mellom malen og pluginen: pluginen kan ikke merges før malen den er laget for, er merget og tagget.
  assert.deepEqual((await checkMalen(root, mal("0.10.0", "4.4.1"), async (t) => t !== "v0.10.1")).map((x) => x.message), ["mal er 0.10.1, men malen er på 0.10.0 på main, og taggen v0.10.1 finnes ikke. Merge malen 0.10.1 og tagg merge-commiten (v0.10.1) før denne merges"]);
  assert.match((await checkMalen(root, mal("0.10.0", "4.4.1"), async (t) => t !== "v0.10.0"))[0].message, /taggen v0\.10\.0 finnes ikke/);
});

test("en ny sjekk og en ny mal i samme runde: pluginen går først, og det er rødt igjen når sjekken er tagget", async () => {
  const root = repo();
  mkdirSync(join(root, "plugins/forvaltning"), { recursive: true });
  writeFileSync(join(root, "plugins/forvaltning/malen.json"), JSON.stringify({ mal: "0.12.0", sjekk: "4.7.0" }));
  const mal = (version, sjekk) => async (fil) => (fil === "VERSION" ? `${version}\n` : `{ "check": "…/sjekk-v${sjekk}/…" }`);
  const uten = (...tagger) => async (t) => !tagger.includes(t);
  // 1. Før merge her: malen på main er den gamle, og verken v0.12.0 eller sjekk-v4.7.0 finnes. Et notat, ikke rødt.
  const for1 = await checkMalen(root, mal("0.11.1", "4.6.0"), uten("v0.12.0"), uten("sjekk-v4.7.0"));
  assert.deepEqual(for1.map((x) => x.level), ["note"]);
  assert.match(for1[0].message, /Rekkefølgen: merge denne, sett taggen sjekk-v4\.7\.0 på merge-commiten, merge malen 0\.12\.0, og sett taggen v0\.12\.0 der/);
  // 2. Merget og tagget her, malen ikke merget: rødt til malen er merget og tagget.
  const for2 = await checkMalen(root, mal("0.11.1", "4.6.0"), uten("v0.12.0"), uten());
  assert.deepEqual(for2.map((x) => [x.level, x.message.slice(0, 60)]), [[undefined, "mal er 0.12.0, men malen er på 0.11.1 på main, og taggen v0."]]);
  // 3. Malen merget, ikke tagget: rødt.
  assert.match((await checkMalen(root, mal("0.12.0", "4.7.0"), uten("v0.12.0"), uten()))[0].message, /taggen v0\.12\.0 finnes ikke/);
  // 4. Malen tagget: grønt.
  assert.deepEqual(await checkMalen(root, mal("0.12.0", "4.7.0"), uten(), uten()), []);
  // Bare malen er ny (sjekken er den malen alt låser): pluginen venter på malen, som før.
  writeFileSync(join(root, "plugins/forvaltning/malen.json"), JSON.stringify({ mal: "0.12.0", sjekk: "4.6.0" }));
  assert.deepEqual((await checkMalen(root, mal("0.11.1", "4.6.0"), uten("v0.12.0"), uten("sjekk-v4.6.0"))).map((x) => x.level), [undefined]);
});

test("et avsnitt fra docs/ som står i en skill, er likt dokumentet: dokumentet er kilden, og sync skriver blokken", async () => {
  const { avsnitt, blokker, skrivBlokker } = await import("./sync-shared.mjs");
  const root = repo();
  mkdirSync(join(root, "plugins/p/docs"));
  mkdirSync(join(root, "plugins/p/skills/s"), { recursive: true });
  const doc = "# Dok\n\n## Slik snakker du med personen\n\n- Svar kort.\n\n### Et eksempel\n\n> Kort.\n\n## Noe annet\n\nIkke med.\n";
  writeFileSync(join(root, "plugins/p/docs/oppsettet.md"), doc);
  assert.equal(avsnitt(doc, "slik-snakker-du-med-personen"), "- Svar kort.\n\n### Et eksempel\n\n> Kort.", "til neste overskrift på samme nivå");
  assert.equal(avsnitt(doc, "finnes-ikke"), null);
  const skill = (innhold) => `# Skill\n\n<!-- fra docs/oppsettet.md#slik-snakker-du-med-personen: kopiert med node scripts/sync-shared.mjs, endres der -->\n${innhold}<!-- slutt -->\n\n## Resten\n`;
  const fil = join(root, "plugins/p/skills/s/SKILL.md");
  writeFileSync(fil, skill("\n- Svar langt.\n\n"));
  assert.deepEqual(run(root).filter((x) => x.check === "skills").map((x) => `${x.file}: ${x.message}`), ["plugins/p/skills/s/SKILL.md: Blokken fra docs/oppsettet.md#slik-snakker-du-med-personen er ikke lik avsnittet i dokumentet. Dokumentet er kilden: endre det der, og kjør node scripts/sync-shared.mjs"]);
  assert.deepEqual(skrivBlokker(root), [fil]);
  assert.equal(readFileSync(fil, "utf8"), skill("\n- Svar kort.\n\n### Et eksempel\n\n> Kort.\n\n"));
  assert.deepEqual(blokker(root).map((b) => b.same), [true]);
  assert.deepEqual(run(root).filter((x) => x.check === "skills"), []);
  writeFileSync(fil, skill("").replace("#slik-snakker-du-med-personen", "#borte"));
  assert.match(run(root).find((x) => x.check === "skills").message, /^Kopierer docs\/oppsettet\.md#borte, som ikke finnes i plugins\/p/);
});
