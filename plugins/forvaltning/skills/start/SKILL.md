---
name: start
description: Den ene inngangen til oppsettet i Neo som filer - fra null til et repo som virker, guidet, for en som ikke kan Claude Code, GitHub, Neo eller metoden fra før. Fortsetter der personen slapp, med trappa - verktøyene, innloggingene, repoet og pluginene, maskinklienten og nøklene, MCP-koblingen og kildene - og intervjuer personen om kommunen, målet og rammene. Lager repoet som en kopi av malen, skriver kunde.yaml, .claude/neo.config.json og kildene, forbereder menneskestegene og kobler til kildene. Når trappa er grønn, tar den et snapshot av sandkassen, leser tilstanden (repoet holdt mot sandkassen), og sier hvilken vei som gjelder - en ny kunde, en sandkasse som må bygges opp igjen fra repoet, eller arbeid som fortsetter - med de åpne PR-ene som endrer oppsettet, så riktig versjon bygges. Har repoet filer i oppsett/, går den til sandkassen er etablert, målt med ett skript. Kjør når et repo skal startes, når noe i oppsettet ikke virker, når en plugin skal tas i bruk, eller når personen ikke vet hva neste steg er.
---

# Start

Målet er at personen ikke stopper fordi hen ikke vet hva neste steg er. Etter start har hen et repo som virker, Claude
kjenner kommunen og målet, kildene er koblet til, og hen har sett Claude gjøre noe nyttig med oppsettet i Neo. Start
kan kjøres igjen når som helst, og fortsetter der personen slapp.

## Rekkefølgen

Hver gang start kjøres:

1. **Les trappa** (`check-setup.mjs`), og gå til det laveste røde trinnet. Trappa sier om repoet er klart.
2. **Finn ut hvem personen er** (`hvem.mjs`), og se etter en åpen etablering: trappa viser den i trinn 3 som
   «Etableringen er åpen på greina …», også før trappa er grønn. Står den der, hent greina og bytt til den
   (`git fetch origin && git switch <greina>`) før du gjør noe annet, og fortsett der. Sier raden at greina kan være
   merget, se etter først, slik raden sier.
3. **Gjør det røde trinnet,** og intervjuet som mangler.
4. **Når trappa er grønn:** ta snapshotet, les tilstanden (`tilstand.mjs`), og si veien. Tilstanden er repoet holdt mot
   sandkassen.
5. **Har repoet filer i `oppsett/`:** gå til sandkassen er etablert (`etablert.mjs`), uten å spørre om lov for stegene
   du kan gjøre selv.

Fire ord, fire ting: **trappa** er om repoet er klart, **tilstanden** er repoet mot sandkassen, **oversikten over
integrasjonene** (`integrasjoner.mjs`) er hva hvert system mangler, og **etablert** (`etablert.mjs`) er om alt
repoet sier sandkassen skal ha, er på plass og virker teknisk.

## Slik svarer du

<!-- fra docs/oppsettet.md#slik-snakker-du-med-personen: kopiert med node scripts/sync-shared.mjs, endres der -->

Gjelder hvert svar til personen. Dette avsnittet er kilden, og står ordrett øverst i skillene som bruker det.

- **Svar på fire til seks linjer.** Først det du fant eller gjorde, så det ene neste steget. Et svar som går over seks
  linjer, har med noe personen ikke skal handle på: ta det ut.
- **Ingen tabeller, ingen overskrifter og ingen forbehold** («to ting du bør vite», «verdt å kjenne til»). Trappa og
  oversiktene er til deg. Gjengi bare raden svaret handler om.
- **Bare det personen skal handle på.** Det du la merke til underveis, som personen ikke skal gjøre noe med nå, står
  ikke i svaret. Før det som et funn der funn føres: funnlista i endringen, eller til forvalteren.
- **Si rett ut hva du fant,** med ordene personen bruker: «sandkassen har ikke løsningen, og repoet har den», ikke en liste
  over det som er grønt.
- **Ingen ord fra git eller GitHub.** Ikke commit, grein, PR, merge eller push, verken i et spørsmål eller i en
  forklaring. Du lagrer selv, og sier det på én linje: «Endringene er lagret.» Lenken tar du med bare når personen har
  bruk for den, for eksempel når en annen skal godkjenne.
- **Spør aldri om lov til å lagre, eller til å gå videre med noe du kan gjøre selv.** Fortsett til målet er nådd, og
  stopp bare for det et menneske må gjøre: en ekte identitet, en hemmelighet, eller et valg som er kundens.
- **Ett spørsmål om gangen:** det som stopper neste steg.
- **Spør bare om det personen kan svare på.** En id, et nummer eller en adresse leter du opp selv, der den står. Finner
  du den ikke, si hvor du lette, og spør om hvem som har den eller hvor den står, ikke om verdien.
