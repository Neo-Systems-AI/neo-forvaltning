# solution

Å designe og bygge en løsning i Neo: fra en idé eller en kunngjøring til konfig som er testet i UI og gitt til kunden.
Løypa er skillene under, i rekkefølge. Hver skill gjør ett ledd og vet ikke om de andre; løypa står bare her. Veien
inn og ut av Neo (snapshot, plan og gjennomføring), starten av repoet, config-fila og hemmelighetene står i
pluginen [`forvaltning`](../forvaltning/README.md).

## Løypa

Start ender med veivalget, før noen research: landskapet fra null, en liste kommunen har som prioriteres, eller
detaljen i én prosess som er bestemt. **01 står etter start og før landskapet:** start skriver den første versjonen av
det felles (`felles/kilder` og `felles/forstaelse`) fra intervjuet, og 01 bygger den ut fra kildene, én gang per repo,
før landskapet eller 02. De to første veiene går gjennom landskapet, der kandidatene vurderes og rekkefølgen
begrunnes; den tredje går rett til 02. Når en kandidat velges, blir den en løsning, og 02 bygger på vurderingen.

Løypa går så i tre ledd: research, så datakartet, så spesifikasjonen med veiviseren og brukeropplevelsen i sentrum. Det de
to første leddene finner (kildene, forståelsen, kravene, hvilke data som finnes, hvor de kommer fra og hva som kan
regnes), føres inn i det tredje, der saksbehandleren leser, gjør og fører det. Testplanen skrives sammen med
spesifikasjonen, før konfigen, og konfigen bygges mot den. Så går løkka: en konfigversjon i sandkassen, en runde, funnene
og rettingene, og en ny runde, til en runde er ren.

| # | Skill | Spørsmålet | Fra → til | Personen avgjør |
|---|---|---|---|---|
| — | `forvaltning:start` | Er repoet klart, og hvilken vei går vi? | Ingenting → et repo i kundens GitHub-organisasjon (eller hos forvalteren til kunden har en), intervjuet som kilde, kildene koblet til, et snapshot forklart, og veivalget | Typen og kunden, maskinklienten, og veien |
| 01 | `solution:01-research-organisation` | Hva er felles for løsningene? | Den første versjonen fra intervjuet → `felles/kilder` og `felles/forstaelse`: kunden i et kunderepo, målgruppen og feltet i et repo for standardløsninger | Spørsmålene |
| veivalg 1–2 | `solution:research-landscape` | Hvilke prosesser, hvor gjør det vondt, og hvilken tar vi først? | Målet, og landskapet fra null eller kommunens liste → `felles/landskapet`: kandidatene og rekkefølgen | Rekkefølgen, og den neste løsningen |
| 02 | `solution:02-research-process` | Hvordan går prosessen, og hva sier hjemmelen? | En idé eller en kandidat i landskapet (veivalg 3: rett hit) → `kilder` og `forstaelse` | Avvikene i forståelsen |
| 03 | `solution:03-write-requirements` | Hva må holde? | → `krav` | Kravene |
| 04 | `solution:04-write-specification` | Hva møter saksbehandleren, steg for steg, og hvilke valg former resten? | Kravene, forståelsen og datakartet → spesifikasjonen i `design/`, med veiviseren først, og det felles i `felles/` | Det bare kunden kan avgjøre |
| 05 | `solution:05-write-tests` | Hvordan prøver vi det? | → testcasene, testplanen og personaene, før konfigen | — |
| 06 | `solution:06-build-config` | Hvordan ser konfigen ut? | Spesifikasjonen, testplanen og mønstrene → `oppsett/` i roten, i rekkefølgen Neo gir, og `blir` på kravene | — |
| 07 | `forvaltning:plan`, så `forvaltning:gjennomfor` | Er konfigversjonen i sandkassen? | `oppsett/` → planen fra Neo → fil for fil i sandkassen, og snapshotet etterpå (`forvaltning:snapshot`) | Godkjenningen når endringen merges, når kunden har en godkjenner |
| 08 | `solution:08-prepare-test-run` | Er runden klar? | Konfigversjonen og testplanen → nullpunktet i endringens resultater | Menneskestegene |
| 09 | `solution:09-run-ui-test` | Holder det i UI? | → en seksjon i resultatene, funnene i funnlista, og opptakene når runden er ren | Observasjonene |
| 10 | `solution:10-triage-findings` | Hva retter vi, og hvor? | Funnene → rettet i konfigen (tilbake til 06), et valg for kunden, eller et ønske til Neo | Valgene, og om akseptkriteriet holder |

