---
name: oppstart
description: Setter opp et repo for oppsettet i Neo - et kunderepo eller et repo for standardløsninger - eller skrur på en plugin til. Lager repoet som en kopi av malen i et tomt, privat repo, intervjuer, skriver kunde.yaml, .claude/neo.config.json med hvelvet, sandkassen, produksjonen og maskinklienten skriptene kaller sandkassen med, og skrur på pluginene. MCP-koblingen settes bare opp for pluginene som trenger den (data, monitoring). Kjør når et nytt repo skal lages fra neo-forvaltning-mal, eller når en plugin skal tas i bruk.
---

# Oppstarten

Målet er at repoet kan brukes etterpå: `/forvaltning:env` er grønn, `konfig.mjs token` får et token, og et snapshot av
sandkassen kan tas.

Snapshot, plan og gjennomføring går med skript som kaller Neo sitt API med en **maskinklient i sandkassen**, ikke
gjennom MCP. Svarene går ikke gjennom modellen, og den samme kommandoen virker lokalt og i en jobb i GitHub.

## 1. Opprettelsen

Hopp over dette når repoet finnes.

Pluginene installeres fra markedsplassen på github.com, i personens egen Claude Code. Repoet ligger der den som eier
det, har sin GitHub: kundens egen organisasjon, på github.com eller på kundens GitHub Enterprise. Har ikke kunden en
organisasjon ennå, ligger repoet hos forvalteren, med tilgang for kunden, og flyttes til kundens organisasjon når den
finnes (GitHub flytter historikken, PR-ene og tilgangene med). `forvalter` i `kunde.yaml` sier hvem det er.

Repoet lages som en kopi av malens filer, ikke med «Use this template», fordi malen og repoet kan ligge på ulike
GitHub-verter.

1. **En org-admin** i organisasjonen der repoet skal ligge, lager et tomt, privat repo uten README, lisens eller
   `.gitignore`. Agenten gir lenken til siden og navnet repoet skal ha.
2. Kopier malens filer inn, uten historikken:

   ```bash
   git clone --depth 1 https://github.com/Neo-Systems-AI/neo-forvaltning-mal.git <repo>
   cd <repo> && rm -rf .git && git init -b main
   git add -A && git commit -m "Fra neo-forvaltning-mal $(cat VERSION)"
   git remote add origin <adressen til det nye repoet> && git push -u origin main
   ```

3. **Den første pushen gjør org-admin.** Har org-en et regelsett som krever PR, kan org-admin gå forbi det; alt etter
   den går som PR.

## 2. Intervjuet

Spør om det som mangler, ett tema om gangen, og vis hva du har før du skriver:

1. **Typen:** kunderepo (`kunde`) eller repo for standardløsninger (`standard`). For en kunde: navnet og
   organisasjonsnummeret. For standardløsninger: partneren eller Neo, som eier dem.
2. **Hvem:** den som godkjenner endringer (navn og GitHub-bruker eller -team), og den som forvalter (kunden selv, Neo
   Systems, eller en partner med egen avtale).
3. **Miljøene:** `sandkasse` og `produksjon`, og adressen til API-et i Neo for hvert: api-serveren, ikke nettsiden
   (i development `https://api-server-development.<…>.azurecontainerapps.io`). Nettsiden svarer ikke på `/api/config`.
4. **Hvelvet:** navnet på Key Vault-hvelvet nøklene skal ligge i: kundens for kundens systemer (oppgavene står i
   `${CLAUDE_PLUGIN_ROOT}/docs/hvelvet.md`), og personen som legger dem inn, har tilgang til det. Et testrepo eller en
   demo bruker forvalterens felles hvelv, og får da et kort navn for repoet, `nokkelPrefiks`, så nøklene ikke krasjer
   med de andre repoenes.
