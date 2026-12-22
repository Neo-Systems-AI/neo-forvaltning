---
name: review-config
description: Går gjennom konfigen i Neo for ett miljø mot mønstrene for god konfig - det som kan sjekkes maskinelt med skriptet (navn brukt to ganger, sakstyper uten beskrivelse, KI-forslag uten kriterium, flyter som ikke er aktivert), og resten ved å lese konfigen mot reglene per flate - med en prioritert liste over tiltak. Bare lesing. Bruk før en løsning gis til kunden, når et oppsett skal tas over, eller jevnlig.
---

# Gjennomgangen av konfigen

Mønstrene er ett regelsett. Det som kan sjekkes maskinelt, sjekker skriptet; resten leses mot reglene. Begge gir funn
med samme regel-id, så et funn alltid viser til regelen som sier hvorfor.

**Inn:** konfigen slik den kjører i miljøet, hentet fra Neo i steg 1, og mønstrene (stien gir
`node "${CLAUDE_PLUGIN_ROOT}/scripts/docs.mjs" monstre`). **Ut:** funnene og tiltakene, i svaret. Endringene går som en
PR i repoet.

## Slik gjør du det

1. **Hent konfigen** slik den kjører nå i miljøet, med maskinklienten (`neo.byEnv.<miljø>.apiClient`):

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/uttrekk.mjs" <mappe som ikke committes> [--miljo <miljø>]
   ```

   Skriptet lagrer sakstypene, feltene og flytene uendret. Reglene trenger svarene fra Neo slik de kjører, også det
   som ikke er konfig (om en flyt er aktivert), så de leser ikke snapshotet til `forvaltning`. Er uttrekket eldre enn
   i dag, hent det på nytt.
2. **Kjør reglene** på uttrekket:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/rules.mjs" <mappa med uttrekket>
   ```

   «Ikke vurdert» betyr at fila regelen trenger, mangler i uttrekket. Si det; det er ikke grønt.
3. **Les resten mot mønstrene,** også de delene av reglene skriptet ikke kan avgjøre. Start med grunnreglene og
   beslutningstabellene, og se etter fellene (`klasse: felle`):
   en status som er arbeid, et felt ingen leser, et utfall som to statuser, det innsikten skal telle men ingen flyt
   skriver. Les én flate om gangen.
   Se særlig etter disse, som ser riktige ut og stopper en kjøring eller gir feil svar:
   - en sakstype med saksbehandling uten veiviser, eller et objekt uten en plass i et steg i veiviseren;
   - en skriving av et tall, en dato, ja/nei eller et tabelloppslag fra en variabel som kan være tom tekst, uten en
     betingelse foran;
   - et navn på et felt eller et utdata som ikke finnes i kilden (laget, appens datamodell, noden), eller som har
     andre store og små bokstaver;
   - et punkt fra en adresse slått opp med «Søk adresse», ikke med Kartverkets adresser og kommunenummeret;
   - et kartlagsøk som kan gi flere enn 20 treff, uten at resten hentes;
   - en node som peker på en integrasjon med noe annet enn typen og navnet.
4. **Svar** med rødt først, så gult, så info, med regel-id-en, objektet og ett tiltak per funn. Et tiltak er en endring
   i konfigen i repoet, ikke en endring rett i Neo.

## Regler

- **Bare lesing.** Gjennomgangen endrer ingenting i Neo.
- **En regel kunden ikke vil ha,** slås av i `.claude/neo.config.json` (`solution.off`), med id-en. Slå aldri av en
  regel for å bli kvitt et funn uten at kunden har bestemt det; beslutningen står i PR-en som slår den av.
- **Et funn som er et brudd med vilje,** står i sporingen til objektet med grunnen. Si det i stedet for å melde det som
  feil.
