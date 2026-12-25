# Dokumentasjonen

Dokumentasjonen står i pluginen som bruker den, i `docs/` i plugin-mappa, så den følger pluginens versjon når den
installeres. Her er inngangen.

## Mønstrene for god konfig

[Mønstrene](../plugins/solution/docs/monstre/README.md) i pluginen `solution`: grunnreglene, og reglene per flate med
beslutningstabellene. Det som kan sjekkes maskinelt, sjekker `scripts/rules.mjs` i samme plugin, med samme id, på konfigen slik den kjører i et miljø.

## Integrasjonene

Slik settes hvert system opp for Neo, og hver utsteder av klientene integrasjonene logger inn med. Begrepene (system,
integrasjon, klient, utsteder) står i [modellen](../plugins/forvaltning/docs/modellen.md). Oppskriften er lik for alle
kunder. Hver av dem sier hvordan tilgangen sjekkes før
noe bygges, og per steg hvem som gjør det (agenten i nettleseren med brukerens innlogging, agenten med API, eller et
menneske og hvorfor), siden i test og produksjon, hva som fylles ut og leses tilbake, når det er ferdig, og hvordan det
verifiseres. Så verdiene (de som ikke er hemmelige, i config-fila, og hemmelighetene i hvelvet), det som gjøres i Neo,
og hvordan det prøves. Skillen `forvaltning:integrasjoner` går gjennom stegene. Hvor langt én kunde er kommet, står i
kundens eget repo (`integrasjoner/<system>/hos-kunden.md`, med beviset per steg), ikke her.

Først av alt: [hvelvet](../plugins/forvaltning/docs/hvelvet.md) (Azure Key Vault), kanalen for hemmelighetene mellom
kunden og forvalteren.

Det skillene i `forvaltning` har felles under oppsettet (hvordan agenten snakker med personen, pluginene uten
omstart, og hvordan verdiene kommer inn på `main`), står i [Slik går oppsettet](../plugins/forvaltning/docs/oppsettet.md).

Systemene:

| System | Hva det er | Hva Neo bruker det til | Klientene er utstedt av |
|---|---|---|---|
| [KS Fiks](../plugins/fiks/docs/fiks.md) | KS sine fellestjenester: SvarUt, SvarInn og Fiks folkeregister | Sende og motta brev, digital post til innbyggere, og oppslag i Folkeregisteret | Maskinporten og KS Fiks for SvarUt og Folkeregisteret. KS Fiks for SvarInn |
| [Altinn](../plugins/altinn/docs/altinn.md) | Digdirs plattform for skjemaer og meldinger | Innsendingene fra skjemaene, og vedtak og meldinger til innbyggere og virksomheter | Maskinporten |
| [Kontakt- og reservasjonsregisteret](../plugins/krr/docs/krr.md) | Digdirs register over kontaktinformasjon og reservasjoner | Varsling til innbyggere | Maskinporten |
| [Documaster](../plugins/documaster/docs/documaster.md) | Arkivsystem (Noark 5) | Arkivering i bakgrunnen og søk, visning og arkivering for saksbehandlerne | Kundens Entra ID, eller Documasters egen pålogging |
| [eSignering](../plugins/esignering/docs/esignering.md) | Digdirs tjeneste for elektronisk signering | Signering av dokumenter | Kundens virksomhetssertifikat, som kunden har med seg |
| Microsoft 365: [Exchange Online](../plugins/entra/docs/exchange.md) | Microsofts e-post | Felles postbokser inn i innboksen, og sending fra dem | Kundens Entra ID |
| Microsoft 365: [innlogging og brukere](../plugins/entra/docs/entra.md) | Microsofts katalog for brukere og grupper | Innlogging (SSO) og brukerne, rollene og tilgangsgruppene (SCIM) | Kundens Entra ID |

Utstederne:

| Utsteder | Hva det er | Utsteder klienten til |
|---|---|---|
| [Maskinporten](../plugins/maskinporten/docs/maskinporten.md) | Digdirs tjeneste for maskin-til-maskin-tilgang | KS Fiks, Altinn og Kontakt- og reservasjonsregisteret |
| [Kundens Entra ID](../plugins/entra/docs/app-registrering.md) | App-registreringer i kundens tenant | Microsoft 365, og Documaster når kunden velger det |
| [KS Fiks](../plugins/fiks/docs/fiks.md) | Integrasjonens egen klient og mottakersystemet for SvarInn, laget i Fiks forvaltning | KS Fiks |
| [Documasters egen pålogging](../plugins/documaster/docs/documaster.md#klienten-hos-documaster) | Klienter Documaster lager | Documaster, når kunden velger det |

Enhetsregisteret trenger ikke noe oppsett: API-et er åpent, og Neo har ingen integrasjon mot det.

### Rekkefølgen

- **Hvelvet først.** Alle de andre oppgavene legger verdiene sine der.
- **Avtalene først.** Avtalene med KS, Digdir og Skatteetaten har egen behandlingstid. Start dem med en gang; fristene
  regnes fra signeringen.
- **Klienten før integrasjonen.** Integrasjonen trenger klientene sine: Maskinporten-klienten lages før
  integrasjonen for Altinn, KS Fiks og Kontakt- og reservasjonsregisteret, og app-registreringen i Entra ID før
  integrasjonen som bruker den.
- **Tilgangen før bygget.** Hver oppskrift sier hvordan tilgangen sjekkes med systemets eget svar. Et scope som står i
  en liste, er ikke gitt.
- **Prøv ett ledd før det neste slås på,** for eksempel innloggingen før brukerprovisjoneringen. Hvert steg
  verifiseres før det neste, slik «Løkka» i [README-en til `solution`](../plugins/solution/README.md) sier.

### Hvem gjør hva

Kunden eier sin egen systemadministrasjon, og alt lages i kundens navn. Agenten gjør stegene i kundens systemer i
nettleseren med brukerens egen innlogging, eller med API der det finnes. Et menneske gjør det som krever en ekte
identitet, en hemmelighet eller et ja, ferdig forberedt. En hemmelighet håndteres slik [Når et system viser en
hemmelighet](../plugins/forvaltning/docs/hvelvet.md#når-et-system-viser-en-hemmelighet) sier. Integrasjonene i Neo
lager agenten i Neo-UI med brukerens innlogging, og prøver dem med «Verifiser».

Oppskriftene spør ikke om det Neo henter selv, eller om valg som legges inn i Neo, som appene i Altinn-organisasjonen,
meldingstjenestene, forsendelsestypene, postboksene og standard avsender. De valgene tas i arbeidsmøtene.
