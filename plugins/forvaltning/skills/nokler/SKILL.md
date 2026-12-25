---
name: nokler
description: Nøklene repoet trenger i hvelvet - maskinklienten mot Neo og hemmelighetene til systemene - med de faste navnene pluginene bestemmer, om de står i hvelvet, og den ene kommandoen et menneske legger dem inn med. Bare navn, aldri verdier. Kjør når repoet settes opp, når en plugin kommer til, når en nøkkel skal byttes, eller når et skript sier at en nøkkel mangler.
---

# Nøklene

Nøklene ligger bare i hvelvet. Repoet sier hvilket hvelv (`hvelv` i `.claude/neo.config.json`), og pluginene sier
hvilke nøkler de trenger, med faste navn i formen `<system>--<navn>`: `neo--sandkasse-klient`,
`fiks--integrasjon-passord`. Ingen skriver en referanse noe sted. Skriptene henter
nøkkelen fra hvelvet for kjøringen, med personens egen innlogging, og lagrer den aldri. I CI har jobbens hemmeligheter
de samme navnene, med store bokstaver og `_`. Mer i `${CLAUDE_PLUGIN_ROOT}/docs/hvelvet.md`.

## Se hva som trengs, og om det står der

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/nokler.mjs"
```

Tabellen viser hver nøkkel pluginene som er på, trenger, hvilken plugin som trenger den, om den står i hvelvet, og
navnet den har i CI. Bare navn. Exit 1 når en påkrevd nøkkel mangler, 2 når hvelvet ikke kunne leses.

- **«Please run 'az login'»:** be personen logge inn med `az login`, i tenanten til hvelvet.
- **«Forbidden»:** personen har ikke tilgang til hvelvet. Kunden gir den (rollen står i `hvelvet.md`).
- **«hvelv er ikke satt»:** skriv navnet på hvelvet i config-fila (`"hvelv": "kv-kunde"`).

## Legg inn det som mangler

**Personen limer inn verdiene, med sin egen innlogging i `az`.** Steget gis slik et menneskesteg gis (README-en til
`solution`, under «Løkka»): agenten starter kommandoen i en terminal personen ser, så den står og venter på verdien,
og ber personen lime inn. Har agenten ingen slik terminal, gir den kommandoen, klar til å limes inn i en egen
terminal. Kommandoen har den absolutte stien til skriptet, slik sjekken over og trappa skriver den ut:

```bash
node "/<stien til pluginen>/scripts/nokler.mjs" fyll
```

Den går gjennom det som mangler, én om gangen, med hvor nøkkelen lages. Verdien limes inn uten å vises, og en
nøkkelfil (PEM) gis som en sti. Den legges i hvelvet under det faste navnet. `sett <navn>` skriver én på nytt når den
byttes. Når en plugin kommer til senere, kjøres `fyll` igjen.

Når et system viser hemmeligheten i et skjermbilde (Fiks, Entra ID, SCIM-tokenet i Neo), gjelder regelen i
`${CLAUDE_PLUGIN_ROOT}/docs/hvelvet.md`, under «Når et system viser en hemmelighet»: agenten forbereder steget,
personen gjør det, og agenten ser verken på skjermen eller i terminalen før personen sier at den er lagret.

## Regler

- **Agenten henter eller legger aldri inn en verdi selv,** med `az keyvault secret` eller på annen måte. Den kan
  starte kommandoen som venter på verdien; verdien limer personen inn. Vakten i
  pluginen stopper de vanlige formene, men den er en dytt, ikke en sperre: med personens innlogging når et skript
  agenten skriver selv, også hvelvet. Det er personen som ser over agenten, som er sperren.
- **Aldri en verdi** i chatten, en fil, et notat, `settings.local.json` eller en commit. Står en verdi i repoet, ta den
  ut og be eieren bytte den: den er ikke hemmelig lenger.
- **Kundens nøkler ligger i kundens hvelv,** med en personlig tilgang kunden har gitt og kan trekke tilbake. Ingenting
  kopieres til oss.
