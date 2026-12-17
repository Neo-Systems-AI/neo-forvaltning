---
name: data-01-map-data
description: Lager datakartet for en løsning - hva hvert scenario krever av data i hvert lag (personene, kundens verden, saken, dokumentene, systemene vi ikke når), slaget for hver verdi (fakta, avledning eller vurdering), kilden og dekningen (ekte, testmiljø, syntetisk, mock eller hull). Bruk når kravene og scenarioene finnes, før kildene og personene letes fram.
---

# Datakartet

En løsning trenger konfig og data for å kunne testes. Datakartet sier hva dataene må være før noen leter etter dem:
for hvert scenario, hva som må finnes, hvor det kommer fra, og hvor det er hull. Det er grunnlaget for en plan over hva
som kan bruke ekte data, og hva som må lages eller mockes.

**Inn:** forståelsen, kravene og scenarioene i løsningen, og designet for kanalene. **Ut:**
`losninger/<losning>/data/datakart.md`. Formen står i README.md i `data/`.

## Lagene

Gå gjennom hvert scenario, lag for lag:

| Laget | Hva det er |
|---|---|
| Personene | Hvem saken handler om og hvem som søker: rollene, og det som må være sant om hver av dem (bostedet, foreldreansvaret, søsken, alderen, adressebeskyttelsen) |
| Kundens verden | Det kunden har eller viser til: skolene, kretsene, kapasiteten, tjenestene, reglene i tall |
| Saken | Det som kommer inn, i formen kanalen leverer det: skjemaet, e-posten, filene |
| Dokumentene | Vedleggene og formatene deres, med variantene scenarioet trenger |
| Systemene vi ikke når | Det saksbehandlingen slår opp i, men som ikke kan kalles fra testmiljøet |

## Slaget for hver verdi

Hver verdi i kartet får ett av tre slag. Slaget sier hvor fasiten kommer fra:

- **Fakta:** en kilde svarer, og verdien kan leses. Fasiten er kildens svar.
- **Avledning:** Neo regner den ut fra fakta (koordinatene, nærmeste skole, avstanden, teksten fra et vedlegg). Fasiten
  er det Neo selv regner ut, holdt opp mot kundens egen referanse der den finnes.
- **Vurdering:** et menneske eller en agent vurderer (barnets beste, utfallet). Den regnes aldri ut på forhånd. Det
  scenarioet venter, står i testcasen og er det testen prøver.

## Dekningen

For hver verdi: **ekte** (en åpen kilde), **testmiljø** (en syntetisk person eller virksomhet i et testmiljø),
**syntetisk** (laget ut fra ekte tall, og merket), **mock** (en tjeneste vi ikke når, med svaret vi lager) eller
**hull** (ingen vei ennå). Et hull står med det det stopper og hva som kan lukke det: en ny kilde, et ønske til Neo,
eller at scenarioet endres. Ingen verdi lages slik at den motsier det et testmiljø sier om samme person, fordi
oppslagene i saksbehandlingen henter det som står der.

## Ferdig når

Hvert scenario har en rad per lag, hver verdi har slag, kilde og dekning, og hvert hull har det det stopper og hva
som kan lukke det. Legg kartet og hullene fram for personen, som avgjør hva som mockes og hva som endres.
