---
name: plan
description: Viser hva oppsettet i repoet vil gjøre i Neo sin sandkasse, fil for fil, så endringen kan leses i en PR før den gjennomføres, og godkjennes der når GitHub krever det. Et skript sender filene til Neo med maskinklienten; Neo prøver alle filene samlet uten å lagre, så en fil kan peke på det en annen fil lager, og sier hva som er nytt, endret, uendret eller avvist. Bare lesing. Kjør på en branch med endringen, og legg planen i PR-en. Brukes også på én fil mens den skrives.
---

# Planen

Planen er det endringen blir lest på, og det en godkjenning i GitHub gjelder når kunden krever en. Den skal kunne leses av den som eier prosessen, ikke bare av den som har gjort
endringen.

Neo lager planen. Neo prøver skrivingen av alle filene i sandkassen, i rekkefølgen de skrives, i én transaksjon som
rulles tilbake. Hver fil ser det filene før den lager, så en løsning bygget fra scratch (et nytt sett og en ny sakstype
som kobler det) kan planlegges før noe finnes i sandkassen. En fil som ikke kan gjennomføres (en peker som verken
finnes i sandkassen eller i en annen fil, en status som står to ganger), står som avvist i planen og ikke som en feil
under gjennomføringen. Skriptet sender filene og samler svarene; ingenting går gjennom modellen.

## Før du starter

- Ta snapshot først (`/forvaltning:snapshot`). Er noe endret i Neo siden forrige snapshot, tas det inn i `oppsett/`
  før planen lages. Planen sender alle filene, og en fil som er eldre enn sandkassen, ville satt endringen i Neo
  tilbake.
- Planen lages mot **sandkassen**. Neo planlegger og skriver bare der; produksjonen får endringen når kunden promoterer
  sandkassen i Neo.
- En flyt som bruker en integrasjon eller sender fra en postboks, skriver den som nøkkel. Hent de gyldige i stedet for
  å skrive navnet eller adressen for hånd:

  ```bash
  node "${CLAUDE_PLUGIN_ROOT}/scripts/konfig.mjs" miljo
  ```

  Tokenet står i `ref`.

## Én fil, mens den skrives

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/konfig.mjs" plan --fil <sti under oppsett/>
```

Skriptet sender alle filene, så fila kan peke på det de andre lager, og viser svaret for fila: `create`, `update` med
endringene, `unchanged`, eller `rejected` med grunnene. Rett fila til den ikke er avvist.

## Planen til PR-en

1. Lag planen for alle filene:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/konfig.mjs" plan
   ```

   Skriptet sender alle filene i ett kall, spør hva sandkassen har uten fil, og skriver `<reportsDir>/plan-<miljø>.md`
   og `.json`, i rekkefølgen Neo skriver filene. Exit 1 betyr at minst én fil er avvist; grunnen står i planen. En fil
   i en mappe Neo ikke kjenner, er avvist: flytt den; beskriver den noe som
   gjøres i Neo utenfor filene, hører det til kravet som et steg (`blir: steg`).
2. Skriv over planen, i klartekst og per sakstype: hva endres, hvorfor (lenke til kravet eller saken), og hva
   saksbehandlerne vil merke.
3. Commit `plan-<miljø>.md` og `plan-<miljø>.json`, og legg planen i PR-beskrivelsen. Krever GitHub en godkjenning, er
   godkjenningen av PR-en godkjenningen av akkurat denne planen. Gjennomføringen sjekker mot `plan-<miljø>.json`.

## Det planen sier

- **ny / endret / uendret / avvist:** Neo sitt svar per fil. En endring viser feltet, verdien før og etter.
- **Blir stående i Neo:** det fila har fjernet, men som Neo ikke fjerner (statuser, felt og koblinger på en
  sakstype). Det er alltid et spørsmål til kunden: skal det fjernes? Etter et ja fjerner agenten det i sandkassen
  med brukerens innlogging, og tar snapshot etterpå.
- **Det planen sier i tillegg,** også for en uendret fil: funn og advarsler i en mal eller en flyt, kartkilder som ikke
  finnes eller er slått av, tilgangsgrupper som er andre i Neo eller lages tomme, en visning som overtar som standard,
  steg som ikke er koblet eller får sandkassens egen integrasjon, prøvesvar som slettes, og en fil som skrives på nytt
  etter sakstypene. Les det før gjennomføringen: en tilgangsgruppe som lages tom, kan være en skrivefeil.
- **Ikke styrt fra repoet:** det som finnes i sandkassen uten en fil her. Gjennomføringen rører det ikke.

En grønn plan sier at Neo kan skrive filene, ikke at alt er koblet. Planen viser funnene i flytene og
stegene som ikke er koblet, og lista over flyter i Neo viser «… funn må rettes» etter gjennomføringen.

En aktiv flyt som skriver i saker, står som avvist med `CASE_ACCESS_REQUIRED`: maskinklienten kan ikke skrive den mens
den er aktiv. Agenten slår den av, og planen lages på nytt (`/forvaltning:gjennomfor`, «Før du starter»). En aktiv
eller publisert flyt avvises også når den mangler noe for å kjøre: en rettighet (`FLOW_RIGHTS_MISSING`), en åpning for
utsendingen (`SANDBOX_APP_SEND_NOT_ALLOWED`), et ferdig steg (`ACTIVE_WORKFLOW_GATES`) eller en ansvarlig
(`WORKFLOW_RESPONSIBLE_REQUIRED`). Den ansvarlige velges på flyten i Neo.

## Når Neo avviser en fil som var gyldig før

Neo endrer formatet, og avvisningen sier hva som er galt:

- **Et steg har byttet navn** («Den heter nå «…»»): bytt `type` på stegene i alle flytene samtidig.
- **En id i en tabell** der det skal stå en sakstype: skriv pekeren `ref:caseType:<slug>`, eller ta fila fra et nytt
  snapshot.
- **Et felt formatet ikke har lenger:** hold fila mot skjemaet (`GET <url>/api/config/schema`), og mot det samme objektet
  i et nytt snapshot.

## Regler

- Planen endrer ingenting i Neo.
- En fjerning er alltid et spørsmål til kunden, aldri noe som tas med stille.
