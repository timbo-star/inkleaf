# Inkleaf – die iPad-Version von Blattwerk

Inkleaf ist die Web-App-Version der Mac-App Blattwerk. Sie läuft in Safari auf dem iPad mit dem Apple Pencil, auch ohne Internet.
Alles wird nur auf dem Gerät gespeichert, es gibt kein Konto und keinen Server.

## Was drin ist

- **Bibliothek:** Hefte, Fächer, Favoriten, Papierkorb (wiederherstellbar), Suche über Titel, getippten Text und Text in PDFs (springt direkt zur Seite), Sortierung.
- **Hefte:** A4-Seiten mit Papier Blanko, Liniert, Kariert, Gepunktet und Cornell. Seiten hinzufügen, löschen, duplizieren, verschieben, Papier ändern, Lesezeichen.
- **Apple Pencil:** Stift mit Druckempfindlichkeit, Textmarker (liegt immer unter der Schrift), Radierer („Ganze Striche“, „Genau“, „Nur Textmarker“), Lasso (verschieben, größer ziehen, umfärben, kopieren, löschen), Formen. Hältst du einen Strich am Ende kurz still, wird daraus eine gerade Linie, ein Kreis, eine Ellipse, ein Dreieck oder ein Rechteck. Rückgängig und Wiederholen.
- **Nur der Stift zeichnet.** Mit einem Finger scrollst du, mit zwei Fingern zoomst du. Ohne Stift oder am Mac schaltet die Hand oben rechts das Zeichnen mit Finger oder Maus ein.
- **Gesten:** Zwei Finger kurz tippen = Rückgängig, drei Finger = Wiederholen. Liegt gerade die Hand mit dem Stift auf, wird das ignoriert.
- **Abdeckband:** Über Vokabeln, Formeln oder Antworten ziehen, um sie abzudecken. Antippen (auch mit dem Finger) deckt auf und wieder zu, „Alle aufdecken/abdecken“ gibt es auch. Im PDF-Export ist das Band nicht zu sehen.
- **Lernkarten:** Stapel mit Karten, Vokabellisten einfügen (auch aus Quizlet und Anki), Lernen mit verteilter Wiederholung (gleicher Lernplan wie in der Mac-App), Üben ohne Lernplan. Im Heft mit dem Lasso etwas umkreisen und „Lernkarte“ antippen: Der Ausschnitt wird zur Karte, „Im Heft zeigen“ springt zurück.
- **Mehr im Heft (⋯):** Tabelle einfügen (richtet sich an Linien und Kästchen aus), Bild oder Foto einfügen, „Gehe zu Seite“. In der Seitenübersicht ein Vorschaubild kurz halten und ziehen, um Seiten umzusortieren.
- **Sicherheit:** Inkleaf erinnert nach einer Woche an „Alles sichern“. Klappt das Speichern einmal nicht (z. B. Speicher voll), versucht Inkleaf es weiter und sagt Bescheid. Bricht die Verbindung zum Speicher ab, verbindet sich Inkleaf selbst neu. Fehlt beim Start wegen schlechtem Netz eine Datei, lädt Inkleaf bis zu dreimal selbst neu und zeigt danach „Nochmal versuchen“.
- **Feedback:** „Feedback geben“ in der Bibliothek öffnet ein Google-Formular (Adresse: `FEEDBACK` in `js/library.js`).
- **Datenschutz:** Hefte bleiben auf dem Gerät, keine Cookies, kein Tracking. „Datenschutz“ in der Bibliothek erklärt das (`privacy()` in `js/library.js`). Eine Sperre in `index.html` (Content-Security-Policy) verbietet der App Verbindungen zu fremden Servern. Nach Änderungen am Startskript in `index.html` muss `./neue-version.sh` laufen, sonst blockiert die Sperre das Skript.
- **Text wie in Word:** Fett, kursiv, unterstrichen, durchgestrichen, Titel und Überschriften, Aufzählungen und Nummerierungen, links/mittig/rechts, freie Schriftgröße, Farbe für einzelne Wörter. „- “ und „1. “ am Zeilenanfang werden zur Liste. Auf dem iPad kann man mit dem Pencil hineinschreiben, iPadOS macht daraus Text (Scribble).
- **Präsentieren:** Folien im Format 16:9 mit fünf Designs und fünf Vorlagen (Titel, Titel und Inhalt, zwei Spalten …). „Präsentieren“ im Menü ⋯ zeigt das Heft im Vollbild: Tippen, Wischen, Tasten oder Klicker blättern, der Pencil ist Laserpointer, Abdeckband lässt sich aufdecken, dazu Notizen, Uhr und schwarzer Bildschirm.
- **Stifte und Lineal:** Füller (Druck), Kuli (gleichmäßig), Pinsel (starker Druck), Schönschrift (Breite je nach Richtung). Lineal zum Verschieben und Drehen, rastet alle 15° ein.
- **Sticker und Vorlagen:** 18 Sticker, dazu eigene Vorlagen aus der Lasso-Auswahl. Eigene Vorlagen stecken auch in „Alles sichern“.
- **Formeln:** Über das Plus im Heft, mit eigenem Tastenfeld (Brüche, Wurzeln, Hoch und Tief, Klammern, Summe, Integral, Grenzwert, Vektoren, Matrizen, Gleichungssysteme, griechische Buchstaben, Zeichen) oder mit einer echten Tastatur (`/` macht einen Bruch, `^` und `_` hoch und tief, `sqrt` eine Wurzel, Enter eine neue Zeile, Gleichheitszeichen stehen untereinander). 34 fertige Formeln für Mathe, Physik und Chemie, Einfügen aus LaTeX, Chemie-Modus. Liegt danach als Bild auf der Seite und bleibt bearbeitbar wie eine Mindmap.
- **Mindmaps:** Über das Plus im Heft, leer, aus sieben Vorlagen, aus einer eingefügten Liste oder aus den getippten Überschriften (ganzes Heft oder eine Seite). Themen antippen, schreiben, auf ein anderes ziehen zum Umhängen, einklappen, färben. Anordnung als Mindmap, Baum oder Organigramm, sechs Farbwelten. Danach liegt sie als Bild auf der Seite und bleibt bearbeitbar (grüner Knopf an der Ecke). Sie ist in PDF, Word, Präsentation und Vorlagen dabei. Ein Zwischenstand wird aufgehoben, falls Inkleaf mittendrin beendet wird.
- **Papier und Format:** Hochformat, Querformat oder Folie, für eine Seite oder alle. Zusätzlich Noten, Vokabeln, To-do, Wochenplan und Millimeterpapier.
- **Inhaltsverzeichnis:** Überschriften und eigene Seitentitel, zum Antippen in der Seitenübersicht und als Gliederung im PDF.
- **Word:** „Text als Word-Datei teilen“ schreibt getippten Text und Bilder in eine `.docx`. Handschrift gehört nicht dazu, dafür gibt es das PDF.
- **PDF:** Arbeitsblätter importieren und darauf schreiben, PDF-Seiten in ein Heft einfügen, Bilder einfügen. „Als PDF teilen“ öffnet auf dem iPad das Teilen-Menü (AirDrop, Mail, Dateien).
- **Austausch mit dem Mac:** „Als Inkleaf-Datei sichern“ erzeugt eine `.inkleaf`-Datei. Darin steht das Heft im gleichen JSON-Aufbau wie `heft.json` der Mac-App, dazu die PDFs. „Alles sichern“ macht eine Sicherung der ganzen Bibliothek. „Datei öffnen“ liest beides wieder ein, außerdem eine `heft.json` direkt vom Mac und ältere `.blattwerk`-Dateien.
- **Offline und Home-Bildschirm:** Nach dem ersten Öffnen läuft alles ohne Internet. Über „Teilen → Zum Home-Bildschirm“ bekommt man ein eigenes Symbol und Vollbild. Im Browser von Instagram und ähnlichen Apps sowie am Handy zeigt Inkleaf stattdessen einen Hinweis mit „Link kopieren“, weil Hefte dort nicht in Safari oder Chrome landen.

