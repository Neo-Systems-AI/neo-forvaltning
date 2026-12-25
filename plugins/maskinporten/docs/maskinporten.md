# Maskinporten

Maskinporten gir Neo tilgang til de offentlige API-ene på vegne av kunden. Hver integrasjon har sin egen klient hos
kunden, i test og i produksjon:

- én for [Altinn](../../altinn/docs/altinn.md);
- én for [KS Fiks](../../fiks/docs/fiks.md);
- én for [Kontakt- og reservasjonsregisteret](../../krr/docs/krr.md).

Da får hver klient bare de scopene integrasjonen trenger, og et scope som mangler, stopper ikke de andre
integrasjonene.

Neo lager nøkkelparet for hver klient, og den private nøkkelen forlater aldri Neo. Ingen Maskinporten-tilgang
delegeres til forvalteren. Kunden eier klientene.

Klientene beskrives ett sted i kunderepoet, i `maskinporten.klienter` i `.claude/neo.config.json`, med et navn per
klient (`altinn`, `fiks`, `krr`). Pluginene for Altinn, KS Fiks og KRR viser til klienten med navnet.

## Hvem gjør hva

Agenten gjør stegene i Samarbeidsportalen i nettleseren, med innloggingen til den som har rettigheten. Et menneske gjør
det som krever en ekte identitet eller en hemmelighet: innloggingen, og nøkkelen for verifiseringen. Identiteten for
innloggingen, og organisasjonen den handler for, står i personaene i `test/personaer/` (`samarbeidsportalen`).

| Siden | Test | Produksjon |
|---|---|---|
| Samarbeidsportalen, selvbetjeningen | <https://sjolvbetjening.test.samarbeid.digdir.no> | <https://sjolvbetjening.samarbeid.digdir.no> |
| Tilgangsstyringen i Altinn | <https://tt02.altinn.no> | <https://www.altinn.no> |

## Tilgangen

Sjekkes før en klient lages, med svaret fra Samarbeidsportalen og Maskinporten selv. Et scope som står i en liste, er
ikke gitt.

