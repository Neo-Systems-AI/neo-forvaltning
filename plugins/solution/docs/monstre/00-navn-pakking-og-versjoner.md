# Navn, pakking og versjoner

Reglene som gjelder alle flatene: hva objektene i oppsettet heter, hvordan de ligger som filer i `oppsett/`, hvordan
det Neo leverer tas inn, hvordan en endring kommer fra sandkassen til produksjonen, og hvordan oppsettet prøves før det
er i bruk. Les denne før de andre filene: navnet er det vanskeligste å endre etterpå.

Filene peker på hverandre med navn (`ref:<type>:<navn>`). De gjennomføres i kundens sandkasse etter en godkjent PR, og
kunden promoterer fra sandkassen til produksjonen i Neo. Oppsettet kan like gjerne endres i Neo; reglene
gjelder likt, og det som er endret i Neo, tas inn i repoet før neste plan (`endringer-i-neo-tas-inn`).

## Kortversjonen

| Spørsmålet | Et ja betyr | Regelen |
|---|---|---|
| Peker en fil på objektet? | Bestem navnet først, og endre det ikke etterpå | `navn-er-nokkelen` |
| Bruker flere løsninger det (et felt uten sakstype, et statussett, en innboks-tagg)? | Én felles fil i `oppsett/` | `felles-er-en-fil` |
| Peker en flyt på det? | Det finnes som fil i `oppsett/`, eller er satt opp i Neo før gjennomføringen | `oppsettet-har-det-flyten-peker-pa` |
| Er noe endret i Neo (i UI, en katalogløsning, en ny versjon)? | Tas inn i `oppsett/` før neste plan | `endringer-i-neo-tas-inn` |
| Er det noe Neo ikke skriver som fil (søk, integrasjon, postboks, medlemmer i tilgangsgruppene)? | Et steg i Neo, i sandkassen, og promoteres | `endre-i-sandboxen` |
| Er organisasjonen i bruk? | Endringen gjennomføres og prøves i sandkassen, og promoteres | `endre-i-sandboxen`, `test-i-sandboxen` |
| Er en ny flyt gjennomført eller promotert? | Les gapene og aktiver | `flyter-lander-som-utkast` |
| Skal en publisert hendelsestype endres? | Legg til felt, eller lag en ny type | `hendelsestypen-brytes-ikke` |

## Navngiving

Navnene per objekt, og hvor regelen står:

| Objekt | I oppsettet | Navnet | Regelen |
|---|---|---|---|
| Sakstype | `caseType` | Tingen saken gjelder, i entall | `01-sakstype.md#navn-og-slug` |
| Status | `caseType` (statusvalget) | Tilstanden saken har nådd | `02-status.md#stabile-statusnavn` |
| Felt | `customFieldDefinition` | `<prefiks>_<hva>` og kundens etikett | `05-felt-og-saksdata.md#prefiks-per-sakstype` |
| Flyt | `workflow` | «<Sakstype> — <hva flyten gjør>» | `navn-sakstype-forst` |
| Strøm | `stream` | «<Sakstype> — <hva som kommer inn>» | `navn-sakstype-forst` |
| Skjema | `form` | «<Sakstype> — <hva det spør om>» | `navn-sakstype-forst`, `10-skjema-og-innboks.md#skjema-navn-og-versjon` |
| Instruks | `instruction`, `caseRunInstruction` | «<Hva> — <sakstype>» | `navn-innholdet-forst` |
| Dokumentmal | `documentTemplate` | «<Hva> — <sakstype>» | `navn-innholdet-forst` |
| Saksdatamal | `caseDataTemplate` | «<Hva> — <sakstype>», kort etikett | `navn-innholdet-forst`, `05-felt-og-saksdata.md#etikett-og-beskrivelse` |
| Hendelsestype | `flowEventType` | `objekt.handling` | `navn-hendelse-objekt-handling` |
| Oppgavesett | `taskTemplateSet` | Sakstypens navn | `navn-oppgavesett` |
| Visning | `savedView` | «<Sakstype> — <utvalg>» | `12-visninger.md#sakstype-i-navnet` |
| Søk | `organizationSearch` | Det medlemmet søker i | `17-sok.md#sok-navn-er-kilden` |
| Tilgangsgruppe | (`Team`) | Sakstypen og jobben | `14-tilgang.md#gruppa-har-alle-som-ma-lese` |

