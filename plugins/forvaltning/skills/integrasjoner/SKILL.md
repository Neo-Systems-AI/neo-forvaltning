---
name: integrasjoner
description: Setter opp integrasjonene Neo trenger hos kunden, trinn for trinn med verifisering - systemene Neo kobles til, og utstederne av klientene integrasjonene logger inn med. Regner ut hva sandkassen trenger fra pekerne og stegene i oppsett/, og sier per integrasjon hvilke filer som bruker den. Måler ett miljø i Neo, sandkassen - stegene, bevisene og verdiene slik de står der. Sjekker tilgangen før noe bygges, velger personaen ut fra organisasjonen klienten hører til, gjør stegene i systemene selv (i nettleseren, eller med API), sier før et steg starter om identiteten for systemet mangler, gir menneskestegene ferdig forberedt og verdiene som skal limes inn i en kodeblokk, verifiserer hvert steg rett etter, skriver det som er lest tilbake i neo.config.json og beviset i hos-kunden.md, og kjører «Verifiser» i Neo til slutt. Kan kjøres igjen, og fortsetter der den stoppet. Bruk når en løsning skal bruke et system, når sandkassen skal bygges opp igjen, når noen sier «sett opp integrasjonene», «koble til Fiks», «lag Maskinporten-klienten», eller når en integrasjon ikke virker etter oppsettet.
---

# Integrasjonene

Målet er at hver integrasjon virker i sandkassen, og at hvert steg på veien er verifisert. Hvordan et steg verifiseres,
og hvordan et menneskesteg gis, står ett sted: README-en til pluginen `solution`, under «Løkka». Hvordan en hemmelighet
håndteres, står ett sted: `${CLAUDE_PLUGIN_ROOT}/docs/hvelvet.md`, under «Når et system viser en hemmelighet». Hvem som
logger inn i et system, hvilken persona som brukes, hvordan en plugin som mangler, installeres uten omstart, og hvordan
verdiene og bevisene kommer inn på `main`, står i `${CLAUDE_PLUGIN_ROOT}/docs/oppsettet.md`.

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

## Begrepene

Systemet er den eksterne parten, integrasjonen er Neos kobling til det, klienten er identiteten integrasjonen logger
inn med, og utstederen er den som utsteder klienten. En integrasjon kan ha flere klienter, og et system kan utstede
klienter selv. Begrepene står i `docs/modellen.md` i denne pluginen; les den første gang.

Klienten lages før integrasjonen, fordi integrasjonen trenger den. Hvilke typer et system har, klientene til hver type
med utstederne de kan ha, og scopene, verdiene og hemmelighetene, står i manifestet til pluginen for systemet
(`neo-plugin.json`). Kan klientene ha flere utstedere, sier kunderepoet hvilken, i config-fila.

**I bruk** er en type når oppsettet peker på den (en peker i `oppsett/`), når et steg i en flyt kaller med den uten en
peker (koblingen settes i organisasjonen, `integrationId: org`), eller når kunderepoet sier det, under
`neo.iBruk.<slag>` i `.claude/neo.config.json`. Ingenting annet. Innloggingen, provisjoneringen og en postboks som bare
mottar, viser ingen fil: skriv dem inn der når kunden skal ha dem, og en integrasjon som settes opp før flyten er
bygget. En type et steg kaller med, føres ikke der. Slagene er `integrasjoner`, `postbokser`, `innlogging` og
`provisjonering`, og typen har navnet Neo har:

```json
"neo": { "iBruk": { "innlogging": ["ENTRA_ID"], "provisjonering": ["SCIM"] } }
```

