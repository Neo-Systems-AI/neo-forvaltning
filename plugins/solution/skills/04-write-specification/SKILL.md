---
name: 04-write-specification
description: Skriver spesifikasjonen av en løsning fra kravene, research og datakartet, med veiviseren og arbeidsflaten i sentrum - saksbehandlerens vei gjennom saken steg for steg, med det hun leser, gjør og fører på hvert steg, der dataene og innsikten brukes - og valgene som former resten (grunnlaget, sakene og variantene, kanalene, delingen av arbeidet, integrasjonene med menneskestegene de krever, og det felles). Spesifikasjonen er utgangspunktet for løkka, ikke et design som godkjennes. Bruk når kravene og datakartet er skrevet, før testplanen og konfigen.
---

# Spesifikasjonen

Spesifikasjonen sier hva løsningen er for den som skal bruke den: veien gjennom saken, og de få valgene som former alt
oppsettet etterpå. Den skrives før testplanen og konfigen, og skrives om når løkka viser noe annet. Den er et
utgangspunkt: valgene avgjøres med bevis fra rundene, ikke ved å se på designet.

**Inn:** kravene, forståelsen og kildene, datakartet med fasiten (hvilke data som finnes, hvor de kommer fra og hva som
kan regnes), det som er felles, oppskriftene i `${CLAUDE_PLUGIN_ROOT}/docs/oppskrifter/`, og mønstrene for god konfig i
`${CLAUDE_PLUGIN_ROOT}/docs/monstre/` (les `grunnregler.md`, beslutningstabellene øverst i flatene, og `03-veiviser.md`
helt). **Ut:** spesifikasjonen i `design/` i løsningen, valgene som gjelder på tvers i `felles/design/`, og
`losning.yaml` (hva løsningen bygger på og hvilke integrasjoner den bruker).

## Veien gjennom saken

Veiviseren er hovedregelen: hver sakstype med saksbehandling har en, og den er hovedarbeidet. Den skrives først, fordi
det er den som gjør at objektene gir mening for brukeren. Objektene (statusene, feltene, saksdataene, oppgavene,
flytene) skrives etterpå, hvert med plassen sin i et steg.

For hvert steg, fra saken kommer inn til den er avgjort og sendt:

- **Jobben,** i én setning, som tittelen på steget.
- **Det hun leser:** hvilke fakta, fra hvilken kilde i datakartet, og hva Neo har regnet ut. Der research fant noe som
  avgjør (en praksis, en vurdering i loven, et punkt i kundens rutine), står det ved steget det brukes.
- **Det hun gjør:** vurderingen, valget eller handlingen, og hva Neo gjør når hun gjør det.
- **Det hun fører:** det som står igjen på saken etterpå, og hvem som leser det videre.
- **Når steget er ferdig:** betingelsen over sakens data.
- **Hullene:** det dataene ikke kan gi (et oppslag uten entydig svar, en kilde som er nede), og hva hun da møter.

En sakstype uten behandling (en logg, en kø som fordeles videre) har ingen veiviser, og grunnen står i spesifikasjonen.

## Valgene

| Valget | Spørsmålet |
|---|---|
| Grunnlaget | Bygger løsningen på en standardløsning fra Neo med versjon, som tilpasses, eller bygges den fra bunnen? |
| Sakene og variantene | Hva er én sak, og hva skiller variantene: én sakstype med et variantfelt, eller flere sakstyper? |
| Kanalene | Hvordan kommer saken inn (skjema, e-post, Altinn, et annet system), og hvordan går svar og dialog ut? |
| Delingen av arbeidet | Hva gjør flyten, hva forbereder agenten, og hva avgjør et menneske, steg for steg? |
| Integrasjonene | Hvilke systemer løsningen snakker med, hva den trenger fra hvert, og hvilke steg som må gjøres for å koble dem til, og av hvem |
| Det felles | Hva som hører hjemme i `felles/` fordi flere løsninger bruker det: felt, statussett, innboks-tagger, KI for hele org-en, team og roller, tilgang, skrivereglene, innsikten |

## Slik gjør du det

1. **Les kravene, forståelsen og datakartet som en helhet.** Hvilke krav trekker i hver sin retning, hvilke valg
   avgjør mange krav samtidig, og hvor møter dataene saksbehandleren?
2. **Skriv veien gjennom saken** som over, per sakstype. Hvert krav har et sted i veien, eller står som noe som skjer
   uten et menneske (i inntaket, i en flyt), med grunnen.
