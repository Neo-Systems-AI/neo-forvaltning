---
name: gjennomfor
description: Gjennomfører en plan i Neo sin sandkasse med ett skript og maskinklienten, og sier hvilken konfigversjon (commit og gren) sandkassen fikk. Skriptet lager planen på nytt, stopper om den ikke er den som er committet, og skriver fil for fil; Neo skriver hver fil i én transaksjon og nekter om sandkassen er endret siden planen. Sandkassen er kundens testrigg: under test- og fiksløkka gjennomføres en konfigversjon fra greina, og main er det som gjelder. Promoteringen til produksjon gjør kunden i Neo. Bruk når en konfigversjon skal prøves i sandkassen, og når PR-en med planen er merget.
---

# Gjennomføringen

## Før du starter

- **Sandkassen er kundens testrigg.** Det som prøves der, er en konfigversjon: en commit med filene og planen. To
  måter å gjennomføre på:
  - **Under løkka** (bygg, gjennomfør, test, før funnene, rett): fra greina med endringen, før merge. Runden viser til
    konfigversjonen skriptet skriver ut. Greina merges når runden er ren og sjekken er grønn. Agenten merger selv; krever
    GitHub en godkjenning, ber agenten om den, slik README-en til `solution` sier under «Løkka».
  - **Etter merge:** fra `main`, så sandkassen har det som gjelder, før kunden promoterer.
- Filene og planen er committet. Skriptet stopper ellers, fordi en runde må kunne vise til versjonen den testet.
- **Det som godkjennes i PR-en,** når GitHub krever en godkjenning, er endringen i `oppsett/` (diffen mot `main`) og planen i
  `<reportsDir>/plan-<miljø>.md`. Planen lages mot sandkassen slik den er da planen lages. Under løkka er greina alt
  gjennomført i sandkassen, så en plan som lages på nytt etter en runde, viser det som er endret siden forrige
  gjennomføring, ikke alt som er endret mot det sandkassen hadde før løkka. Hele endringen er diffen i `oppsett/`.
- **Endre ikke flyten i Neo mellom planen og gjennomføringen.** Å åpne den og lese stegene endrer ikke planen. En
  endring gjør det, og gjennomføringen stopper da på «Planen er ikke den som er committet». Ta snapshot og lag planen på
  nytt.
- **En aktiv flyt som skriver i saker,** avvises i planen for et token med `CASE_ACCESS_REQUIRED`. Maskinklienten har
  ikke tilgang til å endre saker, så den kan ikke skrive en slik flyt mens den er aktiv. Da slår agenten flyten av i
  sandkassen, lager planen på nytt, gjennomfører, og slår flyten på igjen. Maskinklienten kan slå den av
  (`set_workflow_active`). Den slås på med brukerens innlogging, med bryteren i lista over flyter, fordi klienten ikke
  har tilgang til saker. Flyten må ha en ansvarlig for å slås på.
- **Har flyten en publisert versjon,** publiserer gjennomføringen den nye med en gang, også når flyten er slått av. En
  ny flyt lander som utkast.
- Skriptet kaller sandkassen med maskinklienten (`neo.byEnv.sandkasse.apiClient`). Produksjonen endres ikke herfra:
  endringen promoteres fra sandkassen av kunden i Neo (en administrator, prosessdesigner eller prosessingeniør), og den
  står da i revisjonsloggen.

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
   - **409:** les koden. `PLAN_STALE`: noe er endret i sandkassen etter planen, så lag den på nytt. `SANDBOX_NOT_READY`:
     sandkassen lages fortsatt, så vent. `WORKFLOW_RESPONSIBLE_REQUIRED`: velg en ansvarlig på flyten i Neo; fila har
     ikke den ansvarlige. Ellers sier meldingen hva flyten mangler.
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
4. Les lista over flyter i Neo. «… funn må rettes» på en flyt som ble skrevet, er et funn i runden. En grønn plan sier
   ikke at alt er koblet.
5. Etter merge: si til kunden at endringen ligger i sandkassen og kan promoteres, og hva som bør testes før det.
   Forhåndsvisningen av promoteringen i Neo viser om produksjonen mangler en integrasjon eller postboks en flyt er
   bundet til (et gap på flyten). Kunden setter den opp i produksjonen først, og agenten gir stegene ferdig
   forberedt. Hvilken integrasjon flyten får, og miljøverdiene, velges i promoteringen; samme navn gir et forslag.
   Veiviseren, relasjonsvisningene og dokumenttypene følger ikke med promoteringen. Har endringen noe av det, si det til
   kunden: det settes opp i produksjonen for seg, og endringen er ikke hel der før det er gjort.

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
