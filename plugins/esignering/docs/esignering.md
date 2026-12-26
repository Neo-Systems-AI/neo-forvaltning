# eSignering

Neo sender dokumenter til signering gjennom Digdirs eSignering, som Posten leverer. Kunden er avsender, med sitt eget
virksomhetssertifikat, i test og i produksjon.

Integrasjonen har typen `ESIGNERING` i Neo. Tjenesteklienten er kundens virksomhetssertifikat: Neo logger inn hos
Posten med det. Kunden har sertifikatet med seg, fra en utsteder av virksomhetssertifikater (Buypass eller Commfides).
Den utstederen er utenfor Neo og pluginene, så ingen klient lages hos Maskinporten eller i kundens Entra ID.

Tilgangen har egen behandlingstid hos Digdir. Start med en gang.

## Hvem gjør hva

Et menneske hos kunden søker om tilgangen, skaffer virksomhetssertifikatet og laster det opp i Neo. Agenten gjør
delegeringen i Altinn i nettleseren, og stegene i Neo med brukerens innlogging. Hvem som logger inn i Altinn, følger
identiteten i personaen (`altinn` i `test/personaer/`), slik
[Innloggingen i et system](../../forvaltning/docs/oppsettet.md#innloggingen-i-et-system) sier.

| Siden | Test | Produksjon |
|---|---|---|
| Tilgangsstyringen i Altinn, for delegeringen | <https://tt02.altinn.no> | <https://www.altinn.no> |
| Neo, organisasjonens integrasjoner | Sandkassen i Neo | Produksjonen i Neo |

## Tilgangen

Sjekkes med svaret fra Posten selv, så snart integrasjonen finnes i Neo. Til da er det svaret fra Digdir som viser
tilgangen.

| Tilgangen | Sjekken | Mangler den |
|---|---|---|
| Digdir har gitt kunden tilgang til eSignering som avsender | «Verifiser» på integrasjonen i Neo. Svaret sier om avsenderen har tilgang | [Søk om tilgang](#søk-om-tilgang-til-esignering) |
| Virksomhetssertifikatet er kundens, og gyldig i miljøet | Neo viser avsenderen (organisasjonsnummeret) og utløpsdatoen den leser av sertifikatet | [Skaff virksomhetssertifikatet](#skaff-virksomhetssertifikatet) |

## Oppgavene

### Søk om tilgang til eSignering

Send informasjonsskjemaet for eSignering til Digdir, og signer bruksvilkårene.

- **Hvem:** et menneske hos kunden, overfor Digdir. Bruksvilkårene signeres av en som kan forplikte kunden.
- **Ferdig når** Digdir har gitt tilgangen.
- **Verifiseres:** «Verifiser» på integrasjonen i Neo svarer at avsenderen har tilgang (`ui`). Før integrasjonen
  finnes, bekrefter brukeren svaret fra Digdir, med datoen (`bruker`).

### Deleger til Posten Bring

Deleger i Altinn til Posten Bring AS (984 661 185): API-et «Delegere rettighet til å sende DPI-meldinger på vegne av
virksomheten». Det må være på plass før eSignering kan brukes.

- **Hvem:** agenten i tilgangsstyringen i Altinn, med innloggingen til den som kan delegere for kunden.
- **Ferdig når** delegeringen står i Altinn.
- **Verifiseres:** agenten leser delegeringen til Posten Bring i tilgangsstyringen (`ui`).

### Registrer varslingspunkt og fakturainformasjon

Registrer varslingspunkt og fakturainformasjon hos Digdir.

- **Hvem:** et menneske hos kunden, overfor Digdir.
- **Ferdig når** begge er registrert.
- **Verifiseres:** brukeren bekrefter registreringen fra Digdir, med datoen (`bruker`). Ingen API viser den.

### Skaff virksomhetssertifikatet

Kunden skaffer et virksomhetssertifikat på sitt eget organisasjonsnummer, som en .p12-fil med passord: et
testsertifikat for test, og et eget for produksjon.

- **Hvem:** et menneske hos kunden, overfor sertifikatutstederen. Fila og passordet er hemmelige, og blir hos kunden.
- **Leser tilbake:** miljøet sertifikatet gjelder (`test` eller `produksjon`) til `esignering.miljo`.
- **Ferdig når** kunden har fila og passordet for miljøet, og miljøet står i config-fila.
- **Verifiseres:** Neo viser avsenderen og utløpsdatoen fra sertifikatet når det er lastet opp (`ui`).

### Lag integrasjonen i Neo

Lag integrasjonen i sandkassen, med miljøet og et navn på statuskøen. Neo henter statusen på oppdragene fra køen.

- **Hvem:** agenten i Neo-UI, med brukerens innlogging. Sertifikatet laster personen opp, og skriver passordet, slik
  [Når et system viser en hemmelighet](../../forvaltning/docs/hvelvet.md#når-et-system-viser-en-hemmelighet) sier.
  Neo leser nøkkelen og sertifikatkjeden ut, og lagrer verken fila eller passordet.
- **Fyller ut:** typen og navnet pekeren i `oppsett/` har, og miljøet fra `esignering.miljo`.
- **Ferdig når** integrasjonen finnes i sandkassen, med avsenderen og utløpsdatoen fra sertifikatet.
- **Verifiseres:** «Verifiser» på integrasjonen leser køen hos Posten med sertifikatet, og svarer at avsenderen har
  tilgang (`ui`).

## Verdiene

| Verdien | Hvor | Hemmelig |
|---|---|---|
| Miljøet hos Posten (`test` eller `produksjon`) | `esignering.miljo` | Nei |
| Virksomhetssertifikatet (.p12) og passordet | Hos kunden. Personen laster det opp i Neo | Ja |

Den private nøkkelen ligger kryptert i Neo etter opplastingen. Sertifikatet står ikke i hvelvet.

## I Neo

Agenten gjør det i sandkassen i Neo-UI, med brukerens innlogging. Integrasjonene godtar ikke maskinklienten.

1. Lager integrasjonen med typen og navnet pekeren i `oppsett/` har, slik [Lag integrasjonen i
   Neo](#lag-integrasjonen-i-neo) sier.
2. Trykker «Verifiser», og fører svaret som bevis.

Byttes sertifikatet, lastes det nye opp på integrasjonen. Et sertifikat for et annet miljø krever en ny opplasting.

## Slik prøves det

«Verifiser» i Neo viser svaret fra Posten, og hva kunden gjør med det:

| Svaret | Betyr | Rettes med |
|---|---|---|
| Sertifikatet er avvist | Sertifikatet er ikke gyldig i miljøet | [Et sertifikat for miljøet](#skaff-virksomhetssertifikatet) |
| Avsenderen har ikke tilgang ennå | Digdir har ikke gitt tilgangen | [Søk om tilgang](#søk-om-tilgang-til-esignering) |
| Sertifikatet er for en annen avsender | Organisasjonsnummeret i sertifikatet er ikke kundens | [Kundens eget sertifikat](#skaff-virksomhetssertifikatet) |

Når «Verifiser» er grønn, sender en flyt i sandkassen et dokument til signering hos en testperson. Ferdig når
statusen på oppdraget kommer inn i Neo. eSignering har ikke et lese-skript: svaret fra Posten står i «Verifiser» og
i kjøringen i Neo (`/monitoring:troubleshoot-run`).
