---
name: oppdater
description: Holder kunderepoet og pluginene oppdatert, så ingen havner bakpå. Viser pluginene som er bak markedsplassen, som er på uten å være installert, eller som er installert flere steder med ulike versjoner, og repoet som er på en eldre mal. Tar inn endringene i malen som en treveis-sammenslåing per fil, med den låste sjekken og versjonene i kunde.yaml, som én PR, og viser hva som er nytt mellom versjonene. Bare lesing til personen har sagt ja. Kjør når starten av økta sier at repoet er bak, når trappa viser noe gult, og før en ny løsning startes.
---

# Oppdater

Repoet og pluginene skal være på de nyeste versjonene. Skriptet leser alt fra kildene når det kjører: installasjonen
(`claude plugin list --json`), markedsplassen og malen på github.com, og repoet. Det har ingen liste av sitt eget.

## 1. Se hva som er bak

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/oppdater.mjs"
```

Bare lesing. Skriptet sier:

- **Pluginene:** versjonen per plugin og scope mot markedsplassen, plugins som er på i `.claude/settings.json` uten å
  stå i installasjonslista, og plugins som er installert flere steder med ulike versjoner. Under står kommandoene som
  retter det.
- **Malen:** versjonen i `verktoy.mal` i `kunde.yaml` mot den nyeste versjonen av malen, hvilken versjon hver fil står
  på, og hva som skjer med den. Når bare den låste sjekken er bak, tas den inn alene.
- **Det som er nytt:** commit-meldingene i malen og i pluginene mellom versjonene.

Vis det til personen slik skriptet gir det, med det som er nytt i klarspråk. Exit 0 betyr at alt er oppdatert; si det
på én linje. Kan ikke malen leses, står feilen under «Malen» med hva personen gjør, og pluginene vises likevel.

## 2. Pluginene, etter ja

Pluginene ligger på personens maskin, ikke i repoet. Spør først, og kjør kommandoene skriptet ga, etter ja:

```bash
claude plugin marketplace update neo-forvaltning
claude plugin update <plugin>@neo-forvaltning --scope <scope>
claude plugin install <plugin>@neo-forvaltning --scope project
```

Endrer installasjonen `.claude/settings.json` i repoet, hører endringen hjemme i PR-en med malen.

Agenten fortsetter i den samme økta, uten omstart. Økta har den gamle versjonen av skillene lastet, så etter
oppdateringen leser agenten denne skillen på nytt som en fil fra den nye installasjonen, og kjører skriptene derfra.
Stien gir `plugin-sti.mjs`, som leser `claude plugin list --json`. Let ikke etter den i mappene selv: den gamle
versjonen ligger der fortsatt.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/lib/plugin-sti.mjs" forvaltning    # <installPath>
node "<installPath>/scripts/oppdater.mjs"
```

Skråstrek-kommandoene og hookene følger den nye versjonen etter `/reload-plugins`, eller neste gang Claude Code
startes. Si det på én linje til slutt.

## 3. Malen, som en PR

Hver fil holdes mot alle versjonene av malen. Står den helt lik en av dem, er den ikke endret i repoet, og den byttes,
også når den står på en eldre versjon enn `verktoy.mal`. Er den endret i repoet, slås den sammen treveis, med malen på
`verktoy.mal` som base:

| Fila | Hva skjer |
|---|---|
| Står lik en versjon av malen | byttes med malens |
| Ny i malen | kommer med |
| Flyttet i malen | slås sammen mot den nye stien, og den gamle tas bort |
| Endret i repoet (`kunde.yaml`, `felles/kilder/kilder.md` og andre) | slås sammen; en konflikt står med markører |
| `.claude/neo.config.json` og `.claude/settings.json`, endret i repoet | slås sammen nøkkel for nøkkel: repoets verdier står, nye nøkler fra malen kommer inn, og det gir ingen konflikt |
| En binærfil endret i repoet | skrives ikke; personen avgjør |
| Fjernet i malen, og står lik en versjon av malen | fjernes |
| Fjernet i malen, men endret i repoet, eller endret i malen, men fjernet i repoet | står; personen avgjør |

Det `forvaltning` skriver i `snapshots/` og `reports/`, røres aldri; bare README-ene der er malens.

Den låste sjekken i `.github/workflows/check.yml` og `.claude/method.json` følger malen. `VERSION` og `verktoy` i
`kunde.yaml` settes til malens.

Etter personens ja, når pluginene er oppdatert:

```bash
git fetch origin
git switch -c oppdater/mal-<versjon> origin/main
node "<installPath>/scripts/oppdater.mjs" --skriv
```

`<installPath>` er installasjonen etter oppdateringen i steg 2; ble ingen plugin oppdatert, er den
`${CLAUDE_PLUGIN_ROOT}`. `--skriv` stopper når arbeidstreet har endringer som ikke er committet, og når pluginene er
bak: oppdater dem først. Exit 1 betyr at noe står til personen:

- **En konflikt:** vis de to sidene, si hva malen endret og hvorfor (fra endringsloggen), og foreslå hvordan de slås
  sammen. Personen avgjør, og markørene tas bort.
- **En fil som står eller er borte, eller en binærfil:** vis malens versjon, og spør om den skal tas bort, beholdes
  eller tas inn.

Før commit:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/oppdater.mjs" --markorer
git diff --check
```

Den første stopper når en konfliktmarkør står igjen, den andre på mellomrom og markører i diffen. Kjør så sjekken av
repoet (`check` i `.claude/method.json`) til den er grønn, commit, og åpne én PR. Beskrivelsen sier
versjonene, hva som er nytt fra endringsloggen, og hvordan hver konflikt ble løst.

## 4. Sjekken etterpå

Når pluginene og repoet er oppdatert, kjør trappa med `/forvaltning:env`. Repoet følger pluginen når trinn 3 ikke har
noe gult.

**Stegene hos kunden uten miljø.** Sier sjekken at en `integrasjoner/<system>/hos-kunden.md` ikke sier hvilket miljø
statusen gjelder, står stegene på formen fra før statusen ble per miljø. Den leses fortsatt, og er gul, ikke rød.
Skriv stegene om i PR-en med malen, slik `integrasjoner/README.md` viser: `status` og `bevis` flyttes inn under
`miljo.<miljøet beviset er fra>`. Et steg som ikke er startet, mister bare `status`-linja. Vet ingen hvilket miljø et
ferdig steg ble verifisert i, er det ikke verifisert: sett det til `ikke-startet` i sandkassen, så leses det tilbake
på nytt.

## Regler

- **Bare lesing til personen har sagt ja.**
- **Endringer i repoet går som en PR**, og sjekken er grønn før den leveres.
- **Installasjonen endres bare etter ja,** med kommandoene skriptet ga.
- **Ingen hemmeligheter.** Skriptet leser ingen nøkler, og ingen verdi skrives i en fil eller i samtalen.