## Weitergeben: so bekommt dein Freund einen Link

Die App ist nur ein Ordner (`Blattwerk-Web`) mit Dateien. Sie muss auf irgendeinen kostenlosen Webspace. Am einfachsten geht das so:

**GitHub Pages (empfohlen, kostenlos, bleibt dauerhaft):**
Den Inhalt dieses Ordners in ein öffentliches GitHub-Repository legen und dort „Pages“ einschalten. Der Link sieht dann so aus: `https://timbo-star.github.io/inkleaf/`. Claude kann das mit dem auf diesem Mac angemeldeten GitHub-Konto übernehmen. Der Programmcode ist dann öffentlich sichtbar, die Hefte deines Freundes nicht (die bleiben auf seinem iPad).

**Netlify Drop (ohne GitHub):**
1. app.netlify.com/drop öffnen und ein kostenloses Konto anlegen (ohne Konto wird die Seite nach kurzer Zeit wieder gelöscht).
2. Den Ordner `Blattwerk-Web` in das Fenster ziehen.
3. Netlify zeigt einen Link wie `https://irgendwas.netlify.app`. Den kannst du unter „Site settings“ umbenennen.

## Für deinen Freund

1. Den Link in **Safari** öffnen.
2. Oben auf das Teilen-Symbol tippen, dann **„Zum Home-Bildschirm“**.
3. Inkleaf ab jetzt immer über das neue Symbol öffnen.

Wichtig: Nur so bleiben die Hefte sicher gespeichert. Safari löscht Daten von Webseiten, die man 7 Tage lang nicht im Browser öffnet, nicht aber von Apps auf dem Home-Bildschirm.
Ab und zu „Alles sichern“ antippen und die Datei in der Dateien-App oder in iCloud ablegen.

