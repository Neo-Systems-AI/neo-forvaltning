# KS Fiks

Neo bruker tre av KS sine fellestjenester:

- **SvarUt** til å sende brev, og digital post til innbyggere.
- **SvarInn** til å motta forsendelser.
- **Fiks folkeregister** til oppslag i Folkeregisteret.

KS Fiks er ett system med to typer integrasjon i Neo. Hver har to klienter:

| Typen i Neo | Tjenestene | Tjenesteklienten | Tilleggsklienten |
|---|---|---|---|
| `KS_FIKS` | SvarUt og Fiks folkeregister | Kundens KS Fiks-klient, som [Maskinporten](../../maskinporten/docs/maskinporten.md) utsteder, med scopet `ks:fiks` | Integrasjonen i Fiks forvaltning: ID-en og servicepassordet |
| `SVARINN` | SvarInn | Mottakersystemet i Fiks forvaltning, med nøkkelen Neo lager og sertifikatet kunden laster opp | Mottakersystemet, med service-passordet |

KS Fiks utsteder selv integrasjonen og mottakersystemet, i Fiks forvaltning. Stegene for dem står under hver type.

Avtalene med KS og Skatteetaten har egen behandlingstid. Start dem med en gang.

## Hvem gjør hva

Agenten gjør stegene i Fiks forvaltning i nettleseren, innlogget som administratoren for organisasjonen, og prøver
tjenestene med `/fiks:api`. Et menneske signerer avtalene, og legger passordene i hvelvet. Hvem som logger inn i Fiks
forvaltning, følger identiteten i personaen (`fiks-forvaltning` i `test/personaer/`), slik
[Innloggingen i et system](../../forvaltning/docs/oppsettet.md#innloggingen-i-et-system) sier. Organisasjonen er den KS
Fiks-klienten hører til, og agenten leser organisasjonen Fiks forvaltning viser etter innloggingen.

**I test** sier KS dette: organisasjonsnummeret i Maskinporten-tokenet er virksomhetens eget, fra Enhetsregisteret, og
det samme nummeret er autorisert organisasjon på integrasjonen. Tilgangen til testmiljøet, og en testorganisasjon i
Fiks forvaltning når kunden ikke har en, ber kunden KS om på fiks@ksdigital.no. Har kunden testbrukere i ID-porten,
sendes de med. Testbrukere KS gir, logger inn med MinID i ID-porten, så de føres som `egen`. Mangler personaen, spør
agenten hvem hos kunden som har tilgangen til Fiks forvaltning i test, ikke om et nummer.

| Siden | Test | Produksjon |
|---|---|---|
| Fiks forvaltning | <https://forvaltning.fiks.test.ks.no> | <https://forvaltning.fiks.ks.no> |
| Tilgangsstyringen i Altinn, for delegeringene | <https://tt02.altinn.no> | <https://www.altinn.no> |

## Tilgangen

Sjekkes før integrasjonen lages, med svaret fra Fiks og Maskinporten selv.

| Tilgangen | Sjekken | Mangler den |
|---|---|---|
| Avtalen med KS Digital, med vedleggene | Agenten ser SvarUt, SvarInn og Fiks register for organisasjonen i Fiks forvaltning | [Signer avtalen](#signer-avtalen-med-ks-digital) |
| `ks:fiks` er gitt kunden | `/maskinporten:api token fiks --scope "ks:fiks"` gir et token. `invalid_scope` betyr at KS ikke har gitt tilgangen | [Få tilgang til `ks:fiks`](#få-tilgang-til-ksfiks) |
| Skatteetaten har gitt tilgang til Folkeregisteret | Agenten ser i Fiks register at Fiks folkeregister kan settes opp for organisasjonen | [Be Skatteetaten om tilgang](#be-skatteetaten-om-tilgang-til-folkeregisteret) |
| Rollen gir opplysningene løsningene trenger | Agenten leser opplysningene på rollen i Fiks register, og slår opp en syntetisk person med delene løsningene bruker: `/fiks:api folkeregister person <fnr> --part <delene> --rolle <id>`. En del som mangler i svaret, er ikke i rollen | [Sett opp Fiks folkeregister](#sett-opp-fiks-folkeregister) med en rolle som har dem |

Hvilke deler løsningene trenger (for eksempel `familierelasjon`), står i datakartet og kravene. En rolle som er for
smal, gir svar uten feil, bare uten opplysningene.

## SvarUt og Fiks folkeregister

Stegene for integrasjonen av typen `KS_FIKS`. Klienten lages først, slik
[Maskinporten](../../maskinporten/docs/maskinporten.md#oppgavene) sier.

### Signer avtalen med KS Digital

Signer hovedavtalen med KS Digital, med tjenestevedleggene for SvarUt, SvarInn og Fiks folkeregister.

- **Hvem:** en som kan forplikte kunden.
- **Ferdig når** avtalen og de tre vedleggene er signert.
- **Verifiseres:** agenten ser tjenestene for organisasjonen i Fiks forvaltning (`ui`). Før det er satt opp, bekrefter
  brukeren at avtalen er signert, med datoen (`bruker`).

### Be Skatteetaten om tilgang til Folkeregisteret

Be Skatteetaten om tilgang til Folkeregisteret, og godkjenn vilkårene.

- **Hvem:** et menneske hos kunden, overfor Skatteetaten.
- **Ferdig når** Skatteetaten har gitt tilgangen.
- **Verifiseres:** brukeren bekrefter vedtaket fra Skatteetaten, med datoen og hjemmelen (`bruker`). Oppslaget under
  [Slik prøves det](#slik-prøves-det) viser at tilgangen virker.

### Få tilgang til `ks:fiks`

1. Be KS om tilgang til `ks:fiks` for organisasjonsnummeret KS Fiks-klienten hører til, på fiks@ksdigital.no, og si
   om det gjelder test, produksjon eller begge.
2. Legg `ks:fiks` på KS Fiks-klienten i Maskinporten når tilgangen er gitt.

- **Hvem:** et menneske sender e-posten. Agenten skriver den ferdig, med organisasjonsnummeret og miljøene, og legger
  scopet på klienten etterpå.
- **Ferdig når** «Hent status» i Neo viser at `ks:fiks` er på klienten.
- **Verifiseres:** `/maskinporten:api token fiks` innvilger `ks:fiks` (`api`).

### Sett opp organisasjonen og SvarUt-kontoen

I Fiks forvaltning:

1. Sett opp organisasjonen.
2. Lag en SvarUt-konto.

- **Hvem:** agenten i nettleseren, innlogget som administratoren for organisasjonen.
- **Leser tilbake:** ID-en til kontoen til `fiks.svarutKonto`.
- **Ferdig når** kontoen finnes, og ID-en står i config-fila.
- **Verifiseres:** agenten åpner kontoen på nytt og leser ID-en av siden (`ui`).

### Lag integrasjonen

I Fiks forvaltning:

1. Lag integrasjonen på SvarUt-kontoen, med kundens organisasjonsnummer som autorisert organisasjon og KS Fiks-klienten.
2. Gi integrasjonen tilgang til å sende.
3. Lag passordet til integrasjonen.

- **Hvem:** agenten lager integrasjonen, innlogget som administratoren. Passordet lager personen, slik
  [Når et system viser en hemmelighet](../../forvaltning/docs/hvelvet.md#når-et-system-viser-en-hemmelighet) sier, under navnet `fiks--integrasjon-passord`. Agenten har integrasjonen i Neo åpen først, så personen limer
  passordet inn i hvelvet og i Neo i samme øyeblikk.
- **Fyller ut:** klient-ID-en fra `maskinporten.klienter.fiks.clientId`, og organisasjonsnummeret.
- **Leser tilbake:** integrasjons-ID-en til `fiks.integrasjon`. Det er ID-en Fiks forvaltning viser for integrasjonen,
  ikke klient-ID-en fra Maskinporten.
- **Ferdig når** integrasjonen kan sende fra kontoen, ID-en står i config-fila, og passordet står i hvelvet.
- **Verifiseres:** `/fiks:api svarut forsendelsestyper` svarer 200 (`api`). Det prøver tokenet, integrasjons-ID-en og
  passordet samlet.

### Sett opp Fiks folkeregister

Under Fiks register i Fiks forvaltning:

1. Sett opp Fiks folkeregister.
2. Lag en rolle med hjemmel, og bare de opplysningene som trengs.
3. Gi integrasjonen tilgang til rollen.

Hvilke opplysninger rollen skal ha, avgjøres i arbeidsmøtene.

- **Hvem:** agenten i nettleseren, med innloggingen til administratoren.
- **Fyller ut:** hjemmelen og opplysningene som er avgjort.
- **Leser tilbake:** ID-en til rollen til `fiks.folkeregisterRolle`.
- **Ferdig når** integrasjonen har tilgang til rollen, og ID-en står i config-fila.
- **Verifiseres:** `/fiks:api folkeregister person <fnr> --part <delene>` for en syntetisk person fra Tenor gir hver
  del løsningene trenger (`api`).

### Deleger Folkeregisteret til KS

Deleger i Altinn, under Maskinportenadministrasjon, til KS (971 032 146) for Folkeregister-API-et «på vegne av». Den
som delegerer, trenger tilgangspakken «Delegerbare Maskinporten scopes».

Hvilket API som delegeres, med eller uten hjemmel, avklares med KS først.

- **Hvem:** agenten i tilgangsstyringen i Altinn, med innloggingen til den som har tilgangspakken.
- **Ferdig når** delegeringen står i Altinn.
- **Verifiseres:** agenten leser delegeringen til KS i tilgangsstyringen (`ui`), og oppslaget i Folkeregisteret svarer
  (`api`).

## SvarInn

Steget for integrasjonen av typen `SVARINN`. Innboksen for forsendelsene lager Neo sammen med integrasjonen.

### Bestill mottakersystemet for SvarInn

1. Bestill et mottakersystem for SvarInn hos KS.
2. Lag service-passordet.
3. Last opp sertifikatet Neo lager, på fanen Service.

- **Hvem:** et menneske bestiller hos KS. Agenten laster opp sertifikatet, med innloggingen til administratoren.
  Passordet lager personen, slik [Når et system viser en hemmelighet](../../forvaltning/docs/hvelvet.md#når-et-system-viser-en-hemmelighet) sier, under navnet `fiks--svarinn-passord`, og limer det inn i Neo i samme
  øyeblikk.
- **Leser tilbake:** ID-en til mottakersystemet til `fiks.svarinnMottakersystem`.
- **Ferdig når** mottakersystemet har service-passordet og sertifikatet, ID-en står i config-fila, og passordet står i
  hvelvet.
- **Verifiseres:** `/fiks:api svarinn liste` svarer 200 (`api`). Det prøver ID-en og passordet. Sertifikatet prøves når
  en forsendelse tas imot (under [Slik prøves det](#slik-prøves-det)).

## Digital post til innbyggere

Uten disse stegene sender SvarUt til Altinn i stedet for til innbyggerens digitale postkasse.

### Gjør klar til digital post

1. Send skjemaet til Digdir, og godkjenn bruksvilkårene i Samarbeidsportalen.
2. Deleger i Altinn til KS (971 032 146): «Delegere rettighet til å sende DPI-meldinger på vegne av virksomheten».
3. Slå på «Digital postkasse til innbyggere» for SvarUt-kontoen i Fiks forvaltning.
4. Gjennomfør en ROS-analyse.

- **Hvem:** et menneske for skjemaet, vilkårene og ROS-analysen. Agenten gjør delegeringen og slår på innstillingen.
- **Ferdig når** alle fire er gjort.
- **Verifiseres:** agenten leser delegeringen i Altinn og innstillingen på kontoen (`ui`). Brukeren bekrefter skjemaet
  og ROS-analysen (`bruker`). En forsendelse til en syntetisk person med digital postkasse ender ikke som
  `SENDT_ALTINN` i `/fiks:api svarut status <id>` (`api`).

## Verdiene

| Verdien | Hvor | Hemmelig |
|---|---|---|
| Miljøet (`test` eller `produksjon`) | `fiks.miljo` | Nei |
| Klienten i Maskinporten | `fiks.klient` (et navn under `maskinporten.klienter`) | Nei |
| ID-en til integrasjonen | `fiks.integrasjon` | Nei |
| ID-en til SvarUt-kontoen | `fiks.svarutKonto` | Nei |
| ID-en til rollen i Fiks register | `fiks.folkeregisterRolle` | Nei |
| ID-en til mottakersystemet for SvarInn | `fiks.svarinnMottakersystem` | Nei |
| Passordet til integrasjonen | `fiks--integrasjon-passord` i hvelvet | Ja |
| Service-passordet til mottakersystemet | `fiks--svarinn-passord` i hvelvet | Ja |

Klient-ID-en og scopene til KS Fiks-klienten står hos utstederen, i `maskinporten.klienter.fiks`, se
[Maskinporten](../../maskinporten/docs/maskinporten.md#verdiene). Sertifikatet for SvarInn er offentlig; den private
nøkkelen blir i Neo og står ikke i hvelvet.

## I Neo

Agenten gjør det i sandkassen i Neo-UI, med brukerens innlogging. Integrasjonene godtar ikke maskinklienten.

1. Registrerer KS Fiks-klienten i Neo, se [Maskinporten](../../maskinporten/docs/maskinporten.md#i-neo).
2. Lager integrasjonen av typen `KS_FIKS` med navnet pekeren i `oppsett/` har, med klienten, integrasjons-ID-en, kontoen
   og rollen fra config-fila. Feltet for passordet fyller personen, da passordet lages i Fiks forvaltning.
3. Lager integrasjonen av typen `SVARINN` med ID-en til mottakersystemet. Neo lager sertifikatet; agenten laster det opp i Fiks
   forvaltning. Feltet for passordet fyller personen, da passordet lages.
4. Trykker «Verifiser» på hver integrasjon, og fører svaret som bevis.

## Slik prøves det

Hver tjeneste prøves med det Fiks selv svarer, og så i Neo:

| Tjenesten | Fiks selv | I Neo |
|---|---|---|
| SvarUt | `/fiks:api svarut forsendelsestyper` svarer 200 | «Verifiser» på integrasjonen er grønn, og en forsendelse til en testmottaker får status i `/fiks:api svarut status <id>` |
| Fiks folkeregister | `/fiks:api folkeregister person <fnr> --part <delene>` gir delene for en syntetisk person | Et oppslag i en flyt gir de samme opplysningene |
| SvarInn | `/fiks:api svarinn liste` svarer 200 | En forsendelse sendt til mottakersystemet i test kommer inn i Neo, og er borte fra `svarinn liste` |

Svarer Fiks riktig mens Neo er rød, er feilen i Neo: før den som et funn til forvalteren, med begge svarene.
