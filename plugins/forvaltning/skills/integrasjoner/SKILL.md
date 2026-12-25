---
name: integrasjoner
description: Setter opp integrasjonene Neo trenger hos kunden, trinn for trinn med verifisering - systemene Neo kobles til, og utstederne av klientene integrasjonene logger inn med. Regner ut hva sandkassen trenger fra pekerne i oppsett/, sjekker tilgangen før noe bygges, gjør stegene i systemene selv (i nettleseren med brukerens innlogging, eller med API), gir menneskestegene ferdig forberedt, verifiserer hvert steg rett etter, skriver det som er lest tilbake i neo.config.json og beviset i hos-kunden.md, og kjører «Verifiser» i Neo til slutt. Kan kjøres igjen, og fortsetter der den stoppet. Bruk når trappa sier at et system mangler noe, når en løsning skal bruke et nytt system, når noen sier «sett opp integrasjonene», «koble til Fiks», «lag Maskinporten-klienten», eller når en integrasjon ikke virker etter oppsettet.
---

# Integrasjonene

Målet er at hver integrasjon virker i sandkassen, og at hvert steg på veien er verifisert. Hvordan et steg verifiseres,
og hvordan et menneskesteg gis, står ett sted: README-en til pluginen `solution`, under «Løkka». Hvordan en hemmelighet
håndteres, står ett sted: `${CLAUDE_PLUGIN_ROOT}/docs/hvelvet.md`, under «Når et system viser en hemmelighet». Hvordan
agenten snakker med personen, hvordan en plugin som mangler, installeres uten omstart, og hvordan endringene samles i
én PR, står i `/forvaltning:start`, under «Slik snakker du med personen», «Pluginene» og «Endringene under oppsettet».

## Begrepene

Systemet er den eksterne parten, integrasjonen er Neos kobling til det, klienten er identiteten integrasjonen logger
inn med, og utstederen er den som utsteder klienten. En integrasjon kan ha flere klienter, og et system kan utstede
klienter selv. Begrepene står i `docs/modellen.md` i denne pluginen; les den første gang.

Klienten lages før integrasjonen, fordi integrasjonen trenger den. Hvilke typer et system har, klientene til hver type
med utstederne de kan ha, og scopene, verdiene og hemmelighetene, står i manifestet til pluginen for systemet
(`neo-plugin.json`). Kan klientene ha flere utstedere, sier kunderepoet hvilken, i config-fila.

**I bruk** er en type når oppsettet peker på den (en peker i `oppsett/`), eller når kunderepoet sier det, under
`neo.iBruk.<slag>` i `.claude/neo.config.json`. Ingenting annet. Innloggingen, provisjoneringen og en postboks som bare
mottar, har ingen peker: skriv dem inn der når kunden skal ha dem, og en integrasjon som settes opp før flyten er
bygget. Slagene er `integrasjoner`, `postbokser`, `innlogging` og `provisjonering`, og typen har navnet Neo har:

```json
"neo": { "iBruk": { "innlogging": ["ENTRA_ID"], "provisjonering": ["SCIM"] } }
```

