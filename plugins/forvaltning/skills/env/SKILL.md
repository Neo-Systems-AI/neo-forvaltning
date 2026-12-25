---
name: env
description: Viser trappa for repoet - verktøyene, innloggingene, repoet og pluginene, maskinklienten og nøklene, MCP-koblingen, kildene, og systemene integrasjonene trenger - i fast rekkefølge, grønt eller rødt, med én neste handling per rødt trinn, og under den hva hver plugin som er på, leser fra .claude/neo.config.json og hva som mangler. Det skriptet ikke kan se, står som «sjekkes av start». Gir en feilkode når et trinn er rødt. Bare lesing. Kjør når en plugin ikke gir det du venter, og etter at repoet er satt opp.
---

# Trappa

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/check-setup.mjs"
```

**Trappa** står øverst: trinnene i fast rekkefølge, hvert grønt eller rødt, med radene under.

| # | Trinnet | Hva skriptet ser |
|---|---|---|
| 1 | Verktøyene | `git`, `gh`, `node` (22 eller nyere) og `az` |
| 2 | Innloggingene | `gh` mot verten der repoets `origin` ligger |
| 3 | Repoet og pluginene | Git-repoet, `origin`, `kunde.yaml` fylt ut, config-fila, `forvaltning` og `solution` på, pluginene som er på, installert, og versjonene: pluginene mot markedsplassen på maskinen, og malen og sjekken repoet er på mot dem pluginen er laget for |
| 4 | Maskinklienten og nøklene | Hvelvet, adressene til sandkassen (API-et, og Neo i nettleseren), maskinklienten, `az` i tenanten til hvelvet (når hvelvet er kjent), nøklene i hvelvet (bare navnene), og et token fra Neo. Avslår Neo tokenet, sier raden om klienten ikke finnes i sandkassen, er stengt, eller har en annen hemmelighet enn den i hvelvet |
| 5 | MCP-koblingen | MCP-serverne i `.mcp.json`, når `monitoring` eller `data` er på |
| 6 | Kildene | Registeret i `felles/kilder/` har kilder |
| 7 | Systemene og utstederne | Én rad per system integrasjonene kobles til, og per utsteder av klientene deres, regnet ut av det som er i bruk (pekerne i `oppsett/` og `neo.iBruk` i config-fila), mappene i `integrasjoner/`, pluginene som er på, og manifestene deres: pluginen, oppgavene hos kunden og beviset, utstederen av klientene, verdiene og scopene i config-fila, nøklene i hvelvet og integrasjonene i sandkassen. En type ingen plugin kjenner, og en kilde til manifestene som er bak, er gule rader. Neste steg kommer fra `integrasjoner.mjs` |

- **❌** er et rødt trinn eller en rød rad. Et rødt trinn har én neste handling: den på den første røde raden.
- **⚠️** er noe som er bak eller ikke stemmer: en plugin som er på, men ikke står i installasjonslista, en plugin bak
  markedsplassen, ulike versjoner i flere scopes, malen eller sjekken, adressen til Neo i nettleseren som mangler, eller
  to miljøer med samme adresse. Trinnet står grønt, og raden sier hva som retter det.
- **◻️ sjekkes av start** er det skriptet ikke kan se: innloggingen i Neo i nettleseren, innloggingen med `/mcp`, og
  koblingene til kildene. `/forvaltning:start` sjekker dem.

**Under trappa** står én tabell per plugin som er på, med det pluginen leser:

- **Kilden** står på hver linje: `config` er satt i fila, `plugin-standard` følger med pluginen, `usatt` mangler, og
  `hvelvet` er en nøkkel pluginen trenger i hvelvet, med det faste navnet.
- **❌** er noe påkrevd som mangler: MCP-serveren for et miljø, en verdi, en klient i `maskinporten.klienter` som en
  plugin viser til, eller hvelvet (`hvelv`) når en plugin trenger en nøkkel.

Exit 0 når alt er grønt, 1 når et trinn eller en rad er rød. `--json` gir det samme som JSON. Rett det første røde
trinnet, og kjør på nytt til den gir exit 0. Om nøklene står i hvelvet, og hvordan de legges inn, viser
`/forvaltning:nokler`. Hvor mye av trappa som vises til personen, står i `${CLAUDE_PLUGIN_ROOT}/docs/oppsettet.md`,
under «Slik snakker du med personen».

## Regler

- **Fila har ingen hemmeligheter, heller ikke referanser.** Den sier bare hvilket hvelv; nøklene har faste navn, og
  `/forvaltning:nokler` legger dem inn.
- **Mangler repoet eller fila**, kjør `/forvaltning:start`. Den fortsetter fra det første røde trinnet.
