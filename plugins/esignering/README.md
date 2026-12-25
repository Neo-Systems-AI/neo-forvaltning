# esignering

eSignering hos Digdir, som Posten leverer, som system for Neo. Pluginen har oppskriften for oppsettet hos kunden og
manifestet `forvaltning` leser. Den har ikke et lese-skript: svaret fra Posten står i «Verifiser» på integrasjonen i
Neo.

| Hva | Hvor |
|---|---|
| Oppsettet hos kunden, steg for steg | [`docs/esignering.md`](./docs/esignering.md) |
| Typen i Neo, klienten, verdiene og hemmelighetene | [`neo-plugin.json`](./neo-plugin.json) |

Integrasjonen har typen `ESIGNERING` i Neo. Tjenesteklienten er kundens virksomhetssertifikat, som kunden har med seg
fra en utsteder av virksomhetssertifikater. Hvordan en flyt bruker integrasjonen, står i mønstrene i `solution`.

## Config

```json
"esignering": { "miljo": "test" }
```

## Det kunden må ha selv

- **Tilgang til eSignering** fra Digdir, som avsender.
- **Et eget virksomhetssertifikat** på kundens organisasjonsnummer, for hvert miljø. Sertifikatet blir hos kunden; i
  Neo ligger bare nøkkelen, kryptert.
