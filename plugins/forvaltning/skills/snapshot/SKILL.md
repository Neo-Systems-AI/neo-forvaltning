---
name: snapshot
description: Henter oppsettet som kjører i Neo sin sandkasse som filer i repoet, slik Neo selv skriver dem, med et skript som kaller Neo sitt API med maskinklienten, og viser hva som er endret siden forrige snapshot. Bare lesing. Kjør før og etter hver endring, og når du skal se hva som har endret seg utenom repoet.
---

# Snapshot av oppsettet

Et snapshot er backup, grunnlag for oppsettet i repoet og historikk: git-historikken til snapshotene er historikken
til oppsettet. Det endrer ingenting i Neo.

Neo skriver filene selv (`GET /api/config/export`). Formen, nøklene og pekerne er Neo sine, så filene kan legges rett i
`oppsett/`, og plan og gjennomføring forstår dem uten at noe oversettes her. Skriptet henter dem med maskinklienten
(`neo.byEnv.<miljø>.apiClient`) og skriver dem selv, så svaret går ikke gjennom modellen, uansett hvor stort det er.

## Slik gjør du det

1. Ta snapshotet (miljøet er `neo.defaultEnv`, sandkassen, med mindre det er sagt):

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/konfig.mjs" export [--miljo <miljø>]
   ```

   Skriptet skriver hver fil på stien Neo ga i `<snapshotDir>/<miljø>/`, fjerner filene Neo ikke lenger har, og
   skriver `ikke-med.md`: det som finnes i Neo, men ikke er med i filene ennå, med grunnen. Det sier hvilket miljø og
   hvilken adresse det hentet fra.
2. Feiler det:
   - **Neo kan ikke skrive oppsettet som filer** (to oppgavemal-sett med samme navn, en peker uten nøkkel): ingenting
     skrives. Agenten retter dem i sandkassen med brukerens innlogging, og tar snapshotet på nytt. Gjelder det
     produksjonen, vis problemene til personen.
   - **Maskinklienten mangler eller avvises:** se `/forvaltning:env` og `node … konfig.mjs token`.
3. Filene og `ikke-med.md` committes, med meldingen `snapshot: <miljø> <dato>`.
4. Si kort hva som er endret siden forrige snapshot (`git diff --stat`). En endring som er gjort i Neo og ikke gjennom
   repoet, er like gyldig: kunden endrer ofte i Neo. Ta den inn i `oppsett/` i samme PR, slik
   [Ta inn det som er endret i Neo](#ta-inn-det-som-er-endret-i-neo) sier, så neste plan ikke skriver den tilbake. Bare
   om kunden sier at endringen var en feil, rettes den i Neo i stedet.

## Ta inn det som er endret i Neo

Etter at noe er laget eller endret i Neo (en katalogløsning tatt i bruk, en tabell fylt, en flyt rettet), og
snapshotet er tatt:

1. Se forskjellen. Bare lesing:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/konfig.mjs" forskjell [--miljo <miljø>]
   ```

   Skriptet lister det som bare finnes i sandkassen, det som bare finnes i `oppsett/`, og filene med ulikt innhold.
   Neos plan avgjør om innholdet er ulikt. Teksten i filene sammenlignes ikke, for nesten hver fil skiller seg i
   kommentarer, rekkefølge og standardverdier. Sier det «ta snapshot først» på en fil, er snapshotet eldre enn
   endringen i Neo. Exit 1 når `oppsett/` og sandkassen er ulike; det sandkassen har
   utenom `oppsett/`, gir ikke exit 1.
2. Velg hva som hører til oppsettet. Det løsningene bruker, hører til. Standardoppsettet Neo gir hver org, og det
   som er laget for noe annet, gjør det ikke. Er du i tvil om en fil er kundens, spør med navnet på det den er i Neo.
3. Ta filene inn, med stiene fra forskjellen:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/konfig.mjs" ta-inn <sti> [<sti> …]
   ```

   Skriptet kopierer bare filene som er navngitt, fra snapshotet til samme sti i `oppsett/`. Det leser sandkassen
   først, og tar bare inn en fil som er lik det sandkassen har nå. Det sier når snapshotet er fra. Det stopper uten å
   skrive noe når snapshotet er eldre enn sandkassen, når sandkassen ikke kan leses, når snapshotet mangler en fil,
   eller når en sti går ut av mappa, gjennom en symlenke, eller har andre store og små bokstaver enn fila. Ta da
   snapshotet på nytt. Finnes fila fra før i `oppsett/`, sier det
   hva som erstattes, og krever `--erstatt`: fila blir slik Neo skriver den, og kommentarene i den går tapt. Les
   derfor fila i `oppsett/` først, og legg kommentarene som skal stå, tilbake etterpå.
4. Les filene som kom inn, lag planen (`/forvaltning:plan`), og ta dem med i den samme endringen. Planen skal si
   «uendret» for dem.

## Sandkassen og produksjonen

Snapshotet tas av sandkassen. Hva som skiller den fra produksjonen, viser forhåndsvisningen av promoteringen i Neo.

## Det som ikke er med ennå

Begynner grunnen i `ikke-med.md` med «Bryter reglene for konfig», kommer ikke objektet med av seg selv. Grunnen sier hvilken
regel det er. Den som forvalter oppsettet, retter objektet i Neo, og så tas snapshotet på nytt. Resten gjelder det Neo ikke
skriver som fil ennå:

`ikke-med.md` sier hva, per objekt, for eksempel en flyt som tildeler til et bestemt medlem. Det styres i Neo, og står
som et steg på kravet det gjelder (`blir: steg`). Når Neo tar det med, kommer det med i neste snapshot av seg selv.