Tankestreken i navnene er en del av navneformen; den skiller sakstypen fra resten i lister der alt står samlet.

## navn-er-nokkelen Bestem navnet før første gjennomføring, og ikke endre et navn noe finner objektet på

```yaml
id: navn-er-nokkelen
klasse: felle
gjelder: [caseType.name, workflow.name, stream.name, form.name, instruction.name, caseRunInstruction.name, documentTemplate.name, caseDataTemplate.name, flowEventType.name, taskTemplateSet.name, savedView.name, customFieldDefinition.name]
krever: [07-flyt.md#flyt-identitet-er-id]
opphav: skrevet
sjekkes: maskinelt
```

- **Gjør:** Bestem navnet på hvert objekt før det gjennomføres i sandkassen første gang. Velg navn som ikke kolliderer
  med det kunden har fra før, med prefikset og sakstypen i navnet. Endre det som vises (etiketten, beskrivelsen) når
  kunden vil ha et annet ord.
- **Ikke gjør:** Ikke gi nytt navn til en status, et felt eller en hendelsestype som er i bruk. Ikke bruk samme navn på
  to objekter av samme type hos samme eier.
- **Hvorfor:** Filene peker på hverandre med navnet (`ref:caseDataTemplate:Arkiv`), og planen finner objektet i Neo på
  navnet. Får et objekt nytt navn, peker filene på et som ikke finnes, eller planen lager et nytt ved siden av. Det
  samme gjelder det i Neo som finner objektet på navnet: statusen i «Finn steg» og betingelsene i veiviseren, feltet i
  en flettekode, og feltene i en hendelse. For en status og en hendelsestype er navnet selve nøkkelen.

## navn-sakstype-forst Flyter, strømmer og skjema heter «<Sakstype> — <hva den gjør>»

```yaml
id: navn-sakstype-forst
klasse: valg
gjelder: [workflow.name, stream.name, form.name]
krever: [07-flyt.md#flyt-handling-pa-objektet]
opphav: praksis
```

- **Gjør:** Start navnet med sakstypen og en tankestrek, og si så med et verb hva flyten gjør, eller hva strømmen tar
  imot. Bruk samme ord som handlingen saksbehandleren ser.
- **Ikke gjør:** Ikke nummerer flytene i navnet, og ikke bruk tekniske ord («webhook-handler»).
- **Hvorfor:** Flyter, strømmer og skjema står i én liste per organisasjon. Med sakstypen først står de som hører
  sammen, sammen, og navnet sier hva som skjer i kjøringsloggen.

```yaml
stream:   { name: "Tilskudd — innsendinger fra Altinn" }
workflow:
  - { name: "Tilskudd — søknad mottatt fra Altinn" }
  - { name: "Tilskudd — registrer vedtaket og send det til søkeren" }
form:     { name: "Tilskudd — registrer vedtak" }
```

## navn-innholdet-forst Instrukser, dokumentmaler og saksdatamaler heter «<Hva> — <sakstype>»

```yaml
id: navn-innholdet-forst
klasse: valg
gjelder: [instruction.name, caseRunInstruction.name, documentTemplate.name, caseDataTemplate.name, caseDataTemplate.label]
krever: [08-instrukser.md#instruks-delt-eller-egen, 09-maler.md#mal-delte-brev]
opphav: praksis
```

- **Gjør:** Start med hva objektet er («Behandlingsregel», «Vedtak», «Vilkårsvurdering»), så tankestrek og sakstypen.
  Gi saksdatamalen en kort etikett uten sakstypen, fordi den vises inne i saken. Et brev som deles mellom sakstyper, får
  hjemmelen i stedet for sakstypen («Foreløpig svar — fvl. § 11 a»); en delt saksdatamal får integrasjonens navn
  («Arkiv»).