**Datasporet** går ved siden av 03–04, fra forståelsen og scenarioene til dataene spesifikasjonen og testen trenger.
Konfig og data påvirker hverandre: scenarioene kommer fra kravene, et hull i dataene kan bli et krav eller et ønske til
Neo, og det dataene kan gi, avgjør hva saksbehandleren ser i hvert steg. Sporene møtes i 04.

```text
start (intervjuet, veivalget) → 01 → (landskapet → en kandidat velges) → 02
01–02 research → 03 krav
   └── data: data-01 datakartet → data-02 kildene → data-03 personene → data-04 fasiten → data-05 sakene
04 spesifikasjonen med veiviseren → 05 testplanen → 06 konfigen
   → løkka: 07 konfigversjonen i sandkassen → 08 klar → 09 runden → 10 funnene → rett i 06 → 07 … til en runde er ren
   → endringen merges → overleveringen
```

| # | Skill | Spørsmålet | Fra → til | Personen avgjør |
|---|---|---|---|---|
| data-01 | `solution:data-01-map-data` | Hva krever hvert scenario av data? | Scenarioene → `data/datakart.md`: verden og tidspunktet, forløpet per scenario, lagene, slaget, kilden og dekningen | Hva som mockes |
| data-02 | `solution:data-02-check-sources` | Hvor kommer dataene fra? | Datakartet → `felles/data/kilder.yaml`, og bruddene | Kildene |
| data-03 | `solution:data-03-find-persons` | Hvem handler sakene om? | Testmiljøet → personene i `data/caser/` | — |
| data-04 | `solution:data-04-compute-facts` | Hva skal saksbehandleren se? | Kildene og Neo → fasiten i `data/caser/`, og `felles/data/verden/` | Avvikene |
| data-05 | `solution:data-05-make-cases` | Hvordan kommer saken inn? | Datacasene → saken, `data/dokumenter/` og mockene | — |

**Tre slags verdier.** Fakta leses fra kilden. Avledninger regner Neo ut, med sine egne funksjoner. Vurderinger regnes
aldri ut på forhånd: det scenarioet venter, står i testcasen og er det testen prøver.

01 tas én gang per repo, og landskapet holdes ved like for hele repoet; resten per løsning. Hvordan prioriteringen og
gevinsten vurderes, står i README-en i `felles/landskapet/`. Promoteringen fra sandkassen til produksjonen gjør kundens org-admin i
Neo. Å pakke løsningen som en Løsning i Neo er ikke en del av løypa: i dag lager bare Neo og partnere Løsninger, og
kunden tar dem i bruk fra katalogen.

### Løkka

- **Det som testes, er en konfigversjon:** commiten som er gjennomført i sandkassen. Sandkassen er kundens testrigg; det
  finnes ingen annen. Under løkka gjennomfører agenten fra endringens gren, og merger når en runde er ren. `main` er det
  som gjelder.
- **Kunden avgjør styringen.** Agenten merger selv når sjekken er grønn. Har kunden en godkjenner (`godkjenner` i
  `kunde.yaml` er fylt ut), godkjenner hen endringene i `oppsett/`, med planen, før merge: agenten ber om det, og
  godkjenningen er gitt når PR-en har en godkjennende review fra `godkjenner.github`
  (`gh pr view <nr> --json reviews`). Krever GitHub en godkjenning (`gh pr view <nr> --json reviewDecision` gir
  `REVIEW_REQUIRED`), ber agenten om den. En tom `godkjenner` er et gyldig valg: agenten legger ikke på mer styring enn
  kunden har valgt, spør ikke om det, og ber aldri en kunde uten godkjenner om å skaffe en. Der en tekst sier
  «godkjenningen», gjelder den når kunden har en godkjenner. Hvordan kunden skrur til, står i README-en i kunderepoet,
  under «Godkjenningen».
- **Signalene er like mye verdt:** det personen sier og gjør, ført ordrett; det skjermen viser; og det Neo gjør i
  bakgrunnen. Agenten har sin egen menneskelinse, og personen ser opptakene når det passer.
- **Utgangspunktet er at kunden ikke klarer noe selv.** Claude bruker maskinklienten mot API-et, og brukerens egen
  innlogging mot MCP-serveren og i UI. Den lager ingen egne kontoer. I kanalene inn sender agenten selv, med syntetiske identiteter i
  testmiljøene. Fødselsnummeret i innloggingen limer personen inn: agenten klikker seg fram til feltet, og gir nummeret
  alene i en kodeblokk i samtalen.
