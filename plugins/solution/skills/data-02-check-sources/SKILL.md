---
name: data-02-check-sources
description: Finner og sjekker kildene for datakartet - kandidatene for hvert datum (Neos register over kilder, nasjonale kataloger, kundens egne kartportaler og tjenester), hver sjekket med et rått kall og et kjent punkt, én valgt per datum, og bruddene i Neo og hos kunden skrevet ned. Bruk når datakartet finnes, før detaljene hentes.
---

# Kildene

Detaljer fra feil kilde hjelper ikke. Kilden finnes og sjekkes først, så hentes detaljene. Et rått kall mot kilden
viser hva den faktisk gir, og avslører en kilde Neo bruker som er flyttet eller borte.

**Inn:** datakartet. **Ut:** `felles/data/kilder.yaml`, og gapene i datakartet. Formen står i README.md i
`felles/data/`.

## For hvert datum

1. **Kandidatene.** Det Neo har i registeret over kilder for kunden, de nasjonale katalogene (for kart: Geonorge), og
   det kunden selv bruker og viser til: kartportalen, nettsidene, tjenestene i kartet til innbyggerne.
2. **Sjekken, med et rått kall per kandidat:** svarer den, har den lagene og feltene, gir den riktig svar på et punkt
   vi kjenner, og stemmer den med en uavhengig kilde. To kilder som sier det samme om samme punkt, er bedre enn én.
3. **Valget:** én kilde per datum, med grunnen. Er kilden kundens egen og offentlig, er den førstevalget.

Et rått kall kjøres med nøklene fra hvelvet, aldri fra en fil, og svaret lagres ikke i repoet når det har
personopplysninger.

## Bruddene

Det som ikke stemmer, skrives som et gap i datakartet med hvor bruddet er:

- **Hos Neo:** en kilde i registeret som peker til en adresse som ikke svarer, et lag som er flyttet, eller en
  egenskap Neo mangler. Det blir et ønske til Neo.
- **Hos kunden:** to av kundens kilder som er uenige, eller en kilde uten eier. Det blir en oppgave hos kunden.
- **I testmiljøet:** en situasjon testmiljøet ikke har. Det blir et hull i datakartet.

## Ferdig når

Hvert datum i kartet har en valgt kilde i `kilder.yaml` med adressen, protokollen, hva den gir, tilgangen og datoen den
ble sjekket, eller et gap med hvor bruddet er. Legg valgene og bruddene fram for personen.