5. **Maskinklienten:** har org-admin laget en maskinklient i **sandkassen** (*API-klienter → Ny API-klient*, slaget
   «Maskin»)? Den trenger `read`, `create` og `update` på scopene for konfig, slik Neo kaller dem:

   | Scope | Det som står i konfig-fila |
   |---|---|
   | `workflow` | sakstypene, statusene og statussettene, oppgavemal-settene, flytene og innboks-taggene |
   | `custom_field` | feltene |
   | `template` | malene |
   | `instruction` | behandlingsreglene |
   | `case_run_instruction` | saksdatainstruksene og relasjonsinstruksene |
   | `case_data_template` | saksdatamalene |
   | `case_wizard` | veiviserne |
   | `relation_view` | relasjonsvisningene |
   | `flow_event_type` | hendelsestypene |

   Ikke mer: saker, kontakter, innboksen og kjøringene trenger den ikke. Tokenet viser scopene klienten fikk
   (`konfig.mjs token`); en 403 i snapshot eller plan sier hvilket som mangler. Neo viser klient-ID-en og hemmeligheten
   én gang. Klient-ID-en er ikke en hemmelighet. Hemmeligheten legges i hvelvet som `neo--sandkasse-klient` (med prefikset foran i et delt hvelv) når repoet sjekkes, og står aldri i repoet eller i samtalen.
   - Klienten er bundet til sandkassen, og plan og apply virker bare der, så den kan aldri skrive i produksjonen.
   - Revisjonen i Neo viser maskinklienten. Godkjenningen av en endring er PR-en.
6. **Pluginene:** `forvaltning` og `solution` alltid. `monitoring` og `data` leser kjøringer og saker gjennom MCP med
   personens egen innlogging: bare når kunden vil det, og `data` leser personopplysninger. Pluginen for et system
   (`altinn`, `entra`, `documaster` …) når løsningene bruker systemet.

## 3. Skriv det

- **`kunde.yaml`:** `type`, `kunde` (navn og organisasjonsnummer), `godkjenner`, `forvalter`, og versjonene repoet er
  laget for under `verktoy` (malen fra `VERSION`, og `forvaltning`).
- **Godkjenningen** er kundens: hvem som godkjenner, og hvordan (regler for `main`, CODEOWNERS eller annet), følger
  kundens rutiner. Vi krever bare at Neo endres fra en merget PR, og det sikrer gjennomføringen selv.
- **`.claude/neo.config.json`:** hvelvet, miljøene og maskinklienten. Ingen hemmeligheter, heller ikke referanser:

  ```json
  {
    "version": 1,
    "hvelv": "<hvelvet, for eksempel kv-kunde>",
    "neo": {
      "environments": ["sandkasse", "produksjon"],
      "defaultEnv": "sandkasse",
      "byEnv": {
        "sandkasse": { "url": "https://<adressen>", "apiClient": { "clientId": "<klient-id>" } },
        "produksjon": { "url": "https://<adressen>" }
      }
    }
  }
  ```

  En del per plugin bare når pluginen trenger noe; sjekken av oppsettet sier hva.
- **`.claude/settings.json`:** `enabledPlugins` med `<plugin>@neo-forvaltning: true` for hver plugin som skal på.
- **Bare når `monitoring` eller `data` er på:** `mcpServer` (`neo-<miljø>`) under `neo.byEnv.<miljø>`, og
  MCP-serveren med kommandoen fra Neo (*API-klienter → Koble til Claude*, slaget «Claude Code»):

  ```bash
  claude mcp add --scope project --transport http --client-id <klient-id> neo-<miljø> <adressen>/api/mcp
  ```

Commit på en gren og åpne en PR.

## 4. Sjekk det

1. Kjør sjekken av oppsettet (`/forvaltning:env`), og rett det den sier mangler, til den gir exit 0.
2. Be personen logge inn med `az login` i tenanten til hvelvet, og kjøre `nokler.mjs fyll` (`/forvaltning:nokler`)
   i en terminal: den legger inn nøklene pluginene trenger, også maskinklientens, uten at verdien vises. Agenten
   kjører bare sjekken etterpå.
3. `node "${CLAUDE_PLUGIN_ROOT}/scripts/konfig.mjs" token`: maskinklienten får et token. Avviser Neo den, er klient-ID-en
   eller hemmeligheten feil, eller klienten er stengt.
4. `/forvaltning:snapshot`, og se at det som kommer, er fra org-en du venter. En 403 betyr at klienten mangler et
   scope; Neo sier hvilket.
5. Kjør repoets sjekk:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/sjekk.mjs" --base origin/main
   ```

6. Er `monitoring` eller `data` på: be personen logge inn med `/mcp` og starte Claude Code på nytt.

## Regler

- **Ingen hemmeligheter i noen fil.** Nøklene ligger bare i hvelvet, med faste navn.
- **Endre bare det som mangler.** Finnes en verdi, spør før den byttes.