- **Ikke gjør:** Ikke gi en delt instruks eller mal et sakstypenavn, og ikke gi to sakstypers vilkårsmaler samme navn.
- **Hvorfor:** Den som velger mal eller instruks, leter etter hva den er. Sakstypen skiller radene, siden navnet er
  unikt per eier. En delt rad med sakstypen i navnet ser ut som den hører til én.

```yaml
instruction:        { name: "Behandlingsregel — tilskudd" }
caseRunInstruction: { name: "Vurdering mot tildelingskriteriene — tilskudd" }
documentTemplate:   { name: "Vedtak — tilskudd" }
caseDataTemplate:   { name: "Saksgrunnlag — tilskudd", label: "Saksgrunnlag" }
documentTemplate:   { name: "Foreløpig svar — fvl. § 11 a" }   # delt mellom sakstypene
```

## navn-hendelse-objekt-handling En egen hendelsestype heter `objekt.handling`

```yaml
id: navn-hendelse-objekt-handling
klasse: felle
gjelder: [flowEventType.name, flowEventType.label]
krever: [07-flyt.md#flyt-egen-hendelse]
opphav: skrevet
```

- **Gjør:** Gi hendelsen navnet på tingen og det som skjedde med den, i fortid: `tilsagn.gitt`, `utbetaling.sendt`.
- **Ikke gjør:** Ikke bruk et navn fra Neos hendelseskatalog, og ikke legg sakstypen i navnet når hendelsen kan skje i
  flere.
- **Hvorfor:** Neo avviser navn som kolliderer med katalogen, ved hver skriving. Formen gjør at Innsikt og strømmene
  leser egne og Neos hendelser på samme måte.

## navn-oppgavesett Oppgavesettet heter som sakstypen det hører til

```yaml
id: navn-oppgavesett
klasse: valg
gjelder: [taskTemplateSet.name]
krever: [06-oppgaver.md#oppgave-ett-sett-per-sakstype]
opphav: forslag
```

- **Gjør:** Kall settet det samme som sakstypen. Et delt sett (for eksempel foreløpig svar) får navnet på det det gjør.
- **Ikke gjør:** Ikke kall settet «Standard» eller «Oppgaver».
- **Hvorfor:** Settet velges i en liste der alle sakstypers sett står.

## Filene og det Neo leverer

## felles-er-en-fil Det flere løsninger bruker, er én fil i `oppsett/`

```yaml
id: felles-er-en-fil
klasse: valg
gjelder: [customFieldDefinition, caseTypeStatusGroup, inboxTag, caseDataTemplate, flowEventType]
opphav: praksis
```

- **Gjør:** Legg det som hører til én løsning (sakstypen, flytene, malene, oppgavene), i filene for den. Legg det flere
  løsninger bruker (et felt uten sakstype, et statussett, en innboks-tagg, en saksdatamal for arkivet), i én fil i
  `oppsett/`, og la kravene i hver løsning vise til den.
- **Ikke gjør:** Ikke lag en kopi av et felles objekt for hver løsning. Ikke legg alt kunden skal ha, i én løsning.
- **Hvorfor:** Neo har ett objekt per navn hos en eier. To filer med samme objekt skriver over hverandre, og en løsning
  som eier noe andre bruker, kan ikke endres uten å treffe dem.

## oppsettet-har-det-flyten-peker-pa Alt en flyt peker på, finnes som fil eller er satt opp i Neo før gjennomføringen

```yaml
id: oppsettet-har-det-flyten-peker-pa
klasse: felle
gjelder: [workflow]
krever: [07-flyt.md#flyt-identitet-er-id, 07-flyt.md#flyt-aktivering]
opphav: skrevet
```

- **Gjør:** Legg feltene, statusene, malene og hendelsestypene en flyt peker på, i `oppsett/`. Det Neo ikke skriver som
  fil (integrasjonen, postboksen), settes opp i sandkassen før gjennomføringen, med det navnet
  flyten peker på. Ta bare med objekter et krav trenger.
