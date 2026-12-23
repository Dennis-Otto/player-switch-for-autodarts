# Datenschutzerklärung

Player Switch for Autodarts ist eine Browsererweiterung, mit der sich mehrere
Personen ein Display teilen und zwischen ihren Autodarts-Konten wechseln. Diese
Erklärung sagt, womit sie umgeht. Sie ist kurz, weil die Erweiterung fast nichts
erhebt.

## Was sie speichert, und wo

Alles, was die Erweiterung behält, bleibt im Browser auf deinem eigenen Computer, im
lokalen Speicher der Erweiterung (`chrome.storage.local`). Es geht nie an den
Entwickler oder an Dritte. Nur die Erweiterung selbst kann es lesen, nicht die
Autodarts-Seite und nicht das Skript, das die Erweiterung in dieser Seite ausführt.
Firefox kann den Speicher nicht vor diesem Skript verbergen, das nichts daraus liest,
es aber könnte und die Tokens und Passwörter dort nur verschlüsselt fände
([Sicherheitsdesign](security.md#firefox)).

- **Ein Sitzungs-Token von Autodarts für jedes gespeicherte Konto**, damit ein Konto
  ohne neue Anmeldung wieder spielen kann. Die Erweiterung erneuert diese Token bei
  Autodarts.
- **Benutzername und Passwort, nur für Konten, bei denen du „Passwort merken“
  einschaltest.** Sie werden gespeichert, damit die Erweiterung dieses Konto wieder
  anmelden kann, falls sein Token nicht mehr geht. Beim Speichern meldet sich die
  Erweiterung einmal damit an, um zu prüfen, dass Autodarts sie für dieses Konto
  annimmt. Das ist von Haus aus aus, und du kannst es jederzeit wieder entfernen.
- **Ein Schlüssel, der die Tokens und Passwörter verschlüsselt,** in der eigenen
  Datenbank der Erweiterung im Browser (IndexedDB). Die Tokens und Passwörter werden
  nur verschlüsselt gespeichert, nie im Klartext, und der Browser gibt den Schlüssel
  nie heraus, auch nicht an die Erweiterung. Geht der Schlüssel verloren, etwa weil
  die Daten der Erweiterung gelöscht wurden, melden sich die Konten einmal neu an,
  und die gemerkten Passwörter sind vergessen. Das
  [Sicherheitsdesign](security.de.md#versiegelte-tokens-und-passwörter) erklärt die
  Einzelheiten.
- **Die Einstellungen des Knopfs auf der Autodarts-Seite:** ob er zu sehen ist, und
  in welcher Ecke, und die Reihenfolge der Kacheln.
- **Wann jedes gespeicherte Konto zuletzt gespielt hat,** damit die Kacheln das
  Konto, das zuletzt gespielt hat, zuerst zeigen können und **Konten verwalten** sagt,
  wann das war.
- **Die letzten 50 Ereignisse der Erweiterung, für eine Fehlermeldung:** die Zeit
  jedes Wechsels, Beitritts, Speicherns und jeder Erneuerung und jeder Anfrage an
  Autodarts, die fehlgeschlagen ist, wie sie ausging, und ihr HTTP-Status. Nie ein
  Name, ein Benutzername, ein Passwort, ein Token, die ID eines Kontos oder eine
  Adresse. Sie verlassen den Browser nur, wenn du **Diagnose kopieren** wählst und
  die Kopie selbst irgendwo einfügst, etwa in eine Fehlermeldung.
- **Nur im Modus für Verein und Kneipe, sobald du ihn einschaltest:** ein gesalzener
  Hash der Manager-PIN und der PIN jedes Spielers, nie eine PIN selbst, die Länge der
  Pause und das Hauskonto, welche Konten die von Gästen sind, und nach wie vielen Tagen
  ohne Spiel sie gehen.
- **Nur solange nach einer Pause etwas geschieht,** also mit der Rückkehr im Modus für
  Verein und Kneipe oder der Frage, wer spielt, und nur solange der Browser läuft: die
  Zeit des letzten Tippens, Klickens, Scrollens oder Tastendrucks auf der
  Autodarts-Seite, nie wo oder was es war, und seit wann die Seite fragt, wer spielt,
  oder sagt, dass das Display zurückkehrt. Der Browser vergisst sie, und die Zahl der
  falschen PINs, wenn er schließt.
- **Mit wem die Boards jedes gespeicherten Kontos geteilt sind,** wie Autodarts
  zuletzt für dieses Konto geantwortet hat: die ID jedes Boards, das ihm gehört oder
  mit ihm geteilt ist, die ID seines Besitzers und die IDs der Konten, mit denen der
  Besitzer es teilt. Nie der Name eines Boards, seine Adresse oder der Name eines
  anderen Kontos. Es ist nur für den Hinweis **Kein Board geteilt** auf einer Kachel
  da und geht mit dem Konto.
- **Wer von diesem Display aus welcher Lobby beigetreten ist,** solange der Browser
  läuft: die IDs der letzten Lobbys, der gespeicherten Konten, die die Erweiterung in
  jede gesetzt hat, und dessen, das dabei auf der Seite spielte, damit ihre Kacheln „In
  der Lobby“ zeigen und die nächste Lobby anbietet, sie wieder hineinzusetzen. Kein Token und kein
  Name; der Browser vergisst es, wenn er schließt.
- **Wer auf das Board wartet,** sobald sich die Spieler anstellen: die IDs der
  gespeicherten Konten in der Reihe, in ihrer Reihenfolge, derer, die zuletzt drankamen,
  und derer, die am Board bleiben. Kein Token und kein Name; es endet nach acht Stunden
  ohne Änderung und wird gelöscht, sobald jemand danach das nächste Mal die Spieler öffnet.
- **Die Zeit der letzten Erneuerung**, und ob Autodarts dabei alle Konten abgewiesen
  hat, damit die Erweiterung nachholen kann, was sie verpasst hat, während der
  Computer aus war, und dir sagen kann, wann sie vielleicht ein Update braucht.
- **Bis wann gerade ein neues Konto hinzugefügt wird**, zehn Minuten lang nach
  „Konto hinzufügen“ oder der Installation, damit die nächste Anmeldung auf Autodarts
  von selbst gespeichert wird.
- **Nur nach dem Wechsel zurück auf eine ältere Version der Erweiterung: eine Kopie
  der gespeicherten Konten**, die die neuere Version in einem Format gespeichert hat,
  das die ältere nicht lesen kann, damit sie nicht verloren gehen. Sie wird gelöscht,
  sobald wieder eine Version läuft, die sie liest, und wenn du die Erweiterung entfernst.

## Wohin Daten gehen

Die Erweiterung spricht nur mit Autodarts (`api.autodarts.com` und
`play.autodarts.com`), über HTTPS, um anzumelden, eine Sitzung zu erneuern, die
Sitzung zwischen Konten zu verschieben, einen gespeicherten Spieler in die Lobby zu
setzen, die der Bildschirm zeigt, und zu lesen, mit wem die Boards eines gespeicherten
Kontos geteilt sind — dieselben Anfragen, die die Autodarts-Website selbst stellt. Das
Popup und der Wechsler zeigen auch das Bild jedes Spielers von der Adresse, die
Autodarts dafür angibt, wie die Autodarts-Website. Sie öffnet keine
andere Verbindung, spricht mit keinem Dienst für Statistiken oder Tracking, und der
Entwickler bekommt keine Daten von ihr. Ihre Content Security Policy lässt sie nur mit
`api.autodarts.com` verbinden, darum sperrt der Browser selbst jede andere Verbindung.

Firefox zeigt auf der Seite des Add-ons in `about:addons`, dass es
*Authentifizierungsdaten* sendet. Das sind, in jedem Browser:

- **An den Anmeldedienst von Autodarts:** die Sitzungs-Token und, bei einem Konto, dessen
  Passwort du dir merken lässt, Benutzername und Passwort, wie oben beschrieben.
- **An den Spieldienst von Autodarts, auf demselben Host,** wenn ein gespeicherter Spieler
  der Lobby auf dem Bildschirm beitritt: ein frischer Zugangstoken dieses Kontos, mit dem
  Benutzernamen und der ID des Kontos, die Autodarts ohnehin kennt.
- **An den Board-Dienst von Autodarts, auf demselben Host,** jedes Mal, wenn ein Konto
  gespeichert oder seine Sitzung erneuert wird: der Zugangstoken dieser Erneuerung. Er
  antwortet mit den Boards dieses Kontos, wie für die Seite **My Boards** der
  Autodarts-Website.
- **In die Anmeldeseite von Autodarts, `auth.autodarts.io`,** nur wenn du dort auf das
  Symbol der Erweiterung klickst und unter einem Spieler auf **Anmeldedaten eintragen**
  tippst: der gemerkte Benutzername und das Passwort dieses Spielers. Die Erweiterung
  trägt sie in das Formular dieser Seite ein und schickt es ab, und die Seite schickt sie
  an den Anmeldedienst von Autodarts, wie wenn du sie selbst eintippst.

Nirgendwohin sonst.

Der Entwickler gibt dieselben Daten im Chrome Web Store an, in den Datenschutzpraktiken der
Erweiterung als Authentifizierungsdaten (*Authentication information*), und
bestätigt dort, dass sie nicht verkauft, für nichts als das Umschalten der Spieler
und nicht für Kredit- oder Bonitätszwecke verwendet werden; der Store zeigt das auf
der Seite der Erweiterung unter *Datenschutz*.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/data-flow.de.dark.svg">
  <img src="images/diagrams/data-flow.de.svg" alt="Wohin die Daten gehen: Alles bleibt im Browser auf diesem Computer. Das Popup und der Wechsler fragen den Service Worker, der in chrome.storage.local einen Token pro Konto behält, ein Passwort nur, wenn eines gemerkt ist, die Einstellungen des Knopfs und die Reihenfolge der Kacheln, wann jedes Konto zuletzt gespielt hat, die letzten 50 Ereignisse der Erweiterung ohne einen Namen oder ein Geheimnis, die Zeit der letzten Erneuerung, ob Autodarts dabei jedes Konto abgewiesen hat, bis wann ein neues Konto hinzugefügt wird, und die IDs der Boards, die jedes Konto sieht, und der Konten, mit denen sie geteilt sind, nie ihre Namen. Er bringt eine Sitzung in die Autodarts-Seite und liest die ausgehende nur über content.js aus ihr, das einzige Skript, das die Sitzung im localStorage der Seite liest oder schreibt. Um einen Token zu erneuern, mit einem Passwort anzumelden, eine Sitzung zu beenden, die Boards eines Kontos zu lesen oder einen gespeicherten Spieler in die Lobby auf dem Bildschirm zu setzen, mit einem frischen Token, dem Benutzernamen und der Konto-ID dieses Spielers, spricht er über HTTPS mit api.autodarts.com, demselben Dienst, den die Autodarts-Seite selbst nutzt. Nur nach einem Tipp auf Anmeldedaten eintragen trägt er einen gemerkten Benutzernamen und sein Passwort in die Anmeldeseite von Autodarts im vorderen Tab ein, auth.autodarts.io, die sie selbst an diesen Dienst schickt. Das Popup und der Wechsler zeigen das Bild jedes Spielers von der Adresse, die Autodarts dafür angibt. Sonst geht nichts irgendwohin: kein Server des Entwicklers, keine Statistiken; Hilfe und Problem melden öffnen nur eine Seite in einem neuen Tab.">
</picture>

„Hilfe“ und „Problem melden“ im Popup und auf der Willkommensseite und der Link
zur Hilfe im letzten Schritt der Willkommensseite öffnen die Website der Erweiterung
und ihr Fehlerformular auf GitHub in einem neuen Tab. In das
Fehlerformular trägt sie die Version der Erweiterung und den Namen und die
Hauptversion des Browsers ein, und sonst nichts; GitHub bekommt es erst, wenn du das
Formular selbst abschickst.

## Was sie nicht tut

- Sie erhebt keine Statistiken, Nutzungsdaten oder Telemetrie. Die Zeit der letzten
  Eingabe auf der Autodarts-Seite bleibt auf dem Computer und entscheidet nur, wann das
  Display nach einer Pause zurückkehrt oder fragt, wer spielt.
- Sie liest oder speichert nichts von anderen Websites als Autodarts.
- Sie kann Adresse und Titel deiner anderen Tabs und deinen Browserverlauf nicht
  lesen. Sie fragt nicht nach der Berechtigung `tabs`, darum gibt ihr der Browser die
  Adresse eines Tabs nur für die Autodarts-Seiten, und sie fragt nur nach den Tabs,
  in denen Autodarts offen ist, damit ein Wechsel im vorderen passieren kann und die
  anderen neu laden. Nur nachdem du auf ihr Symbol klickst, lässt der Browser sie die
  Adresse des vorderen Tabs sehen (`activeTab`), um zu erkennen, ob er die
  Anmeldeseite von Autodarts zeigt; sie behält nichts davon.
- Sie gibt keine Daten weiter und verkauft keine.

## Deine Kontrolle

Entfernst du ein Konto in der Erweiterung, beendet sie zuerst seine Sitzung bei
Autodarts, mit derselben Abmeldung, die die Autodarts-Website schickt, und löscht dann
seinen gespeicherten Token und ein gemerktes Passwort. Ist Autodarts nicht erreichbar,
löscht sie das Konto trotzdem, das Popup sagt es, und die Sitzung bei Autodarts endet,
wenn sie abläuft.

„Alle Konten vergessen“ unter „Konten verwalten“ tut das für jedes Konto, auch für das
auf der Seite angemeldete, und löscht dann alles, was die Erweiterung gespeichert hat:
die Konten, den Schlüssel, der sie verschlüsselt, die Einstellungen und die PINs für
Verein und Kneipe.

Entfernst du die Erweiterung, löscht der Browser ebenfalls alles, was sie gespeichert
hat, aber das beendet keine Sitzung bei Autodarts. Wähle darum zuerst „Alle Konten
vergessen“, wenn ein Display den Besitzer wechselt.

## Kontakt

Fragen zum Datenschutz: Eröffne ein Issue unter
<https://github.com/Dennis-Otto/player-switch-for-autodarts/issues> oder schreib an die
Adresse in [SECURITY.md](https://github.com/Dennis-Otto/player-switch-for-autodarts/blob/main/SECURITY.md).
Maßgeblich ist die englische Fassung, die der Sprachumschalter oben zeigt.