3. **Finn oppskriftene som passer.** Gå gjennom «Når den passer» i oppskriftene mot kravene, og skriv hvilke løsningen
   bygger på og hvorfor. «Grunnoppsettet for en sakstype» gjelder alltid. En kombinasjon som virker, og som ingen
   oppskrift har, foreslås som en ny oppskrift etter løkka.
4. **Sjekk det som finnes.** Finnes en standardløsning fra Neo for prosessen, er den utgangspunktet: tilpass den, og
   bygg bare det som skiller kunden. En løsning som bygger på en standard, er en full kopi av filene med versjonen
   notert: Neo krever hele fila. Finnes noe i `felles/` alt, brukes det.
5. **Bestill menneskestegene nå.** For hver integrasjon: det som må gjøres før løsningen kan prøves (en klient i
   Maskinporten, et scope som velges i et annet system, en rolle eller tilgang hos leverandøren, en nøkkel i hvelvet,
   et abonnement), hvem som gjør det, og hva som beviser at det er gjort. Et menneske gjør bare det som krever en ekte
   identitet, en hemmelighet eller brukerens ja; resten gjør agenten selv. Kommer de fram først i runden, stopper
   løkka der. Team og roller i Neo er miljø, ikke konfig: spesifikasjonen sier hvilke som trengs og hva de skal kunne.
6. **Ta valgene** med det kravene og mønstrene sier, og skriv grunnen. Et valg som bryter en grunnregel, sier hvorfor.
   Det som er usikkert, skrives som en hypotese testplanen prøver, ikke som et spørsmål som stopper arbeidet.
7. **Skriv spesifikasjonen som tilstand** i `design/`: veien, valgene, hvorfor, og kravene de dekker. Diskusjonen står
   i PR-en. **Et avvik fra en regel i mønstrene** er et item med regelens id og grunnen, så sjekken ikke melder det
   på nytt:

   ````markdown
   ## to-sakstyper To sakstyper med samme navn i overgangen

   ```yaml
   avvik: navn-er-nokkelen
   fil: case-types/eksempel.yaml     # når avviket gjelder én fil i oppsett/
   grunn: Den gamle og den nye står side om side til de gamle sakene er avsluttet.
   ```
   ````
8. **Oppdater `losning.yaml`** med grunnlaget (`bygger-pa`: egen, eller en standardløsning med versjon) og
   integrasjonene. Grunnlaget kreves når løsningen går ut av `utkast`. En integrasjon løsningen bruker, får sin mappe i
   `integrasjoner/` om den ikke finnes.

## Regler

- **Fra kravene og brukeren, ikke fra dagens prosess.** Et valg som bare gjenskaper hvordan det gjøres i dag, trenger
  et krav bak seg.
- **Veiviseren først, objektene etterpå.** Et objekt uten en plass i et steg trenger en grunn.
- **I et repo for standardløsninger** er det ingen kunde: `felles/` er det flere standardløsninger deler, og har ikke
  `kilder/` eller `forstaelse/`. Et felles valg bygger på kravene i `felles/krav/`, som viser til forståelsen i en
  løsning.
- **Neos standard holder** der kravene ikke sier noe annet. Et avvik fra standarden er et valg som skal begrunnes.
- **Det som ikke har en form i Neo, finnes ikke i repoet.** Et steg i Neo utenfor filene står i kravet det
  oppfyller (`blir: { steg, hvorfor }`), ikke i en egen fil. I sandkassen gjør agenten det med brukerens innlogging.
- **Ikke spekuler i hva Neo kan.** Er du usikker på om Neo har noe, sjekk det i miljøet eller dokumentasjonen, eller
  skriv det som en hypotese.

## Personen avgjør

Det bare kunden kan avgjøre, og det som ikke kan gjøres om: grunnlaget, kanalene ut til innbyggerne, og menneskestegene
hos kunden som krever en ekte identitet, en hemmelighet eller kundens ja. Resten avgjøres i løkka, med funnene og bevisene fra rundene.

## Ferdig når

Hver sakstype har veien gjennom saken eller en grunn til at den ikke har det, hvert krav har et sted i veien eller en
grunn, hvert valg i tabellen er tatt eller sagt at ikke gjelder, menneskestegene er bestilt med hvem og bevis, og
`losning.yaml` sier hva løsningen bygger på og hvilke integrasjoner den bruker.