- **Ikke gjør:** Ikke gå ut fra at kunden har et felt eller en status med samme navn. Ikke legg med objekter «i tilfelle».
- **Hvorfor:** Planen stopper på en peker til et objekt som ikke finnes. Ved promoteringen skrives pekerne om til
  produksjonens objekter, og mangler produksjonen en integrasjon eller en postboks, står det som et gap på flyten til
  det er satt opp der. Et objekt ingen leser, har ingen jobb hos kunden heller.

## endringer-i-neo-tas-inn Oppsettet kan endres både i Neo og i repoet; det som er endret i Neo, tas inn før neste plan

```yaml
id: endringer-i-neo-tas-inn
klasse: felle
gjelder: [solution, workflow, caseType]
krever: [endre-i-sandboxen]
opphav: skrevet
```

- **Gjør:** Endre oppsettet der det passer den som gjør det: i Neo (i UI, med «Ta i bruk» av en katalogløsning eller et
  objekt fra biblioteket, med «Adopter endringer»), eller i filene i repoet. Har organisasjonen et repo, ta snapshot før
  hver plan, og legg det som er endret i Neo, inn i `oppsett/` med en PR før endringen fra repoet planlegges. Les hva en
  ny versjon fra Neo endrer i flytene og feltene kunden alt bruker, før den adopteres.
- **Ikke gjør:** Ikke lag en plan på filer som er eldre enn sandkassen. Ikke behandle en endring gjort i Neo som en feil;
  det er en like god vei.
- **Hvorfor:** Planen sender alle filene i `oppsett/`, og en fil som ikke er lik sandkassen, blir skrevet. Er noe endret
  i Neo og ikke tatt inn, setter gjennomføringen det tilbake uten at noen har bestemt det. Neo endrer ingenting av seg
  selv: «Ta i bruk» og «Adopter endringer» er valg et menneske tar. En organisasjon uten repo endrer bare i Neo, og
  reglene gjelder likt.

## Versjoner og publisering

## endre-i-sandboxen Endringer i en organisasjon som er i bruk, gjøres i sandkassen og promoteres

```yaml
id: endre-i-sandboxen
klasse: felle
gjelder: [workflow, caseType]
krever: [14-tilgang.md#jobbroller-etter-jobben]
opphav: skrevet
```

- **Gjør:** Gjennomfør filene i sandkassen etter en godkjent PR, og gjør stegene i Neo der. Prøv endringen, og la
  kunden promotere de objektene som er klare. Sett opp veiviseren, relasjonsvisningene og dokumenttypene i produksjonen
  for seg; de følger ikke med promoteringen.
- **Ikke gjør:** Ikke endre en aktiv flyt eller en sakstype med saker direkte i produksjon for å se hva som skjer.
- **Hvorfor:** Promoteringen lagrer versjonen før og etter, og en endring som bryter en aktiv flyt eller fjerner en
  status som er i bruk, avvises uten at noe endres. Sandkassen krever at organisasjonen har den låst opp.

## flyter-lander-som-utkast Etter gjennomføring og promotering er nye flyter utkast til noen aktiverer dem

```yaml
id: flyter-lander-som-utkast
klasse: felle
gjelder: [workflow]
krever: [07-flyt.md#flyt-aktivering]
opphav: skrevet
```

- **Gjør:** Etter gjennomføringen, «Ta i bruk» eller promoteringen av noe nytt: les gapene, velg en ansvarlig for hver
  flyt og aktiver flytene.
- **Ikke gjør:** Ikke meld at oppsettet er på plass før flytene er aktive.
- **Hvorfor:** Nye flyter lander som utkast, og den ansvarlige følger ikke med fila. En oppdatert flyt
  beholder statusen sin.

Eksempel: slik kommer et oppsett i drift hos en kunde.

1. Bestem navnene (`navn-er-nokkelen`).
2. Ta i bruk katalogløsningene kunden trenger, i sandkassen, og ta filene inn i repoet (`endringer-i-neo-tas-inn`).
3. Bygg filene i `oppsett/`, det felles én gang (`felles-er-en-fil`), og få planen godkjent i PR-en.
4. Gjennomfør i sandkassen. Gjør stegene i Neo der: søkene, integrasjonene, postboksene og
   medlemmene i tilgangsgruppene. Les gapene, aktiver flytene, og publiser veiviseren og saksdatainstruksene.
