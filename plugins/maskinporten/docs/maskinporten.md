# Maskinporten

Maskinporten er en utsteder: den utsteder klientene Neo logger inn med mot de offentlige API-ene, på vegne av kunden.
Hver integrasjon som har Maskinporten som utsteder, har sin egen klient hos kunden, i test og i produksjon:

- én for [Altinn](../../altinn/docs/altinn.md) som tjenesteeier;
- én for [KS Fiks](../../fiks/docs/fiks.md);
- én for [Kontakt- og reservasjonsregisteret](../../krr/docs/krr.md).

Klienten lages før integrasjonen, fordi integrasjonen trenger den.

Da får hver klient bare de scopene integrasjonen trenger, og et scope som mangler, stopper ikke de andre
integrasjonene.

Neo lager nøkkelparet for hver klient, og den private nøkkelen forlater aldri Neo. En nøkkel til feilsøking på
klienten er valgfri og kundens egen, ved siden av nøkkelen Neo lager. Ingen Maskinporten-tilgang delegeres til
forvalteren. Kunden eier klientene.

Klient-ID-en og scopene står i `maskinporten.klienter` i `.claude/neo.config.json`, med et navn per klient (`altinn`,
`fiks`, `krr`). Systemet viser til klienten med navnet (`<system>.klient`), og scopene klienten skal ha, står i
oppskriften for systemet. Tilgangen sjekkes med «Hent status»
på klientregistreringen i Neo, som agenten lager så snart klienten finnes.

## Hvem gjør hva

