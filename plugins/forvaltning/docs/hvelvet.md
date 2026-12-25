# Hvelvet

Azure Key Vault er kanalen for hemmelighetene mellom kunden og forvalteren. En hemmelighet legges i hvelvet i det
øyeblikket den lages, av mennesket som ser den. Ingen hemmelighet går på e-post, i en chat eller i et dokument.
Verdiene som ikke er hemmelige (klient-ID-er, integrasjons-ID-er, scopes, roller, adresser), står i systemets del av
`.claude/neo.config.json`, der oppskriften for systemet sier.

Verdien ligger i hvelvet til den som eier den: kundens hvelv for kundens systemer, og forvalterens hvelv for
testorganisasjonene og testidentitetene forvalteren bygger med.

## Slik virker det

- **Mennesket legger hemmeligheten i hvelvet** under navnet oppskriften oppgir, i formen `<system>--<navn>`, for
  eksempel `entra--sso-client-secret`. Agenten fører personen fram til der systemet viser verdien, og gir kommandoen
  som legger den rett i hvelvet. Agenten ser aldri verdien.
- **Neo får hemmeligheten** ved at personen limer den inn i feltet under integrasjonen i Neo. Agenten fyller ut resten
  fra config-fila og trykker «Verifiser».
- **Kopien i hvelvet** brukes når noe skal byttes, settes opp på nytt eller feilsøkes.
- **Utløpsdatoen settes på hemmeligheten i hvelvet,** ikke i et dokument. Da ser begge parter når den må byttes.
- **Repoet sier bare hvilket hvelv.** Verdien står aldri i en fil. Se [Nøklene i repoet](#nøklene-i-repoet).

## Nøklene i repoet

Repoet sier bare hvilket hvelv nøklene ligger i, én gang, i `.claude/neo.config.json`:

```json
"hvelv": "kv-kunde"
```

- **Et delt hvelv:** testrepoer og demoer deler forvalterens hvelv. Da sier hvert repo et kort navn for seg selv,
  `"nokkelPrefiks": "<repoet>"`, og nøklene står i hvelvet som `<repoet>--<navn>`, for eksempel
  `demo--neo--sandkasse-klient`. Pluginene, CI og `/forvaltning:nokler` bruker det faste navnet som før; prefikset
  legges til bare mot hvelvet. Et kunderepo med kundens eget hvelv har ikke prefikset.
- **Navnene er faste,** i formen `<system>--<navn>`, og pluginene bestemmer dem: hver plugin sier i nøkkelfila hvilke
  den trenger. Det eneste en person velger, er navnet på en Maskinporten-klient, og nøkkelen følger av det
  (`maskinporten--<klient>-nokkel`). README-en til hver plugin sier hvilke nøkler den bruker.
- **Én kommando legger dem inn,** og hvordan står i `/forvaltning:nokler`. Den viser hva pluginene som er på, trenger,
  og om det står i hvelvet, og et menneske legger inn det som mangler uten at verdien vises. Når en plugin eller en
  klient kommer til, kjøres den samme kommandoen igjen.
- **Skriptene henter verdien fra hvelvet for kjøringen,** med personens egen innlogging (`az login`), én gang per
  kjøring. Verdien holdes i minnet, skrives aldri til disk og aldri ut, og er borte når skriptet er ferdig.
- **I CI** har jobbens hemmeligheter de samme navnene, med store bokstaver og `_` (`fiks--integrasjon-passord` →
  `FIKS_INTEGRASJON_PASSORD`), og da brukes de.
- **Personaene har ingen nøkler.** Personen logger inn selv.

## Oppgavene

### Lag hvelvet

Lag et Azure Key Vault i kundens Azure, med tilgangsmodellen Azure RBAC.

Ferdig når hvelvet finnes med Azure RBAC som tilgangsmodell, og kunden har gitt forvalteren navnet på det.

### Inviter forvalterens personer

Inviter forvalterens personer som gjestebrukere i kundens Entra ID. Forvalteren oppgir hvem.

Ferdig når hver av dem har godtatt invitasjonen.

### Gi forvalteren rollen på hvelvet

Gi gjestebrukerne rollen Key Vault Secrets Officer på hvelvet. Rollen lar dem lese og legge inn verdier. Den lar dem
ikke endre tilgangene. Kunden kan fjerne rollen når som helst.

Ferdig når forvalteren har lest og lagt inn en verdi i hvelvet.

## Navnene

Bare hemmelighetene står i hvelvet. Hvor resten står i config-fila, sier tabellen «Verdiene» i hver oppskrift.

| Navn | System |
|---|---|
| `neo--sandkasse-klient` | Maskinklienten i sandkassen |
| `entra--sso-client-secret`, `entra--scim-token` | [Entra ID](../../entra/docs/entra.md#verdiene) |
| `exchange--client-secret` | [Exchange Online](../../entra/docs/exchange.md#verdiene) |
| `documaster--client-secret` | [Documaster](../../documaster/docs/documaster.md#verdiene) |
| `maskinporten--<klient>-nokkel` | [Maskinporten](../../maskinporten/docs/maskinporten.md#verdiene) |
| `fiks--integrasjon-passord`, `fiks--svarinn-passord` | [KS Fiks](../../fiks/docs/fiks.md#verdiene) |
| `altinn--subscription-key` | [Altinn](../../altinn/docs/altinn.md#verdiene) |