## Tilstanden

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/integrasjoner.mjs"
```

Skriptet leser repoet, manifestene og sandkassen og skriver ut, per system og per utsteder, hva som mangler og neste
steg. Bare lesing. Les det først, hver gang, og etter hvert steg. Utstederne står først. Uten maskinklient ennå:
`--uten-neo`.

- ❌ mangler: neste steg, og det trappa viser som rødt. En hemmelighet en integrasjon kunden bruker, trenger, mangler
  til den står i hvelvet. Det gjelder også pluginen for et system oppsettet peker på, når den ikke er på (raden har
  kommandoen som installerer den, og agenten kjører den selv), og utstederen av en klient, når kunderepoet ikke har
  sagt hvilken.
- ⚠️ ferdig uten bevis: steget er satt ferdig, men ikke verifisert. Det er neste steg, før noe nytt.
- ⏳ venter på et annet steg, og ◻️ kunne ikke leses (sandkassen eller hvelvet). Gult i trappa.
- ℹ️ til informasjon: en hemmelighet som bare er til feilsøking (`formal: feilsoking` i manifestet), eller som hører
  til en type som ikke er i bruk (raden sier hvilken), og som ikke står i hvelvet. Den mangler ikke. Det samme gjelder
  en type som finnes i sandkassen uten å være i bruk, og et system der ingen type er i bruk: sandkassen sier hva som
  finnes, ikke hva kunden bruker. Skal kunden ha typen, skriv den inn under `neo.iBruk`.
- ⚠️ en type ingen plugin kjenner, i en peker, under `neo.iBruk` eller i sandkassen: pluginene på maskinen er eldre
  enn Neo. Oppdater dem; kjenner ingen plugin typen etter det, har den ingen oppskrift ennå, og det sies til
  forvalteren. Den settes ikke opp på egen hånd.
- ⚠️ manifestene kunne ikke leses helt: markedsplassen mangler eller er eldre på maskinen, en plugin er installert i
  en eldre versjon, eller et manifest har et nyere format. Raden sier kommandoen.
- ❌ klienten mangler et scope: klienten står i utstederens del av config-fila uten et scope typen krever. Gi klienten
  scopet hos utstederen, og før det i `scopes`.

## Det Neo skal ha

Det finnes ikke noe eget format for integrasjonene. Det Neo skal ha, står tre steder:

- **Integrasjonene og postboksene sandkassen trenger,** regnes ut av pekerne i `oppsett/`
  (`ref:integration:<type>/<navn>` og `ref:mailbox:<leverandør>/<adresse>`). Skriptet holder dem mot det sandkassen
  har (`GET /api/config/environment`). Navnet i Neo må være nøyaktig det pekeren sier. Integrasjonene er per miljø
  med vilje: produksjonen får sine egne, og promoteringen i Neo viser dem som mangler.
- **Verdiene som ikke er hemmelige** (klient-ID, scopes, integrasjons-ID, rollen, miljøet) står i systemets og
  utstederens del av `.claude/neo.config.json`, med stiene manifestene beskriver.
- **Hemmelighetene** står bare i hvelvet, med de faste navnene.

Strømmene skriver Neo ikke som fil ennå. Til da er en strøm et steg i Neo-UI, på kravet den hører til.

## Stegene, utstederen først, så systemet

Oppskriften for hvert system og hver utsteder står i `docs/` i pluginen, og skriptet sier hvilken fil og overskrift
som gjelder typene kunden bruker. Stien til pluginen gir `claude plugin list --json` (`installPath`); oppskriften
leses som en fil derfra, også for en plugin som nettopp er installert. For hvert steg sier oppskriften hvem som gjør det, siden i test og
produksjon, hva som fylles ut og fra hvilken sti, hva som leses tilbake og til hvilken sti, «Ferdig når», og hvordan
det verifiseres.

1. **Skriv stegene inn i `integrasjoner/<system>/hos-kunden.md`** første gang, fra oppskriften, med tilgangen først og
   `etter` for rekkefølgen, også fra systemet til utstederen (`maskinporten/klient`). En utsteder har sin egen mappe,
   med navnet på pluginen. `hvem` er rollen hos kunden;
   `gjor: agent` eller `gjor: menneske` sier hvem som gjør steget. Lista kunden jobber fra (`sjekk.mjs hos-kunden`),
   viser bare menneskestegene. Formen står i `integrasjoner/README.md`. Det kunden ikke trenger, tas ikke med, og
   grunnen står i teksten.
2. **Sjekk tilgangen før noe bygges,** slik oppskriften sier under «Tilgangen». Sjekken er systemets eget svar: scopene
   i selvbetjeningen og «Hent status» i Neo, rollen som gir opplysningene, avtalen hos eieren av API-et. Et scope som står i en liste, er ikke
   gitt. Mangler tilgangen, stopp systemet: si hvem som gir den og hva som sendes, sett oppgaven til `i-gang`, og gå
   videre med et annet system.
3. **Finn identiteten** for innloggingen i personaene (`test/personaer/`): hvilket system, hvilket miljø, hvordan den
   logger inn, og hvilken organisasjon den handler for. Mangler den, spør én gang, skriv den i personaen, og bruk den
   hver gang etter det.
4. **Gjør steget.** Prøv kanalene i denne rekkefølgen: et API eller en kommando i pluginen, så nettleseren med
   brukerens innlogging, og et menneske bare for det som krever en ekte identitet, en hemmelighet eller et ja.
5. **Verifiser steget rett etter,** slik «Løkka» og oppskriften sier. Les verdiene tilbake fra systemet selv, og skriv
   dem i config-fila. En verdi fra et notat, en tidligere økt eller et annet miljø brukes aldri.
6. **Før beviset** i oppgaven (under), og sett `status: ferdig`. Kjør skriptet igjen, og ta neste steg.

## Hemmelighetene

Når et system viser en hemmelighet (et passord i Fiks forvaltning, en client secret i Entra, SCIM-tokenet i Neo),
følg regelen i `${CLAUDE_PLUGIN_ROOT}/docs/hvelvet.md`, under «Når et system viser en hemmelighet». Agenten
forbereder steget, personen gjør det, og agenten tar ingen skjermbilder og leser ikke siden før personen sier at
hemmeligheten er lagret.

## Til slutt i Neo

Integrasjonene, klientregistreringene og strømmene i Neo godtar bare brukerens innlogging, ikke maskinklienten.
Agenten gjør dem i Neo-UI i sandkassen:

1. Registrer hver klient fra Maskinporten så snart den finnes, og trykk «Hent status». Det er sjekken av tilgangen.
2. Lag integrasjonen med typen og navnet pekeren har, velg klienten, og fyll inn verdiene fra config-fila. Feltet for en hemmelighet
   fyller personen, se [Hemmelighetene](#hemmelighetene). Trykk «Verifiser», og les svaret.
3. Er svaret rødt, sammenlign med det systemet selv sier (`/<system>:api`). Svarer systemet riktig, er feilen i Neo:
   før den som et funn til forvalteren, og la steget stå med beviset fra systemet.
4. Kjør skriptet igjen. Integrasjonen skal stå som funnet i sandkassen.

## Beviset

Hver oppgave i `hos-kunden.md` får beviset når den er verifisert:

```yaml
bevis:
  dato: ÅÅÅÅ-MM-DD     # dagen steget ble verifisert
  hvordan: api        # api: et kall eller en kommando · ui: agenten leste siden · bruker: brukeren så det og svarte · kan-ikke
  hva: "«Hent status» på klienten fiks i Neo: ks:fiks er gitt, i test"
