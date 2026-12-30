# neo-forvaltning

Neo Systems sine offentlige plugins til Claude Code: for kommuner, virksomheter og partnere som forvalter oppsettet
sitt i [Neo](https://neosystems.ai), og for den som lager Altinn-skjemaer.

**Mot Neo**: `forvaltning` og `solution` med skript mot Neo sitt API og en maskinklient i sandkassen, `monitoring` og
`data` gjennom Neo sin MCP-server med personens egen innlogging:

| Plugin | Hva |
|---|---|
| [`forvaltning`](./plugins/forvaltning) | Repoet og veien inn og ut av Neo: starten fra null med trappa og maskinklienten i sandkassen, snapshot, planen for alle filene samlet og gjennomføringen av en konfigversjon (fra greina under testen, fra main etter merge) med skript mot Neo sitt API, config-fila for alle pluginene, hemmelighetene som referanser til hvelvet, sjekken av repoet, og oppdateringen av repoet og pluginene (`forvaltning:oppdater`) |
| [`solution`](./plugins/solution) | Løypa fra en idé til en løsning som er testet i UI og gitt til kunden: research, krav, design, konfig i Neos format i `oppsett/`, testene og funnene, og gjennomgangen av konfigen mot mønstrene |
| [`monitoring`](./plugins/monitoring) | Flytene og kjøringene i et tidsvindu, og feilsøk av én kjøring |
| [`data`](./plugins/data) | Spørsmål om sakene, bare lesing, med personopplysninger maskert |

**Systemene**: de eksterne partene Neo kobles til. En systemplugin har oppskriften for oppsettet hos kunden, og sier
i manifestet hvilke typer integrasjon Neo har mot systemet. De fleste har også rå lese-kall til feilsøk: hva sier
systemet selv, mot hva Neo gjorde.

| Plugin | Systemet | Typene i Neo | Lese-kall |
|---|---|---|---|
| [`fiks`](./plugins/fiks) | KS Fiks: SvarUt, SvarInn og Folkeregisteret | `KS_FIKS`, `SVARINN` | ja |
| [`altinn`](./plugins/altinn) | Altinn: skjemaene (med Digdirs skills og publiseringen), instanser, prosess og hendelser | `ALTINN_APPS` | ja |
| [`documaster`](./plugins/documaster) | Documaster, arkivet: arkivdeler, mapper, registreringer og dokumenter | `DOCUMASTER` | ja |
| [`krr`](./plugins/krr) | Kontakt- og reservasjonsregisteret | `KRR` | ja |
| [`esignering`](./plugins/esignering) | eSignering hos Digdir | `ESIGNERING` | nei |
| [`entra`](./plugins/entra) | Microsoft 365: felles postbokser fra Exchange Online, innlogging (SSO) og provisjonering (SCIM) med Entra ID | `MICROSOFT`, og innloggingen `ENTRA_ID` med SCIM | nei, kommandoene kjører et menneske |

**Utstederne**: de som utsteder klientene en integrasjon logger inn med. En utstederplugin har oppskriften for å lage
en klient der. Et system som utsteder klienter selv, er også utsteder, i sin egen plugin.

| Plugin | Utstederen | Utsteder klienter til |
|---|---|---|
| [`maskinporten`](./plugins/maskinporten) | Maskinporten, med token for kundens klienter til feilsøk: hva ble innvilget, og hvorfor ikke | KS Fiks, Altinn og Kontakt- og reservasjonsregisteret |
| [`entra`](./plugins/entra) | Kundens Entra ID | Microsoft 365, innloggingen, og Documaster når kunden velger det |
| [`fiks`](./plugins/fiks) | KS Fiks: integrasjonens egen klient og mottakersystemet for SvarInn, laget i Fiks forvaltning | KS Fiks |
| [`documaster`](./plugins/documaster) | Documasters egen pålogging | Documaster, når kunden velger det |

**Oppslag uten oppsett**: [`enhetsregisteret`](./plugins/enhetsregisteret) slår opp enheter og underenheter i
Brønnøysundregistrenes åpne API. Neo har ingen integrasjon mot det, så pluginen er verken system eller utsteder.

### Modellen

Begrepene er Neos egne: systemet er den eksterne parten, integrasjonen er Neos kobling til det, klienten er identiteten
integrasjonen logger inn med, og utstederen er den som utsteder klienten. De står ett sted, i
[`plugins/forvaltning/docs/modellen.md`](./plugins/forvaltning/docs/modellen.md), sammen med hva som gjør en type til
«i bruk» hos en kunde. `forvaltning` kjenner bare begrepene, og leser resten av manifestene (`neo-plugin.json` i hver
plugin).

Det Neo har (typene per slag, rollene og autentiseringen til en klient, og utstederne), står i
[`neo-typer.json`](./neo-typer.json), kopiert fra Neo. `scripts/check.mjs` er rød når en type eller en utsteder ikke
har en plugin, med mindre den står der som bevisst udekket med en grunn.

De som kaller Neo eller et eksternt system, leser én config-fil i kunderepoet, `.claude/neo.config.json`: miljøene i Neo
(sandkassen og produksjonen, med adressen for hvert, maskinklienten i sandkassen og MCP-serveren for `monitoring` og
`data`) og én del per plugin. Hva hver plugin leser derfra, og hva den trenger i hvelvet, står i manifestet. Fila har ingen hemmeligheter: den sier bare hvilket hvelv
nøklene ligger i (`hvelv`). Nøklene har faste navn som pluginene bestemmer (`fiks--integrasjon-passord`), legges inn med
`forvaltning:nokler`, og skriptene henter dem for kjøringen med personens egen innlogging. Ingen kopi lagres lokalt; i
CI har jobbens hemmeligheter de samme navnene. Fila er JSON, så ingen plugin trenger en YAML-leser for å kalle et system.

**Dokumentasjonen** står i pluginen som bruker den (`plugins/<plugin>/docs/`), så den følger pluginens versjon.
Inngangen er [`docs/`](./docs/README.md): mønstrene for god konfig og oppskriftene for integrasjonene.

## Kom i gang

Installer [Claude Code](https://docs.claude.com/en/docs/claude-code/setup), start det med `claude`, og legg til
markedsplassen og pluginen:

```
/plugin marketplace add Neo-Systems-AI/neo-forvaltning
/plugin install forvaltning@neo-forvaltning
```

Skal du forvalte oppsettet i Neo, kjør `/forvaltning:start`. Den fortsetter der du slapp, og fører deg fra null til et
eget, privat repo fra malen [`neo-forvaltning-mal`](https://github.com/Neo-Systems-AI/neo-forvaltning-mal) i din egen
organisasjon, med kildene koblet til, et snapshot av sandkassen forklart, og valget av hva som skal researches først.

## Sjekken av et kunderepo

Én sjekk, ett sted. Kilden står i [`check/`](./check), med `yaml` (den Neo bruker) låst i `check/package.json`, og er
bygget til én fil uten avhengigheter: `plugins/forvaltning/scripts/sjekk.mjs`. Pluginen kjører den lokalt, og malens CI
henter den samme fila i en låst versjon. Malen har ingen egen kopi av logikken.

Sjekken vurderer ikke innholdet i konfigfilene: den ser at filene i `oppsett/` og `snapshots/` er Neos filer
(`apiVersion: neo-config/v1`, `kind` og `spec`), og Neo vurderer innholdet i planen. Den sjekker
strukturen for typen i `kunde.yaml`, config-fila med sandkassen og produksjonen, kildene på endringen, påstandene i
forståelsen og landskapet, kandidatene i landskapet, kravene og `blir`, personaene, testene og testplanen, og avvikene
i `design/`.

**En rød melding sier hva som er galt, og hva man gjør:** hvilken fil, hva regelen er, og hva som retter det (flytt,
rett, legg inn, ta bort, eller kommandoen som gjør det). Den som bare ser PR-en, skal kunne rette det uten å lese koden.

Versjonen står i `check/package.json` (`node sjekk.mjs --versjon`). Når en ny versjon er merget, får merge-commiten
taggen `sjekk-v<versjon>`, og malen bytter til den i en PR med
`node scripts/las-malen.mjs <malen> sjekk-v<versjon>`, som skriver taggen og sha256 i begge filene og prøver dem.
Malen henter sjekken fra taggen og kontrollerer sha256, så
en tag som flyttes, stopper i stedet for å gi en annen sjekk. Det er slik fordi et kunderepo kan ligge på en annen
GitHub-vert enn dette repoet (kundens GitHub Enterprise), og et kall på tvers ikke kan bruke en action herfra:

```yaml
- name: Hent sjekken
  env:
    REF: "sjekk-v<versjon>"
    SHA256: "<sha256 for fila i taggen>"
  run: |
    curl -fsSL "https://raw.githubusercontent.com/Neo-Systems-AI/neo-forvaltning/$REF/plugins/forvaltning/scripts/sjekk.mjs" -o "$RUNNER_TEMP/sjekk.mjs"
    echo "$SHA256  $RUNNER_TEMP/sjekk.mjs" | sha256sum -c -
- name: Sjekken
  env:
    BASE: ${{ github.event_name == 'pull_request' && format('origin/{0}', github.base_ref) || github.event.before }}
  run: |
    # Første push i et nytt repo har ingen forrige commit: da er det ingen endring å sammenligne kildene med.
    git cat-file -e "$BASE^{commit}" 2>/dev/null || BASE=HEAD
    node "$RUNNER_TEMP/sjekk.mjs" --base "$BASE" --annotate --summary
```

Sjekken leser historikken til basen, så `actions/checkout` trenger `fetch-depth: 0`.

Sha256 for fila i en commit: `curl -fsSL <adressen> | shasum -a 256`. En ny versjon tas inn i malen med en PR som
bytter begge verdiene, i `.github/workflows/check.yml` og i `.claude/method.json`.

```bash
node sjekk.mjs [--base <ref>] [--annotate] [--summary] [--json]   # hele sjekken; rødt gir exit 1, gult står
node sjekk.mjs hos-kunden                                         # lista over det kunden må gjøre (committes ikke)
node sjekk.mjs --versjon
```

`--base` er det endringen sammenlignes med når sjekken ser at ingen lagret kilde er endret: grenen PR-en skal inn i,
og `HEAD` før det finnes noe å sammenligne med. Uten basen er det rødt, ikke hoppet over.

## Versjonene av malen

Hver versjon av malen har taggen `v<versjon>` på merge-commiten i malen der `VERSION` endres. `/forvaltning:oppdater`
slår sammen fra taggen repoet er på, så en versjon uten tag kan ikke tas inn. Den som merger en ny versjon av malen,
tagger og pusher med en gang:

```bash
git tag -a v<versjon> -m "neo-forvaltning-mal <versjon>" <merge-commiten> && git push origin v<versjon>
```

Pluginen `forvaltning` sier i `plugins/forvaltning/malen.json` hvilken versjon av malen og sjekken den er laget for.
Hooken ved starten av økta og trappa holder et kunderepo mot dem. `scripts/check.mjs` stopper når de er eldre enn det
malen har på `main`, og når versjonen på `main` ikke er tagget. Rekkefølgen er derfor: merge malen, tag den, og merge
så PR-en her med `malen.json` og `forvaltning` bumpet.

**Når runden også har en ny sjekk,** låser malen en sjekk som først får taggen sin her, så malen kan ikke gå først. Da
er rekkefølgen: merge PR-en her (med `check/`, `malen.json` og `forvaltning` bumpet), sett taggen
`sjekk-v<versjon>` på merge-commiten, merge malen, og sett taggen `v<versjon>` der. `scripts/check.mjs` tåler det i
PR-en: så lenge sjekken `malen.json` viser til, ikke er tagget, er en mal som ikke er merget, et notat med
rekkefølgen. Når taggen er satt, er `main` her rød til malen er merget og tagget. Låsen i malens PR skrives med
sha256 for den bygde fila i PR-en her, og `node scripts/las-malen.mjs <malen> sjekk-v<versjon>` viser at den stemmer
når taggen finnes.

## Et nytt system, en ny utsteder, en ny type

Dette følger med når Neo får en ny integrasjon, på linje med release notes og integrasjonsdokumentasjonen. `forvaltning`
endres ikke: den leser manifestet til hver plugin der pluginen ligger på maskinen, så kunden får det nye når pluginene
oppdateres.

**En ny type mot et system som har en plugin** (for eksempel en tredje type hos KS Fiks):

1. Legg typen inn i [`neo-typer.json`](./neo-typer.json), under slaget, med navnet Neo har.
2. Legg en oppføring i manifestet til systemet (`plugins/<system>/neo-plugin.json`): `type`, `klienter` (hver med
   `rolle`, `auth`, `utstedere` og scopene, verdiene og hemmelighetene den bærer), `verdier`, `hemmeligheter` og
   `oppskrift`. En integrasjon har også `evner`, uttrykkelig: det den må være klar for utover «klar til bruk», hver
   med `id` slik Neo har den, `navn`, `steg` (stegtypene i en flyt som bruker evnen, slik de står under `steg` i
   `neo-typer.json`), `doc` (knappen som måler den i Neo, og hva den krever), og `strom: true` når den bare trengs i en
   flyt som starter på en strøm. Har den ingen, står `evner: []`.
   `etablert.mjs` i `forvaltning` lister evnene flytene bruker.
3. Skriv stegene i oppskriften (`plugins/<system>/docs/`), under overskriften `oppskrift` viser til.
4. Bump pluginen.

**Et nytt system:**

1. `plugins/<system>/.claude-plugin/plugin.json`, og oppføringen i `.claude-plugin/marketplace.json`.
2. `plugins/<system>/neo-plugin.json`: `format`, `plugin`, `system` (navnet på den eksterne parten), og typene som over.
   Utsteder systemet klienter selv, har manifestet også `utsteder`. Systemene stegene i oppskriften logger inn i, står
   i `identiteter`, slik personaene navngir dem; ett av flere skrives som en liste i lista. Feltet står uttrykkelig:
   `identiteter: []` når ingen steg logger inn. Innloggingen hos en utsteder står i utstederens manifest, ikke i
   systemets: den trengs bare når kunden har valgt den utstederen. Oversikten over integrasjonene sier før et steg starter om en persona
   med identiteten mangler.
3. `plugins/<system>/docs/<system>.md`, med formen oppskriftene har: «Hvem gjør hva», «Tilgangen» med tabellen
   (Tilgangen, Sjekken, Mangler den), stegene som `###` med **Hvem**, **Leser tilbake**, **Ferdig når** og
   **Verifiseres** med kanalen, så «Verdiene», «I Neo» og «Slik prøves det».
   [`esignering`](./plugins/esignering) er den minste som er hel.
4. `plugins/<system>/README.md`, raden i tabellen øverst her, og raden i [`docs/README.md`](./docs/README.md).
5. Valgfritt: et lese-skript og en skill (`/<system>:api`), slik [`krr`](./plugins/krr) har. Skriptet leser scopene
   fra manifestet (`scopene` i `shared/neo-config.mjs`), og har ingen kopi av dem.

**En ny utsteder:** legg utstederen inn i `neo-typer.json`, under `utstedere`, slik Neo fører den på klienten. Lag så
en plugin som over, med `utsteder` i manifestet i stedet for `system`: `navn`, `neo` (navnet fra `neo-typer.json`),
`oppskrift` (stegene for å lage en klient der), verdiene og hemmelighetene for klientene, og `klienter` når klientene
står med navn i utstederens del av config-fila. Systemene som kan bruke den, nevner den i `utstedere` på klienten.
Ingen annen plugin endres.

**Et nytt steg i Neo** som kaller med en integrasjon, eller som slår opp i en kartkilde: legg det inn under `steg` i
`neo-typer.json`, og kjør `node scripts/sync-shared.mjs`. `etablert.mjs` i `forvaltning` leser kopien i pluginen.

**Sjekken fanger det som mangler.** `node scripts/check.mjs` er rød når en type eller en utsteder i `neo-typer.json`
ikke har en plugin, når et manifest har en type, en rolle, en autentisering eller en utsteder Neo ikke har, når en
utsteder som nevnes, ikke har en utstederplugin, når `oppskrift` viser til en overskrift som ikke finnes eller ikke har
steg, når et steg mangler hvem, ferdig når eller verifiseringen, når en verdi eller en hemmelighet i manifestet ikke
står i oppskriften, og når en verdi verken er et valg kunden tar (`valg`) eller lest tilbake i et steg («Leser tilbake»). Den som prøver et nytt system før det er ute, peker `forvaltning` på mappa:
`NEO_FORVALTNING_MANIFESTER=<repoet>/plugins`.

**En type som bevisst ikke dekkes,** står under `udekket` i `neo-typer.json`, med grunnen. Hos kunden gir en type ingen
plugin kjenner, en gul rad i oversikten over integrasjonene (`integrasjoner.mjs`).

## Hva som ligger her, og hva som ikke gjør det

- **Her:** pluginene vi deler med kunder og partnere, versjonert, og sjekken av et kunderepo. En fiks her treffer alle
  ved neste oppdatering.
- **I malen:** strukturen og reglene for ett kunderepo, og CI som henter sjekken. Ingen plugins, ingen sjekk-logikk og
  ikke noe innhold.
- **Ikke her:** noe om en enkelt kunde, eller det Neo Systems bruker internt.
- **Aldri her eller hos oss:** kundens hemmeligheter, klienter, sertifikater og kontoer. De er kundens, i kundens hvelv.

## Bidra

Endringer går som PR mot `main`, med `check` grønn. Lokalt:

```bash
node --test "scripts/*.test.mjs" "shared/*.test.mjs" "plugins/**/*.test.mjs"
node scripts/check.mjs
(cd check && npm ci && node --test && node build.mjs --check)
```

Etter en endring i `shared/`, eller i et avsnitt i `docs/` som en skill har en kopi av (blokken `<!-- fra docs/… -->`): `node scripts/sync-shared.mjs`. Etter en endring i `check/`: `node check/build.mjs`, og
bump versjonen i `check/package.json`. Bump versjonen til en plugin både i `plugin.json` og i
`.claude-plugin/marketplace.json`; beskrivelsen står bare i `plugin.json`.

## Lisens

MIT, se [`LICENSE`](./LICENSE). Digdirs skills i `plugins/altinn` har sin egen MIT-lisens i
[`plugins/altinn/LICENSE-DIGDIR`](./plugins/altinn/LICENSE-DIGDIR).
