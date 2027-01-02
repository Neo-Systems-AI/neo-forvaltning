# Documaster: arkivet

Neo arkiverer i kundens Documaster-arkiv (Noark 5). Integrasjonen har typen `DOCUMASTER` i Neo, og logger inn med
tjenesteklienten, og med brukerklienten når en saksbehandler selv logger inn. Begge har samme utsteder. Kunden velger
utstederen, og sier hvilken i `documaster.utsteder`:

| Utstederen | `documaster.utsteder` | Klientene |
|---|---|---|
| Kundens Entra ID | `entra` | En app-registrering i kundens tenant, se [App-registrering i Entra ID](../../entra/docs/app-registrering.md) |
| Documasters egen pålogging | `documaster` | En klient Documaster lager, se [Klienten hos Documaster](#klienten-hos-documaster) |

Med Entra ID som utsteder brukes én app-registrering på to måter:

- **Som tjenestekonto** (`client_credentials`) når Neo arkiverer i bakgrunnen.
- **Til innlogging** (`authorization_code`) når en saksbehandler selv søker, viser eller arkiverer. Neo kaller da med
  saksbehandlerens ID-token, og Documaster ser hvem som gjør det.

Neo støtter også to app-registreringer, én per klient. Da står klient-ID-en til brukerklienten i
`documaster.brukerClientId`. Stegene under [Oppgavene](#oppgavene) gjelder én registrering i kundens Entra ID.

## Hvem gjør hva

Agenten gjør app-registreringen i Entra i nettleseren, med innloggingen til en som kan lage apper der, og prøver arkivet
med `/documaster:api`. Et menneske bestiller hos Documaster, og legger hemmeligheten i hvelvet. En konto i Entra er en
ekte identitet (`entra` i `test/personaer/`), så personen logger inn selv, slik
[Innloggingen i et system](../../forvaltning/docs/oppsettet.md#innloggingen-i-et-system) sier.

| Siden | Adressen |
|---|---|
| Entra, app-registreringene | <https://entra.microsoft.com> |
| Documaster, testarkivet og arkivet i drift | Adressene kunden får fra Documaster |

## Tilgangen

Sjekkes før integrasjonen lages i Neo, med svaret fra Documaster selv.

| Tilgangen | Sjekken | Mangler den |
|---|---|---|
| Et testarkiv finnes, og adressen er API-et | `/documaster:api arkivdeler` svarer med arkivdeler som JSON. Svarer adressen med HTML, er den nettsiden | [Bestill et testarkiv](#bestill-et-testarkiv) |
| Documaster godtar klienten | `/documaster:api token` gir et token, og `arkivdeler` svarer uten 401 eller 403 | [Gi Documaster klient-ID-en](#gi-documaster-klient-id-en) |
| Tjenestekontoen ser arkivdelene Neo skal bruke | `arkivdeler` lister dem | [Gi tjenestekontoen tilgang](#gi-tjenestekontoen-tilgang-i-documaster) |

## Oppgavene

### Bestill et testarkiv

Bestill et eget testarkiv med egne arkivdeler hos Documaster. Testene skal ikke gå mot arkivet i drift.

- **Hvem:** et menneske hos kunden, overfor Documaster.
- **Leser tilbake:** adressen til API-et til `documaster.apiUrl`, fra svaret fra Documaster.
- **Ferdig når** testarkivet finnes, og adressen til API-et står i config-fila.
- **Verifiseres:** `/documaster:api arkivdeler` svarer med JSON når klienten er på plass (`api`). Til da bekrefter
  brukeren bestillingen (`bruker`).

### Finn app-ID-URI-en til Documaster

Finn app-ID-URI-en til Documaster-appen i kundens Entra ID. Den gir scopet for tjenestekontoen: app-ID-URI-en
etterfulgt av `/.default`.

- **Hvem:** agenten i Entra.
- **Leser tilbake:** scopet til `documaster.scope`.
- **Ferdig når** scopet står i config-fila.
- **Verifiseres:** `/documaster:api token` viser scopet i tokenet (`api`).

### Lag app-registreringen

1. Lag én app-registrering i Entra ID.
2. Lag én client secret, og sett utløpsdatoen på hemmeligheten i hvelvet.
3. Legg på tillatelsene for innloggingen: `openid`, `profile`, `email` og `offline_access`.
4. Legg redirect-adressen fra Neo inn under Web.

- **Hvem:** agenten lager registreringen slik [App-registrering i Entra
  ID](../../entra/docs/app-registrering.md#lag-app-registreringen) sier, og tillatelsene og redirect-adressen, med
  innloggingen til en som kan lage apper.
  Client secret lager personen, slik [Når et system viser en hemmelighet](../../forvaltning/docs/hvelvet.md#når-et-system-viser-en-hemmelighet) sier, under navnet `documaster--client-secret`, og limer den inn i
  integrasjonen i Neo i samme øyeblikk.
- **Leser tilbake:** klient-ID-en til `documaster.clientId`, klient-ID-en til brukerklienten til
  `documaster.brukerClientId` når den er en egen registrering, og `entra` til `documaster.utsteder`. Tenant-ID-en står
  i `entra.tenantId`, og token-adressen følger av den.
- **Ferdig når** klient-ID-en og utstederen står i config-fila, hemmeligheten står i hvelvet, og redirect-adressen er
  lagt inn.
- **Verifiseres:** `/documaster:api token` gir et token (`api`), og agenten leser redirect-adressen og tillatelsene på
  appen (`ui`).

### Gi Documaster klient-ID-en

Gi Documaster klient-ID-en til app-registreringen, så de godtar innloggingen fra den.

- **Hvem:** et menneske hos kunden. Agenten skriver meldingen ferdig, med klient-ID-en.
- **Ferdig når** Documaster har bekreftet at klienten er godtatt.
- **Verifiseres:** `/documaster:api arkivdeler` svarer uten 401 eller 403 (`api`).

### Gi tjenestekontoen tilgang i Documaster

Gi tjenestekontoen tilgang i Documaster til å:

- lese arkivstrukturen og kodelistene;
- opprette og oppdatere saksmapper, journalposter og dokumenter i arkivdelene Neo skal bruke.

Hvilke arkivdeler Neo skal bruke, avgjøres i arbeidsmøtene. Slik gjøres det:

- **Hvem:** administratoren av arkivet hos kunden, eller Documaster.
- **Ferdig når** tilgangen er gitt i testarkivet, og i arkivet i drift før produksjonsstart.
- **Verifiseres:** `/documaster:api arkivdeler` lister arkivdelene (`api`). Skrivingen prøves i Neo med en arkivering i
  sandkassen, og `/documaster:api registreringer --saksnummer <saksnummer>` viser journalposten (`api`).

### Kontroller arkivstrukturen

Kontroller at arkivstrukturen Neo skal bruke, finnes: arkivdeler, klassifikasjon, administrative enheter,
skjermingskoder og journalposttyper.

- **Hvem:** agenten leser strukturen, og kunden bekrefter at den er den Neo skal bruke.
- **Ferdig når** kunden har bekreftet strukturen overfor forvalteren.
- **Verifiseres:** `/documaster:api sok` for hver type (`api`), og kunden bekrefter (`bruker`).

## Klienten hos Documaster

Når kunden velger Documasters egen pålogging som utsteder, lager Documaster klienten. Stegene [Finn app-ID-URI-en til
Documaster](#finn-app-id-uri-en-til-documaster), [Lag app-registreringen](#lag-app-registreringen) og [Gi Documaster
klient-ID-en](#gi-documaster-klient-id-en) faller da bort; de andre under [Oppgavene](#oppgavene) er de samme.

### Be Documaster om en klient

Be Documaster om en klient for Neo, med `client_credentials`.

- **Hvem:** et menneske hos kunden, overfor Documaster. Hemmeligheten legger personen i hvelvet, slik [Når et system
  viser en hemmelighet](../../forvaltning/docs/hvelvet.md#når-et-system-viser-en-hemmelighet) sier, under navnet
  `documaster--client-secret`.
- **Leser tilbake:** klient-ID-en til `documaster.clientId`, token-adressen til `documaster.tokenUrl`, scopet
  (`openid`) til `documaster.scope`, og `documaster` til `documaster.utsteder`, fra svaret fra Documaster.
- **Ferdig når** verdiene står i config-fila, og hemmeligheten står i hvelvet.
- **Verifiseres:** `/documaster:api token` gir et token (`api`).

## Verdiene

| Verdien | Hvor | Hemmelig |
|---|---|---|
| Adressen til API-et, ikke nettsiden | `documaster.apiUrl` | Nei |
| Utstederen av klienten (`entra` eller `documaster`) | `documaster.utsteder` | Nei |
| Token-adressen hos Documasters egen pålogging. Med Entra ID som utsteder følger den av `entra.tenantId` | `documaster.tokenUrl` | Nei |
| Klient-ID-en til tjenesteklienten | `documaster.clientId` | Nei |
| Klient-ID-en til brukerklienten, når den er en egen klient | `documaster.brukerClientId` | Nei |
| Scopet: app-ID-URI-en til Documaster etterfulgt av `/.default` med Entra ID, `openid` med Documasters egen pålogging | `documaster.scope` | Nei |
| Client secret, med utløpsdato | `documaster--client-secret` i hvelvet | Ja |

Tenant-ID-en står i `entra.tenantId`, se [Entra ID](../../entra/docs/entra.md#verdiene).

## I Neo

Agenten gjør det i sandkassen i Neo-UI, med brukerens innlogging. Integrasjonene godtar ikke maskinklienten.

1. Lager integrasjonen med typen og navnet pekeren i `oppsett/` har, med verdiene fra config-fila. Feltet for client
   secret fyller personen, da den lages hos utstederen.
2. Med Entra ID som utsteder: velger «Bruk samme app-registrering» for innloggingen, og legger redirect-adressen inn på
   appen i Entra.
3. Trykker «Test tjenestekonto» på integrasjonen. Neo lagrer utfallet, og `etablert.mjs` i `forvaltning` leser det.
4. Lager miljøverdiene flytene bruker, under «Integrasjoner → Miljøverdier», og velger verdien fra Documaster:
   arkivdelen, klassifikasjonssystemet, klassen og den administrative enheten. Skjermingen skrives inn som kode. ID-ene
   er ulike i testarkivet og i arkivet i drift, så verdien velges i hvert miljø. Navnet er det samme, og flyten bruker
   det (`{{miljo:<navn>}}`).

## Slik prøves det

Ferdig når «Test tjenestekonto» i Neo henter token og leser arkivdelene, og en saksbehandler kan logge inn mot Documaster fra Neo.
Svarer `/documaster:api arkivdeler` mens Neo er rød, er feilen i Neo: før den som et funn til forvalteren.

## Neste steg: løsningen som arkiverer

Integrasjonen virker, men ingenting arkiveres før en løsning bruker den. Katalogløsningen «Documaster» arkiverer
henvendelsene, dokumentene og utsendingene, og har handlingen «Send til arkivet» for filer. Neste steg står i mønsteret
`arkiv-fra-katalogen` i pluginen `solution`, i [Integrasjoner](../../solution/docs/monstre/11-integrasjoner.md).

## Når arkivet er i drift

- Client secret byttes før utløpsdatoen.
- Adressen til API-et er en annen enn nettsiden til Documaster. Den nettsiden svarer på alle stier, så en feil adresse
  kan se ut som en tilkobling som virker.
