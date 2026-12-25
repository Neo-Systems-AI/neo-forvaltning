---
name: start
description: Den ene inngangen til oppsettet i Neo som filer - fra null til et repo som virker, guidet, for en som ikke kan Claude Code, GitHub, Neo eller metoden fra før. Fortsetter der personen slapp, med trappa som tilstand - verktøyene, innloggingene, repoet og pluginene, maskinklienten og nøklene, MCP-koblingen, kildene, og systemene integrasjonene trenger - og intervjuer personen om hvem hen er, kommunen, målet og rammene. Lager repoet som en kopi av malen, skriver kunde.yaml, .claude/neo.config.json og kildene, forbereder menneskestegene, kobler til kildene, og ender med et snapshot av sandkassen forklart på vanlig norsk og veivalget. Kjør når et repo skal startes, når noe i oppsettet ikke virker, når en plugin skal tas i bruk, eller når personen ikke vet hva neste steg er.
---

# Start

Målet er at personen ikke stopper fordi hen ikke vet hva neste steg er. Etter start har hen et repo som virker, Claude
kjenner kommunen og målet, kildene er koblet til, og hen har sett Claude gjøre noe nyttig med oppsettet i Neo. Start
kan kjøres igjen når som helst, og fortsetter der personen slapp.

Snapshot, plan og gjennomføring går med skript som kaller Neo sitt API med en **maskinklient i sandkassen**, ikke
gjennom MCP. Svarene går ikke gjennom modellen, og den samme kommandoen virker lokalt og i en jobb i GitHub.

