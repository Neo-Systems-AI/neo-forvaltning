# Entra ID: en klient for en integrasjon

Kundens Entra ID er en utsteder: den utsteder klienten en integrasjon logger inn med, som en app-registrering i
kundens tenant. Det gjelder integrasjonen for Microsoft 365 ([Exchange Online](exchange.md)), og
[Documaster](../../documaster/docs/documaster.md) når kunden har valgt Entra ID som utsteder der. Innloggingen for de
ansatte har sin egen app, se [Entra ID: innlogging og brukere](entra.md).

Her står det som er likt for hver klient. Tillatelsene, redirect-adressen og hvor klient-ID-en skrives, står i
oppskriften for systemet. Klienten lages før integrasjonen, fordi integrasjonen trenger den.

## Hvem gjør hva

Agenten gjør app-registreringen i Entra i nettleseren. Et menneske lager client secret. En konto i Entra er en ekte
identitet (`entra` i `test/personaer/`), så en som kan lage apper der, logger inn selv, slik
[Innloggingen i et system](../../forvaltning/docs/oppsettet.md#innloggingen-i-et-system) sier.

| Siden | Adressen |
|---|---|
| Entra, app-registreringene | <https://entra.microsoft.com> |

## Tilgangen

Sjekkes før app-registreringen lages, med svaret fra Entra selv.

| Tilgangen | Sjekken | Mangler den |
|---|---|---|
| Rettighetene til å lage en app-registrering | Agenten ser rollen under «My roles» i Entra, etter innloggingen | En global administrator gir rollen Application Administrator |

## Oppgavene

### Lag app-registreringen

Lag én app-registrering per integrasjon, kun for egen organisasjon (single tenant), med et navn som sier at den er
for Neo, og for hvilket system.

- **Hvem:** agenten i Entra, med innloggingen til en som kan lage apper.
- **Leser tilbake:** Directory (tenant) ID til `entra.tenantId`. Application (client) ID skrives der oppskriften for
  systemet sier.
- **Ferdig når** app-registreringen finnes, og tenant-ID-en og klient-ID-en står i config-fila.
- **Verifiseres:** agenten åpner app-registreringen på nytt og leser klient-ID-en og tenant-ID-en (`ui`).

### Lag client secret

Lag én client secret på app-registreringen, med utløpsdato.

- **Hvem:** personen, slik [Når et system viser en
  hemmelighet](../../forvaltning/docs/hvelvet.md#når-et-system-viser-en-hemmelighet) sier, under navnet oppskriften
  for systemet gir. Agenten har integrasjonen i Neo åpen først, så personen limer den inn i hvelvet og i Neo i samme
  øyeblikk. Utløpsdatoen settes på hemmeligheten i hvelvet.
- **Ferdig når** hemmeligheten og utløpsdatoen står i hvelvet.
- **Verifiseres:** `/forvaltning:nokler` viser navnet i hvelvet (`api`). At den virker, viser «Verifiser» på
  integrasjonen i Neo.

## Verdiene

| Verdien | Hvor | Hemmelig |
|---|---|---|
| Directory (tenant) ID | `entra.tenantId` | Nei |
| Application (client) ID til klienten | I systemets del av config-fila, se oppskriften for systemet | Nei |
| Client secret, med utløpsdato | I hvelvet, under navnet oppskriften for systemet gir | Ja |

## Slik prøves det

Klienten prøves gjennom integrasjonen som bruker den: «Verifiser» på integrasjonen i Neo henter et token med klienten.
Avviser Entra klienten, sier Neo hvilken feil Entra ga. En utløpt eller feil client secret rettes med en ny.
