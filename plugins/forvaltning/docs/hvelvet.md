# Hvelvet

Azure Key Vault er kanalen for hemmelighetene mellom kunden og forvalteren. En hemmelighet legges i hvelvet i det
øyeblikket den lages, av mennesket som ser den. Ingen hemmelighet går på e-post, i en chat eller i et dokument.
Verdiene som ikke er hemmelige (klient-ID-er, integrasjons-ID-er, scopes, roller, adresser), står i systemets del av
`.claude/neo.config.json`, der oppskriften for systemet sier.

Verdien ligger i hvelvet til den som eier den: kundens hvelv for kundens systemer, og forvalterens hvelv for
testorganisasjonene og testidentitetene forvalteren bygger med.

## Slik virker det

- **Personen gjør steget der et system viser en hemmelighet,** ikke agenten og ikke forvalteren. Det gjelder hver
  hemmelighet et system viser i et skjermbilde, også SCIM-tokenet Neo lager. Slik gjøres det: [Når et system viser en
  hemmelighet](#når-et-system-viser-en-hemmelighet).
- **Agenten fyller ut resten** av integrasjonen i Neo fra config-fila, og trykker «Verifiser» når personen har lagret.
- **Kopien i hvelvet** brukes av skriptene, og når noe skal byttes eller settes opp på nytt. Ingen kommando leser
  verdien ut av hvelvet for å lime den inn et sted.
- **Utløpsdatoen settes på hemmeligheten i hvelvet,** ikke i et dokument. Da ser begge parter når den må byttes.
- **Repoet sier bare hvilket hvelv.** Verdien står aldri i en fil. Se [Nøklene i repoet](#nøklene-i-repoet).

## Når et system viser en hemmelighet

Dette er regelen for hver hemmelighet et system viser i et skjermbilde: et passord i Fiks forvaltning, en client
secret i Entra ID, SCIM-tokenet i Neo. Oppskriftene viser hit.

1. **Agenten forbereder alt,** slik et menneskesteg gis (README-en til `solution`, under «Løkka»): den fyller ut
   skjemaet fram til knappen som lager hemmeligheten, og starter kommandoen som legger den i hvelvet, i en terminal
   personen ser, så den står og venter på verdien:

   ```bash
   node "/<stien til pluginen forvaltning>/scripts/nokler.mjs" sett <navn>
   ```

   Kommandoen leser verdien uten å vise den.
2. **Agenten ber om bare det personen må gjøre,** som nummererte handlinger: trykk på knappen, lim verdien inn i
   terminalen, og si fra. Trenger et annet system den også, er det en handling til, i samme øyeblikk og før
   skjermbildet lukkes: lim den inn i feltet i Neo. SCIM-tokenet går motsatt vei: Neo viser det, og personen limer det
   inn i hvelvet og i Entra ID.
3. **Agenten slutter å se.** Fra den har bedt om handlingene, til personen sier at hemmeligheten er lagret, tar agenten
   ikke skjermbilder og leser ikke siden, med nettleserverktøyene eller på annen måte. Terminalen leser den aldri etter
   at kommandoen er startet, heller ikke når personen har sagt fra.
4. **Personen sier fra** når den er lagret.
5. **Agenten går til siden på nytt før den leser den.** Den navigerer selv til adressen en gang til, så skjermbildet
   med hemmeligheten er borte, og stoler ikke på at personen har lukket det.
6. **Agenten ser at verdien ligger i hvelvet,** med sjekken av nøklene (`nokler.mjs` uten argumenter, som bare viser
   navnene), og verifiserer så steget slik oppskriften sier.

Lukkes skjermbildet før hemmeligheten er lagret, lages en ny. Ingen kommando henter den ut av hvelvet igjen.

## Nøklene i repoet

Repoet sier bare hvilket hvelv nøklene ligger i, én gang, i `.claude/neo.config.json`:

```json
"hvelv": "kv-kunde"
```

- **Et delt hvelv:** testrepoer og demoer deler forvalterens hvelv. Da sier hvert repo et kort navn for seg selv,
  `"nokkelPrefiks": "<repoet>"`, og nøklene står i hvelvet som `<repoet>--<navn>`, for eksempel
  `demo--neo--sandkasse-klient`. Pluginene, CI og `/forvaltning:nokler` bruker det faste navnet som før; prefikset
  legges til bare mot hvelvet. Et kunderepo med kundens eget hvelv har ikke prefikset.
- **Navnene er faste,** i formen `<system>--<navn>`, og pluginene bestemmer dem: hver plugin sier i manifestet sitt (`neo-plugin.json`) hvilke
  den trenger. README-en til hver plugin sier hvilke nøkler den bruker.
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
| `neo--sandkasse-klient` | Maskinklienten i sandkassen (API-klienter i Neo, typen «System») |
| `entra--sso-client-secret`, `entra--scim-token` | [Entra ID](../../entra/docs/entra.md#verdiene) |
| `exchange--client-secret` | [Exchange Online](../../entra/docs/exchange.md#verdiene) |
| `documaster--client-secret` | [Documaster](../../documaster/docs/documaster.md#verdiene) |
| `maskinporten--<klient>-nokkel`, valgfri, bare til feilsøking | [Maskinporten](../../maskinporten/docs/maskinporten.md#verdiene) |
| `fiks--integrasjon-passord`, `fiks--svarinn-passord` | [KS Fiks](../../fiks/docs/fiks.md#verdiene) |
| `altinn--subscription-key` | [Altinn](../../altinn/docs/altinn.md#verdiene) |
