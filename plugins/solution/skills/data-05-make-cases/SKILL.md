---
name: data-05-make-cases
description: Lager sakene og dokumentene for hver datacase i formen kanalen leverer dem - skjemaet eller e-posten med personene fra datacasen, og de syntetiske vedleggene i formatene og variantene scenarioet trenger, med mockene for systemene vi ikke når. Testcasen peker til datacasen. Bruk når fasiten er regnet ut, før testene skrives.
---

# Sakene og dokumentene

Saken skal komme inn slik kanalen leverer den, så runden prøver hele veien fra innboksen og ikke bare
saksbehandlingen.

**Inn:** datacasene med personene og fasiten, og kanalene i spesifikasjonen. **Ut:** saken i datacasen, vedleggene i
`losninger/<losning>/data/dokumenter/`, og mockene. Formen står i README.md i `data/`.

## Saken

- **Formen kanalen leverer:** feltene i skjemaet med verdiene fra datacasen, eller e-posten med emnet og vedleggene.
  Verdiene kommer fra personene og fasiten, aldri skrevet inn på nytt.
- **Variantene scenarioet trenger:** en mangel, et felt med feil, et vedlegg i feil format.

## Dokumentene

Syntetiske vedlegg i de formatene kunden faktisk får (PDF, skannet bilde, Word), med innholdet scenarioet trenger og
navnene fra datacasen. Ingen ekte dokumenter, heller ikke med navnene tatt bort.

## Mockene

For hvert system vi ikke når: svaret systemet ville gitt for personene i casen, i systemets format, og hvor mocken
kobles inn. Mocken følger fasiten.

## Testcasen

Testcasen i `test/testcaser/` peker til datacasen (`data: <case>`) og sier hva som skal skje. Den kopierer ikke
personene eller fasiten.

## Ferdig når

Hver datacase har saken i kanalens form, vedleggene og mockene den trenger, og hver testcase som bruker data, peker til
en datacase som finnes. Legg sakene fram for personen.
