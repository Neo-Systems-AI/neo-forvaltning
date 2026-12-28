import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { kjor, main, medBevis, nullstill, render, Usage } from "./nullstill-bevis.mjs";

// Bevisene for ett miljø nullstilles når sandkassen er laget på nytt: det som ble lest i den gamle, gjelder ikke.

const HOS_KUNDEN = `# Hos kunden

## klient Lag klienten

\`\`\`yaml
hvem: IT
gjor: agent
miljo:
  sandkasse:
    status: ferdig         # ikke-startet, i-gang, ferdig eller gjelder-ikke
    bevis:
      dato: 2027-01-12
      hvordan: api
      hva: "Klienten har scopet"
      verdier: [maskinporten.clientId]

  produksjon:
    status: ferdig
    bevis: { dato: 2027-02-01, hvordan: api, hva: "Klienten i produksjonen har scopet" }
\`\`\`

## avtale Inngå avtalen

\`\`\`yaml
hvem: Arkivlederen
gjor: menneske
etter: [klient]
miljo:
  sandkasse: { status: ferdig, bevis: { dato: 2027-01-13, hvordan: kan-ikke, hva: "Avtalen ligger hos kunden" } }
  produksjon:
    status: ikke-startet
\`\`\`

## test Opprett testbrukeren

\`\`\`yaml
hvem: IT
gjor: menneske
miljo:
  sandkasse:
    status: i-gang
  produksjon:
    status: gjelder-ikke
    hvorfor: Produksjonen har ekte brukere
\`\`\`

## varsel Slå på varslingen

\`\`\`yaml
hvem: IT
gjor: menneske
miljo:
  sandkasse:
    status: gjelder-ikke
    hvorfor: Sandkassen sender ikke varsler
\`\`\`

## senere Det som ikke er startet

\`\`\`yaml
hvem: IT
gjor: menneske
\`\`\`
`;

const KRAV = `# Forløpet

## svar Søkeren får svar

\`\`\`yaml
flyt: deterministisk
hvorfor: Forskriften gir søkeren svar innen en frist.
kilde: [K1]
blir:
  - fil: oppsett/case-types/parkering.yaml
  - steg: Teamet «Parkering» settes opp i Neo
    hvorfor: Team er miljø, ikke konfig
    miljo:
      sandkasse:
        status: ferdig
        bevis:
          dato: 2027-01-12
          hvordan: ui
          hva: "Teamet står under Team i sandkassen"
          dekker: ["kartkilde:gatenett"]
  - steg: Flyten «Parkering – inntak» slås på
    hvorfor: En flyt slås på i Neo, ikke i fila
    folger: ["flyt:Parkering – inntak"]
  - onske: Fristen vises i oversikten
    hvorfor: Neo viser ikke fristen der ennå
\`\`\`
`;

const repo = (filer) => {
  const root = mkdtempSync(join(tmpdir(), "nullstill-"));
  for (const [p, t] of Object.entries({ ".claude/neo.config.json": JSON.stringify({ version: 1, neo: { environments: ["sandkasse", "produksjon"], defaultEnv: "sandkasse" } }), "kunde.yaml": 'type: kunde\nkunde: { navn: Eksempel kommune, organisasjonsnummer: "" }\n', ...filer })) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), t);
  }
  // Config-fila finnes fra roten av git-repoet. Skriptet selv spør ikke git om noe.
  execFileSync("git", ["init", "-q", root]);
  return root;
};
const FILER = { "integrasjoner/maskinporten/hos-kunden.md": HOS_KUNDEN, "losninger/parkering/krav/forlop.md": KRAV, "losninger/parkering/losning.md": "# Parkering\n" };

test("teksten: miljøet settes til ikke-startet uten bevis, og resten av fila står", () => {
  const r = nullstill(HOS_KUNDEN, "sandkasse");
  assert.deepEqual(r.endret, [{ line: 9, status: "ferdig", bevis: true }, { line: 29, status: "ferdig", bevis: true }, { line: 40, status: "i-gang", bevis: false }]);
  const ventet = HOS_KUNDEN
    .replace('  sandkasse:\n    status: ferdig         # ikke-startet, i-gang, ferdig eller gjelder-ikke\n    bevis:\n      dato: 2027-01-12\n      hvordan: api\n      hva: "Klienten har scopet"\n      verdier: [maskinporten.clientId]\n', "  sandkasse:\n    status: ikke-startet\n")
    .replace('  sandkasse: { status: ferdig, bevis: { dato: 2027-01-13, hvordan: kan-ikke, hva: "Avtalen ligger hos kunden" } }\n', "  sandkasse:\n    status: ikke-startet\n")
    .replace("  sandkasse:\n    status: i-gang\n", "  sandkasse:\n    status: ikke-startet\n");
  assert.equal(r.text, ventet, "produksjonen, gjelder-ikke og linjene rundt står som de sto");
  assert.deepEqual(nullstill(r.text, "sandkasse"), { text: r.text, endret: [] }, "en gang til endrer ingenting");
  assert.equal(nullstill(HOS_KUNDEN, "produksjon").endret.length, 1, "bare miljøet det spørres om");
  // Utenfor en yaml-blokk røres ingenting.
  const prosa = "miljo:\n  sandkasse:\n    status: ferdig\n";
  assert.deepEqual(nullstill(prosa, "sandkasse"), { text: prosa, endret: [] });
});