## Oversikten over integrasjonene

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/integrasjoner.mjs"
```

Skriptet leser repoet, manifestene og sandkassen og skriver ut, per system og per utsteder, hvorfor det er med, hva
som mangler, og neste steg. Bare lesing. Les det først, hver gang, og etter hvert steg. Utstederne står først. Uten
maskinklient ennå: `--uten-neo`.

**Oversikten gjelder ett miljø,** sandkassen (`neo.defaultEnv`), og overskriften sier det. Integrasjonene er per miljø
i Neo: et steg som er ferdig i produksjonen, er ikke ferdig i sandkassen, og en verdi fra produksjonen gjelder ikke
her. Produksjonen får sine egne, med de samme stegene, når kunden går i drift.

**«Hvorfor» under hver overskrift** sier hva som gjør at systemet er med: filene i `oppsett/` som peker på
integrasjonen, filene med steg som kaller med typen, det `neo.iBruk` sier, eller klienten en utsteder utsteder til et
system i bruk. Bruk den linja når personen spør hvorfor et system settes opp nå. Peker ingenting på et system, settes
det ikke opp.

- ❌ mangler: neste steg. En hemmelighet en integrasjon kunden bruker, trenger, mangler
  til den står i hvelvet. Det gjelder også pluginen for et system oppsettet peker på, når den ikke er på (raden har
  kommandoen som installerer den, og agenten kjører den selv), og utstederen av en klient, når kunderepoet ikke har
  sagt hvilken.
- ⚠️ ferdig uten bevis: steget er satt ferdig i sandkassen, men ikke verifisert. Det er neste steg, før noe nytt.
- ⚠️ ikke verifisert i sandkasse: verdien står i config-fila, men ingen bevis i sandkassen sier at den er lest
  tilbake fra systemet (`bevis.verdier`). Den kan komme fra et tidligere oppsett eller et annet miljø. Les den tilbake
  fra systemet, rett den om den ikke stemmer, og før stien i beviset. Til da brukes den ikke, heller ikke i Neo.
- ✅ Klienten «<navn>»: organisasjonen som eier klienten hos utstederen, og personaen som handler for den. Det er den
  agenten logger inn som. ❌ når organisasjonen ikke er sagt, eller ikke er et organisasjonsnummer.
- ⚠️ Klienten «<navn>» uten persona: ingen persona handler for organisasjonen. Det er neste steg, foran stegene hos
  kunden: raden viser personaene som finnes for andre organisasjoner, og hvor organisasjonen settes. Avklar den før et
  menneske får et steg som kanskje ikke gjelder.
- ⚠️ Innloggingen i et system uten persona: stegene gjøres i et system (`identiteter` i manifestet) der ingen persona
  har identiteten for organisasjonen klienten hører til. Raden kommer før steget starter, og er neste steg: kunden
  oppgir identiteten. Spør hvem hos kunden som har rettigheten der, og skriv svaret i personaen. ✅ sier hvem agenten
  bruker.
- ⏳ venter på et annet steg, og ◻️ kunne ikke leses (sandkassen eller hvelvet), eller kan ikke avgjøres: pluginen
  til systemet er eldre enn `forvaltning`, og sier ikke identitetene sine. Oppdater pluginen raden nevner.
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

Det finnes ikke noe eget format for integrasjonene. Det Neo skal ha, regnes ut av det som står:

- **Integrasjonene og postboksene sandkassen trenger,** regnes ut av pekerne i `oppsett/`
  (`ref:integration:<type>/<navn>` og `ref:mailbox:<leverandør>/<adresse>`). Skriptet holder dem mot det sandkassen
  har (`GET /api/config/environment`). Lag en ny integrasjon med nøyaktig det navnet pekeren sier. Heter
  sandkassens noe annet enn den i produksjonen, sier planen fra Neo om stegene får den i stedet, og skriptet følger
  planen. Integrasjonene er per miljø med vilje: produksjonen får sine egne, og promoteringen i Neo viser dem som
  mangler.
- **Verdiene som ikke er hemmelige** (klient-ID, scopes, integrasjons-ID, rollen, miljøet) står i systemets og
  utstederens del av `.claude/neo.config.json`, med stiene manifestene beskriver. Det som er ulikt i sandkassen og
  produksjonen, står under `<system>.byEnv.<miljø>`, på samme sti: `fiks.byEnv.sandkasse.integrasjon`. Det som står
  rett under `<system>`, gjelder begge miljøene. Skriptene leser fila slik den gjelder for sandkassen.
- **Organisasjonen som eier en klient,** står på klienten hos utstederen
  (`maskinporten.klienter.<navn>.organisasjon`) når den ikke er kundens egen.
- **Hemmelighetene** står bare i hvelvet, med de faste navnene.

En strøm er en fil i `oppsett/streams/`. Strømmen en integrasjon lager i Neo-UI, tas inn med et snapshot og
`konfig.mjs ta-inn`.

## Stegene, utstederen først, så systemet

Oppskriften for hvert system og hver utsteder står i `docs/` i pluginen, og skriptet sier hvilken fil og overskrift
som gjelder typene kunden bruker. Stien til fila gir
`node "${CLAUDE_PLUGIN_ROOT}/scripts/lib/plugin-sti.mjs" <plugin> docs/<fil>`; oppskriften leses som en fil derfra,
også for en plugin som nettopp er installert. Let ikke etter stien i mappene selv: en plugin ligger ofte i flere
versjoner. For hvert steg sier oppskriften hvem som gjør det, siden i test og
produksjon, hva som fylles ut og fra hvilken sti, hva som leses tilbake og til hvilken sti, «Ferdig når», og hvordan
det verifiseres.

1. **Skriv stegene inn i `integrasjoner/<system>/hos-kunden.md`** første gang, fra oppskriften, med tilgangen først og
   `etter` for rekkefølgen, også fra systemet til utstederen (`maskinporten/klient`). En utsteder har sin egen mappe,
   med navnet på pluginen. Et steg står én gang, med statusen og beviset per miljø under `miljo`. `hvem` er rollen hos
   kunden; `gjor: agent` eller `gjor: menneske` sier hvem som gjør steget. Et steg som ikke trengs i et miljø, får
   `status: gjelder-ikke` der, med `hvorfor`: en pilot med en testorganisasjon trenger for eksempel ikke kundens avtale
   i sandkassen. Lista kunden jobber fra (`sjekk.mjs hos-kunden`), viser menneskestegene per miljø. Formen står i
   `integrasjoner/README.md`.
2. **Sjekk tilgangen før noe bygges,** slik oppskriften sier under «Tilgangen». Sjekken er systemets eget svar: scopene
   i selvbetjeningen og «Hent status» i Neo, rollen som gir opplysningene, avtalen hos eieren av API-et. Et scope som står i en liste, er ikke
   gitt. Mangler tilgangen, stopp systemet: si hvem som gir den og hva som sendes, sett oppgaven til `i-gang`, og gå
   videre med et annet system.
3. **Finn identiteten** for innloggingen, slik «Innloggingen i et system» i `oppsettet.md` sier. Organisasjonen følger
   av klienten, og oversikten viser den med personaen som handler for den. Let i `test/personaer/` og i config-fila
   før du spør, og spør aldri personen om et fødselsnummer eller et organisasjonsnummer: mangler identiteten, spør om
   hvem hos kunden som har rettigheten, eller skaff en testidentitet slik oppskriften for systemet sier.
4. **Gjør steget.** Prøv kanalene i denne rekkefølgen: et API eller en kommando i pluginen, så nettleseren, og et
   menneske bare for det som krever en ekte identitet, en hemmelighet eller et ja. Med en testidentitet
   (`innlogging: testid`) klikker agenten seg fram til feltet, gir fødselsnummeret fra personaen alene i en kodeblokk
   i samtalen, og tar resten når personen har limt det inn, slik «En verdi personen limer inn» i `oppsettet.md` sier.
   Agenten skriver aldri et fødselsnummer inn i en innlogging selv.
5. **Verifiser steget rett etter,** slik «Løkka» og oppskriften sier. Les verdiene tilbake fra systemet selv, og skriv
   dem i config-fila. En verdi fra et notat, en tidligere økt eller et annet miljø brukes aldri.
6. **Før beviset** under miljøet på steget (under), og sett `status: ferdig` der. Kjør skriptet igjen, og ta neste
   steg.

## Hemmelighetene

Når et system viser en hemmelighet (et passord i Fiks forvaltning, en client secret i Entra, SCIM-tokenet i Neo),
følg regelen i `${CLAUDE_PLUGIN_ROOT}/docs/hvelvet.md`, under «Når et system viser en hemmelighet». Agenten
forbereder steget, personen gjør det, og agenten tar ingen skjermbilder og leser verken siden eller terminalen, slik
regelen sier.

## Til slutt i Neo

Integrasjonene og klientregistreringene i Neo godtar bare brukerens innlogging, ikke maskinklienten. Agenten gjør dem i
Neo-UI i sandkassen. En strøm lages i Neo-UI og tas inn som fil (`streams/`), eller skrives som fil fra starten:

1. Registrer hver klient fra Maskinporten så snart den finnes, og trykk «Hent status». Det er sjekken av tilgangen.
2. Lag integrasjonen med typen og navnet pekeren har, velg klienten, og fyll inn verdiene fra config-fila. Feltet for en hemmelighet
   fyller personen, se [Hemmelighetene](#hemmelighetene). Trykk «Verifiser», og les svaret.
3. Er svaret rødt, sammenlign med det systemet selv sier (`/<system>:api`). Svarer systemet riktig, er feilen i Neo:
   før den som et funn til forvalteren, og la steget stå med beviset fra systemet.
4. Kjør skriptet igjen. Integrasjonen skal stå som funnet i sandkassen.
5. **En integrasjon kan være klar for én bruk og ikke for en annen.** «Verifiser» kan vise «Klar til bruk» mens en evne
   flytene bruker, ikke er klar. Manifestet til systemet sier hvilke steg i en flyt som bruker en evne (`evner`), Neo
   lagrer utfallet av den siste målingen per evne, og `etablert.mjs` viser det for evnene flytene i `oppsett/` bruker,
   med det som mangler. Rett det slik oppskriften sier, og mål på nytt. Et bevis trengs ikke.

## Til integrasjonene er ferdige

Gå gjennom systemene uten å spørre om lov for hvert steg du kan gjøre selv. Stopp bare for det et menneske må gjøre:
en ekte identitet, en hemmelighet, eller et valg som er kundens. Gi det ferdig forberedt, og fortsett imens med et
annet system. Integrasjonene er ferdige når oversikten er grønn, og sandkassen er etablert («Etablert» i
`oppsettet.md`) når dette skriptet er det:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/etablert.mjs"
```

