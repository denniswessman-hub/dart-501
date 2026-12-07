# DART 501

En svensk dartapp för två spelare, byggd för mobil, surfplatta och dator.

[Öppna DART 501](https://denniswessman-hub.github.io/dart-501/)

## Spela

Starta på 501 och gå ut på dubbel. Välj ett leg eller först till 2, 3 eller 5 leg. Spelarna turas om att börja varje nytt leg.

- **Rundpoäng:** ange summan för tre pilar med knappsatsen eller en snabbknapp. Vid utgång bekräftar spelaren dubbeln och antalet kastade pilar.
- **Pil för pil:** välj enkel, dubbel eller trippel och registrera varje träff. Utgångsförslagen räknas om med rätt antal pilar kvar. Yttre bull, bull och miss har egna knappar.
- **Utgångar:** matematiskt beräknade alternativ som alltid slutar på dubbel eller inre bull. Byt väg visar fler alternativ. Förslagen är möjliga vägar, inte löften om den taktiskt bästa vägen för varje spelare.
- **Ångra:** återställ senaste pilen, rundan eller legövergången. Upp till 100 steg sparas.
- **Matchstatistik:** leg, trepilssnitt, bästa runda och senaste rundorna. Snitt beräknas på avslutade rundor; bust räknas som tre pilar och noll poäng.
- **Sparning:** pågående match lagras i webbläsarens localStorage. Ingen inloggning, serverlagring eller synkning mellan enheter.
- **Installera:** lägg till på hemskärmen via Safari på iPhone eller webbläsarens installationsmeny på Android. En service worker gör appen tillgänglig offline efter första fullständiga laddningen online.

## Utveckling

Vanlig HTML, CSS och JavaScript utan externa runtime-beroenden. Node.js 20 eller senare.

```sh
npm start
npm test
npm run build
```

`npm start` kör en lokal utvecklingsserver på `http://127.0.0.1:4173`. `npm run build` kopierar de publika appfilerna till `dist/`. GitHub Pages kan också servera appen direkt från `main` och repots rot.

## Tester

`engine.test.js` testar bland annat alla utgångspoäng och antal pilar mot en oberoende uttömmande beräkning, dubbel ut, spruckna rundor, omöjliga rundsummor, missar, legstarter och ångra efter JSON-sparning.

## Regler och referenser

501 och dubbel ut följer [PDC:s grundregler](https://wwe.pdc.tv/play-darts/rules-of-darts). Utgångarna genereras av spelmotorn. En lokalt tillhandahållen Darts501-tabell användes som referens vid kontroll. Referensens PDF, bilder, design och texter ingår inte i publiceringen.

Gränssnittet är på svenska. Det här är en fristående poängräknare och har ingen koppling till PDC eller Darts501.
