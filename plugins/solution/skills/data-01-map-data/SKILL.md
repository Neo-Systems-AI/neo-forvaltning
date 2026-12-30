---
name: data-01-map-data
description: Lager datakartet for en løsning - verden scenarioene spilles i, forløpet hvert scenario prøver, og hva det krever av data i hvert lag (personene, kundens verden, saken, dokumentene, systemene vi ikke når), slaget for hver verdi (fakta, avledning eller vurdering), kilden og dekningen (ekte, testmiljø, syntetisk, mock eller hull). Bruk når kravene og scenarioene finnes, før kildene og personene letes fram.
---

# Datakartet

En løsning trenger konfig og data for å kunne testes. Datakartet sier hva dataene må være før noen leter etter dem:
for hvert scenario, hva som må finnes, hvor det kommer fra, og hvor det er hull. Det er grunnlaget for en plan over hva
som kan bruke ekte data, og hva som må lages eller mockes.

**Inn:** forståelsen, kravene og scenarioene i løsningen, og kanalene saken kan komme inn gjennom. **Ut:**
`losninger/<losning>/data/datakart.md`. Formen står i README.md i `data/`.

## Verden har et tidspunkt

Testene kjøres mot kunden slik kunden er når de kjøres, ikke da scenarioene ble skrevet. Først i kartet står derfor
tidspunktet for verden (et skoleår, et regelverk i kraft) og det som har endret seg siden scenarioene ble laget: en
skole som er lagt ned, en krets som er flyttet, en regel som er vedtatt. Sjekk det mot kundens egne kunngjøringer før
kartet bygges, ikke bare mot kildene: en kilde kan svare riktig på ett punkt og være utdatert andre steder.

Et scenario som viser til noe som ikke finnes lenger, oversettes til verden nå (den nedlagte skolen byttes med den som
overtok kretsen), så lenge det ikke endrer det scenarioet prøver. Endrer det formålet, er det et hull. Kartet sier
hvilken oversettelse som er gjort.

Det som gjelder alle scenarioene (kundens verden, malene, systemene vi ikke når), står én gang i en tabell for alle,
og bare det som er særskilt for scenarioet, står under det.

## Forløpet hvert scenario prøver

Saksbehandlingen er mer enn søknaden. For hvert scenario: hvilken del av forløpet det prøver (søknaden, innhentingen,
vedtaket, klagen), og utfallet kunden venter. Hver del trenger sine data: innhentingen trenger det som kommer tilbake
(et referat, en uttalelse), og klagen trenger klagen. Til sammen dekker scenarioene hele forløpet; en del ingen prøver,
står som et hull.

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

Verden har et tidspunkt, med endringene siden scenarioene og oversettelsene. Hvert scenario sier forløpet det prøver
og utfallet kunden venter, og har en rad per lag. Hver verdi har slag, kilde og dekning, og hvert hull har det det stopper og hva
som kan lukke det. Er hullet et sjeldent tilfelle testmiljøet ikke har, foreslå å holde det utenfor testen framfor å bruke tid på
å bygge det. Legg kartet og hullene fram for personen, som avgjør hva som mockes, hva som endres og hva som holdes utenfor.