Det sier om alt repoet sier sandkassen skal ha, er på plass og virker teknisk, og lister det som mangler, med ett neste
steg. Det sier ikke at løsningen er riktig eller prøvd. Bare lesing.

## Beviset

Hver oppgave i `hos-kunden.md` får beviset når den er verifisert, under miljøet i Neo den er verifisert i:

```yaml
hvem: Den som administrerer Maskinporten for kunden
gjor: agent
miljo:
  sandkasse:
    status: ferdig
    bevis:
      dato: ÅÅÅÅ-MM-DD     # dagen steget ble verifisert
      hvordan: ui          # api: et kall eller en kommando · ui: agenten leste siden · bruker: brukeren så det og svarte · kan-ikke
      hva: "Klienten åpnet på nytt i selvbetjeningen: klient-ID-en og scopet ks:fiks"
      verdier: ["maskinporten.klienter.fiks.clientId@3f2a9c41d07b"]   # verdiene som ble lest tilbake, slik skriptet skriver dem ut
      org: <id>/<kloning>  # organisasjonen i Neo beviset ble ført i, slik skriptet skriver den ut
```

- **`verdier`** er stiene i config-fila som ble lest tilbake fra systemet i dette steget, uten `byEnv`, med
  fingeravtrykket av verdien. Skriptet skriver ut hver av dem. Endres verdien etterpå, gjelder beviset ikke. Uten den står
  verdien som ikke verifisert i miljøet.
- **`org`** er organisasjonen i Neo beviset ble ført i. Skriptet skriver ut verdien. Et bevis med en annen, eller uten,
  gjelder ikke: sandkassen kan være laget på nytt siden.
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
- **Verdiene leses fra systemet selv,** aldri fra et notat eller en tidligere økt. En verdi i config-fila uten bevis i
  sandkassen brukes ikke før den er lest tilbake.
- **Ett miljø om gangen.** Statusen, beviset og verdiene gjelder miljøet de står under.
- **Spør bare om det personen kan svare på,** slik [Slik svarer du](#slik-svarer-du) sier, og aldri om lov til et steg
  du kan gjøre selv.
- **Identiteten før steget.** Mangler identiteten for et system, er det kundens å oppgi, og det sies før steget
  starter.
- **Ingen hemmelighet i en fil eller i samtalen,** og ingen på skjermen mens agenten ser. Se
  [Hemmelighetene](#hemmelighetene).
- **Kundespesifikt er kundens:** klientene, kontoene, rollene og delegeringene lages i kundens navn.
- **Endre bare sandkassen fra repoet.** Produksjonen får sine egne integrasjoner, med de samme stegene, når kunden går i
  drift.