Agenten gjør stegene i Samarbeidsportalen og i Neo i nettleseren. Et menneske gjør signeringen, gir rettigheten i
Altinn, og lager den private nøkkelen til feilsøking. Hvem som logger inn i Samarbeidsportalen, følger identiteten i
personaen (`samarbeidsportalen` i `test/personaer/`), slik
[Innloggingen i et system](../../forvaltning/docs/oppsettet.md#innloggingen-i-et-system) sier.

**En klient hører til en organisasjon.** Den står på klienten, i `maskinporten.klienter.<klient>.organisasjon`, og er
kundens egen når den ikke står der. To klienter kan ha hver sin: eieren av et API gir scopet til én organisasjon, så
en pilot kan ha klientene i hver sin organisasjon. Agenten logger inn som
personaen som handler for klientens organisasjon, og velger den virksomheten etter innloggingen.

| Siden | Test | Produksjon |
|---|---|---|
| Samarbeidsportalen, selvbetjeningen | <https://sjolvbetjening.test.samarbeid.digdir.no> | <https://sjolvbetjening.samarbeid.digdir.no> |
| Tilgangsstyringen i Altinn | <https://tt02.altinn.no> | <https://www.altinn.no> |

## Innloggingen i selvbetjeningen

Selvbetjeningen er sikret med Ansattporten, i test og i produksjon, og tilgangen delegeres i Altinn av en som er
bemyndiget i virksomheten.

Agenten velger innloggingen personaen sier, blant valgene siden viser når den står der:

- **`innlogging: testid`,** en syntetisk person i test: agenten velger TestID og stopper ved feltet for
  fødselsnummeret. Den gir fødselsnummeret fra personaen alene i en kodeblokk i samtalen, personen limer det inn, og
  agenten velger virksomheten i `handler-for`. Agenten skriver aldri fødselsnummeret selv, slik
  [En verdi personen limer inn](../../forvaltning/docs/oppsettet.md#en-verdi-personen-limer-inn) sier.
- **`innlogging: egen`,** i test og i produksjon: personen logger inn selv, og agenten velger virksomheten etterpå.

Etter innloggingen leser agenten organisasjonsnummeret selvbetjeningen viser, og holder det mot klientens
organisasjon.

**Mangler testidentiteten.** Agenten spør ikke forvalteren om et fødselsnummer.

- **Finnes virksomheten fra før,** spør agenten hvem hos kunden som har rettigheten i den, og hvor identiteten står.
- **En syntetisk person finnes i Tenor testdata-søk** hos Skatteetaten, som Digdir anbefaler for testbrukere. Tenor
  har testvirksomheter med syntetiske organisasjonsnumre, der rollene er dekket av syntetiske personer. Tenor krever
  innlogging med ID-porten, så et menneske gjør søket: agenten åpner <https://www.skatteetaten.no/testdata/> og sier
  hva som skal finnes, en person med rolle i virksomheten i `handler-for`.

Personen skriver identiteten i personaen, eller gir den til agenten, som skriver den. En syntetisk identitet er ikke en
hemmelighet, og står i `test/personaer/`.

## Tilgangen

Sjekkes før en klient lages, med svaret fra Samarbeidsportalen, og når klienten finnes, med svaret Neo får fra
Maskinporten. Et scope som står i en liste, er ikke gitt.

| Tilgangen | Sjekken | Mangler den |
|---|---|---|
| Organisasjonen er med i Samarbeidsportalen | Etter innloggingen viser selvbetjeningen organisasjonsnummeret til klientens organisasjon | [Bli med i Samarbeidsportalen](#bli-med-i-samarbeidsportalen) |
| Personen kan lage klienter | Selvbetjeningen gir valget for å lage en ny integrasjon for organisasjonen | [Gi rettigheten](#gi-rettigheten-til-å-lage-klienter) |
| Eieren av API-et har gitt kunden scopet | Agenten leser scopene organisasjonen har tilgang til, i selvbetjeningen. Når klienten finnes, «Hent status» på klientregistreringen i Neo: «Virksomheten har ikke tilgang» betyr at tilgangen ikke er gitt | Be eieren om tilgang, se oppskriften for integrasjonen |

## Oppgavene

### Bli med i Samarbeidsportalen

Er kunden ikke i Digdirs samarbeidsportal: send informasjonsskjemaet, og signer bruksvilkårene for offentlige kunder.
Dette har egen behandlingstid hos Digdir. Start med en gang.

- **Hvem:** et menneske hos kunden. Bruksvilkårene signeres av en som kan forplikte kunden.
- **Ferdig når** kunden har tilgang til Samarbeidsportalen, og bruksvilkårene er signert.
- **Verifiseres:** agenten leser organisasjonsnummeret selvbetjeningen viser etter innloggingen (`ui`).

### Gi rettigheten til å lage klienter

Hovedadministratoren i Altinn gir den som skal lage klientene, rettigheten «Selvbetjening av klienter i
ID-porten/Maskinporten», som gjelder test og produksjon. «Selvbetjening for testing i ID-porten/Maskinporten» gjelder
bare testmiljøet.

- **Hvem:** hovedadministratoren i Altinn, i tilgangsstyringen. Agenten fører personen dit og sier hvilken rettighet og
  hvem som skal ha den.
- **Ferdig når** personen kan lage klienter på kundens organisasjonsnummer.
- **Verifiseres:** agenten ser valget for å lage en ny integrasjon i selvbetjeningen, etter innloggingen med
  identiteten til den personen (`ui`).

### Lag klientene

Lag én klient per integrasjon og per miljø, i organisasjonen klienten hører til.

- **Hvem:** agenten i nettleseren, innlogget for klientens organisasjon.
- **Siden:** selvbetjeningen, ny integrasjon av typen Maskinporten.
- **Fyller ut:** navnet og beskrivelsen (Neo, og integrasjonen), og scopene fra `maskinporten.klienter.<klient>.scopes`.
  Scopene står i oppskriften for hver integrasjon. Et scope eieren av API-et gir kunden senere, legges på klienten
  her, på samme måte.
- **Leser tilbake:** klient-ID-en til `maskinporten.klienter.<klient>.clientId`, organisasjonsnummeret selvbetjeningen
  viser til `maskinporten.klienter.<klient>.organisasjon` når det ikke er kundens eget, og miljøet til
  `maskinporten.miljo`.
- **Ferdig når** hver klient finnes, og klient-ID-en står i config-fila.
- **Verifiseres:** agenten åpner klienten på nytt i selvbetjeningen og leser klient-ID-en og scopene (`ui`).

### Registrer klienten i Neo, og legg nøkkelen fra Neo på klienten

Gjøres så snart klienten finnes. Neo lager nøkkelparet og viser den offentlige nøkkelen.

- **Hvem:** agenten, i sandkassen i Neo-UI med brukerens innlogging, og i selvbetjeningen innlogget for klientens
  organisasjon.
- **Fyller ut:** klient-ID-en og miljøet fra config-fila, i Neo. Den offentlige nøkkelen fra Neo, på klienten i
  selvbetjeningen.
- **Ferdig når** «Hent status» i Neo ikke viser noen av de to feilene under [Slik prøves det](#slik-prøves-det).
- **Verifiseres:** «Hent status» på klientregistreringen i Neo, med status for hvert scope (`ui`).

### Valgfritt: legg en nøkkel til feilsøking på klienten

Med en egen nøkkel på klienten kan agenten spørre Maskinporten og systemene selv (`/maskinporten:api`, `/altinn:api`,
`/fiks:api`, `/krr:api`) når noe stopper mellom Neo og systemet. Nøkkelen er kundens, og kan tas av klienten når kunden
vil. Den trengs ikke for oppsettet: tilgangen før noe bygges sjekkes med «Hent status» i Neo.

- **Hvem:** personen lager nøkkelparet og legger den private nøkkelen i hvelvet, slik et menneskesteg gis («Løkka» i README-en til `solution`). Agenten legger
  den offentlige nøkkelen på klienten i Samarbeidsportalen.
- **Kommandoene** personen kjører, i en mappe fra `mktemp -d`, aldri i repoet, med navnet på klienten fylt ut:

  ```bash
  cd "$(mktemp -d)"
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out <klient>.pem
  openssl pkey -in <klient>.pem -pubout -out <klient>.pub.pem
  node "<stien til pluginen forvaltning>/scripts/nokler.mjs sett" maskinporten--<klient>-nokkel   # stien til <klient>.pem
  rm <klient>.pem
  ```

- **Fyller ut:** den offentlige nøkkelen (`<klient>.pub.pem`) på klienten i selvbetjeningen.
- **Ferdig når** den private nøkkelen står i hvelvet, og den offentlige nøkkelen er på klienten.
- **Verifiseres:** `/maskinporten:api token <klient>` gir et token med scopene klienten har (`api`).

## Verdiene

| Verdien | Hvor | Hemmelig |
|---|---|---|
| Miljøet klientene er registrert i (`test` eller `produksjon`) | `maskinporten.miljo` | Nei |
| Klient-ID-en | `maskinporten.klienter.<klient>.clientId` | Nei |
| Organisasjonen klienten hører til, når den ikke er kundens egen | `maskinporten.klienter.<klient>.organisasjon` | Nei |
| Scopene | `maskinporten.klienter.<klient>.scopes` | Nei |
| Kundens private nøkkel til feilsøking (PEM), valgfri | `maskinporten--<klient>-nokkel` i hvelvet | Ja |

`<klient>` er `altinn`, `fiks` eller `krr`. Den private nøkkelen Neo bruker, blir i Neo og står ikke i hvelvet.

Klientene er per miljø i Neo. Det som er ulikt i sandkassen og produksjonen (klient-ID-en, organisasjonen, miljøet),
står under `maskinporten.byEnv.<miljø>`, på samme sti: `maskinporten.byEnv.sandkasse.klienter.fiks.clientId`.

## I Neo

Agenten gjør det i sandkassen i Neo-UI, med brukerens innlogging. Klientregistreringene godtar ikke maskinklienten.

1. Registrerer hver klient i Neo med klient-ID og miljø, fra config-fila, så snart klienten finnes.
2. Legger den offentlige nøkkelen Neo viser, på klienten i selvbetjeningen.
3. Trykker «Hent status», og fører svaret som bevis.

## Slik prøves det

«Hent status» i Neo viser status for hvert scope på klienten. To av dem betyr at noe mangler:

| Status | Betyr | Rettes med |
|---|---|---|
| «Ikke lagt på klienten» | Scopet mangler på klienten | [Legg scopet på klienten](#lag-klientene) |
| «Virksomheten har ikke tilgang» | Eieren av API-et har ikke gitt kunden tilgang | Be eieren om tilgang, se oppskriften for integrasjonen |

Svaret fra «Hent status» er svaret fra Maskinporten. Det er beviset for tilgangen.