## Nach Änderungen

Wenn sich Dateien der App ändern, vor dem Hochladen `./neue-version.sh` ausführen. Dann holen sich die iPads beim nächsten Öffnen die neue Fassung.

## Aufbau

- `index.html`, `css/app.css`: Oberfläche
- `js/main.js`: Start und Navigation
- `js/library.js`: Bibliothek
- `js/editor.js`: Heft-Editor (Stift, Radierer, Lasso, Text, Zoom, Seiten)
- `js/model.js`: Heft-Modell und Umwandlung ins Mac-Format (Swift `JSONEncoder`: Punkte als `[x,y]`, Rechtecke als `[[x,y],[b,h]]`, Datum als Sekunden seit 2001, Text als RTF)
- `js/render.js`, `js/shapes.js`: Zeichnen, Papier, Formerkennung
- `js/richtext.js`: formatierter Text (Aufbau siehe Dateianfang), `js/docx.js`: Word-Datei
- `js/papers.js`: Papiere, Folien-Designs, Seitenformate und Folien-Vorlagen
- `js/present.js`, `js/ruler.js`, `js/stickers.js`, `js/outline.js`: Präsentieren, Lineal, Sticker, Inhaltsverzeichnis
- `js/mathcore.js`, `js/formula.js`: Formeln (Satz ohne fremde Bibliothek, LaTeX-Leser, Tastenfeld). Gespeichert als Bild mit dem Zusatzfeld `formula`
- `js/mapcore.js`, `js/mindmap.js`: Mindmap (Anordnung und Zeichnung, Bearbeiten-Fenster). Gespeichert als Bild mit dem Zusatzfeld `map`
- `js/pdfdocs.js`, `js/pdfexport.js`: PDF lesen (pdf.js) und PDF schreiben (eigener Schreiber, Striche und Text als Vektoren)
- `js/store.js`, `js/db.js`: Speichern in IndexedDB, Import und Export
- `js/cards.js`, `js/cardsview.js`: Lernkarten (Lernplan wie `Lernkarten.swift`) und ihre Ansichten
- `sw.js`, `manifest.webmanifest`, `icons/`: Offline-Modus und Home-Bildschirm
- `vendor/pdfjs/`: pdf.js 4.10.38 (Apache-2.0, siehe `vendor/pdfjs/LICENSE`)

## Bekannte Grenzen

- Formeln werden getippt, nicht aus Handschrift erkannt, und Inkleaf rechnet sie nicht aus. In Word und in der Mac-App erscheinen sie als Bild, nicht als Word-Formel. LaTeX wird im üblichen Schulumfang gelesen, unbekannte Befehle erscheinen als Text.
- Mindmaps haben höchstens 400 Themen. Große werden auf einer Hochformat-Seite klein, dann hilft Querformat. Verbindungspfeile, Prioritäten und Fortschritt gibt es nicht. Handschriftliche Überschriften erkennt „Aus allen Überschriften“ nicht. In der Mac-App erscheint die Mindmap als normales Bild.
- Druckstärke wird gespeichert. Die Mac-App kennt dieses Feld aber noch nicht und zeigt solche Striche mit gleichmäßiger Breite an.
- Die Mac-App Blattwerk kann `.inkleaf`-Dateien noch nicht öffnen. Dafür braucht sie eine Importfunktion, die `notebook` als `heft.json` und `files` als Dateien in den Heft-Ordner schreibt.
- Neue Papiere und Folien-Designs kennt die Mac-App nicht. Sie stehen im Feld `webPaper`, am Mac erscheint die Seite blanko (weiße Schrift dunkler Folien ist dort schlecht zu sehen). Formatierter Text steht zusätzlich als RTF drin.
- PowerPoint-Dateien (`.pptx`) lassen sich nicht öffnen. Umweg: in PowerPoint oder Keynote als PDF sichern und das PDF importieren.
- Beim Präsentieren gibt es keine eigene Ansicht für den Vortragenden: Ein gespiegelter Bildschirm zeigt alles, auch die Notizen.
- Im PDF-Export sind importierte Arbeitsblätter ein hochaufgelöstes Bild. Eigene Striche und getippter Text bleiben scharf.
- Keine Handschrifterkennung für die Suche wie am Mac. Mit dem Pencil kann man aber in Textfelder schreiben.
- Das Abdeckband steht im Heft-JSON in einem eigenen Feld `tapes` je Seite. Die Mac-App liest solche Hefte, zeigt das Band aber (noch) nicht.
- Lernkarten-Stapel stecken in der Sicherung („Alles sichern“) im gleichen Aufbau wie `stapel.json` der Mac-App. Die Mac-App hat dafür noch keinen Import.
- Eine Lernkarte merkt sich die Seitennummer. Werden Seiten danach umsortiert, springt „Im Heft zeigen“ auf die alte Nummer (wie am Mac).
