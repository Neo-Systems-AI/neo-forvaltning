---
name: 08-prepare-test-run
description: Gjør klar en runde for en løsning i Neo - konfigversjonen som skal testes gjennomført i sandkassen (kundens testrigg), nullpunktet skrevet i endringens resultater med sha-en, kanalene Claude bruker (maskinklienten mot API-et, MCP-serveren og nettleseren med personens egen innlogging) prøvd, hvert signal koblet til eller sagt fra om, integrasjonene og menneskestegene sjekket, og sandkassen holdt stille. Bruk når testplanen er skrevet og en konfigversjon skal prøves, før hver runde i løkka.
---

# Gjør klar runden

En runde er bare verdt noe hvis den kan sammenlignes med neste, og hvis det som ikke ble sett, er sagt. Dette steget
gjør sandkassen klar og skriver nullpunktet, så runden starter likt og ingen tror noe var friskt fordi ingen så på det.

**Utgangspunktet er at kunden ikke klarer noe selv.** Agenten gjør alt den kan gjennom tre kanaler: maskinklienten mot
Neo sitt API, Neo sin MCP-server med personens egen innlogging, og personens egen innlogging i nettleseren. Den lager
ingen egne kontoer og ber aldri om et passord. Hva som står igjen for et menneske, står i README-en til `solution`,
under «Løkka», og det sies før runden.

**Inn:** testplanen, spesifikasjonen, endringens mappe (`losninger/<losning>/push/<endringen>/`) og forrige runde.
**Ut:** nullpunktet, øverst i en ny seksjon i `resultater.md` i endringens mappe.

## 1. Konfigversjonen

Det som testes, er en konfigversjon: commiten som er gjennomført i sandkassen. Sandkassen er kundens testrigg.

- **I løkka** gjennomfører agenten konfigen fra endringens gren til sandkassen, og merger først når en runde er ren.
  `main` er det som er godkjent, og bare kunden promoterer fra sandkassen til produksjonen.
- **Ta et snapshot før planen,** og ta det som er endret i Neo siden sist, inn i endringen. Planen sender alle filene og
  ville ellers satt det tilbake.
- **Ikke endre en flyt i Neo mellom planen og gjennomføringen.** Gjennomføringen stopper da fordi planen ikke er den som
  ble laget. Å åpne flyten og lese stegene endrer ikke planen.
- **En aktiv flyt som skriver i saker, kan ikke skrives med token.** Neo avviser fila i planen. Agenten slår flyten av i
  sandkassen før planen med maskinklienten, og på igjen etter gjennomføringen med brukerens innlogging
  (bryteren i lista over flyter).
- **Sha-en står øverst i nullpunktet,** så funnene kan knyttes til akkurat den konfigen. Sjekk etter gjennomføringen at
  snapshotet er likt repoet på den commiten for løsningens filer. Er det ikke likt, er det et funn før runden starter.

## 2. Nullpunktet

- **Konfigversjonen:** sha-en, og at snapshotet er likt.
- **Neo:** versjonen sandkassen viser, så runden kan sammenlignes med neste.
- **Appene i kanalene:** versjonen av hver app saken kommer inn gjennom (for eksempel Altinn-appen i testmiljøet).
- **Kjøringene:** den siste kjøringen av hver flyt runden går gjennom, så nye kjøringer kan skilles fra gamle.
- **Testcasene:** hvilke som sendes, og hvilke saker som finnes fra før og kan forvirre.

## 3. Signalene og kanalene

Hvert signal hentes gjennom en kanal, eller sies fra om før runden. Et signal som ikke kan hentes, er aldri grønt.

| Signalet | Kanalen | Det runden må vite |
|---|---|---|
| Konfigen, planen og avvisningene | Maskinklienten mot konfig-API-et (snapshot, plan, gjennomføring) | I bruk i hver endring |
| Kjøringene steg for steg, med inndataene, utdataene og feilen | Neo-MCP-en (`list_workflow_executions`, `get_workflow_execution`) eller API-et med maskinklienten | Rutene tar token med `workflow:read`. Om klienten har scopet, prøves her |
| Saken: feltene, saksdataene, partene og statushistorikken | Neo-MCP-en (`get_case`, `get_case_status_history`) eller brukerens innlogging | Rutene tar token med `case:read`, og maskinklienten har det ikke |
| Inngangen: det søkeren sendte, og svaret fra registrene | Kanalens eget API (instansen i Altinn) og systemenes egne API-er, bare lesing | Sammenlign med det kjøringen fikk |
| Skjermen og menneskelinsen | Brukerens innlogging i nettleseren, med rollen testplanen sier | Brukeren logger inn selv |
| Å kjøre en flyt på nytt eller prøve et utkast | Bare brukerens innlogging i Neo | Maskinklienten kan bare starte en aktiv flyt (`run_workflow`) |
| Det personen sier og gjør | Chatten | Føres ordrett |

**Det Neo ikke viser kunden,** sies i nullpunktet, så ingen leser stillhet som grønt:

