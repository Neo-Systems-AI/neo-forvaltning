---
name: gjennomfor
description: Gjennomfører en plan i Neo sin sandkasse med ett skript og maskinklienten, og sier hvilken konfigversjon (commit og gren) sandkassen fikk. Skriptet lager planen på nytt, stopper om den ikke er den som er committet, og skriver fil for fil; Neo skriver hver fil i én transaksjon og nekter om sandkassen er endret siden planen. Sandkassen er kundens testrigg: under test- og fiksløkka gjennomføres en konfigversjon fra greina, og main er det som gjelder. Promoteringen til produksjon gjøres av kundens org-admin i Neo. Bruk når en konfigversjon skal prøves i sandkassen, og når PR-en med planen er merget.
---

# Gjennomføringen

## Før du starter

- **Sandkassen er kundens testrigg.** Det som prøves der, er en konfigversjon: en commit med filene og planen. To
  måter å gjennomføre på:
  - **Under løkka** (bygg, gjennomfør, test, før funnene, rett): fra greina med endringen, før merge. Runden viser til
    konfigversjonen skriptet skriver ut. Greina merges når runden er ren og sjekken er grønn. Agenten merger selv; krever
    GitHub en godkjenning, ber agenten om den, slik README-en til `solution` sier under «Løkka».
  - **Etter merge:** fra `main`, så sandkassen har det som gjelder, før org-admin promoterer.
- Filene og planen er committet. Skriptet stopper ellers, fordi en runde må kunne vise til versjonen den testet.
- **Det som godkjennes i PR-en,** når GitHub krever en godkjenning, er endringen i `oppsett/` (diffen mot `main`) og planen i
  `<reportsDir>/plan-<miljø>.md`. Planen lages mot sandkassen slik den er da planen lages. Under løkka er greina alt
  gjennomført i sandkassen, så en plan som lages på nytt etter en runde, viser det som er endret siden forrige
  gjennomføring, ikke alt som er endret mot det sandkassen hadde før løkka. Hele endringen er diffen i `oppsett/`.
- **Åpne ikke flyten i editoren i Neo mellom planen og gjennomføringen.** Editoren lagrer flyten når et steg eller en
  nedtrekksliste åpnes (plasseringen, hva som er valgt), og gjennomføringen stopper da på «Planen er ikke den som er
  committet». Les kjøringer og flyter i historikken eller med maskinklienten, eller lag planen på nytt etterpå.
- **En aktiv flyt som skriver i saker,** avvises i planen for et token med `CASE_ACCESS_REQUIRED`. Maskinklienten har
  ikke tilgang til å endre saker, så den kan ikke skrive en slik flyt mens den er aktiv. Da slår agenten flyten av i
  sandkassen, lager planen på nytt, gjennomfører, og slår flyten på igjen. Det gjøres med maskinklienten
  (`set_workflow_active`; ruta tar token i sandkassen etter tilgangskartet, men om klienten har scopet, prøves første gang) eller med brukerens innlogging, med bryteren i lista over flyter,
  så editoren ikke åpnes. Krever det å slå flyten på igjen at en person godkjenner skrivingen i saker, sier Neo det, og
  da gjør brukeren det.
- Skriptet kaller sandkassen med maskinklienten (`neo.byEnv.sandkasse.apiClient`). Produksjonen endres ikke herfra:
  endringen promoteres fra sandkassen av kundens org-admin i Neo, og den står da i revisjonsloggen.

## Slik gjør du det

