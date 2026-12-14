<!-- The spelling check knows English and German only. cspell:disable -->

# Chrome Web Store-vermelding (Nederlands)

## Naam

Player Switch for Autodarts

## Short description

Wissel op een gedeeld scherm met één tik tussen Autodarts-accounts, zonder opnieuw in te loggen.

## Uitgebreide beschrijving

Deel één Autodarts-scherm in de gang, de club of het café, en laat iedereen onder
zijn eigen account spelen.

Player Switch for Autodarts bewaart de login van meerdere accounts op de computer
en wisselt er met één tik tussen — geen wachtwoord typen, niet uit- en weer
inloggen.

Zo werkt het:

• Sla elk account één keer op: na "Account toevoegen" wordt de volgende login op
  Autodarts vanzelf opgeslagen. Een tik op een tegel zet dat account op het bord.
• Het account dat plaatsmaakt, blijft ingelogd, dus een tik haalt het meteen terug.
• Geparkeerde accounts worden op de achtergrond klaargehouden, dus ze werken dagen
  later nog.
• Gemaakt voor het bordscherm: een ronde knop op de Autodarts-pagina en de
  sneltoets Alt+Shift+O tonen de spelers direct over de pagina, ook op volledig
  scherm en in kioskmodus, in grote tegels voor een touchscreen. De toetsen 1 tot
  en met 9 kiezen een speler.
• Op de pagina van een lopende wedstrijd vraagt een wissel het eerst, zodat een
  wedstrijd nooit onverwacht eindigt.
• Twee spelers aan één bord, elk met eigen statistieken: op een lobby van
  Autodarts zet „Deelnemen aan de lobby” onder de tegel van een geparkeerde speler
  die speler ook in de lobby, zonder wissel, zonder telefoon en zonder opnieuw in
  te loggen.
• Voor een club of café, optioneel en standaard uit: een beheerderspincode
  beschermt „Accounts beheren” en de instellingen, elke speler kan zijn account met
  een eigen pincode beveiligen, en na een pauze keert het scherm vanzelf terug naar
  een huisaccount, nooit tijdens een wedstrijd. De extensie bewaart geen pincode,
  alleen een gezouten hash ervan.
• Optioneel: laat de extensie een wachtwoord onthouden, dan logt ze een account
  vanzelf weer in als de sessie ooit niet meer werkt. Accounts die met Google of
  Apple inloggen, kunnen dat niet gebruiken, omdat ze geen Autodarts-wachtwoord
  hebben om te onthouden.
• Met een onthouden wachtwoord toont een klik op het pictogram van de extensie op
  de inlogpagina van Autodarts, zoals wanneer darts-caller met een code gekoppeld
  wil worden, "Inloggegevens invullen" onder elke zulke speler: een tik vult de
  gebruikersnaam en het wachtwoord in en logt in, zonder toetsenbord op een
  touchscreen.
• Een verwijderd account wordt ook bij Autodarts afgemeld, en "Alle accounts
  vergeten" maakt het scherm leeg voordat het van eigenaar wisselt.

Alles blijft op je computer. De extensie praat alleen met Autodarts, verzamelt geen
statistieken en stuurt niets naar iemand anders. Het privacybeleid geeft de
details.

De supportpagina, in het Engels, legt elke melding van de extensie uit en linkt een
handleiding voor een bordscherm in kioskmodus dat met de computer start.

Niet verbonden aan Autodarts.

## Permission justifications

• activeTab — om na een klik op het pictogram van de extensie te zien of het
  tabblad vooraan de inlogpagina van Autodarts toont, en na een tik op
  "Inloggegevens invullen" een onthouden gebruikersnaam en wachtwoord in het
  formulier in te vullen en te versturen. Het geldt alleen voor dat tabblad, alleen
  tot het ergens anders heen gaat, en toont geen waarschuwing.
• storage — om je opgeslagen accounts, hun sessies en de instellingen op je
  computer te bewaren, in de modus voor club of café ook de gezouten hashes van de
  pincodes.
• alarms — om geparkeerde sessies op de achtergrond te vernieuwen, zodat ze klaar
  blijven, en in de modus voor club of café één keer per minuut te kijken of het
  scherm na een pauze moet terugkeren.
• scripting — om de knop van een nieuwe versie in de Autodarts-tabbladen te
  brengen die bij een update al open zijn, of in een tabblad dat niet meer
  reageert, zodat een scherm in kioskmodus zonder herladen blijft werken. Het voert
  alleen eigen code van de extensie uit: haar script op play.autodarts.com, en na
  een tik op "Inloggegevens invullen" het invullen van de inlogpagina vooraan, wat
  activeTab toestaat.
• unlimitedStorage — zodat Chrome de sleutel die je opgeslagen sessies en
  wachtwoorden verzegelt nooit wist als de schijf vol raakt. Zonder deze sleutel
  zou elk geparkeerd account opnieuw moeten inloggen.
• Webtoegankelijke bron switcher.html, alleen voor play.autodarts.com — de spelers
  die de knop op de Autodarts-pagina over de pagina toont. Het is een pagina van de
  extensie in een frame, zodat de scripts van de Autodarts-pagina de opgeslagen
  accounts er niet uit kunnen lezen.
• Hosttoegang tot `https://play.autodarts.com/*` — om een sessie in de Autodarts-pagina en
  eruit te halen, daar de knop te tonen en de open Autodarts-tabbladen te vinden,
  zodat een wissel werkt in het tabblad vooraan en de andere opnieuw laden. Het
  adres en de titel van andere tabbladen kan de extensie niet lezen, behalve die
  van het tabblad vooraan na een klik op haar pictogram (activeTab).
• Hosttoegang tot `https://api.autodarts.com/*` — om in te loggen, een sessie te vernieuwen en
  te beëindigen, om een opgeslagen speler toe te voegen aan de lobby op het scherm en
  om te lezen met wie de borden van een opgeslagen account gedeeld zijn, dezelfde
  verzoeken als de website van Autodarts. De extensie maakt met geen enkele andere
  server verbinding, en haar content security policy dwingt dat af.

## Startpagina en support

De store neemt de adressen van de startpagina en de support één keer voor alle
talen, uit [`listing.en.md`](listing.en.md#homepage-and-support-urls). De website is
er in het Engels en het Duits; de Engelse pagina's gelden ook voor deze vermelding.

## Categorie

Productiviteit

## Enig doel

Het ingelogde Autodarts-account op een gedeeld scherm wisselen zonder opnieuw in te
loggen.

## Afbeeldingen

De screenshots (1280×800) en de promotegels (440×280 en 1400×560) van deze vermelding zijn de `.nl`-bestanden in [`images/`](images/), gerenderd door `bash scripts/screenshots.sh`; [de releasehandleiding](../docs/releases.md#the-images-of-the-store) zegt welke plek in het dashboard welk bestand krijgt.
