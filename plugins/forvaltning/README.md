# forvaltning

Oppsettet i Neo som filer i et repo, endret med PR, med styringen kunden har satt i GitHub. Brukes i et repo laget fra
[`neo-forvaltning-mal`](https://github.com/Neo-Systems-AI/neo-forvaltning-mal).

| Skill | Hva | Endrer Neo |
|---|---|---|
| `forvaltning:start` | Den ene inngangen: fra null til et repo som virker, guidet. Fortsetter der personen slapp, med trappa, intervjuer, forbereder menneskestegene, kobler til kildene, og tar så et snapshot, leser tilstanden (repoet mot sandkassen) og sier veien: en ny kunde, en gjenoppbygging, eller arbeid som fortsetter. Det skillene har felles under oppsettet, står i [`docs/oppsettet.md`](./docs/oppsettet.md) | nei |
| `forvaltning:snapshot` | Henter sandkassens oppsett som filer Neo skriver | nei |
| `forvaltning:plan` | Neo prøver alle filene samlet i sandkassen uten å lagre, og sier hva hver vil gjøre, til PR-en | nei |
| `forvaltning:gjennomfor` | Gjennomfører den committede planen i sandkassen, fil for fil | ja, i sandkassen |
| `forvaltning:integrasjoner` | Integrasjonene satt opp trinn for trinn: hva sandkassen og systemene trenger, regnet ut av pekerne i `oppsett/`, tilgangen sjekket først, stegene i systemene gjort med brukerens innlogging eller API, menneskestegene forberedt, og hvert steg verifisert med beviset i `hos-kunden.md` | ja, integrasjonene i sandkassen, i Neo-UI |
| `forvaltning:nokler` | Nøklene pluginene trenger i hvelvet, om de står der, og den ene kommandoen som legger dem inn | nei |
| `forvaltning:env` | Trappa: trinnene fra verktøyene til systemene, grønt eller rødt med én neste handling, og hva hver plugin som er på, trenger i config-fila | nei |
| `forvaltning:oppdater` | Repoet og pluginene oppdatert: pluginene mot markedsplassen, og endringene i malen tatt inn som en treveis-sammenslåing per fil, i én PR, med det som er nytt mellom versjonene | nei |

Snapshot, plan og gjennomføring går med `scripts/konfig.mjs`, som kaller Neo sitt API (`/api/config/*`) med en
maskinklient i sandkassen (`neo.byEnv.sandkasse.apiClient`), uten MCP og uten at svarene går gjennom modellen. Neo gjør
arbeidet: skriver filene, med nøkler i stedet for id-er, prøver skrivingen i sandkassen, og skriver hver fil i én
transaksjon. Formatet (`neo-config/v1`) og rekkefølgen står i Neo sitt manifest (`<adresse>/api/config/schema`), ikke
her. Produksjonen endres bare ved promotering i Neo, og forhåndsvisningen der viser hva som mangler.

Skriptene i `scripts/` er deterministiske og har ingen avhengigheter:

- `konfig.mjs` er kommandoen: `token`, `miljo`, `export`, `forskjell`, `ta-inn`, `plan` (alle filene, eller `--fil`
  for én) og `apply`. `forskjell` viser hva som skiller sandkassen fra `oppsett/`, med planen fra Neo som dommer, og
  `ta-inn` kopierer navngitte filer fra snapshotet til `oppsett/`.
- `lib/plugin-sti.mjs` gir mappa en plugin er installert i for repoet, så ingen leter etter den i hurtiglageret.
- `lib/neo-api.mjs` (fra `shared/`) henter token med maskinklienten og kaller Neo. Hemmeligheten er nøkkelen
  `neo--<miljø>-klient`, hentet fra hvelvet for kjøringen, eller fra variabelen når den er satt (i CI).
- `skriv-eksport.mjs` legger eksporten ut som filer, fjerner det Neo ikke lenger har, og skriver `ikke-med.md`.
- `planrapport.mjs` setter sammen planen av Neo sine svar, og sjekker før gjennomføringen at planen er den som er
  committet.
- `manifester.mjs` leser manifestene til pluginene (`neo-plugin.json`): der pluginen er installert, og i markedsplassen
  på maskinen for dem som ikke er det. De sier hvilke systemer og utstedere som finnes, typene de har, og klientene,
  verdiene og hemmelighetene per type. `forvaltning` kjenner bare begrepene, som står i
  [`docs/modellen.md`](./docs/modellen.md), så et nytt system eller en ny type kommer med oppdateringen av pluginene.
- `integrasjoner.mjs` regner ut hva integrasjonene trenger, og hva som mangler per system og utsteder: pekerne i
  `oppsett/`, integrasjonene og postboksene i sandkassen (`GET /api/config/environment`), manifestene, config-fila,
  navnene i hvelvet og oppgavene i `integrasjoner/<system>/hos-kunden.md` med beviset. Den måler ett miljø i Neo,
  sandkassen, og sier per system hvorfor det er med, og per klient hvilken organisasjon og persona som gjelder. Bare
  lesing.
- `tilstand.mjs` holder filene i `oppsett/` mot filene Neo skriver for sandkassen, og sier om repoet er nytt, om
  sandkassen må bygges opp igjen fra repoet, eller om arbeidet fortsetter. Bare lesing; `start` velger vei med den.
  Den lister også de åpne PR-ene som endrer `oppsett/`, så versjonen velges før planen.
- `etablert.mjs` sier om sandkassen er etablert: alt repoet sier den skal ha (integrasjonene, strømmene, filene,
  koblingene, kartkildene, evnene, flytene, veiviserne og stegene på kravene), holdt mot sandkassen, med ett neste steg.
  Definisjonen står i «Etablert» i `docs/oppsettet.md`. Det maskinklienten ikke kan lese, står som «kan ikke leses» til
  et bevis dekker det. Bare lesing; exit 0 bare når alt er grønt.
- `nullstill-bevis.mjs` setter stegene for miljøet tilbake til `ikke-startet` uten bevis, i `hos-kunden.md` og på
  kravene, når sandkassen er laget på nytt. Viser bare hva den vil gjøre til den får `--skriv`.
- `hvem.mjs` spør `gh` om brukeren på verten der repoets `origin` ligger, og holder den mot forvalteren og
  løsningseieren (`losningseier`) i `kunde.yaml`. Bare lesing.
- `nokler.mjs` viser nøklene pluginene som er på, trenger, og om de står i hvelvet (`sjekk`), og legger inn det som
  mangler (`fyll`) eller bytter én (`sett`). Verdien limer et menneske inn.
- `vakt.mjs` er en hook som stopper agenten fra å hente eller legge inn en verdi i hvelvet selv og fra å lese filer med
  hemmeligheter. Den er en dytt mot uhell, ikke en sperre.

Repoet og config-fila:

- `sjekk.mjs` er sjekken av repoet: strukturen for typen i `kunde.yaml`, kildene på endringen, påstandene, kravene og
  `blir`, påstandene og kandidatene i landskapet, at filene i `oppsett/` og `snapshots/` er Neos filer, at ingen
  hemmeligheter står i repoet, personaene, testene og avvikene i `design/`. Den er bygget fra `check/` i dette repoet,
  og malens CI henter den samme fila i en låst versjon. Innholdet i konfigfilene vurderer Neo i planen.
- `check-setup.mjs` er trappa: trinnene i fast rekkefølge (verktøyene, innloggingene, repoet og pluginene,
  maskinklienten og nøklene, MCP-koblingen, kildene og systemene), grønt eller rødt med én neste handling, og under
  den hva hver plugin som er på, trenger i `.claude/neo.config.json`. Exit 1 når et trinn er rødt. Det som er bak
  (pluginene, malen eller sjekken), står gult i trinn 3, og viser til `/forvaltning:oppdater`.
- `oppdater.mjs` holder repoet og pluginene oppdatert: installasjonen (`claude plugin list --json`) mot markedsplassen,
  og `verktoy.mal` i `kunde.yaml` mot den nyeste taggen `v<versjon>` i malen. En fil som står lik en versjon av malen,
  byttes; en fil repoet har endret, slås sammen med `git merge-file`, med malen på repoets versjon som base.
  `.claude/neo.config.json` og `.claude/settings.json` slås sammen nøkkel for nøkkel, så kundens verdier står og det
  nye fra malen kommer inn uten konflikt. Bare
  lesing uten `--skriv`; `--markorer` stopper på konfliktmarkører før commit.
- `dytt.mjs` er en hook ved starten av økta. Den sier én linje når `verktoy.mal` eller den låste sjekken ikke er i takt
  med `malen.json`, versjonene av malen og sjekken pluginen er laget for. Uten nett, og den stopper ingenting.
- `versjoner.mjs` er det trappa, hooken og `oppdater.mjs` deler: versjonene i repoet og i pluginen, og funnene for
  pluginene som er installert.
- `lib/neo-config.mjs` er config-fila: `--miljo [<miljø>]` gir MCP-serveren og adressen, og `--get <nøkkel>` en
  verdi med pluginens standard.

```bash
node scripts/sjekk.mjs [--base <ref>] [--annotate] [--summary] [--json]   # hele sjekken; rødt gir exit 1
node scripts/sjekk.mjs hos-kunden                                         # lista over det kunden må gjøre
node scripts/sjekk.mjs --versjon
```

Nøklene, navnene og hvelvet står i [`docs/hvelvet.md`](docs/hvelvet.md).
