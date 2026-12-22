---
name: research-landscape
description: Lager landskapet i felles/landskapet/ - målene, og kandidatene per område med hjemmelen og kilden, volumet, hva som kan automatiseres og hvorfor, hullene, og hvilken sakstype eller familie hver blir - og rekkefølgen med en begrunnelse, fra kilder som lagres eller kobles til med opphav. To veier inn - landskapet fra null (hvilke prosesser kommunen har, og hvor det gjør vondt) eller en liste kommunen har, som prioriteres. Bruk når personen har valgt en av de to veiene, eller når landskapet skal oppdateres. Når en kandidat velges, blir den en løsning.
---

# Landskapet

Før én prosess researches i detalj, må det være klart hvilken, og hvorfor den. Landskapet viser prosessene, hvor det
gjør vondt, og hva som kan automatiseres, med kilde på hver påstand, så valget av den neste løsningen kan begrunnes og
etterprøves.

**Inn:** målene fra intervjuet i `malene.md`, det som er felles (`felles/kilder/` og `felles/forstaelse/`), og for den
andre veien kommunens egen liste. **Ut:** kandidatene i én fil per område og rekkefølgen i `malene.md`, i
`felles/landskapet/`. Formen, og hvordan prioriteringen og gevinsten vurderes, står i README.md i mappa. Et landskap som
gjelder mange kommuner, står i et repo for standardløsninger (`type: standard`).

## De to veiene

| Veien | Utgangspunktet | Det første steget |
|---|---|---|
| Fra null | Hvilke prosesser kommunen har, og hvor det gjør vondt | Kartlegg områdene og prosessene fra kildene, og velg områdene målet peker på |
| En liste | En liste kommunen har (et innspill, en handlingsplan, en digitaliseringsstrategi) | Lagre lista som en kilde, og gjør hver rad til en kandidat |

Resten er likt: hver kandidat vurderes på de samme feltene, og rekkefølgen begrunnes på samme måte.

## Kandidaten

| Feltet | Hva det svarer på |
|---|---|
| Hjemmelen og kilden | Loven, forskriften eller vedtaket prosessen bygger på, med paragrafen |
| Volumet | Hvor mange saker det er, og hvor tallet kommer fra |
| Det som kan automatiseres | Hva Neo kan gjøre i prosessen, og hvorfor: regelstyrt, standardisert, data som finnes |
| Hullene | Det kildene ikke svarer på, og som avgjør vurderingen |
| Blir | Hvilken sakstype eller familie av sakstyper kandidaten blir. Kandidatene med samme familie er grupperingen |

**En prosess med varianter** blir én kandidat per variant som kan bli sin egen sak eller variant i Neo, og familien i
`blir` samler dem.

## Slik gjør du det

1. **Finn kildene.** Kommunens nettsider og tjenestekatalog, offentlig journal (hvilke saker, og hvor mange),
   årsrapporten og handlingsplanene, KOSTRA, hjemmelen fra Lovdata, og det kommunen gir oss. I et repo for
   standardløsninger er kildene nasjonale: forskriftene, direktoratenes sjekklister og veiledere, KOSTRA, og
   kommunenes egne sider som eksempler på hvordan de skiller seg.
2. **Lagre eller registrer hver kilde** i `felles/kilder/`, slik README.md der sier.
3. **Les målene** i `malene.md`, som start skrev fra intervjuet. Mangler de, spør personen, og skriv dem med intervjuet
   som kilde.
4. **Skriv kandidatene** per område, med feltene over og kilde på hver påstand, og innledningen der den trengs
   (overlappet mellom prosessene, og sakstypene). Det som ikke kan fastslås, står under «Hullene». Volumet og det som
   kan automatiseres, skrives som tekst med kilde, ikke som poeng.
5. **Sett rekkefølgen** i `malene.md`, med en begrunnelse per kandidat som viser til målene og feltene.
6. **Kontrollér mot kildene.** En egen agent, som ikke skrev landskapet, leser hver påstand mot kilden der den bor
   (fila, eller gjennom connectoren eller MCP-serveren), og lister
   avvikene: påstander kilden ikke sier, et volum som er regnet for langt, eller en påstand uten kilde. Rett dem, eller
   legg dem fram.
7. **Kjør sjekken av repoet** (`check` i `.claude/method.json`) til den er grønn.

## Når en kandidat velges

Kandidaten blir en løsning: lag `losninger/<losning>/losning.yaml` i status `utkast`, med formålet fra kandidaten, og
gi kandidaten `losning: <losning>`. Researchen på prosessen fyller ut resten av fila og bygger på vurderingen i
landskapet: hjemmelen, volumet og hullene er der fra før.

## Personen avgjør

Rekkefølgen, og hvilken kandidat som blir den neste løsningen. Legg fram kandidatene nummerert, med feltene, hullene
som kan endre vurderingen, og anbefalingen først.

## Ferdig når

Målene har kilder, hver kandidat har feltene med kilde eller hullene, rekkefølgen har en begrunnelse, kontrollen har
ingen åpne avvik, sjekken er grønn, og personen har valgt den neste løsningen.