5. Prøv med testsaker for hver gren (`test-i-sandboxen`, `en-testsak-per-gren`).
6. Kunden promoterer til produksjonen. Les gapene der, og aktiver.
7. Endre senere i repoet eller i Neo. Det som endres i Neo, tas inn i repoet før neste plan.

## hendelsestypen-brytes-ikke En publisert hendelsestype endres ved å legge til, ikke ved å bytte ut

```yaml
id: hendelsestypen-brytes-ikke
klasse: felle
gjelder: [flowEventType, flowEventType.fields]
krever: [07-flyt.md#flyt-egen-hendelse]
opphav: skrevet
```

- **Gjør:** Legg til nye felt i en ny versjon. Lag en ny hendelsestype når betydningen endres.
- **Ikke gjør:** Ikke fjern eller gi nytt navn til et felt en flyt, en strøm eller Innsikt bruker.
- **Hvorfor:** Versjonene er uforanderlige, og en publisering som bryter noe som bruker et felt, avvises. Innsikt leser
  feltet med typen fra versjonen hendelsen fulgte.

## Prøving

## test-i-sandboxen Prøv oppsettet i sandkassen, der ingenting sendes ut, med testsaker laget der

```yaml
id: test-i-sandboxen
klasse: felle
gjelder: [workflow]
krever: [00-navn-pakking-og-versjoner.md#endre-i-sandboxen]
opphav: skrevet
```

- **Gjør:** Kjør flytene i sandkassen, og les «Sperret utgående» for å se hva som ville blitt sendt, og til hvem. Lag
  testsakene der, etter at konfigen er klonet. La sending stå sperret; slå den på bare for en avtalt demo mot mottakere
  dere selv eier, og av igjen etterpå. Gi et steg som er sperret, et prøvesvar med oppdiktede opplysninger, så resten av
  flyten prøves i samme kjøring.
- **Ikke gjør:** Ikke prøv en flyt som sender brev, arkiverer eller skriver til Altinn i produksjon. Ikke lag testsaker i
  kundens produksjon, og ikke bruk kundens ekte saker. Ikke legg testsaker i `oppsett/`.
- **Hvorfor:** Sandkassen sender ingen e-post, webhook, HTTP-kall eller skriving til arkiv, Altinn eller SvarUt, og
  kjøringen stopper etter steget som ble sperret, hvis det ikke har et prøvesvar. Prøvesvaret ligger bare i sandkassen.
  Kloningen tar med konfigen, ikke
  saker. En testsak i produksjon kommer med i køene, Innsikt og arkivet.

## en-testsak-per-gren Testsakene dekker hver vei saken kan ta

```yaml
id: en-testsak-per-gren
klasse: valg
gjelder: [caseType, caseType.variantField, customFieldDefinition.optionsJson, savedView]
krever: [05-felt-og-saksdata.md#nokkel-og-etikett, 02-status.md#en-vedtaksstatus, 01-sakstype.md#variant-som-felt]
opphav: forslag
```

- **Gjør:** Lag minst én testsak per vei et krav gir: per utfall, per verdi i variantfeltet, for ventestatusen og for
  klagen. Prøv inngangen med en innsending før saken finnes, og resten på saker som står i riktig steg. Bruk oppdiktede
  personer, faste datoer og valgenes nøkler.
- **Ikke gjør:** Ikke test bare hovedløpet med innvilgelse. Ikke lag alle testsakene for hånd forbi inntaket. Ikke bruk
  ekte personer eller etiketter i stedet for nøkler.
- **Hvorfor:** Feilene sitter i sporene som sjelden går. Inntaket setter part, felt og saksdata som resten bygger på.
  Feltet lagrer nøkkelen, så en etikett gir en sak ingen filter treffer.

```yaml
- { tittel: "Test — innvilget i sin helhet",   tsk_utfall: innvilget }
- { tittel: "Test — avslag",                    tsk_utfall: avslag }
- { tittel: "Test — venter på ettersending",    status: "Venter på svar" }
- { tittel: "Test — venter på klagefrist",    status: "Venter på klagefrist" }
```