## Tilstanden er trappa

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/check-setup.mjs"
```

Trappa viser trinnene i fast rekkefølge, grønt eller rødt, med én neste handling per rødt trinn. Les den først, hver
gang, og gå til det første røde trinnet. Det som er grønt, gjøres ikke på nytt, og ingen logg sier hvor personen var.

| # | Trinnet | Rødt betyr |
|---|---|---|
| 1 | Verktøyene | `git`, `gh`, `node` (22 eller nyere) eller `az` mangler |
| 2 | Innloggingene | `gh` er ikke logget inn mot verten der repoets `origin` ligger |
| 3 | Repoet og pluginene | Repoet, `origin`, `kunde.yaml`, config-fila eller pluginene mangler |
| 4 | Maskinklienten og nøklene | Hvelvet, adressen til API-et i sandkassen, maskinklienten, `az` i tenanten til hvelvet, en nøkkel i hvelvet, eller Neo avviser klienten. Gult: adressen til Neo i nettleseren mangler, eller to miljøer har samme adresse |
| 5 | MCP-koblingen | En MCP-server mangler i `.mcp.json`, når `monitoring` eller `data` er på |
| 6 | Kildene | Registeret i `felles/kilder/` er tomt: intervjuet er ikke registrert |
| 7 | Systemene og utstederne | Et system integrasjonene kobles til, eller en utsteder av klientene deres, mangler noe: pluginen, oppgavene hos kunden eller beviset, utstederen av en klient, en verdi i config-fila, en nøkkel i hvelvet, eller integrasjonen i sandkassen |

Det skriptet ikke kan se, står som «sjekkes av start», og sjekkes her:

- **Innloggingen i Neo i nettleseren:** åpne sandkassen i nettleseren, på adressen i `neo.byEnv.sandkasse.webUrl`, og se
  at personen er logget inn i riktig org.
- **Innloggingen med `/mcp`:** når `monitoring` eller `data` er på, svarer et lese-kall gjennom MCP-serveren.
- **Koblingene til kildene:** hver kilde med en connector eller en MCP-server i registeret svarer på et lese-kall.

Er trappa grønn, går start videre til intervjuet som mangler, så første seier og veivalget.

**Finnes repoet fra før,** og trinn 3 har noe gult: en plugin som er på, men ikke står i installasjonslista,
installerer agenten selv, slik [Pluginene](#pluginene) sier. Er pluginene, malen eller sjekken bak, vis det, og foreslå
`/forvaltning:oppdater` før arbeidet fortsetter.

## Personen

Finn først ut hvem personen er, uten å spørre om det repoet vet. `gh api user --jq .login` gir brukernavnet (med
`--hostname <verten>` på en annen vert enn github.com). Står brukernavnet i `felles/forstaelse/roller-og-tilgang.md`,
under «De som forvalter oppsettet», står rollen og hva personen kan fra før, der. Bruk det, og spør ikke.

Står personen ikke der, spør én gang: rollen, og hva hen kan fra før (Claude Code, GitHub, terminalen, Neo, metoden).
Svaret lagres som en kilde, slik [Intervjuet](#intervjuet) sier, og skrives som en påstand under overskriften, med
brukernavnet, rollen og det hen kan, i den samme endringen. Finnes ikke repoet ennå, skrives det når repoet finnes.

Svaret styrer hvor mye som forklares. Den som ikke kan noe, får hvert steg forklart med ett formål og én handling om
gangen; den som kan, får kommandoene. Forklar et nytt begrep første gang det brukes, med ett avsnitt: repoet, PR-en,
sandkassen, maskinklienten, hvelvet.

## Slik snakker du med personen

- **Det ene neste steget først.** Si hva neste steg er, og gjør det du kan av det før du skriver.
- **Det personen må gjøre, står som nummererte handlinger,** slik et menneskesteg gis (under).
- **Ett spørsmål om gangen:** det som stopper neste steg. Resten tas når det trengs.
- **Resten bare når personen spør:** det som er grønt, de åpne spørsmålene, det du gjorde underveis, og veiene du ikke
  valgte.
- **Trappa vises i sin helhet første gang i økta.** Etterpå vises bare det som er endret.

## Menneskestegene

Agenten gjør alt den har en kanal til: kommandoene, filene, nettleseren med personens egen innlogging, og MCP. Hva et
menneske gjør, og hvordan et menneskesteg gis, står i README-en til `solution`, under «Løkka»: agenten forbereder alt
først, og ber så om bare det personen må gjøre. Hvordan en hemmelighet håndteres, står i
`${CLAUDE_PLUGIN_ROOT}/docs/hvelvet.md`, under «Når et system viser en hemmelighet».

## Pluginene

En plugin oppsettet trenger, installerer og slår agenten på selv, i den samme endringen som det som trenger den:

```bash
claude plugin install <plugin>@neo-forvaltning --scope project
```

Kommandoen installerer pluginen og skriver den under `enabledPlugins` i `.claude/settings.json`. Ingen omstart trengs
for å gå videre: trappa og skriptene leser den nye pluginen med en gang. Skillen og oppskriften leser agenten som
filer fra installasjonen, og skriptene kjører den derfra. Stien er `installPath` i `claude plugin list --json`:
`<installPath>/skills/<skill>/SKILL.md`, `<installPath>/docs/` og `<installPath>/scripts/`.

Skråstrek-kommandoene og hookene til en ny plugin lastes først med `/reload-plugins`, eller neste gang Claude Code
startes. Si det på én linje når oppsettet er ferdig, ikke som et steg på veien.

## Endringene under oppsettet

Det oppsettet skriver i repoet, samles i én PR, etablerings-PR-en: `kunde.yaml`, config-fila, pluginene som slås på,
klient-ID-ene og verdiene som leses tilbake fra systemene, kildene fra intervjuet, og bevisene i `hos-kunden.md`. Ikke
én PR per verdi. Agenten pusher underveis, og merger PR-en selv når sjekken er grønn.

Kunden avgjør om det skal være strengere, og start spør ikke om det. Hvem som godkjenner hva når kunden har valgt det,
står i README-en til `solution`, under «Løkka». Etablerings-PR-en har ingen endringer i løsningene, så bare en
godkjenning GitHub krever, stopper den: da ber agenten om godkjenningen, og merger når den er gitt.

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
- **Neo:** personen logger inn i sandkassen i nettleseren. Agenten åpner siden (`webUrl` for sandkassen i config-fila)
  og ser at det er riktig org.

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
`CLAUDE.md` i repoet selv. Pluginene repoet trenger, installerer den slik [Pluginene](#pluginene) sier. Innstillingene
i repoet (`CLAUDE.md`, `.mcp.json` og pluginene) lastes av seg selv først når Claude Code startes i repoet: si på én
linje, når oppsettet er ferdig, at neste økt startes med `claude` i `<repo>`.

Så intervjuet (under), og det som skrives fra det:

- **`kunde.yaml`:** `type`, `kunde` (navn og organisasjonsnummer), `godkjenner`, `forvalter`, og versjonene under
  `verktoy` (malen fra `VERSION`, og `forvaltning`).
- **Godkjenningen** er kundens: om noen godkjenner før merge, hvem, og hvordan (regler for `main`, CODEOWNERS eller
  annet), følger kundens rutiner, se [Endringene under oppsettet](#endringene-under-oppsettet). `godkjenner` i
  `kunde.yaml` fylles ut når kunden har sagt hvem det er, og står ellers tom.
- **Pluginene som skal på,** installert slik [Pluginene](#pluginene) sier. `forvaltning` og `solution` alltid. `monitoring` og `data` leser kjøringer og saker gjennom MCP med personens egen
  innlogging: bare når kunden vil det, og `data` leser personopplysninger. Pluginen for et system (`altinn`, `entra`,
  `documaster` …) når løsningene bruker systemet.

Commit på en gren og åpne etablerings-PR-en. Den er også den første PR-en personen ser: forklar hva den er, med ett
avsnitt.

### 4. Maskinklienten og nøklene

**Config-fila** (`.claude/neo.config.json`) har hvelvet, miljøene og maskinklienten, og ingen hemmeligheter, heller
ikke referanser. Formen er fila malen har med plassholderne; agenten fyller ut plassholderne.

- **Adressene:** hvert miljø har to. `url` er API-et i Neo (api-serveren): skriptene kaller den, og nettsiden svarer
  ikke på `/api/config`. `webUrl` er Neo i nettleseren, der personen logger inn. Neo sier ikke den ene adressen fra
  den andre, så mangler `webUrl` for sandkassen, spør én gang og skriv den. På siden «API-klienter» i Neo står
  «API-adresse» under «Koble til»: den er `url` med `/api` bak.
- **Produksjonen står tom** (`"url": ""`) til kunden har den. Hvert miljø har sin egen adresse, og sandkassens adresse
  skrives aldri inn for produksjonen. Trappa er gul når to miljøer har samme adresse.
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
3. **Personen får tre handlinger:** trykk «Opprett klient», lim hemmeligheten inn i terminalen (Neo viser den under
   «Kopier hemmeligheten nå»), og last siden inn på nytt. Hemmeligheten står på siden til den lastes inn på nytt. Det
   personen trykker, er ja-et; forklar med én setning hva klienten er, i den samme meldingen.
4. **Agenten leser klient-ID-en** av lista under «Klienter» når personen har sagt fra, og skriver den i config-fila.
   Klient-ID-en er ikke en hemmelighet.

Skjemaet viser scopene med norske navn: én rad per ressurs, med en avkrysning per handling. Det tekniske navnet er
`<ressurs>:<handling>`, og står i id-en til avkrysningen (`machine-client-scope-workflow:read`).

| Raden i skjemaet | Scope | Det som står i konfig-fila |
|---|---|---|
| Saksoppsett og flyter | `workflow` | sakstypene, statusene og statussettene, oppgavemal-settene, flytene og innboks-taggene |
| Saksfelt | `custom_field` | feltene |
| Maler | `template` | malene |
| Instruksjoner | `instruction` | behandlingsreglene |
| Saksdatainstrukser | `case_run_instruction` | saksdatainstruksene og relasjonsinstruksene |
| Saksdatamaler | `case_data_template` | saksdatamalene |
| Veivisere | `case_wizard` | veiviserne |
| Relasjonsvisninger | `relation_view` | relasjonsvisningene |
| Hendelsestyper | `flow_event_type` | hendelsestypene |

«Se» (`read`), «Opprette» (`create`) og «Endre» (`update`) på hver rad, og ikke mer: saker, kontakter, innboksen og
kjøringene trenger den ikke. Avkrysningen «Konfigurasjon» øverst velger alle handlingene på alle konfig-radene, også
«Slette»: bruk den ikke.

**Neo kjenner ikke klienten i config-fila** når trappa sier «Klienten finnes ikke i sandkasse». Det skjer når
sandkassen er satt opp på nytt. Se i lista under «Klienter»: står klienten der med en annen klient-ID, rett ID-en i
config-fila. Står den ikke der, lag en ny med stegene over.

**Nøklene** legges inn slik `/forvaltning:nokler` sier, også maskinklientens hemmelighet (`neo--sandkasse-klient`,
med prefikset foran i et delt hvelv). Verdien står aldri i repoet eller i samtalen. Sjekken er trappa: nøklene står i hvelvet, og Neo gir maskinklienten et
token med scopene. En 403 i snapshotet sier hvilket scope som mangler.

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

### 7. Systemene og utstederne

Trappa har én rad per system integrasjonene kobles til, og per utsteder av klientene deres, med neste steg. Hvilke det
er, regnes ut av det som er i bruk (pekerne i `oppsett/`, og `neo.iBruk` i config-fila for det ingen peker viser til),
mappene i `integrasjoner/`, pluginene som er på, og manifestene deres. Oppsettet gjøres med `/forvaltning:integrasjoner`:
tilgangen sjekkes først, agenten gjør stegene i systemene selv, menneskestegene gis ferdig forberedt, og hvert steg
verifiseres før det neste. Den kan kjøres igjen, og fortsetter der den stoppet. Mangler pluginen for et system,
installerer agenten den slik [Pluginene](#pluginene) sier, og fortsetter i den samme økta.

## Intervjuet

Intervjuet setter konteksten. Ett tema om gangen, med forslag personen kan godta: agenten fyller ut det den kan finne
selv (Enhetsregisteret, kommunens nettsider, GitHub-organisasjonen), og spør om resten. Vis hva du har før du skriver.

| Delen | Hva | Blir |
|---|---|---|
| Personen | Rollen, og hva hen kan fra før | Hvor mye som forklares; brukernavnet, rollen og det hen kan, i `felles/forstaelse/roller-og-tilgang.md`, under «De som forvalter oppsettet» |
| Kommunen | Typen (`kunde` eller `standard`), navnet og organisasjonsnummeret, eieren, godkjenneren, org-admin i Neo og i GitHub, forvalteren | `kunde.yaml`, og rollene i `felles/forstaelse/roller-og-tilgang.md` |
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

## Første seier

Når trappa er grønn:

1. **Ta et snapshot av sandkassen** med `/forvaltning:snapshot`, og se at det er fra org-en du venter.
2. **Forklar det på vanlig norsk:** det kommunen har i Neo i dag. Sakstypene og hva de er til, flytene og hva som
   starter dem, veiviserne og malene, og det som mangler eller står tomt. Bruk kommunens egne ord fra intervjuet, og
   knytt det til målet personen ga.
3. **Kjør sjekken av repoet** (`check` i `.claude/method.json`) til den er grønn, og merg etablerings-PR-en slik
   [Endringene under oppsettet](#endringene-under-oppsettet) sier.

## Veivalget

Start starter ingen research før personen har valgt én av tre veier. Legg dem fram med hva hver gir, og hvor lang
den er:

1. **Landskapet fra null:** hvilke prosesser kommunen har, og hvor det gjør vondt. Gir kandidatene og rekkefølgen.
   `/solution:research-landscape`.
2. **Prioriter en liste kommunen har:** kommunens egen liste vurdert på samme måte. `/solution:research-landscape`.
3. **Detaljen i én prosess som er bestemt:** rett til løsningen. `/solution:02-research-process`.

De to første skriver landskapet i `felles/landskapet/`; den tredje går rett til løsningen. Har repoet et landskap
eller en løsning fra før, er veien valgt; vis den, og spør om personen vil fortsette der. Hvor research på kunden
(01) står i forhold til veivalget, står i løypa i README-en til `solution`.

## Regler

- **Ingen hemmeligheter i noen fil eller i samtalen.** Nøklene ligger bare i hvelvet, med faste navn, og et menneske
  legger dem inn.
- **Endre bare det som mangler.** Finnes en verdi, spør før den byttes.
- **Én ting om gangen,** slik [Slik snakker du med personen](#slik-snakker-du-med-personen) sier.
- **Ingen omstart for å gå videre med oppsettet.** Bare MCP-koblingen trenger den.
- **Ingen research før veivalget.**
