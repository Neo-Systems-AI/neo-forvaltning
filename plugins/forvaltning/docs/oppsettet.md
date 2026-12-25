# Slik går oppsettet

Det skillene i `forvaltning` har felles når agenten setter opp et repo sammen med en person: hvordan den snakker med
personen, hvordan en plugin tas i bruk uten omstart, og hvordan det oppsettet skriver, kommer inn på `main`. Hvordan et
menneskesteg gis, står i README-en til `solution`, under «Løkka», og hvordan en hemmelighet håndteres, i
[hvelvet](hvelvet.md#når-et-system-viser-en-hemmelighet).

## Slik snakker du med personen

- **Det ene neste steget først.** Si hva neste steg er, og gjør det du kan av det før du skriver.
- **Det personen må gjøre, står som nummererte handlinger,** slik et menneskesteg gis.
- **Ett spørsmål om gangen:** det som stopper neste steg. Resten tas når det trengs.
- **Resten bare når personen spør:** det som er grønt, de åpne spørsmålene, det du gjorde underveis, og veiene du ikke
  valgte.
- **Trappa vises i sin helhet første gang i økta.** Etterpå vises bare det som er endret.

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
verdiene som leses tilbake fra systemene, kildene fra intervjuet, og bevisene i `hos-kunden.md`. Det går inn slik:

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
