# Exchange Online: felles postbokser

E-post til en felles postboks, som postmottak@, kommer inn i innboksen i Neo. Neo kan også sende fra postboksen. En
felles postboks har ingen innlogging, så Neo leser den med en egen app. Tilgangen til appen avgrenses i Exchange til
nettopp de felles postboksene.

I Neo er det to objekter: integrasjonen for Microsoft 365 (typen `MICROSOFT`), og hver felles postboks, koblet til
gjennom integrasjonen. Klienten til integrasjonen er appen i kundens Entra ID, som er utstederen; det som er likt for
hver klient der, står i [App-registrering i Entra ID](app-registrering.md).

## Det kunden trenger

- **Exchange Online i tenanten.** En tenant med bare Entra ID kan verken lage postboksen eller gi rollene.
- **Rettighetene:** en konto i Entra som kan opprette apper, for eksempel Application Administrator, og en
  administrator i Exchange Online, for eksempel Exchange Administrator.
- **Ligger e-posten hos en annen leverandør,** må den felles postboksen ha en adresse i tenantens
  `onmicrosoft.com`-domene.

## Hvem gjør hva

Agenten gjør stegene i Entra og i Exchange admin center i nettleseren, og stegene i Neo med brukerens innlogging. Et
menneske lager client secret, og sender e-postene i kontrollen. En konto i Entra er en ekte identitet (`entra` i
`test/personaer/`), så en som har rettighetene over, logger inn selv, slik
[Innloggingen i et system](../../forvaltning/docs/oppsettet.md#innloggingen-i-et-system) sier.

| Siden | Adressen |
|---|---|
| Entra, app-registreringene | <https://entra.microsoft.com> |
| Exchange admin center | <https://admin.exchange.microsoft.com> |
| Neo, organisasjonens integrasjoner | Sandkassen i Neo |

## Tilgangen

Sjekkes før appen lages, med svaret fra Entra og Exchange selv.

| Tilgangen | Sjekken | Mangler den |
|---|---|---|
| Exchange Online i tenanten | Agenten åpner Exchange admin center og ser postboksene i tenanten | Kunden skaffer Exchange Online. Uten det kan Neo ikke kobles til en felles postboks |
| Rettighetene til å lage appen | Agenten ser rollen under «My roles» i Entra, etter innloggingen | En global administrator gir rollen Application Administrator |
| Rettighetene i Exchange | Agenten ser rollen Exchange Administrator under «My roles» | En global administrator gir rollen Exchange Administrator |

## Oppgavene

Ta dem i denne rekkefølgen. Hvert steg verifiseres før det neste.

### Lag appen

Lag en app i Entra ID, kun for egen organisasjon (single tenant).

- **Hvem:** agenten i Entra, med innloggingen til en som kan lage apper.
- **Leser tilbake:** klient-ID-en til `entra.exchange.clientId`. Objekt-ID-en til tjenesteprinsipalen brukes i
  Exchange i samme økt, og står ikke i config-fila.
- **Ferdig når** appen finnes, og klient-ID-en står i config-fila.
- **Verifiseres:** agenten åpner appen i Entra og leser klient-ID-en og objekt-ID-en (`ui`).

### Gi appen tillatelsene

Gi appen de delegerte e-posttillatelsene Neo ber om, og gi administratorsamtykke.

Gi appen ingen e-posttillatelser (`Mail.Read`, `Mail.ReadWrite`, `Mail.Send`, `MailboxSettings.Read`) som
applikasjonstillatelser i Entra ID. De ville gjelde alle postboksene i tenanten, i tillegg til avgrensningen i
Exchange.

- **Hvem:** agenten i Entra. Samtykket gir en som har rettigheten til det.
- **Ferdig når** samtykket er gitt, og appen ikke har noen e-posttillatelse som applikasjonstillatelse.
- **Verifiseres:** agenten leser tillatelsene og samtykket under «API permissions» (`ui`).

### Lag client secret

Lag én client secret på appen, med utløpsdato.

- **Hvem:** personen, slik [Når et system viser en
  hemmelighet](../../forvaltning/docs/hvelvet.md#når-et-system-viser-en-hemmelighet) sier, under navnet
  `exchange--client-secret`. Agenten har integrasjonen i Neo åpen først, så personen limer den inn i hvelvet og i Neo
  i samme øyeblikk. Utløpsdatoen settes på hemmeligheten i hvelvet.
- **Ferdig når** hemmeligheten og utløpsdatoen står i hvelvet.
- **Verifiseres:** `/forvaltning:nokler` viser navnet i hvelvet (`api`). At den virker, viser integrasjonen i Neo.

### Lag de felles postboksene

Lag de felles postboksene hvis de ikke finnes. Neo kobler bare til felles postbokser. En brukers egen postboks
avvises, så den ikke blir synlig for hele organisasjonen.

- **Hvem:** agenten i Exchange admin center, med innloggingen til administratoren.
- **Ferdig når** hver postboks Neo skal bruke, finnes som felles postboks.
- **Verifiseres:** agenten leser postboksene i Exchange admin center, med typen «Shared» (`ui`).

### Avgrens tilgangen i Exchange

1. Registrer appen som tjenesteprinsipal i Exchange Online, med klient-ID-en og objekt-ID-en.
2. Lag et omfang (management scope) med bare de felles postboksene Neo skal bruke.
3. Gi appen rollene `Application Mail.Read` og `Application MailboxSettings.Read` i omfanget. Neo bruker den siste til
   å sjekke at postboksen er felles.
4. Skal Neo sende fra postboksene, gi også `Application Mail.ReadWrite` og `Application Mail.Send` i omfanget.

Rollene slår ikke inn med en gang i Exchange.

- **Hvem:** administratoren i Exchange Online, i PowerShell. Agenten skriver kommandoene ferdig, med klient-ID-en,
  objekt-ID-en og postboksene.
- **Ferdig når** en test av appens tilgang viser at rollene gjelder hver felles postboks i omfanget, og ingen andre.
- **Verifiseres:** administratoren kjører `Test-ServicePrincipalAuthorization` for appen og en postboks i og utenfor
  omfanget, og agenten leser svaret (`bruker`).

### Kontroller avgrensningen

Når postboksene er koblet til i Neo:

1. Send en e-post til en postboks i omfanget, gjerne med et vedlegg.
2. Send en e-post til en postboks utenfor omfanget.

- **Hvem:** en bruker hos kunden sender e-postene.
- **Ferdig når** bare den første kommer inn i innboksen i Neo, med avsender, emne, tekst og vedlegg.
- **Verifiseres:** agenten leser innboksen i Neo etter neste synk (`ui`).

## Verdiene

| Verdien | Hvor | Hemmelig |
|---|---|---|
| Application (client) ID til appen | `entra.exchange.clientId` | Nei |
| Client secret, med utløpsdato | `exchange--client-secret` i hvelvet | Ja |

Tenant-ID-en står i `entra.tenantId`, se [Entra ID](entra.md#verdiene).

## I Neo

Agenten gjør det i sandkassen i Neo-UI, med brukerens innlogging. Integrasjonene og postboksene godtar ikke
maskinklienten.

1. Legger til integrasjonen Microsoft 365 under organisasjonens integrasjoner, med typen og navnet pekeren i
   `oppsett/` har, og med klient-ID og tenant-ID fra config-fila. Tenant-ID-en kan ikke stå blank. Feltet for client
   secret fyller personen, da den lages i Entra ID.
2. Legger til hver felles postboks under «Felles postbokser». Neo henter et token, prøver å lese innboksen og sjekker
   at postboksen er felles før den lagres.
3. Synker innboksen og kontrollerer at e-posten fra kontrollen har kommet inn. Neo synker hvert femte minutt.

## Når postboksen er i drift

- En postboks som mister tilgangen, går til feil i Neo og tar seg inn igjen av seg selv når rollene er rettet.
- En postboks som fjernes i Neo, henter ikke ny e-post. Henvendelsene som alt er hentet, står igjen. Kunden tar så
  postboksen ut av omfanget i Exchange.
- Client secret byttes før utløpsdatoen.

## Feil som pleier å komme

| Feilen i Neo | Årsaken | Rettes med |
|---|---|---|
| `MICROSOFT_TENANT_REQUIRED` | Integrasjonen står uten tenant-ID | Sett tenant-ID-en fra `entra.tenantId` |
| `MICROSOFT_APP_TOKEN_REJECTED` | Feil eller utløpt client secret, eller feil tenant | [Ny client secret](#lag-client-secret) |
| `MAILBOX_NOT_FOUND` | Adressen finnes ikke i Microsoft 365 | Sjekk adressen |
| `MAILBOX_ACCESS_DENIED` | Appen har ikke `Application Mail.Read` for postboksen | [Rollene og omfanget](#avgrens-tilgangen-i-exchange). Vent til rollene har slått inn |
| `MAILBOX_PURPOSE_FORBIDDEN` | Appen har ikke `Application MailboxSettings.Read` i samme omfang | [Rollene og omfanget](#avgrens-tilgangen-i-exchange) |
| `MAILBOX_NOT_SHARED` | Adressen er en brukers egen postboks | Bruk en felles postboks |
| `MAILBOX_ON_OTHER_INTEGRATION` | Adressen er koblet til gjennom en annen Microsoft-integrasjon i Neo | Fjern den der først |