1. Gjennomfør:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/konfig.mjs" apply
   ```

   Skriptet gjør dette, og stopper ved første avvik:
   - lager planen på nytt og sjekker den mot `<reportsDir>/plan-<miljø>.json`, den committede. Er den ikke den samme,
     er sandkassen eller filene endret siden planen ble laget, og ingenting skrives;
   - godtar en fil som var ny eller endret i den committede planen og nå er uendret: den er alt skrevet (greina under
     løkka), og hoppes over. Slik går gjennomføringen fra `main` etter merge;
   - skriver hver fil som er ny eller endret, i rekkefølgen planen har, med hashen planen ga fila. Hashen gjelder
     sandkassen slik den er når filene før er skrevet, så en fil som peker på et objekt en annen fil lager, går;
   - skriver et oppgavemal-sett med steg som venter på en sakstype, én gang til når sakstypene er skrevet.
2. Exit 1: si hva som er skrevet (skriptet lister det) og hvorfor det stoppet:
   - **Planen er ikke den som er committet:** lag planen på nytt (`/forvaltning:plan`) og commit den. Krever GitHub
     en godkjenning, gjelder den den nye planen.
   - **409:** noe er endret i sandkassen mellom planen og skrivingen. Lag planen på nytt.
   - **422:** Neo avviste fila. Grunnene står i svaret.
   - **Avvist med `CASE_ACCESS_REQUIRED`:** flyten er aktiv og skriver i saker (se «Før du starter»).
   - **403 `TOKEN_…`:** sandkassen er satt til begrenset tilgang for tokens (for eksempel bare utkast av flyter, ikke
     KI-oppsettet). Da kan en fil heller ikke publisere, avpublisere eller endre en publisert dokumentmal,
     saksdatainstruks eller behandlingsregel, aktivere en saksdatamal, skrive en hendelsestype eller slette en status ved å
     utelate den (`TOKEN_KEEPS_PUBLISHED_CONTENT`), og ikke endre en publisert flyt, et publisert skjema eller en aktiv
     strøm. Agenten gjør da endringen i sandkassen med brukerens innlogging i Neo, tar snapshot etterpå, og ser at fila og
     snapshotet er like. Eller org-admin åpner tilgangen; valget er org-adminens, og agenten endrer det ikke.
   - **Steget har byttet navn:** Neo avviser en fil med et gammelt stegnavn og sier det nye («Den heter nå «…»»). Bytt
     `type` på stegene i filene, lag planen på nytt og commit. Bare navnet i fila er endret, ikke det brukeren ser.

   Det som alt er skrevet, står: hver fil er sin egen transaksjon.
3. Snapshot av sandkassen (`/forvaltning:snapshot`). Filene som ble gjennomført, er nå like i `oppsett/` og i
   snapshotet.
4. Se etter det Neo merker som «trenger konfig» på det som ble skrevet (flytene, malene). Neo validerer noe først etter
   at fila er skrevet, så en grønn plan sier ikke at alt er koblet. Det som er merket, er et funn i runden.
5. Etter merge: si til kunden at endringen ligger i sandkassen og kan promoteres, og hva som bør testes før det.
   Forhåndsvisningen av promoteringen i Neo viser om produksjonen mangler en integrasjon eller postboks en flyt er
   bundet til (et gap på flyten). Kundens org-admin setter den opp i produksjonen, med samme navn og adresse, før
   promoteringen, og agenten gir stegene ferdig forberedt.

## Det Neo gjør med hver fil

- Objektet blir slik fila sier, med en versjon før og en etter i Neo. Revisjonen viser maskinklienten; godkjenningen
  er PR-en.
- Det fila har fjernet, blir stående (planen viste det som «blir stående i Neo»).
- En flyt beholder statusen sin: en aktiv flyt er aktiv etterpå, og godkjenningen til å skrive i saker stemples på
  nytt. Med begrenset tilgang for tokens kan bare en flyt som er utkast, endres.
- En veiviser skrives som utkast. Agenten publiserer den i sandkassen med brukerens innlogging.

## Det som gjøres utenom

- Det som ikke er med i filene (`ikke-med.md` i snapshotet), og stegene i kravene (`blir: steg`), gjør agenten i
  sandkassen med brukerens innlogging, og snapshotet etterpå viser at det er gjort. Hva et menneske gjør, står i
  README-en til `solution`, under «Løkka».
- Den samme kommandoen kan kjøres av en jobb i GitHub etter merge, med maskinklientens hemmelighet som secret.
