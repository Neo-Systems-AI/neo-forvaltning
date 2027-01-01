---
name: 05-write-tests
description: Skriver testene for en løsning sammen med spesifikasjonen, før konfigen bygges - testcasene (syntetiske saker med det som skal skje), personaene, og testplanen med reisen fra start til mål per persona, et punkt per krav, det som beviser hvert punkt i hver linse fra inngangen og bakgrunnen opp til skjermen og menneskelinsen, situasjonene der opplevelsen kan svikte, hypotesene, og det som ikke kan prøves i sandkassen. Testplanen er gjeldende tilstand og skrives om i samme endring som endrer det den beskriver. Bruk når spesifikasjonen skrives, og når en endring rører det testplanen beskriver.
---

# Testene

Testen er første gang løsningen møter et menneske. Den viser at kravene holder i Neo, slik saksbehandleren møter dem,
og den leter etter stedene der det blir kronglete. Arbeidet starter med hvordan det skal prøves: testplanen skrives
sammen med spesifikasjonen, før konfigen bygges, og konfigen bygges mot den. Den skrives så en annen kan kjøre runden
uten å spørre.

**Inn:** kravene, spesifikasjonen med veien gjennom saken, datakartet med datacasene, og forrige runde og funnlista når
de finnes. **Ut:** testcasene og testplanen i `test/` i løsningen, og personaene i `test/personaer/` i roten. Formen står
i README.md i mappene.

## Testcasene

Syntetiske saker som prøver løsningen, og som kan brukes til demo. Ingen ekte personer eller virksomheter: navn,
fødselsnumre og organisasjonsnumre er oppdiktede eller fra testmiljøene (Tenor, testorganisasjonene i Altinn).

- **Én testcase viser ett utfall** og det som kan gå galt på veien: en mangel, et brudd på en regel, en frist som
  går ut, en part som klager.
- **Det som skal skje** står i testcasen: utfallet, det kontrollen skal fange, brevene som skal sendes, og kravene den
  prøver. Sammen dekker testcasene alle variantene og alle utfallene.
- **Saken kommer inn gjennom kanalen,** slik den gjør i bruk, sendt av agenten. Testcasen sier hvilken persona som
  sender den, og hvordan hen logger inn i kanalen: i Altinn en syntetisk person fra Tenor med TestID i ID-porten sitt
  testmiljø.
- **Dataene står i datacasen** når løsningen har et datakart: testcasen peker til den (`data: <case>`) og kopierer ikke
  personene, fasiten eller saken.

## Personaene

Testbrukerne, én fil per persona i `test/personaer/`, med rollen og teamet i Neo og de eksterne identitetene de trenger:
syntetiske personer fra Tenor, test-organisasjonsnumre og testkontoene hos leverandørene. Passord og nøkler står ikke i
personaen. Samme persona brukes i alle løsningene; lag en ny bare når en rolle mangler.

**Claude har ingen egen konto.** Den bruker tre kanaler: maskinklienten mot API-et, Neo sin MCP-server med den samme
klienten, og brukerens egen innlogging i nettleseren. En persona i Neo er derfor brukeren selv, innlogget med rollen
personaen har. En rolle brukeren ikke har, setter agenten opp i sandkassen etter brukerens ja, og testplanen sier det. I
kanalene inn (Altinn, ID-porten) sender agenten inn med de syntetiske identitetene, og bare i testmiljøene. Agenten
klikker seg fram til innloggingen, og personen limer inn fødselsnummeret agenten gir i samtalen: agenten skriver aldri
et fødselsnummer inn i en innlogging, slik «Innloggingen i et system» i `docs/oppsettet.md` i pluginen `forvaltning`
sier.

## Testplanen

- **Øverst:** akseptkriteriet, konfigversjonen planen er skrevet mot (commiten), og hva den *ikke* beviser.
- **Riggen:** punktene som gjør runden klar og lik hver gang, hvert med et bevis: konfigversjonen i sandkassen er den
  runden tester, menneskestegene fra spesifikasjonen er gjort, integrasjonene svarer, faktaene i datacasene er lest på
  nytt fra testmiljøet og er de samme, brukeren er innlogget med rollen punktene trenger, og hva som overvåkes.
- **Reisene:** én seksjon per persona, med reisen fra start til mål som en tabell (steget, det personaen gjør, det som
  skal skje, når steget er ferdig), og punktene for reisen under. Søkerens reise er en egen reise: agenten sender inn.
- **Et punkt:** id og tittel, kravene det prøver, oppsettet (persona, testcase og skjermbredde), det som skal skje med
  navnene Neo bruker på knapper og felt, og beviset. At en knapp svarte, er ikke et bevis.
- **Det som ikke kan prøves i sandkassen:** en egen liste, med grunnen og hvor det prøves i stedet. Sandkassen
  undertrykker skrivekall til eksterne systemer, og kjøringen stopper etter det undertrykte kallet når typen ikke er
  åpnet og steget ikke har et prøvesvar. Stegene etter kan da ikke prøves der. Et system kunden bare har i produksjon,
  hører til her.
- **Sporingen:** hvert krav har minst ett punkt. Har kunden sin egen liste over hva som skal prøves, har hvert punkt i
  den også et punkt i testplanen.

## Linsene

Hvert punkt sier hva det skal bevise i hver linse det berører, nedenfra og opp. Et punkt som bare ser på skjermen, kan
bestå mens saken er feil, og et som bare ser på saken, kan bestå mens saksbehandleren står fast.

- **Inngangen:** det som ble sendt inn, sett i kanalens eget svar (instansen i Altinn, svaret fra registeret).
- **Bakgrunnen:** kjøringen av flyten, steg for steg, med inndataene, utdataene og feilen.
- **Saken:** feltene, saksdataene, partene, oppgavene og statushistorikken.
- **Skjermen:** det saksbehandleren ser, med navnene Neo bruker, på skjermbreddene punktet sier.
- **Menneskelinsen:** hvor går øyet, hva må leses før første handling, hva må huskes, må hun rulle, lete eller bytte
  sted, og skjønner hun hva systemet gjorde, og om noe er lagret, venter eller feilet.

## Det som gjør testen til mer enn en sjekkliste

- **Situasjonene der opplevelsen kan svikte:** et oppslag uten entydig svar, en kilde som er nede, mange saker, et
  avbrudd, feil i det som kom inn, en rolle med mindre tilgang, en smal skjerm. Hver av dem får et punkt som oppsøker
  den med vilje.
- **Innsatsen per steg:** handlinger, bytter av sted, venting og leting, så runder kan sammenlignes.
- **Hypotesene,** skrevet før runden: hva vi tror, hva som viser det, og når den er truffet eller bommet.

## Når testplanen skrives om

I samme endring som endrer det den beskriver: konfigen, kanalen, appen eller spesifikasjonen. Når konfigen er bygget,
får punktene navnene Neo faktisk bruker. Etter en runde står prioriteten først: reisen, det nye som ikke er prøvd, at
funnene som er rettet holder, og at det som var riktig, står fast. Testplanen er gjeldende tilstand; resultatene står i
endringens resultater.

## Ferdig når

Hvert krav har et punkt, testcasene dekker variantene og utfallene, personaene finnes for hver rolle, lista over det som
ikke kan prøves i sandkassen er skrevet, og testplanen er lest mot spesifikasjonen og miljøet. Legg så fram reisene,
situasjonene og hypotesene for personen, som kan legge til.
