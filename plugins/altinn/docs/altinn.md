# Altinn

Neo henter innsendingene fra kundens skjemaer i Altinn, og kan sende vedtak og meldinger. Kunden er tjenesteeier, og
alt i Altinn Studio er kundens. Forvalteren bistår.

Neo henter selv appene i organisasjonen, abonnerer på hendelsene og leser innsendingene. Det kunden gjør, er å bli
tjenesteeier, gi Altinn-klienten scopene og ha appene i sin egen organisasjon.

Integrasjonen har typen `ALTINN_APPS` i Neo: kunden som tjenesteeier, med innsendingene til kundens egne skjemaer, og
vedtak og meldinger ut. Den logger inn med tjenesteklienten, kundens Altinn-klient, som
[Maskinporten](../../maskinporten/docs/maskinporten.md) utsteder, med tjenesteeier-scopene.

Klienten lages først, slik [Maskinporten](../../maskinporten/docs/maskinporten.md#oppgavene) sier.

## Hvem gjør hva

Agenten gjør stegene i Altinn Studio og i tilgangsstyringen i nettleseren, og leser appene og klienten med
`/altinn:api`. Hvem som logger inn, følger identiteten i personaen for systemet (`altinn-studio`, `altinn`,
`ansattporten` i `test/personaer/`), slik
[Innloggingen i et system](../../forvaltning/docs/oppsettet.md#innloggingen-i-et-system) sier. I tt02 er
identiteten en syntetisk person med TestID: agenten klikker seg fram til feltet, og personen limer inn fødselsnummeret
agenten gir i samtalen. Altinn Studio har sin egen konto, som personen logger inn med.

| Siden | Test (tt02) | Produksjon |
|---|---|---|
| Altinn Studio, organisasjonen og appene | <https://altinn.studio> | <https://altinn.studio> |
| Tilgangsstyringen i Altinn | <https://tt02.altinn.no> | <https://www.altinn.no> |
| Appen | `https://<org>.apps.tt02.altinn.no/<org>/<app>/` | `https://<org>.apps.altinn.no/<org>/<app>/` |

## Tilgangen

Sjekkes før en app bygges eller flyttes, med svaret fra Altinn og Maskinporten selv.

| Tilgangen | Sjekken | Mangler den |
|---|---|---|
| Kunden er tjenesteeier | Agenten åpner `https://altinn.studio/repos/<org>` med innloggingen i personaen, og ser organisasjonen | [Bli tjenesteeier](#bli-tjenesteeier-i-altinn) |
| Altinn-klienten får tjenesteeier-scopene | `/maskinporten:api token altinn` innvilger scopene under. `invalid_scope` betyr at tilgangen ikke er gitt | [Legg scopene på](#legg-scopene-på-altinn-klienten), eller be Digdir om tilgangen |
| Det appen henter fra registrene (for eksempel Folkeregisteret i forhåndsutfyllingen) | Agenten åpner innstillingen i Altinn Studio med innloggingen i personaen, og ser at tilgangen er gitt organisasjonen, ikke bare listet. «Tilgang mangler» betyr at den ikke er gitt | Be eieren av registeret om tilgangen før appen bygges med den |

## Altinn som tjenesteeier

Stegene for integrasjonen av typen `ALTINN_APPS`.

### Bli tjenesteeier i Altinn

Kunden er tjenesteeier, med en organisasjon i Altinn Studio. Er kunden ikke det, følg Digdirs veiledning «Bli
tjenesteeier i Altinn». Dette har egen behandlingstid hos Digdir. Start med en gang.

- **Hvem:** et menneske hos kunden, overfor Digdir.
- **Leser tilbake:** akronymet til organisasjonen til `altinn.org`.
- **Ferdig når** kunden har en organisasjon i Altinn Studio.
- **Verifiseres:** agenten åpner `https://altinn.studio/repos/<org>` og ser organisasjonen (`ui`).

### Legg scopene på Altinn-klienten

Legg disse på Altinn-klienten i Maskinporten, i test og produksjon:

- `altinn:serviceowner/instances.read`
- `altinn:serviceowner/instances.write`
- `altinn:serviceowner/events`
- `altinn:events.subscribe`

Slik gjøres det:

- **Hvem:** agenten i Samarbeidsportalen, slik [Maskinporten](../../maskinporten/docs/maskinporten.md#lag-klientene) sier.
- **Fyller ut:** scopene fra `maskinporten.klienter.altinn.scopes`. Klienten Altinn bruker, står i `altinn.klient`.
- **Ferdig når** «Hent status» i Neo viser at scopene er på klienten.
- **Verifiseres:** `/altinn:api token` viser scopene i tokenet (`api`), og «Hent status» i Neo (`ui`).

### Gjør klar til å sende vedtak og meldinger

Bare når prosessene sender vedtak eller meldinger i Altinn:

1. Legg også `altinn:serviceowner` og `altinn:correspondence.write` på Altinn-klienten.
2. Lag en meldingstjeneste i Ressursregisteret, med kunden som kompetent myndighet.

- **Hvem:** agenten, i Samarbeidsportalen og under Ressurser i Altinn Studio.
- **Ferdig når** scopene er på klienten, og meldingstjenesten finnes i Ressursregisteret.
- **Verifiseres:** `/altinn:api token` viser de to scopene (`api`). Agenten åpner ressursen i Altinn Studio og leser at
  den er publisert i miljøet, med kunden som kompetent myndighet (`ui`).

### Flytt appene inn i kundens organisasjon

Appene forvalteren har laget, må inn i kundens organisasjon i Altinn Studio. Velg én av to veier:

- **Kunden gir forvalterens utviklere tilgang** i organisasjonen. De lager en kopi med kundens organisasjon som eier.
  Altinn Studio lar en bruker bare kopiere til sin egen konto eller til en organisasjon brukeren er medlem av.
- **Kunden kloner appen selv** fra forvalterens organisasjon. Appene i en offentlig organisasjon kan klones uten
  innlogging.

En app får ny ID i kundens organisasjon. Det som peker på den i Neo, må pekes om. Slik gjøres det:

- **Hvem:** agenten med «Lag kopi» i Altinn Studio, med innloggingen til et medlem av kundens organisasjon.
- **Leser tilbake:** appene til `altinn.apps`, som `<org>/<app>`.
- **Ferdig når** hver app ligger i kundens organisasjon.
- **Verifiseres:** agenten åpner `https://altinn.studio/repos/<org>` og ser hver app i lista (`ui`).

### Gi organisasjonen tilgang til innsendingene

Hver app gir kundens organisasjon tilgang til innsendingene i tilgangspolicyen (`[ORG]`).

- **Hvem:** agenten, i appens `policy.xml`.
- **Ferdig når** tilgangspolicyen i hver app har regelen.
- **Verifiseres:** `check-app.mjs <app-rot>` i pluginen er grønn (`api`).

### Publiser appene

Publiser hver app i tt02, og i produksjon før produksjonsstart.

- **Hvem:** agenten, med «Publiser» i Altinn Studio.
- **Ferdig når** hver app svarer i tt02, og i produksjon når den skal i drift.
- **Verifiseres:** `check-deployed.mjs` i pluginen viser at det som kjører, er klonen (`api`), og `/altinn:api appmeta
  --app <org>/<app>` svarer (`api`).

## Verdiene

| Verdien | Hvor | Hemmelig |
|---|---|---|
| Miljøet lese-kallene går mot (`tt02` eller `produksjon`) | `altinn.miljo` | Nei |
| Klienten i Maskinporten | `altinn.klient` (et navn under `maskinporten.klienter`) | Nei |
| Akronymet til tjenesteeieren | `altinn.org` | Nei |
| Appene, som `<org>/<app>` | `altinn.apps` | Nei |
| Klient-ID-en og scopene til Altinn-klienten | `maskinporten.klienter.altinn`, se [Maskinporten](../../maskinporten/docs/maskinporten.md#verdiene) | Nei |
| Subscription-nøkkelen, når kunden har fått en fra Altinn | `altinn--subscription-key` i hvelvet | Ja |

## I Neo

Agenten gjør det i sandkassen i Neo-UI, med brukerens innlogging. Integrasjonene godtar ikke maskinklienten.

1. Registrerer Altinn-klienten i Neo, se [Maskinporten](../../maskinporten/docs/maskinporten.md#i-neo).
2. Lager integrasjonen av typen `ALTINN_APPS` med navnet pekeren i `oppsett/` har, og velger klienten.
3. Peker det som viste til appene i forvalterens organisasjon, om til appene i kundens organisasjon.
4. Trykker «Verifiser» på integrasjonen, og fører svaret som bevis.
5. Lager abonnementet på hver app under fanen «Abonnement» på integrasjonen. Uten det kommer ingen innsendinger
   inn. Leser at det står som «Aktiv», og fører det som bevis på kravet for inntaket, som et steg i Neo (`blir: steg`):
   maskinklienten kan ikke lese det, så `etablert.mjs` ser det bare der.
6. Sender prosessene vedtak eller meldinger i Altinn: velger meldingstjenesten under «Meldingstjeneste» på
   integrasjonen, lagrer, trykker «Verifiser», og leser at «Sende meldinger» står som «Klar» under «Hva integrasjonen
   kan brukes til». Integrasjonen kan stå som klar til bruk uten at den er klar til å sende. `etablert.mjs` i
   `forvaltning` leser det samme svaret.

## Slik prøves det

Ferdig når Neo viser appene i kundens organisasjon, «Verifiser» er grønn, og hver app svarer. Er «Verifiser» rød
mens `/altinn:api token` og `appmeta` svarer, er feilen i Neo: før den som et funn til forvalteren.
