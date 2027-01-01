# Modellen: system, integrasjon, klient og utsteder

Begrepene er Neos egne. Pluginene sier hva de er mot Neo med dem, i manifestet sitt (`neo-plugin.json`), og
`forvaltning` kjenner bare begrepene. Her står de ett sted; alt annet viser hit.

| Begrep | Hva det er | I Neo | I manifestet |
|---|---|---|---|
| Systemet | Den eksterne parten: KS Fiks, Altinn, Documaster, Microsoft 365 | | `system`, navnet på parten |
| Integrasjonen | Neos kobling til et system, med typen Neo har. Et system kan ha flere typer | `AppName` | `integrasjoner[].type` |
| Klienten | Identiteten integrasjonen logger inn med. En integrasjon kan ha flere, hver i sin rolle | `IntegrationClient` | `integrasjoner[].klienter[]` |
| Utstederen | Den som utsteder klienten: Maskinporten, kundens Entra ID, eller systemet selv | `IntegrationClient.issuer` | `utsteder` i pluginen til utstederen |

Ved siden av integrasjonene har Neo tre andre slag et system kan ha, og de listes som det de er: `postbokser`
(`EmailProvider`), `innlogging` (`SsoProviderKind`) og `provisjonering` (SCIM). Typene, rollene og utstederne Neo har,
står i `neo-typer.json` i roten av repoet med pluginene, kopiert fra Neo.

## Klienten

En klient har:

- **rollen** Neo har for den: `service` (tjenesteklienten, som Neo selv logger inn med), `user` (brukerklienten, når en
  saksbehandler logger inn) eller `supplementary` (tilleggsklienten, en identitet til ved siden av tjenesteklienten);
- **autentiseringen** (`auth`): `CLIENT_SECRET`, `PRIVATE_KEY_JWT`, `CLIENT_CERTIFICATE` eller `NONE`;
- **utstederen:** pluginene til utstederne den kan ha (`utstedere`). Kan den ha flere, sier kunderepoet hvilken, i
  verdien som er merket `utsteder` på integrasjonen. En klient kunden har med seg, som et virksomhetssertifikat, har en
  utsteder utenfor modellen, og manifestet sier hvem (`utstederUtenfor`);
- **det den bærer:** scopene den skal ha, verdiene i config-fila og hemmelighetene i hvelvet.

KS Fiks har for eksempel to klienter på typen `KS_FIKS`: tjenesteklienten fra Maskinporten med scopet `ks:fiks`, og
integrasjonens egen klient (ID og passord), som KS Fiks utsteder. Lista over klienter er tom bare når Neo ikke har en
klient for typen.

**En klient hører til en organisasjon hos utstederen.** Den er kundens egen (`kunde.yaml`) når ikke klienten sier noe
annet, med `organisasjon` på klienten i utstederens del av config-fila
(`maskinporten.klienter.<navn>.organisasjon`). To klienter kan ha hver sin organisasjon. Personaen som logger inn for å
sette opp klienten, er den som handler for organisasjonen (`handler-for`).

Et system som utsteder klienter selv, er også utsteder, i sin egen plugin. **Klienten lages før integrasjonen,** fordi
integrasjonen trenger den. Rekkefølgen følger av det, og står ikke som et eget felt.

## I bruk

En type er i bruk hos en kunde når ett av tre gjelder:

- **Oppsettet peker på den:** en peker i `oppsett/`, `ref:integration:<type>/<navn>` eller
  `ref:mailbox:<leverandør>/<adresse>`.
- **Et steg i en flyt kaller med den:** en fil i `oppsett/` har en stegtype som kaller med en integrasjon, uten en
  peker til integrasjonen. Koblingen settes da i organisasjonen (`integrationId: org`). Hvilken type en stegtype kaller
  med, står under `steg.integrasjon` i `neo-typer.json`. Oversikten sier hvilke filer og hvilke steg, og at koblingen
  settes i organisasjonen. Navnet på integrasjonen står ikke i fila, så typen er i bruk, og oversikten ser etter en
  integrasjon av typen i sandkassen. At den finnes, sier ikke at steget er koblet til den: det sier planen fra Neo per
  steg, og `etablert.mjs` viser hvert steg som står ukoblet. Et steg som verken har en peker eller `org`, avviser Neo
  i planen.
- **Kunderepoet sier det:** typen står under `neo.iBruk.<slag>` i `.claude/neo.config.json`. Det er for det ingen fil
  viser: innloggingen, provisjoneringen, en postboks som bare mottar, og en integrasjon som settes opp før flyten
  som bruker den, er bygget.

```json
"neo": {
  "iBruk": { "innlogging": ["ENTRA_ID"], "provisjonering": ["SCIM"], "postbokser": ["MICROSOFT"] }
}
```