test("repoet: oppgavene hos kunden og stegene på kravene nullstilles, og etablert.mjs ser ingen bevis etterpå", () => {
  const root = repo(FILER);
  try {
    assert.deepEqual(medBevis(root, "sandkasse").map((x) => [x.file, x.hva, x.status, x.bevis]), [
      ["integrasjoner/maskinporten/hos-kunden.md", "maskinporten/klient", "ferdig", true],
      ["integrasjoner/maskinporten/hos-kunden.md", "maskinporten/avtale", "ferdig", true],
      ["integrasjoner/maskinporten/hos-kunden.md", "maskinporten/test", "i-gang", false],
      ["losninger/parkering/krav/forlop.md", "«Teamet «Parkering» settes opp i Neo» (kravet svar)", "ferdig", true],
    ]);
    // Uten --skriv skrives ingenting.
    const tort = kjor(root, "sandkasse");
    assert.deepEqual([tort.skrevet, tort.plan.map((p) => [p.file, p.endret.length]), tort.igjen], [false, [["integrasjoner/maskinporten/hos-kunden.md", 3], ["losninger/parkering/krav/forlop.md", 1]], []]);
    assert.equal(readFileSync(join(root, "integrasjoner/maskinporten/hos-kunden.md"), "utf8"), HOS_KUNDEN);
    assert.match(render(tort), /^# Bevisene for sandkasse\n\n4 steg har status eller bevis for sandkasse, og settes til ikke-startet uten bevis:\n\n- integrasjoner\/maskinporten\/hos-kunden\.md: 3 steg \(linje 9, 29, 40\)\n- losninger\/parkering\/krav\/forlop\.md: 1 steg \(linje 14\)\n\nIngenting er skrevet\. Kjør med --skriv for å skrive filene\.$/);

    const skrevet = kjor(root, "sandkasse", { skriv: true });
    assert.deepEqual([skrevet.skrevet, skrevet.igjen], [true, []]);
    assert.deepEqual(medBevis(root, "sandkasse"), [], "lest på nytt, slik sjekken leser filene");
    assert.equal(medBevis(root, "produksjon").length, 1, "produksjonen har beviset sitt");
    const krav = readFileSync(join(root, "losninger/parkering/krav/forlop.md"), "utf8");
    assert.match(krav, /    miljo:\n      sandkasse:\n        status: ikke-startet\n  - steg: Flyten «Parkering – inntak» slås på\n    hvorfor: En flyt slås på i Neo, ikke i fila\n    folger: \["flyt:Parkering – inntak"\]\n/);
    assert.doesNotMatch(krav, /bevis|dekker/);
    assert.match(render(skrevet), /4 steg er satt til ikke-startet i sandkasse, uten bevis:/);
    assert.match(render(kjor(root, "sandkasse", { skriv: true })), /Ingen steg har status eller bevis for sandkasse\. Ingenting å nullstille\.$/);
  } finally {
    rmSync(root, { recursive: true });
  }
});

test("en form skriptet ikke skriver om, står igjen: skriptet sier hvor, og gir exit 1", () => {
  // Hele miljo på én linje, og den gamle formen med status rett på steget.
  const enLinje = "# Hos kunden\n\n## klient Lag klienten\n\n```yaml\nhvem: IT\ngjor: agent\nmiljo: { sandkasse: { status: ferdig, bevis: { dato: 2027-01-12, hvordan: api, hva: x } } }\n```\n";
  const root = repo({ ...FILER, "integrasjoner/krr/hos-kunden.md": enLinje });
  const cwd = process.cwd();
  process.chdir(root);
  try {
    const linjer = [];
    assert.equal(main([], { log: (l) => linjer.push(l) }), 1);
    assert.match(linjer.join("\n"), /❌ Kan ikke skrives om av skriptet: 1 steg i filene under, der ikke hvert steg ble funnet\. Rett dem for hånd, til `miljo\.sandkasse\.status: ikke-startet` uten `bevis`:\n\n- integrasjoner\/krr\/hos-kunden\.md: krr\/klient \(ferdig, med bevis\)$/);
    assert.equal(readFileSync(join(root, "integrasjoner/krr/hos-kunden.md"), "utf8"), enLinje);
    const etter = [];
    assert.equal(main(["--skriv"], { log: (l) => etter.push(l) }), 1);
    assert.match(etter.join("\n"), /4 steg er satt til ikke-startet i sandkasse, uten bevis:[\s\S]*❌ Står igjen: 1 steg\. Rett dem for hånd[\s\S]*- integrasjoner\/krr\/hos-kunden\.md: krr\/klient \(ferdig, med bevis\)$/);
    assert.throws(() => main(["--alt"]), Usage);
  } finally {
    process.chdir(cwd);
    rmSync(root, { recursive: true });
  }
});