- **Det personen må gjøre, står som nummererte handlinger,** slik et menneskesteg gis. En verdi personen skal lime inn,
  står alene i en kodeblokk, så den kan kopieres med ett klikk. En hemmelighet står aldri i samtalen.
- **Resten bare når personen spør:** det som er grønt, det du gjorde underveis, og veiene du ikke valgte.

Et godt svar:

> Verktøyene, innloggingene og maskinklienten er på plass. Sandkassen har bare standardoppsettet, mens repoet har
> løsningen parkering med 31 filer, så sandkassen må bygges opp igjen.
>
> Flytene peker på to integrasjoner, Altinn og KS Fiks, og de må finnes før oppsettet kan legges inn. Jeg begynner med
> klienten i Maskinporten, og sier fra når jeg trenger deg.

Et dårlig svar har en tabell over alle trinnene, avsnittet «to ting du bør vite», og spørsmålene «hvilket
organisasjonsnummer skal jeg logge inn med?» og «skal jeg committe på greina, åpne PR-en og merge den?». Tabellen
gjentar det som er grønt, forbeholdet er noe personen ikke spurte om, organisasjonsnummeret står i repoet, og
lagringen gjør du selv.

<!-- slutt -->

## Skriptene

Snapshot, plan og gjennomføring går med skript som kaller Neo sitt API med en **maskinklient i sandkassen**, ikke
gjennom MCP. Svarene går ikke gjennom modellen, og den samme kommandoen virker lokalt og i en jobb i GitHub.

## Trappa

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/check-setup.mjs"
```

Trappa viser trinnene i fast rekkefølge, grønt eller rødt, med én neste handling per rødt trinn. Les den hver gang,
og gå til det laveste røde trinnet. Det som er grønt, gjøres ikke på nytt, og ingen logg sier hvor personen var.

| # | Trinnet | Rødt betyr |
|---|---|---|
| 1 | Verktøyene | `git`, `gh`, `node` (22 eller nyere) eller `az` mangler |
| 2 | Innloggingene | `gh` er ikke logget inn mot verten der repoets `origin` ligger |
| 3 | Repoet og pluginene | Repoet, `origin`, `kunde.yaml`, config-fila eller pluginene mangler |
| 4 | Maskinklienten og nøklene | Hvelvet, adressen til API-et i sandkassen, maskinklienten, `az` i tenanten til hvelvet, nøkkelen til maskinklienten i hvelvet, Neo avviser klienten, eller klienten mangler en tilgang |
| 5 | MCP-koblingen | En MCP-server mangler i `.mcp.json`, når `monitoring` eller `data` er på |
| 6 | Kildene | Registeret i `felles/kilder/` er tomt: intervjuet er ikke registrert |

Trappa slutter på trinn 6. Da er repoet klart til å jobbe i. Integrasjonene er ikke et trinn: hvilke som trengs,
følger av løsningen, og de tas når [tilstanden](#etter-trappa-snapshotet-tilstanden-og-veien) sier det.

Gult (⚠️) stopper ikke et trinn, men rettes når agenten er i trinnet: adressen til Neo i nettleseren som mangler
(agenten spør én gang og skriver den), og det som er bak. En opplysning (ℹ️) rettes ikke: to miljøer med samme adresse
er vanlig i en intern prøve, og agenten ber ikke personen tømme en verdi som finnes.

Det skriptet ikke kan se, står som «sjekkes av start», og sjekkes her:

- **Innloggingen i Neo i nettleseren:** åpne sandkassen i nettleseren, på
  `<neo.byEnv.sandkasse.webUrl>/organization/<id-en til sandkassen>/home`, og se at personen er logget inn der.
  Innloggingen selv åpner produksjonsorganisasjonen («Innloggingen i et system» i
  `${CLAUDE_PLUGIN_ROOT}/docs/oppsettet.md` sier hvor id-en står).
- **Innloggingen med `/mcp`:** når `monitoring` eller `data` er på, svarer et lese-kall gjennom MCP-serveren.
- **Koblingene til kildene:** hver kilde med en connector eller en MCP-server i registeret svarer på et lese-kall.

Er trappa grønn, går start videre til intervjuet som mangler, og så til
[snapshotet, tilstanden og veien](#etter-trappa-snapshotet-tilstanden-og-veien).

**Finnes repoet fra før,** og trinn 3 har noe gult: en plugin som er på, men ikke står i installasjonslista,
installerer agenten selv, slik «Pluginene» i `oppsettet.md` sier. Er pluginene, malen eller sjekken bak, vis det, og
foreslå `/forvaltning:oppdater` før arbeidet fortsetter.

## Personen

Finn ut hvem personen er, uten å spørre om det repoet vet:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/hvem.mjs"
```