Ingenting annet gjør en type til i bruk. Begrepet står ett sted i koden (`refsIn` i `integrasjoner.mjs` og `iBruk` i
`manifester.mjs`), og oversikten over integrasjonene, tilstanden og `etablert.mjs` bruker det samme. En postboks i bruk
trenger integrasjonen den kobles til gjennom, så den er også i bruk. Sandkassen sier hva som finnes, ikke hva kunden
bruker: en type som finnes der uten å være i bruk, er til informasjon. Bare typer i bruk krever noe: klientene, verdiene
og hemmelighetene deres, og utstederen når en klient i bruk er utstedt der.

## Per miljø i Neo

Integrasjonene og klientene er per miljø i Neo: sandkassen har sine, og produksjonen sine.

- **Verdiene** i config-fila som er ulike i miljøene, står under `<plugin>.byEnv.<miljø>`, på samme sti som ellers:
  `fiks.byEnv.sandkasse.integrasjon`. Det som står rett under `<plugin>`, gjelder alle miljøene. Skriptene leser fila
  slik den gjelder for miljøet de arbeider i, som er sandkassen (`neo.defaultEnv`).
- **Stegene** hos kunden står én gang, med statusen og beviset per miljø (`miljo` på steget).
- **Navnene** kan være ulike. En fil har navnene på integrasjonene og postboksene i produksjonen, og sandkassen kan ha
  sine egne («Fiks» og «Fiks test»). Neo sier i planen hvilken steget får (`sandboxBindings`), og `integrasjoner.mjs`,
  `tilstand.mjs` og `etablert.mjs` følger det. Vet ikke Neo hvilken som svarer til hvilken, avviser planen fila, og
  kunden velger det i promoteringen i Neo (en administrator, prosessdesigner eller prosessingeniør).
- **En verdi er verifisert i et miljø** når et bevis i det miljøet lister stien med fingeravtrykket av verdien
  (`bevis.verdier`, `<sti>@<fingeravtrykk>`). Endres verdien, må den leses tilbake på nytt.

## Valg og verdier som leses tilbake

Hver verdi i manifestet til et system eller en utsteder er ett av to:

- **Et valg** kunden tar: miljøet hos systemet, hvilken utsteder en klient har, og navnet på klienten. Manifestet
  merker det med `valg`, `utsteder` eller `klient`. Et valg finnes ikke i systemet, så det leses ikke tilbake og
  trenger ikke bevis.
- **En verdi som leses tilbake** fra systemet: en klient-ID, en integrasjons-ID, et scope. Oppskriften har et steg
  der «Leser tilbake» nevner stien, og beviset på steget lister den.

`scripts/check.mjs` stopper en verdi som er ingen av delene, så ingen verdi kan stå som ikke verifisert for alltid.

Oversiktene måler ett miljø, og sier hvilket.

## Identitetene og evnene

To felt i manifestet sier det `forvaltning` ellers ikke kan vite om et system. Begge står uttrykkelig, også som tom
liste: et manifest uten feltet er fra før feltet fantes, og sier ikke «ingen». Da står raden som «kan ikke avgjøres»,
med pluginen som må oppdateres, og er aldri grønn.

- **`identiteter`** (på manifestet) er systemene stegene i oppskriften logger inn i, slik personaene navngir dem. Ett
  av flere skrives som en liste i lista. Oversikten over integrasjonene sier før et steg starter om en persona med
  identiteten mangler, for organisasjonen klienten hører til.
- **`evner`** (på en integrasjon) er det integrasjonen må være klar for utover «klar til bruk»: `id` slik Neo har den,
  `navn`, `steg` (stegtypene i en flyt som bruker evnen) og `doc` (hva som måler den i Neo, og hva den krever).
  `etablert.mjs` viser det Neo sier om evnene flytene i `oppsett/` bruker. `scripts/check.mjs` holder stegene mot kopien av Neos steg i `neo-typer.json`, så en
  skrivefeil ikke gir en evne ingen flyt bruker.

`format` er ikke økt for de to feltene. En eldre `forvaltning` leser manifestet som før og ser bort fra dem, så
systempluginene kan oppdateres først. Et nyere format ville den ikke lest i det hele tatt. Den andre veien, en ny
`forvaltning` med en eldre systemplugin, fanges av regelen over: feltet mangler, og raden er ikke grønn.

## Hvor manifestene leses

`forvaltning` leser manifestet til en plugin der pluginen er installert, så manifestet og oppskriften er samme
versjon. For en plugin som ikke er installert, leser den markedsplassen på maskinen, så den kan si hvilken plugin som
mangler. Et nytt system eller en ny type kommer derfor når pluginene oppdateres, uten en ny versjon av `forvaltning`.
Manifestet har en formatversjon (`format`); et format som er nyere enn `forvaltning` forstår, leses ikke, og gir en
gul rad som sier at pluginene må oppdateres.
