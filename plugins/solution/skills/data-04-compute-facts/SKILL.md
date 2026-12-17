---
name: data-04-compute-facts
description: Regner ut fasiten for hver datacase før testen - fakta lest fra de valgte kildene for personenes adresser, og avledningene regnet med Neos egne funksjoner (koordinatene, nærmeste skole, avstanden), holdt opp mot kundens referanse der den finnes. Vurderingene regnes aldri ut. Bruk når personene er funnet, før sakene lages.
---

# Fasiten

Å lage en datacase er å gjøre saksbehandlingen på forhånd, med de samme egenskapene produktet har. Fasiten sier hva
saksbehandleren skal se når saken kommer inn, så runden kan skille en feil i konfigen fra en feil i dataene.

**Inn:** personene i datacasene og de valgte kildene. **Ut:** fasiten i datacasen, og kundens verden i
`felles/data/verden/`. Formen står i README.md i `data/` og `felles/data/`.

## Etter slaget

- **Fakta** leses fra den valgte kilden for personenes adresser (kretsen adressen ligger i, skolene, tjenestene), med
  kilden og datoen. Er en verdi sjekket mot en uavhengig kilde, står begge.
- **Avledninger** regnes med Neos egne funksjoner, gjennom Neos API når det er åpent for det, aldri skrevet på nytt ved
  siden av. Der kunden har sin egen referanse (en avstand kunden har regnet), står den ved siden av, og et avvik er et
  funn.
- **Vurderinger** regnes ikke ut. Utfallet scenarioet venter, står i testcasen.

## Kundens verden

Det kunden har, men som ingen åpen kilde gir (kapasiteten per trinn, elevene på en skole), lages syntetisk ut fra de
ekte tallene og merkes som syntetisk. Det står én gang i `felles/data/verden/`, og deles av løsningene.

## Ferdig når

Hver datacase har fasiten for fakta og avledninger med kilde og dato, og hvert avvik mot kundens referanse står som et
funn. Legg fasiten og avvikene fram for personen.
