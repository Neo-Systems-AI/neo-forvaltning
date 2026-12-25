# entra

Oppsettet i kundens egen Microsoft-tenant for Neo: innlogging med Entra ID, brukerprovisjonering med SCIM, og en
felles postboks i Exchange Online inn i innboksen. Kommandoene mot Microsoft er ett skript (`scripts/entra.mjs`) som
et menneske kjører med sin egen innlogging, og agenten leser utdataene og finner feilen. I Neo gjør agenten det som verken
bærer en hemmelighet eller kan stenge noen ute, over MCP, når Neo er koblet til; resten gjør mennesket i nettleseren.

| Skill | Hva |
|---|---|
| `entra:set-up-sso` | SSO, «Kun SSO», SCIM og grupper koblet til jobbroller og tilgangsgrupper, med en prøve på testbrukere |
| `entra:set-up-shared-mailbox` | En felles postboks koblet til innboksen, med app-tilgang avgrenset i Exchange |

De to er uavhengige: en organisasjon kan ha den ene uten den andre, og de bruker hver sin app i Entra.

Mot Neo er pluginen to ting, og manifestet (`neo-plugin.json`) sier begge: systemet Microsoft 365, med integrasjonen
`MICROSOFT`, postboksene, innloggingen (`ENTRA_ID`) og provisjoneringen (SCIM); og utstederen Entra ID, for klienten
til en integrasjon som logger inn gjennom kundens tenant.

Oppskriftene for kunden står i [`docs/entra.md`](./docs/entra.md) (innlogging og brukere),
[`docs/exchange.md`](./docs/exchange.md) (felles postbokser) og
[`docs/app-registrering.md`](./docs/app-registrering.md) (en klient for en integrasjon): hva kunden gjør, og når det
er ferdig. Skillene har
rekkefølgen, hvem som gjør hva, kontrollen og feilene, og viser til skriptet for kommandoene. Ingenting står to steder.

## Config

Verdiene som ikke er hemmelige, står under `entra` i `.claude/neo.config.json`: `tenantId`, `sso.clientId`, `domene`
og `exchange.clientId`. Agenten leser dem av i Entra og skriver dem der. Hemmelighetene (`entra--sso-client-secret`,
`entra--scim-token` og `exchange--client-secret`) legger personen i hvelvet. `entra:set-up-sso` bruker Neos
MCP-server når den er koblet til for organisasjonen (eier eller administrator), og virker uten.

## Det kunden må ha selv

- En Entra-tenant, og en konto som kan opprette apper og gi administratorsamtykke.
- Entra ID P1 eller P2 for å tildele grupper til en app. Uten det kan enkeltbrukere tildeles, men ikke grupper.
- Exchange Online og en Exchange-administrator, for den felles postboksen.
- Tilgang til DNS for e-postdomenet, for TXT-posten som verifiserer domenet.

Client secret og SCIM-token er kundens. De kopieres rett fra kilden til Neo eller Entra, og står aldri i en fil, i
config eller i chatten.
