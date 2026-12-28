---
name: 10-triage-findings
description: Sorterer funnene etter en runde og driver løkka videre - inventaret av alle åpne funn i funnlista, runden holdt mot testplanen og akseptkriteriet, hvert funn sjekket mot konfigen og mot hvordan Neo virker, og hvert funn ført gjennom trinnene i rekkefølge (rettes i konfigen uten valg, peker til en endring som er åpen, et valg for den som eier løsningen, et ønske til Neo gjennom forvalteren), med metodefunnene til Neo Systems. Rettingene gir en ny konfigversjon og en ny runde, til en runde er ren. Bruk etter hver runde.
---

# Funnene og løkka

Løkka går fra funn til retting til en ny runde, og ny runde gir nye funn, til en runde er ren: ingen funn står igjen som
skal rettes før løsningen kan brukes. Et funn kan ha årsaken i konfigen, i testen, i dataene eller i Neo, og rettingen
er ulik for hver.

**Inn:** resultatene og funnlista i endringens mappe (`losninger/<losning>/push/<endringen>/`), testplanen,
spesifikasjonen og konfigen. **Ut:** hver rad i funnlista med årsaken, trinnet og hjemmet, rettingene i konfigen, og
neste steg øverst i `overlevering.md`.

## 1. Inventaret

Alle åpne funn i funnlista, ikke bare rundens: fra tidligere runder, fra byggingen og fra personen. Funn som ble rettet,
står «til bekreftelse» til en runde har sett dem. Tell funnene per kilde og per hjem, og vis tallene.

## 2. Hold runden mot testplanen

- Hvilke punkter som er bestått, ikke bestått eller ikke prøvd, og hvorfor.
- Om akseptkriteriet holder, og hvilke krav som nå holder.
- Hypotesene: truffet, bommet eller ikke avgjort, og det som ikke var forutsett.
- Innsatsen per steg mot forrige runde: hva som ble lettere, tyngre eller står stille.
- Funn som kommer tilbake fra en tidligere runde, merkes.

## 3. Finn årsaken til hvert funn

- **Konfigen:** står objektet i konfigen slik testen antok, og er det likt i sandkassen? Følger det mønstrene? En årsak i
  konfigen er en innstilling, et objekt som mangler, en kloss som gjør noe annet enn navnet sier, eller et valg i
  spesifikasjonen.
- **Testen eller dataene:** var forventningen i testplanen riktig, og var testcasen og datacasen slik de skulle?
- **Neo:** gjør Neo noe annet enn dokumentasjonen sier, eller mangler Neo noe kravet trenger? Sjekk at det ikke kan
  løses i konfigen før det kalles Neo.
- **Metoden og riggen:** noe i måten runden ble gjort klar eller kjørt på.

Hver påstand om konfigen eller Neo er merket **sjekket** (med kilden: fila, kjøringen, svaret) eller **ikke sjekket**.
Et funn som bare er et inntrykk og ikke kan knyttes til noe, sies.

## 4. Trinnene

Hvert funn går gjennom trinnene i rekkefølge, og stopper ved det første som passer. Funnlista skal krympe.

1. **Rettes i konfigen** når rettingen ikke krever et valg, også når funnet ligger utenfor endringens omfang. Agenten
   retter, og testplanen skrives om i samme endring når den rører det testplanen beskriver.
2. **Peker til en endring som er åpen** og allerede retter det, med endringen og raden der. Ingen ny retting.
3. **Et valg for den som eier løsningen** (`losningseier` i `kunde.yaml`) når rettingen endrer hva løsningen er for
   brukeren, eller ikke kan gjøres om. Legg fram valget med bevisene fra runden, alternativene og anbefalingen.
4. **Et ønske til Neo** når produktet ikke gjør det kravet trenger, og det ikke kan løses i konfigen. Skriv det så Neo
   kan gjenskape det uten oss: stegene, det som skulle skje, det som skjedde, kjøringens id og beviset, og kravet det
   hindrer. Ingen personopplysninger. Ønsket går til forvalteren (i `kunde.yaml`), som tar det videre til Neo, og
   kravet får ønsket som det det ble (`blir: { onske, hvorfor }`) til produktet har det. Kan løsningen brukes uten,
   står veien rundt i konfigen med ønsket som grunn.

**Metodefunn** (noe i løypa, skillene, oppskriftene eller mønstrene som ikke virket) går til Neo Systems, ikke til
kunden. En kombinasjon av klosser som virket, og som ingen oppskrift har, foreslås som en ny oppskrift. Kunnskap om
én kloss som manglet, blir en regel i flaten.

## 5. Neste runde

Rettingene gir en ny konfigversjon. Gjør den klar og kjør den som en ny runde, med de rettede funnene først. En runde
er ren når ingen funn står på trinn 1, og trinn 3 og 4 er avgjort eller har et hjem. Da merges endringen, og et opptak
per reise legges fram for personen.

## Personen avgjør

Valgene på trinn 3, og om akseptkriteriet holder. Legg fram om det holder (én setning), det som er bestått (kort),
personens funn med formålet gjengitt, de andre funnene med trinnet og hjemmet, hypotesene og innsatsen.

## Ferdig når

Hvert funn har en årsak, et trinn og et hjem, hvert ønske til Neo kan gjenskapes uten oss, og neste steg står øverst i
overleveringen: en ny runde, eller endringen merget med opptakene lagt fram.
