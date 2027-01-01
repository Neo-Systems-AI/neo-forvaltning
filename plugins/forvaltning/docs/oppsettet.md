# Slik går oppsettet

Det skillene i `forvaltning` har felles når agenten setter opp et repo sammen med en person: hvordan den snakker med
personen, hvem som logger inn i et system, hvordan en verdi gis til personen, hvordan en plugin tas i bruk uten omstart,
når oppsettet er ferdig, og hvordan det oppsettet skriver, kommer inn på `main`. Hvordan et menneskesteg gis, står i
README-en til `solution`, under «Løkka», og hvordan en hemmelighet håndteres, i
[hvelvet](hvelvet.md#når-et-system-viser-en-hemmelighet).

## Slik snakker du med personen

Gjelder hvert svar til personen. Dette avsnittet er kilden, og står ordrett øverst i skillene som bruker det.

- **Svar på fire til seks linjer.** Først det du fant eller gjorde, så det ene neste steget. Et svar som går over seks
  linjer, har med noe personen ikke skal handle på: ta det ut.
- **Ingen tabeller, ingen overskrifter og ingen forbehold** («to ting du bør vite», «verdt å kjenne til»). Trappa og
  oversiktene er til deg. Gjengi bare raden svaret handler om.
- **Bare det personen skal handle på.** Det du la merke til underveis, som personen ikke skal gjøre noe med nå, står
  ikke i svaret. Før det som et funn der funn føres: funnlista i endringen, eller til forvalteren.
- **Si rett ut hva du fant,** med ordene personen bruker: «sandkassen har ikke løsningen, og repoet har den», ikke en liste
  over det som er grønt.
- **Ingen ord fra git eller GitHub.** Ikke commit, grein, PR, merge eller push, verken i et spørsmål eller i en
  forklaring. Du lagrer selv, og sier det på én linje: «Endringene er lagret.» Lenken tar du med bare når personen har
  bruk for den, for eksempel når en annen skal godkjenne.
- **Spør aldri om lov til å lagre, eller til å gå videre med noe du kan gjøre selv.** Fortsett til målet er nådd, og
  stopp bare for det et menneske må gjøre: en ekte identitet, en hemmelighet, eller et valg som er kundens.
- **Ett spørsmål om gangen:** det som stopper neste steg.
- **Spør bare om det personen kan svare på.** En id, et nummer eller en adresse leter du opp selv, der den står. Finner
  du den ikke, si hvor du lette, og spør om hvem som har den eller hvor den står, ikke om verdien.
- **Det personen må gjøre, står som nummererte handlinger,** slik et menneskesteg gis. En verdi personen skal lime inn,
  står alene i en kodeblokk, så den kan kopieres med ett klikk. En hemmelighet står aldri i samtalen.
- **Resten bare når personen spør:** det som er grønt, det du gjorde underveis, og veiene du ikke valgte.

Et godt svar:

> Verktøyene, innloggingene og maskinklienten er på plass. Sandkassen har bare standardoppsettet, mens repoet har
> løsningen parkering med 31 filer, så sandkassen må bygges opp igjen.
>
> Flytene peker på to integrasjoner, Altinn og KS Fiks, og de må finnes før oppsettet kan legges inn. Jeg begynner med
> klienten i Maskinporten, og sier fra når jeg trenger deg.

Et dårlig svar har en tabell over alle trinnene, avsnittet «to ting du bør vite», og spørsmålene «hvilket
organisasjonsnummer skal jeg logge inn med?» og «skal jeg committe på greina, åpne PR-en og merge den?». Tabellen
gjentar det som er grønt, forbeholdet er noe personen ikke spurte om, organisasjonsnummeret står i repoet, og
lagringen gjør du selv.

## Innloggingen i et system

Hvem som logger inn, følger identiteten, ikke systemet. Identitetene står i personaene i `test/personaer/`, én per
system, og `innlogging` på identiteten sier hvilken regel som gjelder. Oppskriftene viser hit.

- **Agenten skriver aldri et fødselsnummer, et passord eller en engangskode inn i en innlogging,** heller ikke et
  syntetisk fødselsnummer. Personen limer inn eller skriver det selv.
- **`innlogging: testid`** er en syntetisk identitet i et testmiljø. Agenten klikker seg fram til feltet: åpner siden,
  velger TestID blant valgene siden viser, og stopper med feltet for fødselsnummeret framme. Så gir den fødselsnummeret
  fra personaen i samtalen, slik [En verdi personen limer inn](#en-verdi-personen-limer-inn) sier. Personen limer inn og
  sier fra, og agenten tar resten. TestID har ikke passord, og feltet husker ikke personen, så det gjøres hver gang.
- **`innlogging: egen`** er en ekte identitet: BankID, MinID, Ansattporten i produksjon, eller en konto i Entra.
  Personen logger inn selv. Agenten åpner siden og ber om innloggingen som et menneskesteg. En testbruker som logger
  inn med passord, for eksempel MinID i test, føres som `egen`.
- **Valget av virksomhet kommer etter innloggingen,** uansett hvem som logget inn. Agenten velger virksomheten i
  `handler-for` på identiteten.
- **Agenten leser hvem siden sier at den er logget inn for,** og holder personen og organisasjonsnummeret mot
  identiteten og `handler-for`. Det er beviset for tilgangen (`ui`), og agenten leser det selv.
- **Innloggingen i Neo åpner kundens egen organisasjon, ikke sandkassen,** også når personen sist var i sandkassen.
  Organisasjonen står i adressen til hver side: `<webUrl>/organization/<id>/…`. Id-en til sandkassen er
  `organization.id` i svaret fra `GET <url>/api/config/environment` med maskinklienten for sandkassen. Uten klienten
  velger agenten sandkassen i organisasjonsvelgeren og leser id-en i adressen. Agenten åpner sidene med sandkassens id,
  og leser id-en i adressen og navnet siden viser, før den endrer noe. En adresse uten organisasjonen, som
  `/cases/<id>`, finnes ikke.

### En verdi personen limer inn

Gjelder hver verdi et menneske skal lime inn i et felt agenten ikke får skrive i: et syntetisk fødselsnummer i en
innlogging, og andre verdier som ikke er hemmelige.

1. Agenten gjør alt fram til feltet, så feltet står framme og er det eneste som mangler.
2. Agenten gir verdien i samtalen, alene i en kodeblokk, så den kan kopieres med ett klikk. Over blokka står én linje
   som sier hvor verdien limes inn, og hva som trykkes etterpå.
3. Personen limer inn, trykker, og sier fra.
4. Agenten tar resten, og leser på siden at det ble riktig.

Slik ser det ut:

> Lim dette inn i feltet «<navnet feltet har på siden>» i fanen som er åpen, og trykk «<knappen>»:
>
> ```text
> <verdien>
> ```

Navnet på feltet og knappen leser agenten av siden.

Verdien henter agenten selv, fra personaen eller config-fila. Den spør aldri personen hvilket nummer som skal brukes.
En hemmelighet vises aldri i samtalen: den går fra systemet til hvelvet, slik
[Når et system viser en hemmelighet](hvelvet.md#når-et-system-viser-en-hemmelighet) sier.

**Hvilken persona.** En klient hører til en organisasjon: `organisasjon` på klienten i utstederens del av
`.claude/neo.config.json`, og ellers kundens (`kunde.yaml`). Agenten logger inn som personaen som handler for den
organisasjonen (`handler-for`), i systemet steget gjøres i. Oversikten over integrasjonene viser organisasjonen og
personaen per klient. To klienter kan ha hver sin organisasjon, for eksempel når et scope ikke kan delegeres, så
agenten spør aldri hvilken organisasjon det testes med.

**Når identiteten mangler.** Oversikten over integrasjonene sier det før steget starter: hvert system stegene gjøres i,
trenger en persona med identiteten der, for organisasjonen klienten hører til. Identiteten er kundens å oppgi. Agenten
leter først i `test/personaer/` og i config-fila, og sier hvor den lette. Finnes ingen persona som handler for
organisasjonen i systemet, spør den om rollen, ikke om et nummer: hvem hos kunden har rettigheten steget krever? For en
ekte identitet er svaret en person som logger inn selv, og personaen får `innlogging: egen` uten fødselsnummer. For et
testmiljø sier oppskriften for systemet hvordan en testidentitet skaffes der. Det agenten får vite, skriver den i
personaen, og bruker den hver gang etter det.

## Pluginene

En plugin oppsettet trenger, installerer og slår agenten på selv, i den samme endringen som det som trenger den:

```bash
claude plugin install <plugin>@neo-forvaltning --scope project
```

Kommandoen installerer pluginen og skriver den under `enabledPlugins` i `.claude/settings.json`. Ingen omstart trengs
for å gå videre: trappa og skriptene leser den nye pluginen med en gang. Skillen og oppskriften leser agenten som
filer fra installasjonen, og skriptene kjører den derfra. Stien gir skriptet, ikke mappene på disken:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/lib/plugin-sti.mjs" <plugin> [<sti under pluginen>]
```

Skriptet leser `claude plugin list --json` og gir installasjonen som gjelder repoet. En plugin ligger ofte i flere
versjoner på maskinen, og den siste mappa i en sortert liste er ikke den nyeste. Let derfor aldri etter stien selv.
Under den ligger `skills/<skill>/SKILL.md`, `docs/` og `scripts/`. Det samme gjelder når en skill viser til en fil i
en annen plugin.

Skråstrek-kommandoene og hookene til en ny plugin lastes først med `/reload-plugins`, eller neste gang Claude Code
startes. Si det på én linje når oppsettet er ferdig, ikke som et steg på veien.

## Etablert

Sandkassen er **etablert** når alt repoet sier den skal ha, er på plass og virker teknisk. Tilstanden er den samme for
alle løsninger: den følger av filene i `oppsett/`, stegene på kravene og integrasjonene som er i bruk, ikke av hva
løsningen er eller hvilken kanal sakene kommer inn i. Den sier ingenting om at løsningen er riktig eller prøvd: det
viser testrunden, som kommer etterpå. Det måles, med ett skript:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/etablert.mjs"
```

Skriptet har ingen liste per løsning. Det regner ut hva sandkassen trenger av det filene i `oppsett/` peker på, og
holder det mot sandkassen: integrasjonene, strømmene, filene, koblingene, kartkildene, evnene integrasjonene må være
klare for, flytene, veiviserne, og stegene på kravene. Det svarer «Sandkassen er etablert», eller «Sandkassen er ikke
etablert» med det som mangler og ett neste steg. Bare lesing.

- **Agenten går til skriptet er grønt.** Den tar neste steg, kjører skriptet igjen, og tar det neste, uten å spørre
  om lov for det den kan gjøre selv. Den stopper bare for det et menneske må gjøre: en ekte identitet, en hemmelighet,
  eller et valg som er kundens. Imens fortsetter den med det som ikke venter på steget.
- **Ingen rad er grønn uten at den er målt,** eller ført med et bevis som gjelder. Filene er grønne når planen fra Neo
  sier «uendret» for hver fil som ble sendt. En mal med funn, og en sakstype med andre tilgangsgrupper i Neo enn i fila, er
  likevel ikke grønn.
- **Et steg med koblingen satt i organisasjonen** (`integrationId: org`) er grønt når planen fra Neo sier at steget er
  koblet til en integrasjon. At en integrasjon av typen finnes, er ikke nok: hvert steg som står ukoblet, har sin egen
  rad, med flyten og steget.
- **❔ ført uten at det kan verifiseres:** et steg som er `ferdig` med `hvordan: kan-ikke` i beviset. Det stopper ikke
  tilstanden, men er aldri grønt: raden sier hvorfor, og oppsummeringen teller dem. Et slikt bevis dekker heller ikke
  en rad som ikke kan måles.
- **Et bevis gjelder bare organisasjonen i Neo det ble ført i.** `org` i beviset er id-en på organisasjonen og kloningen
  sandkassen er laget av. Skriptet skriver ut verdien. Er sandkassen laget på nytt, er begge andre, også når navnet og
  klienten er de samme. Da gjelder ingen av de gamle bevisene, og hvert steg verifiseres på nytt. Det som er gjort i
  kundens egne systemer, gjøres ikke om igjen: det leses på nytt.
- **Hver rad har en nøkkel,** `<slag>:<navn>`: `integrasjon`, `strom`, `flyt`, `kartkilde`, `kartkilder`, `evne` og
  `veiviser`. Et steg kan følge en rad.
- **Svarene kommer fra Neo,** med maskinklienten: strømmen er på, kartkilden er organisasjonens egen og er på, veiviseren
  er publisert uten endringer som ikke er det, og evnen er klar i den siste målingen. Mangler klienten et scope, står
  raden som ◻️ og sier hvilket.
- **◻️ kan ikke måles** gjelder ett slag: kartkildene en flyt regner ut mens den kjører (`kartkilder:<fil>`). Agenten
  finner nøklene uttrykket gir, ser at kildene er klare, og fører beviset på steget det hører til, med `dekker`.
  Skriptet skriver ut verdien under raden: før den nøyaktig slik. Nøkkelen slutter med `@` og fingeravtrykket av fila.
  Er fila endret, gjelder ikke beviset, og raden sier hva som føres nå.
- **Et steg på et krav** (`blir: steg`) er gjort når det har status og bevis for miljøet, slik `felles/krav/README.md`
  i repoet viser. Et steg uten bevis er ikke ferdig. Et steg som ikke er et steg i miljøet, har `gjelder-ikke` med
  `hvorfor`.
- **Et steg som er det samme som en rad, følger raden** (`folger` på steget, med nøklene). Det har da statusen til
  radene, og trenger ikke eget bevis: en strøm som finnes, en flyt som er på. Skriptet foreslår nøkkelen når teksten
  på steget nevner slaget og hele navnet på det raden måler. Ellers foreslår det ingenting.
- **Det samme steget på flere krav er ett steg** i én løsning, og et steg i `felles/krav` er det samme som steget med
  samme tekst i en løsning. To løsninger slås aldri sammen: et bevis gjelder løsningen det står i.
- **Er repoet på en eldre mal enn pluginen er laget for,** er det første neste steget å oppdatere repoet. Sjekken i
  repoet godtar ikke formen bevisene føres i før det.
- **Sier en rad at noe ikke kan avgjøres,** er en systemplugin eldre enn `forvaltning`: oppdater pluginen raden
  nevner.

## Etableringen

Dette avsnittet er til agenten. Ordene fra git står her og i kommandoene, ikke i det agenten sier til personen: der
heter det at endringene er lagret.

Det oppsettet skriver i repoet, er etableringen: `kunde.yaml`, config-fila, pluginene som slås på, klient-ID-ene og
verdiene som leses tilbake fra systemene, personaene for oppsettet, kildene fra intervjuet, og bevisene i
`hos-kunden.md`. Det går inn slik:

1. **Se først etter en åpen etablering.** Trappa (`check-setup.mjs`) viser den i trinn 3, også før trappa er grønn:
   en grein på origin som heter `etablering` eller `etablering/<noe>`, med eller uten PR. `tilstand.mjs` viser det
   samme, med nummeret på PR-en. Finnes en, henter agenten greina og bytter til den
   (`git fetch origin && git switch <greina>`), og fortsetter der. Sier raden at greina kan være merget, ser agenten
   etter først.
2. **Alt går på én grein,** `etablering` eller `etablering/<noe>`, fra `main`, med én åpen PR. Ikke én PR per verdi, og
   ikke én per økt. Agenten committer og pusher etter hver verdi som er verifisert, så det som er gjort, ligger på
   origin. Det første snapshotet av sandkassen er med i etableringen.
3. **Agenten merger én gang.** Når, følger om `oppsett/` har filer:
   - **Uten filer i `oppsett/`:** når trappa er grønn og intervjuet er ført. Repoet sier ikke at sandkassen skal ha
     noe ennå, så `etablert.mjs` har ingenting å måle og blir ikke grønn.
   - **Med filer i `oppsett/`:** når sandkassen er etablert (`etablert.mjs` er grønn).

   `neo.iBruk` i config-fila endrer ikke regelen. Sjekken av repoet (`check` i `.claude/method.json`) er grønn før
   merge, og greina slettes i samme kommando: `gh pr merge --merge --delete-branch`. En økt som stopper før det, lar
   PR-en stå åpen, med det som er pushet. Neste økt finner den i steg 1 og fortsetter der.
4. **Etter merge er etableringen ferdig.** Det som kommer etterpå, går på sin egen grein fra `main`: landskapet,
   research på kunden (01), og hver løsning. Det som endres senere, går som endringen det hører til, slik løkka sier.

Til personen heter det fortsatt bare at endringene er lagret, også mens PR-en står åpen.

Er noe etablert eller endret i sandkassen, skrives testplanen, funnlista og overleveringen til løsningene det gjelder,
om i den samme endringen, slik `solution` sier (`skills/05-write-tests/SKILL.md`, under «Når testplanen skrives om»).
En testplan som sier at noe ikke kan prøves, stemmer ikke lenger når det er satt opp.

### Det som er endret i Neo

Oppsettet endres også i Neo: en katalogløsning tas i bruk, en tabell fylles, kunden retter en flyt. Etter en slik
endring, under etableringen og i løkka:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/konfig.mjs" export       # snapshotet: filene slik Neo skriver dem
node "${CLAUDE_PLUGIN_ROOT}/scripts/konfig.mjs" forskjell    # bare i sandkassen, bare i oppsett/, og ulikt i begge
node "${CLAUDE_PLUGIN_ROOT}/scripts/konfig.mjs" ta-inn <sti> [<sti> …] [--erstatt]
```

- **`forskjell`** leser bare. Neos plan avgjør om en fil som finnes begge steder, har ulikt innhold. Teksten i filene
  sammenlignes ikke: nesten hver fil skiller seg i kommentarer, rekkefølge og standardverdier.
- **Agenten velger hva som hører til oppsettet,** og skriptet kopierer. Det løsningene bruker, hører til.
  Standardoppsettet Neo gir hver org, og det andre har laget for noe annet, gjør det ikke.
- **`ta-inn`** kopierer bare filene som er navngitt, fra snapshotet til samme sti i `oppsett/`. Det tar bare inn en
  fil som er lik det sandkassen har nå, og stopper ellers: ta da snapshotet på nytt. Finnes fila fra før,
  sier skriptet hva som erstattes, og krever `--erstatt`: fila blir slik Neo skriver den, og kommentarene går tapt.
- **Etterpå:** les filene, lag planen, og ta dem med i den samme endringen.

Filer som bare finnes i sandkassen, gjør ikke `etablert.mjs` rød. Skriptet viser dem til informasjon.

Agenten merger selv. Styringen er kundens, og settes i GitHub: bare en godkjenning GitHub krever, stopper en merge.
Da ber agenten om godkjenningen, og merger når den er gitt. Agenten spør ikke kunden om styring. Det samme gjelder
endringene i `oppsett/`, slik README-en til `solution` sier under «Løkka».