```

- **`hva`** sier hva som ble sjekket, og svaret, kort nok til at en annen kan sjekke det på nytt.
- **`bruker`:** agenten sa nøyaktig hva brukeren skulle se på, og hvor, og fører svaret slik brukeren ga det.
- **`kan-ikke`:** steget kan ikke verifiseres fra noen kanal. `hva` sier hvorfor, og hva som viser det senere.

## Feil som pleier å komme

| Feilen | Hva som skjer | Hva som viser det |
|---|---|---|
| Scopet står i lista, men er ikke gitt | Bygget stopper timer senere med «Tilgang mangler» | «Hent status» i Neo så snart klienten finnes, før noe bygges |
| Klient-ID i stedet for integrasjons-ID i Fiks | Fiks avviser kallet | Integrasjons-ID-en lest av siden i Fiks forvaltning |
| En rolle i Fiks folkeregister som er for smal | Oppslaget svarer, men uten opplysningene, uten feil | Rollens opplysninger lest i Fiks forvaltning, og et oppslag med `/fiks:api` |
| En nøkkel under feil navn i hvelvet | Skriptene finner den ikke | `nokler.mjs` viser navnene som mangler |
| «Verifiser» i Neo er rødt, men systemet svarer | Feilen er i Neo | Svaret fra `/<system>:api` side om side med Neo sitt |

## Regler

- **Tilgangen først.** Ingen klient, integrasjon eller app bygges før systemet har vist at tilgangen finnes.
- **Klienten før integrasjonen.** Stegene hos utstederen tas før stegene hos systemet som bruker klienten.
- **Ingen steg uten verifisering,** slik «Løkka» i `solution` sier. Ferdig uten bevis er gult og neste steg.
- **Verdiene leses fra systemet selv,** aldri fra et notat eller en tidligere økt.
- **Ingen hemmelighet i en fil eller i samtalen,** og ingen på skjermen mens agenten ser. Se
  [Hemmelighetene](#hemmelighetene).
- **Kundespesifikt er kundens:** klientene, kontoene, rollene og delegeringene lages i kundens navn.
- **Endre bare sandkassen fra repoet.** Produksjonen får sine egne integrasjoner, med de samme stegene, når kunden går i
  drift.