- **Saken viser ikke kjøringen som laget den.** Saken kan stå med halve dataene uten spor av at inntaket stoppet.
  Kjøringen leses derfor i historikken etter hvert punkt som starter en. Kjøringene på saken, oppgavene, dokumentene og
  filene står under «Vis kjøringer» i saken, med årsaken når de feiler.
- **Feil i plattformen** (loggene og feilsporingen i Neo) ser bare Neo. Et funn som peker dit, går som et ønske til Neo
  med kjøringens id.
- **Neos egen validering** av en flyt står i planen, og som «… funn må rettes» i lista over flyter etter
  gjennomføringen.

## 4. Innloggingen

- **I kanalene inn sender agenten inn,** med de syntetiske identitetene i personaene, og bare i testmiljøene. I
  Altinn betyr det en syntetisk person fra Tenor med TestID i ID-porten sitt testmiljø. Agenten klikker seg fram til
  feltet for fødselsnummeret, og gir nummeret fra personaen alene i en kodeblokk i samtalen, med én linje om hvor det
  limes inn og hva som trykkes. Personen limer inn og sier fra, og agenten fyller ut og sender inn. Agenten skriver
  aldri et fødselsnummer inn i en innlogging selv.
- **I Neo bruker agenten brukerens innlogging.** Brukeren logger inn i nettleseren til Claude med rollen testplanen
  sier. Har brukeren en annen rolle enn personaen (for eksempel administrator i stedet for saksbehandler), står det i
  nullpunktet, og punktene som prøver tilgangen, er ikke prøvd.
- **Testbrukerne er et menneskesteg.** En sandkasse som er koblet til organisasjonen, har ingen egne medlemmer: de
  speiles fra organisasjonen, med de samme rollene. Hver persona runden bruker i Neo, må derfor finnes som medlem i
  organisasjonen med rollen personaen har, og være valgt inn i sandkassen. Det gjør en administrator i organisasjonen,
  innlogget i Neo, i utvalget organisasjonen har for sandkassen, eller gjennom gruppa organisasjonen har valgt i Entra.
  Agenten gjør det ikke med maskinklienten. Før runden ser agenten i medlemslista i sandkassen, med brukerens
  innlogging, at hver persona står der med rollen. Mangler en, gir agenten administratoren navnet, e-posten og rollen
  fra personaen, og punktene som bruker personaen, står i nullpunktet som ikke prøvd til det er gjort.
- **Feltene som fylles ut på forhånd** (mobil og e-post fra kontaktregisteret) tømmes før agenten skriver.

## 5. Integrasjonene, stegene utenfor filene og menneskestegene

- **Hver integrasjon runden går gjennom, svarer:** «Verifiser» eller «Hent status» i Neo, og et lesekall mot systemet.
  En rød melding som ikke stemmer med det systemet selv sier, er et funn, ikke en stopp.
- **Et system som ikke svarer, eller en utsending som er sperret i sandkassen, kan få et prøvesvar** på steget i flyten
  (fanen «Prøvesvar»), så resten av flyten kan prøves. Et steg som slår opp noe, bruker alltid prøvesvaret når det har
  ett, også når systemet svarer. Et steg som sender, bruker det bare når utsendingen er sperret. Prøvesvaret har
  oppdiktede opplysninger, ligger bare i sandkassen og er ikke med i filene. Nullpunktet sier hvilke steg som har ett.
  Kjøringen står som «Fullført med prøvesvar», og beviser ikke integrasjonen: punktet som prøver den, kjøres uten.
- **Stegene i Neo utenfor filene** (en veiviser som skal publiseres, en strøm, en innstilling) gjør agenten i sandkassen
  med brukerens innlogging, og tar snapshot etterpå.
- **Sandkassen er etablert** før runden: `etablert.mjs` i pluginen `forvaltning` er grønn. Den måler alt repoet sier
  sandkassen skal ha: integrasjonene, strømmene, kartkildene, flytene, veiviserne og stegene på kravene. Definisjonen
  står i «Etablert» i `docs/oppsettet.md` der. Stien til skriptet gir
  `node "${CLAUDE_PLUGIN_ROOT}/scripts/lib/plugin-sti.mjs" forvaltning scripts/etablert.mjs`; let ikke etter den i
  mappene selv. Etablert sier ikke at løsningen er riktig: det viser runden. Det
  skriptet lister, gjøres før runden starter, eller står i nullpunktet som ikke prøvd.
- **Menneskestegene fra spesifikasjonen er gjort,** hvert med beviset spesifikasjonen sier. Hva et menneske gjør, står
  i README-en til `solution`, under «Løkka».

## 6. Sandkassen holdes stille

Ingen endring i konfigen under runden, og ingen andre gjennomføringer. En retting venter til runden er ferdig.

## Start

Si hva som er klart, hvilke signaler som ikke kan hentes, hvilke punkter som krever et menneske, og hvilke som står på
lista over det som ikke kan prøves i sandkassen. I løkka starter agenten runden selv. En runde der personen ser på,
venter på «start test».

## Ferdig når

Nullpunktet står med sha-en, hvert signal er koblet til eller sagt fra om, integrasjonene svarer, og menneskestegene er
gjort eller står som grunnen til at et punkt ikke kan prøves.
