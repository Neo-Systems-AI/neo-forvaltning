---
name: 09-run-ui-test
description: Kjører en runde for en løsning i Neo fra nullpunktet - agenten sender inn testcasene gjennom kanalen og går reisene i UI med brukerens innlogging, punkt for punkt med bevis i hver linse (inngangen, kjøringen, saken, skjermen), sin egen menneskelinse med et skjermbilde og en vurdering per steg, innsatsen per steg, hypotesene, og personens observasjoner ført ordrett som signaler på linje med det skjermen og Neo viser. Resultatet føres i endringens resultater og funnene i funnlista. Når runden er ren, tas et opptak per reise. Bruk når nullpunktet er skrevet.
---

# Runden

Runden prøver én konfigversjon i sandkassen. Signalene er like mye verdt: det personen sier og gjør, det skjermen viser,
og det Neo gjør i bakgrunnen. De fleste rundene kjøres av agenten alene i løkka; da gjør den også menneskelinsen, og
personen ser opptaket etterpå. En runde der personen ser på, går likt, med observasjonene hen gir.

**Inn:** testplanen, nullpunktet og funnlista i endringens mappe (`losninger/<losning>/push/<endringen>/`). **Ut:** en
ny seksjon i `resultater.md`, funnene som rader i `funnliste.md`, og bevisene i `bevis/`, navngitt med runden og
punktet. Resultatene er en logg: en seksjon som er skrevet, endres ikke.

## Det som observeres

- **Inngangen:** det agenten sendte inn, og kanalens eget svar (kvitteringen, instansen).
- **Kjøringen:** hver kjøring punktet starter, lest steg for steg i historikken: tiden, inndataene og utdataene der et
  steg avgjør punktet, og feilen. Saken viser ikke at en kjøring har feilet, så kjøringen leses alltid.
- **Saken:** feltene, saksdataene, partene, oppgavene og statushistorikken, holdt mot fasiten i datacasen.
- **Skjermen:** et skjermbilde ved hvert bevis, det saksbehandleren må lese før første handling, om noe må rulles eller
  letes etter, og tilbakemeldingene mens de vises. En påstand om at noe mangler, sjekkes mot skjermen før den føres.
- **Nettleseren:** konsollen og nettverket ved hver handling som skriver.
- **Innsatsen per steg:** handlinger, bytter av sted, venting og leting. Agentens tid er ikke et menneskes.
- **Hypotesene:** truffet, bommet eller ikke avgjort.

## Menneskelinsen

Agenten har sin egen menneskelinse: et skjermbilde per steg i reisen, med en vurdering skrevet ved bildet. Hvor går
øyet, hva må leses, huskes eller letes etter, og skjønner saksbehandleren hva som skjedde, og om noe er lagret, venter
eller feilet? Personen skal kunne kontrollere linsen uten å være en flaskehals:

- **Når runden er ren,** tas et opptak av hver persona-reise fra start til mål, med stegene merket, og bildene med
  vurderingene samles med det. Opptaket ligger i `bevis/`, og resultatene sier hva hver reise skal vise.
- **Personen ser opptaket når det passer.** Det stopper ikke løkka. Det hen ser, føres ordrett som funn med personen
  som kilde. Ser hen noe annet enn agentens vurdering sa, er det også et metodefunn: linsen skal lære av det.

## Personens observasjoner

Det personen skriver eller sier under runden, er en observasjon, med mindre hen sier noe annet. Den føres ordrett som et
funn med personen som kilde, steget og tiden, og beviset tas i samme øyeblikk: det skjermen viser og det Neo gjør akkurat
da. Den tolkes og diskuteres ikke under runden. Kommer hen tilbake til det samme, kobles signalene i ett funn.

## Resultatene

- **Øverst i seksjonen:** hvem, sandkassen, tidsvinduet, sha-en og versjonene fra nullpunktet, og dommen over
  akseptkriteriet.
- **En rad for hvert punkt i testplanen,** også de som ikke ble kjørt: id, resultatet (bestått, bestått med avvik og
  funn-id-en, ikke bestått, ikke prøvd med grunnen), beviset og tiden. Ble punktet gjort på en annen måte enn testplanen
  sier, står framgangsmåten i raden.
- **Innsatsen** per steg, og summen mot forrige runde.

## Funnene

Hvert avvik er en rad i funnlista med kilden (personen, agenten eller Neo), steget, beviset, alvorligheten og
statusen. Agentens egen forklaring merkes som tolkning til den er sjekket mot kjøringen og skjermen. Et funn som står
fra før, får det nye beviset i raden sin. Et funn som ble rettet til denne runden, sjekkes nå, og står «til bekreftelse»
til runden har sett det.

## Under runden

- **Agenten klikker og skriver som en bruker,** med ekte mus- og tastaturhendelser i nettleseren, ikke med skript. Må
  et punkt likevel gjøres med skript, står det i raden.
- **Konfigen endres ikke under runden.** En åpenbar retting skrives i funnet.
- **Det som ble satt opp, ryddes ikke underveis;** det kan være forutsetningen for neste punkt.
- **Mister runden nullpunktet** (konfigen endres, en annen gjennomføring kommer), er den avbrutt fra det tidspunktet.
  Det som kom etter, kjøres igjen.
- **Testdata er syntetiske.** Kommer ekte personopplysninger inn i sandkassen, stopp og si det.
- **Nettleservinduene lukkes** når de er brukt, og opptaket stoppes når reisen er tatt.

## Ferdig når

Hvert punkt i testplanen har et resultat eller en grunn til at det ikke er prøvd, hvert avvik er en rad i funnlista med
bevis, og en ren runde har et opptak per reise.
