# Slik går oppsettet

Det skillene i `forvaltning` har felles når agenten setter opp et repo sammen med en person: hvordan den snakker med
personen, hvem som logger inn i et system, hvordan en plugin tas i bruk uten omstart, og hvordan det oppsettet skriver,
kommer inn på `main`. Hvordan et menneskesteg gis, står i README-en til `solution`, under «Løkka», og hvordan en
hemmelighet håndteres, i [hvelvet](hvelvet.md#når-et-system-viser-en-hemmelighet).

## Slik snakker du med personen

Gjelder hvert svar til personen. Dette avsnittet er kilden, og står ordrett øverst i skillene som bruker det.

- **Svar på fire til seks linjer.** Først det du fant eller gjorde, så det ene neste steget.
- **Ingen tabeller, ingen overskrifter og ingen forbehold** («to ting du bør vite»). Trappa og oversiktene er til deg.
  Gjengi bare raden svaret handler om.
- **Si rett ut hva du fant,** med ordene personen bruker: «sandkassen har ikke løsningen, og repoet har den», ikke en liste
  over det som er grønt.
- **Ett spørsmål om gangen:** det som stopper neste steg.
- **Spør bare om det personen kan svare på.** En id, et nummer eller en adresse leter du opp selv, der den står. Finner
  du den ikke, si hvor du lette, og spør om hvem som har den eller hvor den står, ikke om verdien.
- **Det personen må gjøre, står som nummererte handlinger,** slik et menneskesteg gis.
- **Resten bare når personen spør:** det som er grønt, det du gjorde underveis, og veiene du ikke valgte.

Et godt svar:

> Verktøyene, innloggingene og maskinklienten er på plass. Sandkassen har bare standardoppsettet, mens repoet har
> løsningen parkering med 31 filer, så sandkassen må bygges opp igjen.
>
> Flytene peker på to integrasjoner, Altinn og KS Fiks, og de må finnes før planen kan gjennomføres. Jeg begynner med
> klienten i Maskinporten. Skal jeg sette i gang?

Et dårlig svar har en tabell over alle trinnene, avsnittet «to ting du bør vite», og spørsmålet «hvilket
organisasjonsnummer skal jeg logge inn med?». Tabellen gjentar det som er grønt, forbeholdet er noe personen ikke
spurte om, og organisasjonsnummeret står i repoet.

## Innloggingen i et system

Hvem som logger inn, følger identiteten, ikke systemet. Identitetene står i personaene i `test/personaer/`, én per
system, og `innlogging` på identiteten sier hvilken regel som gjelder. Oppskriftene viser hit.

- **`innlogging: testid`** er en syntetisk identitet i et testmiljø. Agenten logger inn selv når personen har bedt den
  sette opp integrasjonene: den velger TestID blant valgene siden viser, skriver fødselsnummeret fra personaen, og går
  videre. TestID har ikke
  passord, og feltet husker ikke personen, så fødselsnummeret skrives hver gang.
- **`innlogging: egen`** er en ekte identitet: BankID, MinID, Ansattporten i produksjon, eller en konto i Entra.
  Personen logger alltid inn selv. Agenten åpner siden og ber om innloggingen som et menneskesteg.
- **Agenten skriver aldri et passord eller en engangskode.** En testbruker som logger inn med passord, for eksempel
  MinID i test, føres som `egen`: personen logger inn.
- **Valget av virksomhet kommer etter innloggingen,** uansett hvem som logget inn. Agenten velger virksomheten i
  `handler-for` på identiteten.
- **Agenten leser hvem siden sier at den er logget inn for,** og holder organisasjonsnummeret mot `handler-for`. Det er
  beviset for tilgangen (`ui`), og agenten leser det selv, også når personen logget inn.

**Hvilken persona.** En klient hører til en organisasjon: `organisasjon` på klienten i utstederens del av
`.claude/neo.config.json`, og ellers kundens (`kunde.yaml`). Agenten logger inn som personaen som handler for den
organisasjonen (`handler-for`), i systemet steget gjøres i. Oversikten over integrasjonene viser organisasjonen og
personaen per klient. To klienter kan ha hver sin organisasjon, for eksempel når et scope ikke kan delegeres, så
agenten spør aldri hvilken organisasjon det testes med.

**Når identiteten mangler.** Agenten leter først i `test/personaer/` og i config-fila, og sier hvor den lette. Finnes
ingen persona som handler for organisasjonen i systemet, spør den om rollen, ikke om et nummer: hvem hos kunden har
rettigheten steget krever? For en ekte identitet er svaret en person som logger inn selv, og personaen får
`innlogging: egen` uten fødselsnummer. For et testmiljø sier oppskriften for systemet hvordan en testidentitet skaffes
der. Det agenten får vite, skriver den i personaen, og bruker den hver gang etter det.

## Pluginene

En plugin oppsettet trenger, installerer og slår agenten på selv, i den samme endringen som det som trenger den:

```bash
claude plugin install <plugin>@neo-forvaltning --scope project
```

Kommandoen installerer pluginen og skriver den under `enabledPlugins` i `.claude/settings.json`. Ingen omstart trengs
for å gå videre: trappa og skriptene leser den nye pluginen med en gang. Skillen og oppskriften leser agenten som
filer fra installasjonen, og skriptene kjører den derfra. Stien er `installPath` i `claude plugin list --json`:
`<installPath>/skills/<skill>/SKILL.md`, `<installPath>/docs/` og `<installPath>/scripts/`.

Skråstrek-kommandoene og hookene til en ny plugin lastes først med `/reload-plugins`, eller neste gang Claude Code
startes. Si det på én linje når oppsettet er ferdig, ikke som et steg på veien.

## Etableringen

Det oppsettet skriver i repoet, er etableringen: `kunde.yaml`, config-fila, pluginene som slås på, klient-ID-ene og
verdiene som leses tilbake fra systemene, personaene for oppsettet, kildene fra intervjuet, og bevisene i
`hos-kunden.md`. Det går inn slik:

1. **Se først etter en åpen etablering.** `gh pr list --head etablering --state open` viser PR-en, og
   `git branch -a --list "*etablering*"` greina. Finnes en, fortsetter agenten på den. Er den ferdig og grønn, merger
   agenten den før noe nytt.
2. **Verdiene committes på én grein,** `etablering`, fra `main`, med én PR. Ikke én PR per verdi. Agenten pusher etter
   hver verdi som er verifisert.
3. **Agenten merger PR-en hver gang den gir fra seg til personen:** når økta slutter, eller når neste steg venter på et
   menneske utenfor økta. Sjekken av repoet (`check` i `.claude/method.json`) er grønn før merge. Da har `main` alltid
   det som er verifisert, og en ny økt starter riktig.
4. **Neste verdi går på en ny grein** `etablering` fra `main`. Det er aldri mer enn én åpen om gangen.

Agenten merger selv. Hvem som godkjenner hva når kunden har valgt det, står i README-en til `solution`, under «Løkka».
Etableringen endrer ikke `oppsett/`, så bare en godkjenning GitHub krever, stopper den: da ber agenten om
godkjenningen, og merger når den er gitt. Agenten spør ikke kunden om styring, og ber aldri en kunde uten godkjenner
om å skaffe en.