Skriptet spør `gh` om brukeren på verten der repoets `origin` ligger, og holder den mot `forvalter` og `losningseier` i
`kunde.yaml` og mot dem som står under «De som forvalter oppsettet» i `felles/forstaelse/roller-og-tilgang.md`. Siste
linje sier hva agenten gjør:

- **Personen er forvalteren eller løsningseieren i `kunde.yaml`, eller står under overskriften:** spør ikke. Står hen
  ikke under overskriften ennå, skriv hen inn der med brukernavnet og rollen fra `kunde.yaml`, i etableringen. Mangler
  overskriften, lag den.
- **Ellers:** spør én gang om rollen, og hva hen kan fra før (Claude Code, GitHub, terminalen, Neo, metoden). Svaret
  lagres som en kilde, slik [Intervjuet](#intervjuet) sier, og skrives som en påstand under overskriften, med
  brukernavnet, rollen og det hen kan, i den samme endringen.

Finnes ikke repoet ennå, har skriptet ingen `origin` å lese. Da gir denne brukernavnet, og resten skrives når repoet
finnes:

```bash
gh api user --hostname <verten der repoet skal ligge> --jq .login
```

Det personen kan, styrer hvor mye som forklares. Den som ikke kan noe, får hvert steg forklart med ett formål og én
handling om gangen; den som kan, får kommandoene. Forklar et nytt begrep første gang det brukes, med én setning:
repoet, sandkassen, maskinklienten, hvelvet.

## Det skillene har felles

`${CLAUDE_PLUGIN_ROOT}/docs/oppsettet.md` har det som gjelder hele oppsettet. Les det før du gjør et trinn:

- **«Innloggingen i et system»:** hvem som logger inn, følger identiteten i personaen. Agenten klikker seg fram til
  feltet, og skriver aldri et fødselsnummer, et passord eller en engangskode inn i en innlogging.
- **«En verdi personen limer inn»:** verdien står alene i en kodeblokk i samtalen, med én linje om hvor den limes og
  hva som trykkes etterpå.
- **«Pluginene»:** en plugin installeres og tas i bruk i den samme økta, uten omstart. Stien til en plugin gir
  `node "${CLAUDE_PLUGIN_ROOT}/scripts/lib/plugin-sti.mjs" <plugin> [<sti under pluginen>]`, også når en skill viser
  til en fil i en annen plugin. Let aldri etter stien i mappene selv.
- **«Etablert»:** definisjonen av tilstanden. Sandkassen er etablert når `etablert.mjs` er grønn, og agenten går dit
  uten å spørre om lov for stegene den kan gjøre selv.
- **«Etableringen»:** det oppsettet skriver, går på én grein med én åpen PR. Agenten committer og pusher underveis, og
  merger én gang. Når den merges, står bare der: det følger om `oppsett/` har filer.
  En økt som stopper før det, lar PR-en stå, og neste økt fortsetter på den. Til personen heter det at endringene er
  lagret.
- **«Det som er endret i Neo»:** `konfig.mjs forskjell` viser hva som skiller sandkassen fra `oppsett/`, og
  `konfig.mjs ta-inn <sti>` tar de navngitte filene inn fra snapshotet.

## Menneskestegene

Agenten gjør alt den har en kanal til: kommandoene, filene, nettleseren, og MCP. Hvem som logger inn i et system i
nettleseren, står i «Innloggingen i et system» i `oppsettet.md`. Hva et
menneske gjør, og hvordan et menneskesteg gis, står i README-en til `solution`, under «Løkka»: agenten forbereder alt
først, og ber så om bare det personen må gjøre. Hvordan en hemmelighet håndteres, står i
`${CLAUDE_PLUGIN_ROOT}/docs/hvelvet.md`, under «Når et system viser en hemmelighet».

## Trinnene

### 1. Verktøyene

Gi installasjonen for det som mangler, for personens maskin, og si hvordan en terminal åpnes for den som ikke har en
åpen:

- **macOS med [Homebrew](https://brew.sh):** `brew install git gh node azure-cli`. Uten Homebrew: installeren fra
  hver side under.
- **Windows:** `winget install Git.Git GitHub.cli OpenJS.NodeJS.LTS Microsoft.AzureCLI`.
- **Sidene:** [git](https://git-scm.com/downloads), [gh](https://cli.github.com), [Node.js](https://nodejs.org) (22
  eller nyere) og [az](https://learn.microsoft.com/cli/azure/install-azure-cli).

Sjekken er trappa på nytt.

### 2. Innloggingene

- **`gh`:** `gh auth login --hostname <verten>`, der verten er den repoet ligger på: `github.com`, eller kundens GitHub
  Enterprise. Uten repo ennå: verten der det skal ligge.
- **Neo:** personen logger inn i sandkassen i nettleseren. Agenten åpner siden (`webUrl` for sandkassen i config-fila),
  går til sandkassen etter innloggingen, og ser på id-en i adressen at det er riktig org.

### 3. Repoet og pluginene

Repoet ligger der den som eier oppsettet, har sin GitHub: kundens egen organisasjon, på github.com eller på kundens
GitHub Enterprise. Har ikke kunden en organisasjon ennå, ligger repoet hos forvalteren, med tilgang for kunden, og
flyttes til kundens organisasjon når den finnes (GitHub flytter historikken, PR-ene og tilgangene med). `forvalter` i
`kunde.yaml` sier hvem det er.

Finnes repoet, kloner agenten det. Ellers lages det som en kopi av malens filer, ikke med «Use this template», fordi
malen og repoet kan ligge på ulike GitHub-verter. Agenten kopierer malens filer inn lokalt, uten historikken:

```bash
git clone --depth 1 https://github.com/Neo-Systems-AI/neo-forvaltning-mal.git <repo>
cd <repo> && rm -rf .git && git init -b main
git add -A && git commit -m "Fra neo-forvaltning-mal $(cat VERSION)"
```

Så repoet på GitHub og den første pushen. Hvem som gjør det, avhenger av om personen har rett til å lage repoer i
org-en (`gh api orgs/<org> --hostname <verten>` sier det, eller et forsøk):

- **Personen har retten:** agenten har repoet klart lokalt, spør om den skal lage `<org>/<repo>` som et privat repo,
  og lager det og pusher etter ja, med personens innlogging i `gh`:

  ```bash
  gh repo create <org>/<repo> --private --source . --remote origin --push
  ```

- **Ellers gjør org-admin det.** Agenten gir org-admin lenken (`https://<verten>/organizations/<org>/repositories/new`),
  navnet, at repoet er privat og tomt (uten README, lisens eller `.gitignore`), og kommandoene for den første
  pushen. Har org-en et regelsett som krever PR, kan org-admin gå forbi det for den første pushen; alt etter den går
  som PR. Sjekken er at `origin` svarer: `git ls-remote origin`.

**Agenten fortsetter i den samme økta,** med repoet som arbeidsmappe for kommandoene (`cd <repo> && …`), og leser
`CLAUDE.md` i repoet selv. Pluginene repoet trenger, installerer den slik «Pluginene» i `oppsettet.md` sier. Innstillingene
i repoet (`CLAUDE.md`, `.mcp.json` og pluginene) lastes av seg selv først når Claude Code startes i repoet: si på én
linje, når oppsettet er ferdig, at neste økt startes med `claude` i `<repo>`.

Så intervjuet (under), og det som skrives fra det:

- **`kunde.yaml`:** `type`, `kunde` (navn og organisasjonsnummer), `losningseier`, `forvalter`, og versjonene under
  `verktoy` (malen fra `VERSION`, og `forvaltning`).
- **Godkjenningen** er kundens, og settes i GitHub: om noen godkjenner før merge, hvem, og hvordan (regler for
  `main`, CODEOWNERS eller annet), følger kundens rutiner, se «Etableringen» i `oppsettet.md`. `losningseier` i
  `kunde.yaml` er den som eier valgene om løsningene. Feltet fylles ut når kunden har sagt hvem det er, og står ellers
  tomt. Det er ikke en regel for merge.
- **Pluginene som skal på,** installert slik «Pluginene» i `oppsettet.md` sier. `forvaltning` og `solution` alltid. `monitoring` og `data` leser kjøringer og saker gjennom MCP med personens egen
  innlogging: bare når kunden vil det, og `data` leser personopplysninger. Pluginen for et system (`altinn`, `entra`,
  `documaster` …) når løsningene bruker systemet.

Lagre slik «Etableringen» i `oppsettet.md` sier, uten å spørre. Til personen: «Endringene er lagret.»

### 4. Maskinklienten og nøklene

**Config-fila** (`.claude/neo.config.json`) har hvelvet, miljøene og maskinklienten, og ingen hemmeligheter, heller
ikke referanser. Formen er fila malen har med plassholderne; agenten fyller ut plassholderne.

- **Adressene:** hvert miljø har to. `url` er API-et i Neo (api-serveren): skriptene kaller den, og nettsiden svarer
  ikke på `/api/config`. `webUrl` er Neo i nettleseren, der personen logger inn, uten `/organization/<id>` bak. Neo sier
  ikke den ene adressen fra den andre, så mangler `webUrl` for sandkassen, spør én gang og skriv den. På siden
  «API-klienter» i Neo står «API-adresse» under «Koble til»: den er `url` med `/api` bak.
- **Produksjonen står tom** (`"url": ""`) i et nytt repo, til kunden har den. Agenten skriver aldri sandkassens adresse
  inn for produksjonen. Står to miljøer alt med samme adresse, viser trappa det som en opplysning, og verdien blir
  stående.
- **Hvelvet** er kundens Key Vault for kundens systemer (oppgavene står i `${CLAUDE_PLUGIN_ROOT}/docs/hvelvet.md`), og
  personen som legger nøklene inn, har tilgang til det. Et testrepo eller en demo bruker forvalterens felles hvelv, og
  får da et kort navn for repoet, `nokkelPrefiks`, så nøklene ikke krasjer med de andre repoenes.
- **`az login`** venter til hvelvet er kjent, og gjøres i tenanten til hvelvet.

**Maskinklienten** er en tjenestekonto i sandkassen som skriptene kaller Neo med. Den kan aldri skrive i produksjonen.
Neo viser hemmeligheten én gang, og den skal ikke gjennom agenten. Steget gis slik et menneskesteg gis, med
hemmeligheten slik `hvelvet.md` sier:

1. **Agenten fyller ut skjemaet** i sandkassen, med personens innlogging. Siden heter «API-klienter» og ligger i
   administrasjonen av organisasjonen (adressen slutter på `/admin/api-clients`). Skjemaet står under «Klienter»:
   «Type» er «System» (det andre valget er «App»), «Navn» er `forvaltning-<repo>`, og under «Scopes» krysses
   handlingene av, rad for rad, slik tabellen under sier. Agenten trykker ikke «Opprett klient».
2. **Agenten starter kommandoen** som legger hemmeligheten i hvelvet (`neo--sandkasse-klient`), så den står og venter.
3. **Personen får to handlinger:** trykk «Opprett klient», og lim hemmeligheten inn i terminalen (Neo viser den under
   «Kopier hemmeligheten nå»). Det personen trykker, er ja-et; forklar med én setning hva klienten er, i den samme
   meldingen.
4. **Agenten går til siden på nytt** når personen har sagt fra, før den leser noe: Neo viser hemmeligheten til siden
   lastes inn på nytt. Så leser den klient-ID-en av lista under «Klienter», og skriver den i config-fila. Klient-ID-en
   er ikke en hemmelighet. At hemmeligheten står i hvelvet, viser trappa.

Skjemaet viser scopene med norske navn: én rad per ressurs, med en avkrysning per handling. Det tekniske navnet er
`<ressurs>:<handling>`, og står i id-en til avkrysningen (`machine-client-scope-workflow:read`).

| Raden i skjemaet | Scope | Handlingene | Det klienten trenger det til |
|---|---|---|---|
| Saksoppsett og flyter | `workflow` | Se, Opprette, Endre | sakstypene, statusene og statussettene, oppgavemal-settene, flytene og innboks-taggene |
| Saksfelt | `custom_field` | Se, Opprette, Endre | feltene |
| Maler | `template` | Se, Opprette, Endre | malene |
| Instruksjoner | `instruction` | Se, Opprette, Endre | behandlingsreglene |
| Saksdatainstrukser | `case_run_instruction` | Se, Opprette, Endre | saksdatainstruksene og relasjonsinstruksene |
| Saksdatamaler | `case_data_template` | Se, Opprette, Endre | saksdatamalene |
| Veivisere | `case_wizard` | Se, Opprette, Endre | veiviserne, og om de er publisert |
| Relasjonsvisninger | `relation_view` | Se, Opprette, Endre | relasjonsvisningene |
| Hendelsestyper | `flow_event_type` | Se, Opprette, Endre | hendelsestypene |
| Skjemaer | `form` | Se, Opprette, Endre | skjemaene |
| Dataflyt | `stream` | Se, Forvalte | strømmene, og om de er på |
| Varslingsoppsett | `notification_policy` | Se, Forvalte | varslingsoppsettet |
| Saksnummer | `case_number_pattern` | Se, Forvalte | mønsteret for saksnummeret |
| Felles visninger | `saved_view` | Se, Forvalte | de lagrede visningene som er felles |
| Rapporter | `report` | Se, Opprette, Endre | rapportene i Innsikt |
| Dashbord | `dashboard` | Se, Opprette, Endre | dashbordene i Innsikt |
| Kartkilder | `geo_source` | Se | om kildene flytene slår opp i, er på |

Eksporten leser alle typene samlet: mangler «Se» på én av dem Neo skriver som fil, svarer hele snapshotet 403. «Forvalte»
er `manage`, og `manage_global` for visningene. Ikke kryss av mer: saker, kontakter, innboksen og kjøringene trenger
klienten ikke. Avkrysningen «Konfigurasjon» øverst velger alle handlingene på alle konfig-radene, også «Slette»: bruk
den ikke.

**Mangler klienten en tilgang,** lages en ny klient med alle radene, med stegene over: Neo lar deg velge tilgangene bare når
klienten lages. Den nye får et eget navn. Hemmeligheten bytter ut den gamle, under det samme navnet, slik
`/forvaltning:nokler` sier, og klient-ID-en byttes i config-fila. De to hører sammen:
endringen i config-fila merges med en gang, for til da får alle på `main` beskjed om at hemmeligheten er feil, og skal ikke lage
en ny på den gamle klienten. Når trappa er grønn, og personen har sagt ja, stenges
den gamle klienten med «Steng» i lista under «Klienter».

**Neo kjenner ikke klienten i config-fila** når trappa sier «Klienten finnes ikke i sandkasse». Det skjer når
sandkassen er laget på nytt. Se i lista under «Klienter»: står klienten der med en annen klient-ID, rett ID-en i
config-fila. Står den ikke der, lag en ny med stegene over.

**Nøklene** legges inn slik `/forvaltning:nokler` sier, også maskinklientens hemmelighet (`neo--sandkasse-klient`,
med prefikset foran i et delt hvelv). Verdien står aldri i repoet eller i samtalen. Sjekken er trappa: nøklene står i hvelvet, og Neo gir maskinklienten et
token med alle tilgangene i tabellen.

### 5. MCP-koblingen

Bare når `monitoring` eller `data` er på: `mcpServer` (`neo-<miljø>`) under `neo.byEnv.<miljø>`, og MCP-serveren med
kommandoen fra Neo (siden «API-klienter», kortet «Koble til Claude», med «Claude Code» under «Hvilken Claude?» og
knappen «Opprett Claude-app»):

```bash
claude mcp add --scope project --transport http --client-id <klient-id> neo-<miljø> <adressen>/api/mcp
```

Personen starter Claude Code på nytt i repoet og logger inn med `/mcp`. Her trengs omstarten: en MCP-server i
`.mcp.json` kobles til først når Claude Code startes i repoet, og personen godkjenner den da.

### 6. Kildene og koblingene

Kunnskapsgrunnlaget registreres i `felles/kilder/` (formen står i README.md der): hva kilden er, hvor den bor, hvem som
eier den, og hvordan Claude leser den (en connector, en MCP-server, en fil). Innholdet kopieres inn bare når det trengs
som bevis, med opphav.

- **Intervjuet er den første kilden,** lagret som det ble sagt.
- **Foreslå koblingene** til verktøyene personen nevnte i rammene: en connector i Claude for dokumentene og e-posten
  (Microsoft 365, Google Drive), en MCP-server for et fagsystem som har en, eller en fil når ingen kobling finnes. Gi
  stegene for å koble til, ferdig forberedt, og prøv et lese-kall etterpå.
- **Om en kilde leses løpende eller tas inn som et øyeblikksbilde,** avgjøres når den registreres.

## Intervjuet

Intervjuet setter konteksten. Ett tema om gangen, med forslag personen kan godta: agenten fyller ut det den kan finne
selv (Enhetsregisteret, kommunens nettsider, GitHub-organisasjonen), og spør om resten. Vis hva du har før du skriver.

| Delen | Hva | Blir |
|---|---|---|
| Personen | Rollen, og hva hen kan fra før | Hvor mye som forklares; brukernavnet, rollen og det hen kan, i `felles/forstaelse/roller-og-tilgang.md`, under «De som forvalter oppsettet» |
| Kommunen | Typen (`kunde` eller `standard`), navnet og organisasjonsnummeret, eieren, den som eier valgene om løsningene (`losningseier`), org-admin i Neo og i GitHub, forvalteren | `kunde.yaml`, og rollene i `felles/forstaelse/roller-og-tilgang.md` |
| Målet | Hva som gjør vondt, og hva som er godt nok | `felles/landskapet/malene.md` |
| Rammene | Systemene, tilgangene (hvelvet, Neo, GitHub), og det som ikke kan gjøres | `felles/forstaelse/systemer.md`, config-fila, og koblingene |

**Intervjuet er en kilde.** Det lagres i `felles/kilder/` som en samtale (`E<n>`), med spørsmålene og svarene slik de
ble skrevet, og det personen sa, står som påstander med den som kilde (`[E1]`). Det personen ikke vet, står som
spørsmål under «Det kildene ikke svarer på». Svarer personen senere, er det en ny kilde.

Det start skriver i `felles/forstaelse/` fra intervjuet, er den første versjonen av det felles; løypa i README-en til
`solution` sier hvordan den bygges videre.

Intervjuet kan tas i biter: delen om personen først, kommunen før repoet lages, og målet og rammene når repoet finnes.
Er en del allerede i kildene eller i forståelsen, spørres det ikke på nytt. En ny person i et repo som finnes, får
bare delen om personen.

## Etter trappa: snapshotet, tilstanden og veien

Når trappa er grønn, velger ikke agenten vei selv. Den leser tilstanden:

1. **Ta et snapshot av sandkassen** med `/forvaltning:snapshot`, og se at det er fra org-en du venter.
2. **Les tilstanden:**

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/tilstand.mjs"
   ```

   Skriptet holder filene i `oppsett/` mot filene Neo skriver for sandkassen, og sier tilstanden, med neste steg.
   Bare lesing. En sandkasse uten kundens oppsett er ikke tom: den har standardoppsettet Neo gir hver org.

   **Versjonen av oppsettet.** Skriptet lister de åpne PR-ene som endrer filer i `oppsett/`, med greina. Oppsettet på
   `main` er ikke alltid det som skal bygges: en åpen PR kan ha en nyere versjon. Står en slik PR der, velg versjonen
   før planen, og bytt til greina som har den. Hvilken som gjelder, sier overleveringen i løsningens `push/` og
   beskrivelsen av PR-en; går det ikke fram, spør personen hvilken versjon som skal inn i sandkassen, med navnet på
   endringen, ikke på greina. Sier raden at PR-ene ikke er lest, se etter dem selv (`gh pr list --state open`).
3. **Si til personen hva du fant,** kort: hva sandkassen har, hva repoet har, og hvilken vei det gir.
4. **Kjør sjekken av repoet** (`check` i `.claude/method.json`) til den er grønn. Sier skriptet at etableringen er
   åpen, hent greina og bytt til den (`git fetch origin && git switch <greina>`), og fortsett der. Når PR-en med
   etableringen merges, står i «Etableringen» i `oppsettet.md`.

| Tilstanden | Betyr | Veien |
|---|---|---|
| `ny` | Repoet har ingen løsning og ingen filer i `oppsett/` | [En ny kunde](#en-ny-kunde) |
| `gjenoppbygging` | Sandkassen har ingen av filene i `oppsett/`: den er laget på nytt, eller oppsettet er aldri gjennomført der | [Sandkassen bygges opp igjen](#sandkassen-bygges-opp-igjen) |
| `fortsett` | Sandkassen har minst én av filene i `oppsett/`, eller løsningen er ikke bygget ennå. Mangler den noen av filene, er den bak repoet: løkka etter bygg, med planen som neste steg | [Arbeidet fortsetter](#arbeidet-fortsetter) |
| `ikke-lest` | Neo svarte ikke med filene for sandkassen. Grunnen står i utskriften | Velg ingen vei. Rett det grunnen sier, og les tilstanden på nytt |

### En ny kunde

Forklar snapshotet på vanlig norsk: det kommunen har i Neo i dag. Sakstypene og hva de er til, flytene og hva som
starter dem, veiviserne og malene, og det som mangler eller står tomt. Bruk kommunens egne ord fra intervjuet, og
knytt det til målet personen ga. Har sandkassen bare standardoppsettet, si det med én setning.

Start starter ingen research før personen har valgt én av tre veier. Legg dem fram med hva hver gir, og hvor lang
den er:

1. **Landskapet fra null:** hvilke prosesser kommunen har, og hvor det gjør vondt. Gir kandidatene og rekkefølgen.
   `/solution:research-landscape`.
2. **Prioriter en liste kommunen har:** kommunens egen liste vurdert på samme måte. `/solution:research-landscape`.
3. **Detaljen i én prosess som er bestemt:** rett til løsningen. `/solution:02-research-process`.

De to første skriver landskapet i `felles/landskapet/`; den tredje går rett til løsningen. Hvor research på kunden
(01) står i forhold til veivalget, står i løypa i README-en til `solution`.

Når trappa er grønn og intervjuet er ført, merges etableringen, slik «Etableringen» i `oppsettet.md` sier for et repo
uten filer i `oppsett/`. Veien personen valgte, starter så på sin egen grein fra `main`.

### Sandkassen bygges opp igjen

Si det rett ut: repoet har løsningen, sandkassen har den ikke, og den bygges opp igjen fra repoet. Ingen research og
intet veivalg.

**Bevisene fra den gamle sandkassen gjelder ikke lenger,** og ingen trenger å ta dem bort. Skriptene holder hvert bevis
mot organisasjonen i Neo, og viser et steg med et gammelt bevis som ferdig, med «beviset gjelder ikke». Det som er gjort
i kundens egne systemer, står der fortsatt: les det på nytt, og før et nytt bevis.

Rekkefølgen videre er den `tilstand.mjs` skriver ut:

1. **Integrasjonene filene i `oppsett/` bruker,** med en peker eller med et steg som kaller med typen. Planen kan ikke
   binde en flyt til en integrasjon som ikke finnes i sandkassen. Skriptet lister hver integrasjon med filene som bruker
   den, og om den finnes. Oppsettet gjøres med
   `/forvaltning:integrasjoner`, og oversikten der sier per system hvorfor det er med. Mangler pluginen for et system,
   installerer agenten den slik «Pluginene» i `oppsettet.md` sier.
2. **Plan og gjennomføring** av `oppsett/`, med `/forvaltning:plan` og `/forvaltning:gjennomfor`.
3. **Det som gjøres i Neo-UI:** stegene på kravene (`blir: steg`), og det `ikke-med.md` i snapshotet viser at Neo ikke
   skriver som fil.

4. **Etablert:** kjør `etablert.mjs`, slik [Etablert](#etablert) sier, og ta det den lister, til den er grønn.

Begynn på det første uten å spørre, og si fra når du trenger personen.

### Arbeidet fortsetter

Si hvor arbeidet står, og fortsett der: neste steg øverst i `overlevering.md` i løsningens `push/`, og versjonen av
oppsettet skriptet viser. Er sandkassen bak repoet, er planen (`/forvaltning:plan`) neste steg, etter integrasjonene
skriptet sier mangler. Har repoet filer i `oppsett/`, er målet at sandkassen er
[etablert](#etablert). Har sandkassen filer som ikke står i `oppsett/`, si
det: det som er laget i Neo, er like gyldig. `konfig.mjs forskjell` lister filene, og de som hører til oppsettet, tas
inn med `konfig.mjs ta-inn`, slik `/forvaltning:snapshot` sier.

## Etablert

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/etablert.mjs"
```

Skriptet sier om sandkassen er etablert: alt repoet sier den skal ha, er på plass og virker teknisk. Definisjonen står
i «Etablert» i `oppsettet.md`. Skriptet regner ut hva sandkassen trenger av det filene i `oppsett/` peker på, og lister
det som mangler, med ett neste steg øverst. Bare lesing. Exit 0 bare når alt er grønt.

1. **Ta neste steg,** og kjør skriptet igjen. Fortsett til det er grønt, uten å spørre om lov for det du kan gjøre
   selv: integrasjonene (`/forvaltning:integrasjoner`), planen og gjennomføringen, strømmene og flytene som slås på, og veiviseren som publiseres.
2. **Stopp bare for det et menneske må gjøre:** en ekte identitet, en hemmelighet, eller et valg som er kundens. Gi
   steget ferdig forberedt, og fortsett imens med det som ikke venter på det.
3. **◻️ sier hva som mangler:** et scope på maskinklienten, eller kartkilder flyten regner ut mens den kjører. Dem finner
   du selv, og fører beviset med verdiene skriptet skriver ut under raden. Formen står i «Etablert» i `oppsettet.md`.
4. **Et steg på et krav uten bevis er ikke ferdig.** Er steget det samme som en rad skriptet måler, følger det raden
   (`folger` på steget). Ellers: verifiser det, og før status og bevis under miljøet på steget. Et steg som ikke er et
   steg i sandkassen, får `gjelder-ikke` med `hvorfor`.
5. **Sier første rad at repoet er på en eldre mal,** oppdater repoet før noe bevis føres. **Sier en rad at noe ikke
   kan avgjøres,** oppdater pluginen raden nevner.
6. **Når skriptet er grønt,** skriv om testplanen, funnlista og overleveringen til løsningene det gjelder, i den
   samme endringen, slik «Etableringen» i `oppsettet.md` viser til. Merge så PR-en med etableringen, slik det
   avsnittet sier, og si på én linje at sandkassen er etablert. Det sier ikke at løsningen er riktig: neste steg er testrunden, slik løypa i
   pluginen `solution` sier.

## Regler

- **Ingen hemmeligheter i noen fil eller i samtalen.** Nøklene ligger bare i hvelvet, med faste navn, og et menneske
  legger dem inn.
- **Endre bare det som mangler.** Finnes en verdi, spør før den byttes, og be ikke personen tømme den.
- **Svar kort, og én ting om gangen,** slik [Slik svarer du](#slik-svarer-du) sier.
- **Les tilstanden før du velger vei,** slik [Rekkefølgen](#rekkefølgen) sier.
- **Ingen omstart for å gå videre med oppsettet.** Bare MCP-koblingen trenger den.
- **Ingen research før veivalget,** og intet veivalg når repoet alt har en løsning.
- **Velg versjonen av oppsettet før planen,** når en åpen PR endrer `oppsett/`.
- **Gå til `etablert.mjs` er grønn.** Spør ikke om lov til å lagre, eller til et steg du kan gjøre selv.
- **Én PR for etableringen.** Push underveis, og merge når «Etableringen» i `oppsettet.md` sier det.