| Tilgangen | Sjekken | Mangler den |
|---|---|---|
| Kunden er med i Samarbeidsportalen | Agenten logger inn med identiteten i personaen, og ser organisasjonen i selvbetjeningen | [Bli med i Samarbeidsportalen](#bli-med-i-samarbeidsportalen) |
| Personen kan lage klienter | Selvbetjeningen gir valget for å lage en ny integrasjon for organisasjonen | [Gi rettigheten](#gi-rettigheten-til-å-lage-klienter) |
| Eieren av API-et har gitt kunden scopet | Agenten leser scopene organisasjonen har tilgang til, i selvbetjeningen. Når klienten finnes, et token med scopet: `/maskinporten:api token <klient> --scope "<scope>"`. `invalid_scope` betyr at tilgangen ikke er gitt | Be eieren om tilgang, se oppskriften for integrasjonen |

## Oppgavene

### Bli med i Samarbeidsportalen

Er kunden ikke i Digdirs samarbeidsportal: send informasjonsskjemaet, og signer bruksvilkårene for offentlige kunder.
Dette har egen behandlingstid hos Digdir. Start med en gang.

- **Hvem:** et menneske hos kunden. Bruksvilkårene signeres av en som kan forplikte kunden.
- **Ferdig når** kunden har tilgang til Samarbeidsportalen, og bruksvilkårene er signert.
- **Verifiseres:** agenten logger inn i selvbetjeningen med identiteten i personaen, og ser organisasjonen (`ui`).

### Gi rettigheten til å lage klienter

Hovedadministratoren i Altinn gir den som skal lage klientene, rettigheten «Selvbetjening av klienter i
ID-porten/Maskinporten». I produksjon logger den personen inn med Ansattporten.

- **Hvem:** hovedadministratoren i Altinn, i tilgangsstyringen. Agenten fører personen dit og sier hvilken rettighet og
  hvem som skal ha den.
- **Ferdig når** personen kan lage klienter på kundens organisasjonsnummer.
- **Verifiseres:** agenten logger inn i selvbetjeningen som den personen, og ser valget for å lage en ny integrasjon
  (`ui`).

### Lag klientene

Lag én klient per integrasjon og per miljø, på kundens organisasjonsnummer.

- **Hvem:** agenten i nettleseren, med innloggingen til den som har rettigheten.
- **Siden:** selvbetjeningen, ny integrasjon av typen Maskinporten.
- **Fyller ut:** navnet og beskrivelsen (Neo, og integrasjonen), og scopene fra `maskinporten.klienter.<klient>.scopes`.
- **Leser tilbake:** klient-ID-en til `maskinporten.klienter.<klient>.clientId`, og miljøet til `maskinporten.miljo`.
- **Ferdig når** hver klient finnes, og klient-ID-en står i config-fila.
- **Verifiseres:** agenten åpner klienten på nytt i selvbetjeningen og leser klient-ID-en og scopene (`ui`).

### Legg nøkkelen for verifiseringen på klienten

Agenten prøver klienten med `/maskinporten:api`, og trenger en egen nøkkel på klienten til det. Nøkkelen er kundens,
ved siden av nøkkelen Neo lager, og kan tas av klienten når kunden vil.

- **Hvem:** et menneske lager nøkkelparet og legger den private nøkkelen i hvelvet, i en egen terminal. Agenten legger
  den offentlige nøkkelen på klienten.
- **Kommandoen** personen kjører, med navnet på klienten fylt ut:

  ```bash
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out <klient>.pem
  openssl pkey -in <klient>.pem -pubout -out <klient>.pub.pem
  node "<stien til pluginen forvaltning>/scripts/nokler.mjs" sett maskinporten--<klient>-nokkel   # stien til <klient>.pem
  rm <klient>.pem
  ```

- **Leser tilbake:** `kid` for nøkkelen til `maskinporten.klienter.<klient>.kid`, når selvbetjeningen gir en.
- **Ferdig når** nøkkelen står i hvelvet, og den offentlige nøkkelen er på klienten.
- **Verifiseres:** `/maskinporten:api token <klient>` gir et token (`api`).

### Legg den offentlige nøkkelen fra Neo på klienten

Når klienten er registrert i Neo, viser Neo den offentlige nøkkelen. Legg den til på klienten.

- **Hvem:** agenten, med brukerens innlogging i Neo og i selvbetjeningen.
- **Ferdig når** hver klient har nøkkelen fra Neo.
- **Verifiseres:** «Hent status» på klienten i Neo får et token (`ui`).

### Legg scopene på klienten

Legg scopene for integrasjonen på klienten når eierne av API-ene har gitt kunden tilgang. Scopene står i oppskriften
for hver integrasjon.

- **Hvem:** agenten i nettleseren, med innloggingen til den som har rettigheten.
- **Fyller ut:** scopene fra `maskinporten.klienter.<klient>.scopes`.
- **Ferdig når** «Hent status» i Neo ikke viser noen av de to feilene under [Slik prøves det](#slik-prøves-det).
- **Verifiseres:** `/maskinporten:api token <klient>` innvilger hvert scope (`api`), og «Hent status» i Neo (`ui`).

## Verdiene

| Verdien | Hvor | Hemmelig |
|---|---|---|
| Miljøet klientene er registrert i (`test` eller `produksjon`) | `maskinporten.miljo` | Nei |
| Klient-ID-en | `maskinporten.klienter.<klient>.clientId` | Nei |
| Scopene | `maskinporten.klienter.<klient>.scopes` | Nei |
| Nøkkel-ID-en for verifiseringen | `maskinporten.klienter.<klient>.kid` | Nei |
| Den private nøkkelen for verifiseringen (PEM) | `maskinporten--<klient>-nokkel` i hvelvet | Ja |

`<klient>` er `altinn`, `fiks` eller `krr`. Den private nøkkelen Neo bruker, blir i Neo og står ikke i hvelvet.

## I Neo

Agenten gjør det i sandkassen i Neo-UI, med brukerens innlogging. Klientregistreringene godtar ikke maskinklienten.

1. Registrerer hver klient i Neo med klient-ID og miljø, fra config-fila.
2. Legger den offentlige nøkkelen Neo viser, på klienten i selvbetjeningen.
3. Trykker «Hent status» når scopene er lagt på, og fører svaret som bevis.

## Slik prøves det

«Hent status» i Neo viser status for hvert scope på klienten. To av dem betyr at noe mangler:

| Status | Betyr | Rettes med |
|---|---|---|
| «Ikke lagt på klienten» | Scopet mangler på klienten | [Legg scopet på klienten](#legg-scopene-på-klienten) |
| «Virksomheten har ikke tilgang» | Eieren av API-et har ikke gitt kunden tilgang | Be eieren om tilgang, se oppskriften for integrasjonen |

Sier Neo noe annet enn `/maskinporten:api token <klient>`, er det svaret fra Maskinporten som gjelder. Før forskjellen
som et funn til forvalteren.
