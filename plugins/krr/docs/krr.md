# Kontakt- og reservasjonsregisteret

Neo slår opp kontaktinformasjonen og reservasjonen til innbyggere i Kontakt- og reservasjonsregisteret (KRR) før
varsling. Oppslaget bruker kundens KRR-klient i [Maskinporten](../../maskinporten/docs/maskinporten.md).

Tilgangen har egen behandlingstid hos Digdir. Start med en gang.

## Hvem gjør hva

Et menneske søker om tilgangen hos Digdir. Agenten legger scopene på klienten i Samarbeidsportalen med brukerens
innlogging, og prøver oppslaget med `/krr:api`. Identiteten for Samarbeidsportalen står i personaene i
`test/personaer/` (`samarbeidsportalen`).

## Tilgangen

Sjekkes før klienten registreres i Neo, med svaret fra Maskinporten og KRR selv.

| Tilgangen | Sjekken | Mangler den |
|---|---|---|
| Digdir har gitt kunden tilgang til registeret | `/maskinporten:api token krr --scope "krr:global/kontaktinformasjon.read"` gir et token. `invalid_scope` betyr at tilgangen ikke er gitt | [Søk om tilgang](#søk-om-tilgang-til-registeret) |
| Oppslaget gir svar | `/krr:api person <fnr>` for en syntetisk person fra Tenor gir kontaktinformasjonen eller reservasjonen | Se feilen i svaret, og [scopene](#legg-scopene-på-krr-klienten) |

## Oppgavene

### Søk om tilgang til registeret

1. Send informasjonsskjemaet for Kontakt- og reservasjonsregisteret til Digdir.
2. Begrunn bruken etter retningslinjene.
3. Godkjenn bruksvilkårene.
4. Gjennomfør en ROS-analyse.

- **Hvem:** et menneske hos kunden. Agenten skriver begrunnelsen ferdig fra kravene og prosessene den gjelder.
- **Ferdig når** Digdir har gitt tilgangen.
- **Verifiseres:** tokenet med scopet under [Tilgangen](#tilgangen) (`api`).

### Legg scopene på KRR-klienten

Legg disse på KRR-klienten i Maskinporten når tilgangen er gitt:

- `krr:global/kontaktinformasjon.read`
- `krr:global/digitalpost.read`

Slik gjøres det:

- **Hvem:** agenten i Samarbeidsportalen, slik [Maskinporten](../../maskinporten/docs/maskinporten.md#legg-scopene-på-klienten) sier.
- **Fyller ut:** scopene fra `maskinporten.klienter.krr.scopes`. Klienten KRR bruker, står i `krr.klient`.
- **Ferdig når** «Hent status» i Neo viser at scopene er på klienten.
- **Verifiseres:** `/maskinporten:api token krr` innvilger begge (`api`), og `/krr:api person <fnr>` svarer for en
  syntetisk person (`api`).

### Registrer et varslingspunkt

Registrer et varslingspunkt hos Digdir.

- **Hvem:** et menneske hos kunden, overfor Digdir.
- **Ferdig når** varslingspunktet er registrert.
- **Verifiseres:** brukeren bekrefter registreringen fra Digdir, med datoen (`bruker`). Ingen API viser den.

## Verdiene

| Verdien | Hvor | Hemmelig |
|---|---|---|
| Miljøet (`test` eller `produksjon`) | `krr.miljo` | Nei |
| Klienten i Maskinporten | `krr.klient` (et navn under `maskinporten.klienter`) | Nei |
| Klient-ID-en og scopene til KRR-klienten | `maskinporten.klienter.krr`, se [Maskinporten](../../maskinporten/docs/maskinporten.md#verdiene) | Nei |

## I Neo

Agenten gjør det i sandkassen i Neo-UI, med brukerens innlogging. Integrasjonene godtar ikke maskinklienten.

1. Registrerer KRR-klienten i Neo, se [Maskinporten](../../maskinporten/docs/maskinporten.md#i-neo).
2. Lager integrasjonen med typen og navnet pekeren i `oppsett/` har.
3. Trykker «Hent status» på klienten og «Verifiser» på integrasjonen, og fører svarene som bevis.

## Slik prøves det

«Hent status» i Neo for KRR-klienten. «Virksomheten har ikke tilgang» betyr at Digdir ikke har gitt tilgangen ennå.
Svarer `/krr:api person <fnr>` mens Neo er rød, er feilen i Neo: før den som et funn til forvalteren.
