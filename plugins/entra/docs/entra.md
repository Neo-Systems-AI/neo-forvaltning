# Entra ID: innlogging og brukere

De ansatte logger inn i Neo med Microsoft-kontoen sin (SSO). Entra oppretter, endrer og deaktiverer dem i Neo (SCIM),
og gruppene i Entra gir jobbroller og tilgangsgrupper i Neo.

I Neo er det to slag, ved siden av integrasjonene: innloggingen (typen `ENTRA_ID`) og provisjoneringen (SCIM).
Klienten for innloggingen er appen i kundens Entra ID, som er utstederen.

## Det kunden trenger

- **Rettighetene i Entra:** Cloud Application Administrator, eller rettigheter til å opprette en app, gi
  administratorsamtykke og tildele grupper til appen.
- **Lisensen:** å tildele grupper til en app krever Entra ID P1 eller P2. Avklar lisensen med Microsoft før gruppene
  tas i bruk for de ansatte.
- **DNS:** noen som kan legge inn en TXT-post på e-postdomenet.
- **En administrator i Neo** som logger inn med Entra ID. Se [Slå på «Kun SSO»](#slå-på-kun-sso).

## Hvem gjør hva

Agenten gjør stegene i Entra i nettleseren, og stegene i Neo med brukerens innlogging. Et menneske gjør stegene der en
hemmelighet vises (client secret og SCIM-tokenet), legger TXT-posten i DNS når agenten ikke har tilgang dit, og slår
på «Kun SSO». En konto i Entra er en ekte identitet (`entra` i `test/personaer/`), så en som har rettighetene over,
logger inn selv, slik [Innloggingen i et system](../../forvaltning/docs/oppsettet.md#innloggingen-i-et-system) sier.

| Siden | Adressen |
|---|---|
| Entra, Enterprise applications og app-registreringene | <https://entra.microsoft.com> |
| Neo, organisasjonens administrasjon, fanen SSO | Sandkassen i Neo |

## Tilgangen

Sjekkes før appen lages, med svaret fra Entra selv.

| Tilgangen | Sjekken | Mangler den |
|---|---|---|
| Rettighetene til å lage appen og gi samtykke | Agenten ser rollen under «My roles» i Entra, etter innloggingen | En global administrator gir rollen Cloud Application Administrator |
| Lisensen til å tildele grupper | Agenten ser Entra ID P1 eller P2 under lisensene i tenanten | Avklar lisensen med Microsoft før gruppene tas i bruk |
| DNS for domenet | Brukeren sier hvem som kan legge inn TXT-posten (`bruker`) | Finn den som eier DNS før redirect-adressen og TXT-posten lages |

## Innloggingen

Ta stegene i denne rekkefølgen. Innloggingen prøves før provisjoneringen slås på. Hvert steg verifiseres før det
neste.

### Lag appen fra Microsofts mal

Lag appen under Enterprise applications, med «Create your own application» og «Integrate any other application you
don't find in the gallery». Malen gir automatisk provisjonering (SCIM). En app laget bare som appregistrering har det
ikke.

- **Hvem:** agenten i Entra, med innloggingen til en som har rettighetene.
- **Ferdig når** appen har fanen Provisioning.
- **Leser tilbake:** Directory (tenant) ID til `entra.tenantId`, og Application (client) ID til `entra.sso.clientId`.
- **Verifiseres:** agenten åpner appen på nytt og ser fanen Provisioning (`ui`).

### Gjør appen klar til innlogging

1. Sett appen til kun egen organisasjon (single tenant).
2. Legg det valgfrie claimet `upn` på ID-tokenet. Neo leser hvem som logger inn, fra `upn`.
3. Gi administratorsamtykke for `openid` og `profile`. Neo ber ikke om noe mer.

- **Hvem:** agenten i Entra, med innloggingen til en som har rettighetene. Samtykket gir en som har rettigheten til det.
- **Ferdig når** appen er single tenant, ID-tokenet har `upn`, og samtykket gjelder alle brukerne.
- **Verifiseres:** agenten leser «Supported account types», claimet under «Token configuration» og samtykket under
  «API permissions» (`ui`).

### Lag gruppene og tildel dem til appen

Lag sikkerhetsgruppene for Neo. Legg brukerne inn som direkte
medlemmer: nestede grupper telles ikke. Tildel gruppene til appen. Appen krever tildeling, så ingen kommer inn før de
er tildelt.

Hvilke jobbroller og tilgangsgrupper hver gruppe skal gi, avgjøres i arbeidsmøtene.

- **Hvem:** agenten i Entra, med innloggingen til en som har rettighetene.
- **Ferdig når** gruppene står under Users and groups på appen, og kunden har gitt forvalteren Object ID-en til hver
  gruppe.
- **Verifiseres:** agenten leser gruppene under Users and groups, og Object ID-en til hver (`ui`).

### Lag client secret

Lag én client secret på appen, med utløpsdato.

- **Hvem:** personen, slik [Når et system viser en hemmelighet](../../forvaltning/docs/hvelvet.md#når-et-system-viser-en-hemmelighet) sier, under navnet `entra--sso-client-secret`.
  Agenten har fanen SSO i Neo åpen først, så personen limer den inn i hvelvet og i Neo i samme øyeblikk. Utløpsdatoen
  settes på hemmeligheten i hvelvet.
- **Leser tilbake:** domenet de ansatte logger inn med, til `entra.domene`.
- **Ferdig når** hemmeligheten og utløpsdatoen står i hvelvet, og tenant-ID-en, klient-ID-en og domenet står i
  config-fila.
- **Verifiseres:** `/forvaltning:nokler` viser navnet i hvelvet (`api`). At hemmeligheten virker, viser
  SSO-registreringen i Neo.

### Legg inn redirect-adressen og TXT-posten

Agenten leser redirect-adressen og TXT-posten i Neo når SSO er registrert der.

1. Legg redirect-adressen inn på appen under Web, tegn for tegn.
2. Legg TXT-posten inn i DNS for domenet. Verdien gjelder i 7 døgn.

- **Hvem:** agenten legger redirect-adressen inn i Entra. TXT-posten legger den som eier DNS, inn; agenten gir
  verdien.
- **Ferdig når** domenet er verifisert i Neo.
- **Verifiseres:** agenten leser at domenet er verifisert på fanen SSO i Neo (`ui`).

### Prøv innloggingen

Logg inn med én bruker i domenet: åpne Neo i et inkognitovindu, velg «Logg inn med SSO», skriv e-postadressen og logg
inn hos Microsoft.

Uten SCIM blir en bruker i domenet medlem første gang hen logger inn.

- **Hvem:** en bruker i domenet hos kunden.
- **Ferdig når** brukeren lander i Neo som medlem av organisasjonen.
- **Verifiseres:** brukeren logger inn og sier hva hen ser (`bruker`), og agenten ser brukeren blant medlemmene i Neo
  (`ui`).

### Slå på «Kun SSO»

«Kun SSO» stenger passordinnlogging for domenet. Rollene og tilgangsgruppene fra Entra gjelder bare når det er på.

En administrator hos kunden gjør det i Neo:

1. Agenten gir en bruker i domenet tilgangsnivået Administrator i Neo.
2. Administratoren logger inn i Neo med Entra ID.
3. I samme økt slår administratoren på bryteren på kortet «Kun SSO».

Neo slår det bare på når den som gjør det, er logget inn med Entra ID, og minst én administrator har logget inn med
Entra ID. Sjekklista på kortet viser hvilket krav som mangler.

- **Hvem:** en administrator hos kunden, i Neo. Agenten gir tilgangsnivået først.
- **Ferdig når** kortet viser at «Kun SSO» er på.
- **Verifiseres:** agenten leser kortet i Neo (`ui`).

## Provisjoneringen

Stegene for SCIM. De tas når «Kun SSO» er på.

### Slå på provisjoneringen

Agenten slår på SCIM i Neo når «Kun SSO» er på, og leser Tenant URL. Neo viser tokenet én gang.

1. Under Provisioning på appen: sett den til «Automatic», og skriv inn Tenant URL.
2. Lag tokenet i Neo. Personen limer det inn i hvelvet som `entra--scim-token` og i Entra i samme øyeblikk, slik
   [Når et system viser en hemmelighet](../../forvaltning/docs/hvelvet.md#når-et-system-viser-en-hemmelighet) sier.
3. Test tilkoblingen.
4. Mappingene for brukere: hent både `userName` og e-posten (`emails[type eq "work"].value`) fra
   `userPrincipalName`. Er de ulike, blir brukeren opprettet to ganger.
5. Mappingene for grupper: la standardmappingen `objectId` til `externalId` stå. Den kobler gruppene til rollene i Neo.

- **Hvem:** agenten i Neo og i Entra. Tokenet håndterer personen, og agenten ser ikke på skjermen før personen sier at
  det er lagret.
- **Ferdig når** testen av tilkoblingen går gjennom, og mappingene står som over.
- **Verifiseres:** agenten leser svaret på «Test Connection» og mappingene (`ui`).

### Prøv én bruker og start provisjoneringen

1. Prøv én bruker med «Provision on demand». Stegene skal gå gjennom til eksporten.
2. Start provisjoneringen. En prøve for én bruker sender ikke gruppene, og provisjoneringen står stille til den er
   startet.

- **Hvem:** agenten i Entra, med innloggingen til en som har rettighetene.
- **Ferdig når** den første syklusen har gått, og brukerne i de tildelte gruppene står i Neo med rollene gruppene gir.
- **Verifiseres:** agenten leser provisjoneringsloggen i Entra og brukerne med rollene i Neo (`ui`).

### Kjør kontrollrunden

Gjør hver handling i Entra. Agenten kontrollerer resultatet i Neo etter neste syklus.

| Handling i Entra | Forventet i Neo |
|---|---|
| En ny bruker legges i en tildelt gruppe | Brukeren blir medlem, med jobbrollene og tilgangsgruppene gruppen gir |
| En bruker flyttes til en annen gruppe | Rollene fra den første gruppen fjernes, og rollene fra den andre gis |
| En bruker tas ut av alle de tildelte gruppene | Medlemskapet fjernes |
| En bruker deaktiveres | Medlemskapet fjernes, og øktene avsluttes |
| Brukeren aktiveres igjen | Medlemskapet kommer tilbake |

- **Hvem:** agenten i Entra, med innloggingen til en som har rettighetene, og i Neo for kontrollen.
- **Ferdig når** alle fem gir det som står i tabellen.
- **Verifiseres:** agenten leser resultatet av hver handling i Neo etter syklusen, og fører det som bevis (`ui`).

## Valgfritt: testbrukere

Kunden kan prøve løpet på testbrukere i et testunderdomene før de ansatte. Et underdomene av et domene som alt er
verifisert i Entra, trenger ingen ny DNS-post.

Kunden kan også lage to medlemsbrukere i domenet for forvalteren. Gjestebrukere virker ikke, fordi Neo krever at UPN
er i domenet. Med dem prøver forvalteren innloggingen og slår på «Kun SSO» selv. Kunden bestemmer MFA og
tilgangsreglene for dem, og deaktiverer dem når prosjektet er ferdig.

## Verdiene

| Verdien | Hvor | Hemmelig |
|---|---|---|
| Directory (tenant) ID | `entra.tenantId` | Nei |
| Application (client) ID til appen | `entra.sso.clientId` | Nei |
| Domenet de ansatte logger inn med | `entra.domene` | Nei |
| Client secret, med utløpsdato | `entra--sso-client-secret` i hvelvet | Ja |
| Tokenet for provisjoneringen | `entra--scim-token` i hvelvet | Ja |

`entra.tenantId` gjelder alle klientene Entra ID utsteder, også klienten til [Exchange Online](exchange.md) og til
[Documaster](../../documaster/docs/documaster.md) når kunden har valgt Entra ID som utsteder der. Se
[App-registrering i Entra ID](app-registrering.md).

## I Neo

Agenten gjør det i sandkassen i Neo-UI, med brukerens innlogging. Feltene for hemmelighetene fyller personen, slik
[Når et system viser en hemmelighet](../../forvaltning/docs/hvelvet.md#når-et-system-viser-en-hemmelighet) sier.

1. Registrerer SSO under organisasjonens administrasjon, fanen SSO: tenant-ID, klient-ID og domenet. Client secret
   fyller personen. Underdomener av domenet er med.
2. Legger redirect-adressen inn på appen, og gir den som eier DNS, TXT-posten.
3. Verifiserer domenet når TXT-posten er lagt inn.
4. Slår på SCIM når «Kun SSO» er på, og legger Tenant URL inn i Entra. Tokenet håndterer personen.
5. Kobler hver gruppe (Object ID) til jobbrollene og tilgangsgruppene som er avgjort.
6. Kontrollerer kontrollrunden i Neo.

## Når innloggingen er i drift

- En bruker som ikke er provisjonert, kommer ikke inn.
- En bruker som deaktiveres eller tas ut av appen, mister tilgangen med en gang.
- Medlemmer Entra styrer, fjernes i Entra, ikke i Neo.
- Tilgangsnivået i Neo (eier, administrator, medlem) settes i Neo, aldri fra Entra.
- En rolle gitt for hånd i Neo står, også når gruppen som ga den samme rollen, tas bort.
- Tenant, domene og innloggingsoppsettet kan ikke endres før provisjoneringen er slått av.
- Client secret byttes før utløpsdatoen.
- Entra synker i sykluser, så en endring er ikke i Neo med en gang. «Provision on demand» synker én bruker straks.

## Feil som pleier å komme

| Feilen | Årsaken | Rettes med |
|---|---|---|
| `AADSTS50105` ved innlogging | Brukeren er ikke tildelt appen | [Tildel gruppen](#lag-gruppene-og-tildel-dem-til-appen). Det kan ta et minutt før det slår inn |
| «… trenger tillatelse … som bare en administrator kan godkjenne» | Administratorsamtykket mangler | [Samtykket](#gjør-appen-klar-til-innlogging) for `openid` og `profile` |
| `AADSTS50011` | Redirect-adressen i Entra er ikke lik den Neo sender | Kopier den på nytt fra fanen SSO i Neo |
| «Identitetsleverandøren sendte ikke brukernavnet (UPN)» | Claimet `upn` mangler på ID-tokenet | [Legg på claimet](#gjør-appen-klar-til-innlogging) |
| «Microsoft-brukernavnet ditt (UPN) hører ikke til domenet …» | UPN-en ligger utenfor det verifiserte domenet | Endre UPN-en, eller verifiser riktig domene |
| «Du er ikke tildelt Neo i organisasjonens katalog» | Brukeren er ikke provisjonert | Legg brukeren i en tildelt gruppe, og vent på neste syklus |
| «Fant ikke TXT-posten med riktig verdi» | DNS er ikke oppdatert, eller posten har feil navn | Vent noen minutter. Navnet skal ha med underdomenet |
| «Sett opp SSO og verifiser domenet før du slår på SCIM» | Domenet er ikke verifisert | [Legg inn TXT-posten](#legg-inn-redirect-adressen-og-txt-posten), og verifiser domenet i Neo |
| Brukerne er i Neo, men ingen har fått roller | Provisjoneringen er ikke startet, så gruppene er ikke sendt | [Start provisjoneringen](#prøv-én-bruker-og-start-provisjoneringen) |
| Brukeren finnes to ganger i Neo | E-posten i provisjoneringen er en annen enn UPN-en | [Mappingene](#slå-på-provisjoneringen) |
| Medlemmene i en gruppe får ikke rollen | Gruppen er nestet, eller ikke en sikkerhetsgruppe | Legg brukerne inn som direkte medlemmer av en sikkerhetsgruppe |
| Koblingene til roller kan ikke endres, og kortet viser «Krever Kun SSO» | «Kun SSO» er av | [Slå på «Kun SSO»](#slå-på-kun-sso) |
