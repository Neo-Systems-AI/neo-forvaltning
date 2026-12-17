---
name: data-03-find-persons
description: Finner personene for hver datacase i testmiljøet for folkeregisterdata (Tenor) - akkurat de personene scenarioet trenger, med bostedet, familien og foreldreansvaret som allerede står der, lagret med fødselsnummer, rolle og faktaene med datoen de ble lest. Ingenting lages som motsier testmiljøet. Bruk når kildene er valgt, før fasiten regnes ut.
---

# Personene

Saksbehandlingen slår opp personene i Folkeregisteret og i Altinn, og får det testmiljøet sier. En person som er
laget ved siden av testmiljøet, faller sammen i første oppslag. Derfor brukes personene som finnes, og saken bygges
rundt dem.

**Inn:** datakartet og de valgte kildene. **Ut:** personene i `losninger/<losning>/data/caser/<case>.yaml`. Formen står
i README.md i `data/`.

## Case for case

1. **Hva scenarioet krever av personene:** rollene (barnet, foreldrene, søkeren), og det som må være sant (alderen,
   bostedet i kommunen, foreldreansvaret, søsken, adressebeskyttelsen).
2. **Søket i testmiljøet,** med kommunenummeret og feltene scenarioet trenger. Det testmiljøet ikke har (en situasjon
   ingen syntetisk person er i), er et hull i datakartet, ikke noe som lages.
3. **Personene i casen:** fødselsnummeret og rollen, og faktaene casen bygger på, med datoen de ble lest (`lest`). Bare
   det casen trenger; casen er ikke et personregister.

Fødselsnumrene er syntetiske, fra testmiljøet. Et ekte fødselsnummer eller en ekte person i repoet er et brudd: stopp
og si fra.

## Ferdig når

Hver datacase har personene med rolle, fødselsnummer og faktaene med dato, og hvert hull står i datakartet. Legg
personene og hullene fram for personen.
