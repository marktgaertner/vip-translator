# Verkaufsdashboard (Fahrscheinverkauf)

Eine einzelne HTML-Datei, die den CSV-Export „FAHRSCHEINVERKAUF_ABRECHNUNG“ aufbereitet: Kennzahlen, Diagramme, freie Auswertung (wie eine Pivot-Tabelle), Standorte, Produkte bis zur Produkt-ID, Zahlung, Zeitvergleiche und eine Prüfung der Daten.

## Nutzen

1. `index.html` öffnen (Doppelklick, läuft in Edge, Chrome oder Firefox, auch ohne Internet).
2. Eine oder mehrere CSV-Dateien auf die Fläche ziehen oder auswählen. Weitere Jahre/Quartale lassen sich über „Datei hinzufügen“ ergänzen.
3. Oben filtern (Zeitraum, Standort, Standortart, Produktart, Produktgruppe oder einzelne Produkte/IDs, Zahlung, Kartentyp). Alle Tabs folgen den Filtern.
4. Exporte: „CSV“ an jeder Tabelle (öffnet sich in Excel mit Umlauten und deutschen Zahlen), „PNG“ an jedem Diagramm, „Drucken / PDF“ für den ganzen Bericht.

Ohne eigene Datei kann man mit „Mit erfundenen Beispieldaten ausprobieren“ alles ausprobieren. Die Beispieldaten sind erfunden.

## Datenschutz

Die Datei wird **nur im Browser** gelesen und verarbeitet. Es gibt keinen Server, keinen Upload und keine externen Skripte. Gespeichert wird im Browser nur die Konfiguration (Standortnamen, Produktgruppen), nie Verkaufsdaten.
Echte Verkaufsdateien gehören nicht ins Repository: `*.csv` ist in diesem Ordner per `.gitignore` ausgeschlossen.

## Was das Dashboard prüft

- Summenzeile am Dateiende gegen die Summe der Einzelzeilen
- Lesefehler (Zeilennummer und Grund)
- Dateien mit sich überschneidendem Zeitraum (doppelt geladen?)
- Schreibvarianten desselben Standorts
- fehlende oder Platzhalter-Preisstufen (z. B. `[Waben].[WabeLang]`)
- Betrag ≠ Einzelpreis × Anzahl
- späte Buchung gegenüber dem Verkaufsdatum
- Produkte ohne Gruppe, Tage ohne Verkauf, auffällige Tagesumsätze, hohe Stornoquote je Standort

## Festlegungen, die mit dem Fachbereich zu klären sind

Die folgenden Regeln sind voreingestellt und in „Einstellungen“ änderbar:

| Thema | Voreinstellung |
|---|---|
| Storno | Zeilen mit negativer Anzahl in der Produktart „Fahrausweise“. Die Guthabenquittung ist eine eigene Produktart und zählt nicht als Storno. |
| Kartengruppen | Girocard und Maestro → „Girocard“, Visa und Mastercard → „Kreditkarte“ |
| Zählung | „Stück“ = Summe der Spalte Anzahl, „Positionen“ = Anzahl der Buchungszeilen |
| Zeitbezug | Verkaufsdatum; umschaltbar auf Buchungsdatum |
| Standortnamen | Abgeschnittene Namen aus dem Export werden lesbar gemacht; gleiche Anzeigenamen werden zusammengefasst (z. B. die zwei Schreibweisen von „Dr. Eckert Am Moosfenn“) |
| Produkt-ID | Wenn die Datei eine Spalte „Produkt-ID“ (oder „Artikelnummer“ …) hat, wird sie als unterste Ebene genutzt. Sonst dient „Preis Ident“ als Ersatz. |

Wer die Einstellungen angepasst hat, kann sie unter „Einstellungen → Sichern & Teilen“ als Datei an Kolleg:innen weitergeben.

## Weiterentwickeln

Benötigt: Zugriff auf dieses Repository und Node.js (ab Version 20).

```
verkaufsdashboard/
  src/template.html   Seitengerüst
  src/style.css       Gestaltung
  src/config.json     Standardwerte: Spaltennamen, Standorte, Produktgruppen, Kartengruppen, Schwellen
  src/kern.js         Einlesen, Zuordnung, Filter, Pivot, Prüfung (ohne Browser testbar)
  src/ui.js           Oberfläche, Diagramme, Exporte, Einstellungen
  bauen.mjs           setzt alles zu index.html zusammen
  test/               Tests
```

Nach jeder Änderung in `src/`:

```
node verkaufsdashboard/bauen.mjs
node verkaufsdashboard/test/dashboard-test.mjs
# optional mit einer echten Datei (wird nicht eingecheckt):
VERKAUF_CSV=/pfad/zur/datei.csv node verkaufsdashboard/test/dashboard-test.mjs
```

Neue Produkte ordnet man dauerhaft zu, indem man in `src/config.json` unter `produktgruppen` eine Regel ergänzt (die erste passende Regel gilt) und `version` erhöht. Bei einer neuen `version` werden lokal gespeicherte Einstellungen in den Browsern zurückgesetzt.

Getestet mit dem Export Q1/2025 (72.301 Zeilen, Ergebnis exakt gleich der Summenzeile) und einer künstlich vervielfachten Datei mit 1 Mio. Zeilen (140 MB): Laden etwa 4 Sekunden, Filter etwa 0,1 Sekunden.