- **Menneskestegene:** Et menneske gjør det som krever en ekte identitet eller en hemmelighet. Krever steget et ja fra
  brukeren (tilgang for personer, sletting), gjør agenten det etter ja-et i chatten. Promoteringen til produksjonen
  gjør bare kundens org-admin. En ekte identitet er en ekte persons innlogging: BankID, MinID, Ansattporten i
  produksjon, eller en konto i Entra. En syntetisk identitet i et testmiljø er ikke det, og hvem som logger inn i et
  system, står i [Innloggingen i et system](../forvaltning/docs/oppsettet.md#innloggingen-i-et-system); en hemmelighet er et
  passord eller en nøkkel i hvelvet eller i et felt, og hvordan den håndteres, står i [Når et system viser en
  hemmelighet](../forvaltning/docs/hvelvet.md#når-et-system-viser-en-hemmelighet). Resten i sandkassen gjør agenten selv, med maskinklienten eller
  brukerens innlogging: slår en flyt av og på (med bryteren i lista over flyter, ikke i editoren), publiserer en
  veiviser, lager strømmer og andre objekter som ikke er filer ennå, og setter organisasjonsinnstillinger. Etter en
  endring i UI tas et snapshot, og det som er endret, tas inn i `oppsett/` eller står som et steg på kravet.
- **Et menneskesteg er ferdig forberedt.** Agenten gjør først alt fram til det bare mennesket kan gjøre: åpner siden,
  fyller ut skjemaet, og starter kommandoen i en terminal brukeren ser, så den står og venter på verdien. Har agenten
  ingen slik terminal, gir den kommandoen klar til å limes inn, med verdiene fylt ut. Så ber den om bare det mennesket
  må gjøre, som korte, nummererte handlinger («1. Trykk «Opprett klient». 2. Lim hemmeligheten inn i terminalen.»),
  uten å forklare det agenten selv har gjort. Trenger steget et ja fordi det endrer noe utenfor repoet, stilles
  spørsmålet sammen med det som er forberedt, ikke som en egen runde først. Imens fortsetter agenten med det som ikke
  venter på steget, så brukeren aldri stopper løkka. Før et steg gis til brukeren, prøver agenten kanalene sine.
- **Hvert steg verifiseres rett etter, ett om gangen.** Både agentens og menneskets steg har «Ferdig når», og en
  verifisering før neste steg. Agenten verifiserer selv der den kan: med et API eller en kommando i pluginen for
  systemet, eller ved å lese siden i nettleseren. Går ikke det, sier agenten nøyaktig hva brukeren skal se på, og hvor,
  og fører svaret. Beviset (hva som ble sjekket, når og hvordan) står der statusen står, for eksempel i
  `integrasjoner/<system>/hos-kunden.md`, der statusen og beviset står per miljø i Neo. Et steg som er satt ferdig uten bevis, er gult (⚠️) i sjekken og i
  integrasjonene, og er neste steg til beviset er ført. Et steg som ikke kan verifiseres, sier det i beviset
  (`hvordan: kan-ikke`). Et steg på et krav (`blir: steg`) har også statusen og beviset per miljø, på steget, eller
  følger raden `klar.mjs` i pluginen `forvaltning` måler (`folger`). Et steg uten bevis er ikke ferdig: løsningen er
  klar for innsending når `klar.mjs` er grønn.
- **Funnene går gjennom trinnene:** rettes i konfigen uten valg; peker til en endring som er åpen; et valg for den som
  eier løsningen; et ønske til Neo gjennom forvalteren. Metodefunn går til Neo Systems.

### Endringen og mappa

En løsning lever så lenge den er i bruk; en endring av den har ett formål og lukkes. `losninger/<losning>/` holder
tilstanden: kildene, forståelsen, kravene, datakartet, spesifikasjonen og testplanen, skrevet om når de endres. Hver
endring, også den første versjonen, har sin egen mappe, `losninger/<losning>/push/<endringen>/`:

| Fila | Hva den er |
|---|---|
| `resultater.md` | Det som skjedde i hver runde, én seksjon per runde, med sha-en øverst. Den eneste loggen: legges til, endres aldri |
| `funnliste.md` | Én rad per funn, med kilden, statusen og hjemmet. Et funn lever til det er løst eller har et hjem |
| `overlevering.md` | Neste steg øverst, med forutsetningene for det, skrevet om hver gang |
| `bevis/` | Skjermbildene, opptakene og svarene fra rundene, navngitt med runden og punktet |

**05–10 har sitt hjem her.** Testene for konfig i Neo skrives, kjøres og sorteres med disse skillene; det finnes ingen
egen kopi andre steder.

**Ved siden av løypa:**

| Skill | Når |
|---|---|
| `solution:review-config` | Konfigen slik den kjører i et miljø, gjennomgått mot mønstrene, med tiltak |
| `solution:hand-over-to-customer` | Den testede løsningen gitt til kunden i én PR kunden godkjenner |

## Repoet

Skillene bruker strukturen fra malen [`neo-forvaltning-mal`](https://github.com/Neo-Systems-AI/neo-forvaltning-mal).
Formen på hver mappe står i README.md i mappa, og sjekken holder den. Hele treet finnes fra start, tomt.

```text
kunde.yaml                    typen (kunde eller standard: hvem som eier løsningene), godkjenneren, forvalteren, versjonene
felles/                       det som gjelder hele org-en, med de samme leddene som en løsning
  kilder/ forstaelse/         det som er felles: kunden, eller målgruppen og feltet for standardløsninger
  landskapet/                 målene, kandidatene per område og rekkefølgen (malene.md og én fil per område)
  krav/ design/               det som er felles for flere løsninger
  data/                       kildene (kilder.yaml) og kundens verden (verden/), delt mellom løsningene
losninger/<losning>/          losning.yaml, kilder/, forstaelse/, krav/, design/, data/, test/, push/
  data/                       datakart.md, caser/ (personene og fasiten) og dokumenter/; testcasen peker til en datacase
  push/<endringen>/           resultater.md, funnliste.md, overlevering.md og bevis/ for hver endring
oppsett/                      konfigen i Neos format, én fil per objekt, slik Neo eksporterer den
snapshots/<miljø>/            det som kjører i sandkassen og produksjonen, fra Neo
reports/                      planene fra Neo
integrasjoner/<system>/       hos-kunden.md, og artefaktene systemet trenger
test/personaer/               testbrukerne, felles for alle løsningene
.claude/neo.config.json       miljøene i Neo, hvelvet, og én del per plugin. Ingen hemmeligheter
```

- **Mappene har navn, ikke tall.** Rekkefølgen står i løypa.
- **Konfigen står i `oppsett/` i roten,** som Neo eksporterer den. En løsning og `felles/` har ingen egen `oppsett/`.
- **Et krav sier selv hva det ble** (`blir`): en fil i `oppsett/` (`fil: oppsett/case-types/<nøkkel>.yaml`), et steg i Neo
  utenfor filene, eller et ønske til Neo, de to siste med `hvorfor`. Et steg får statusen og beviset per miljø når det
  er gjort (`miljo`). Det finnes ingen egen sporingsfil.
- **Spesifikasjonen står i `design/`,** og et avvik fra mønstrene står der med regelens id og grunnen (`avvik`,
  `grunn`), og meldes ikke på nytt.
- **Konfigen er Neos format, uendret:** én fil per objekt i `oppsett/<mappa for typen>/`. Om innholdet er gyldig,
  avgjør Neo i planen; sjekken av repoet ser bare at filene er Neos filer.

## Skriptene

| Skript | Hva |
|---|---|
| `scripts/rules.mjs` | Reglene i mønstrene som kan sjekkes maskinelt, kjørt på konfigen slik den kjører i et miljø. Hver regel har samme id som i mønstrene |
| `scripts/uttrekk.mjs` | Henter det reglene leser (sakstypene, feltene og flytene) rett fra Neo sitt API med maskinklienten i `neo.byEnv.<miljø>.apiClient` |
| `scripts/docs.mjs` | Hvor mønstrene og oppskriftene står i pluginen |

## Dokumentasjonen

| Fil | Hva |
|---|---|
| [`docs/monstre/`](docs/monstre/README.md) | Reglene for god konfig: grunnreglene, og reglene per flate med beslutningstabellene |
| [`docs/oppskrifter/`](docs/oppskrifter/README.md) | Oppskriftene: hvordan klossene i Neo settes sammen for behov man kjenner igjen, med reglene hver kloss følger |

**Tre begreper, ett sted hver.** En **regel** er én vurdering om én kloss i konfigen (id, hva den gjelder, gjør, ikke
gjør, hvorfor). En **flate** er alle reglene for én del av konfigen i én fil, med en beslutningstabell øverst; samlingen
av flatene heter mønstrene. En **oppskrift** setter klossene sammen for et kjent behov (godkjenning, innhenting fra
parten, vedtak …): hvilke klosser, hvordan de kobles, i hvilken rekkefølge, og hva hvert steg blir. Den har ingen
kunnskap av egen; den viser til reglene. 04 velger oppskriftene, og 06 bygger etter dem.

## Config

| Nøkkel | Standard | Hva |
|---|---|---|
| `solution.off` | `[]` | Reglene i mønstrene som er slått av i dette repoet, med id |
