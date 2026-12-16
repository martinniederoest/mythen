# MythenApp – EA Manager

Werkzeug für Enterprise- und Domänen-Architektur: Capability Map, Applikationen, Projekte, Epics, Roadmap,
Zielbild, TIME-Matrix, Kritikalität, Redundanz, Obsoleszenz, Risiken, Abhängigkeiten, Kosten, Vendoren.

Hervorgegangen aus [mythenapp](https://github.com/martinniederoest/mythenapp) (Stand `28b93cd`, rein im Browser mit
localStorage). Neu:

- **Server mit gemeinsamer Datenbank** (SQLite) statt Browser-Speicher – alle sehen dieselben Daten.
- **Mandanten:** jeder Mandant hat eigene Daten, eigenen Verlauf und eigene Benutzer; Umschalten in der Seitenleiste.
  Der Mandant **Muster AG** zeigt alle Bereiche und alle Attribute mit Beispieldaten (fiktiver Netzbetreiber);
  «Musterdaten laden» füllt jeden Mandanten damit.
- **Benutzerverwaltung** mit Rollen je Mandant: *Admin* (alles inkl. Benutzer, Verlauf), *Bearbeiter* (Daten ändern,
  Excel hochladen), *Leser* (nur ansehen). *Systemadmins* verwalten Mandanten und sehen alle Konten. Neue Konten bekommen ein Einmalpasswort, das bei der ersten Anmeldung geändert
  werden muss. Fehlversuche werden gebremst (5 je 15 Minuten).
- **Excel:** leere Vorlage (mit Anleitung und Auswahllisten) und aktuelle Daten herunterladen; ausgefüllte Datei
  hochladen → die App prüft alles und zeigt Fehler mit Blatt und Zeile → *Übernehmen* ersetzt die Daten.
- **Verlauf:** die letzten 50 Datenstände bleiben erhalten und lassen sich wiederherstellen; Protokoll aller
  Anmeldungen und Änderungen.
- Gleichzeitige Änderungen werden erkannt (Versionsnummer), nichts wird still überschrieben.
- **Abgleich mit SAP LeanIX (Datenversion 2):** zusätzliche Bereiche *Strategische Ziele*, *Prozesse & Wertströme*,
  *Organisationen*, *Plattformen*, *Schnittstellen*, *Datenobjekte*, *Technologie-Kategorien*; Zusatzattribute
  (Betriebsart, Nutzende, Prozesse/Organisationen/Plattform je Applikation, Technologie-Kategorie, -Bewertung und
  Hersteller je Komponente, Budget je Projekt); auf jedem Objekt Verantwortlich, Rechenschaftspflichtig, Tags und
  Kommentare. *Inventar & Suche* über alle Typen, *Steckbrief* je Objekt mit Vollständigkeit und allen Verweisen.
  Reports: *Dashboard*, *Schnittstellen-Landkarte*, *Portfolio-Bubble-Chart*, *Datenqualität*, *Nutzungs-Matrix*,
  *Strategie-Übersicht*. Alle neuen Bereiche sind in der Excel-Vorlage; Kommentare bleiben beim Excel-Import erhalten.
  Daten der Version 1 werden beim Laden automatisch ergänzt.
- **Domains (Datenversion 3):** oberste Ebene über den Segmenten (Standard: Market, Grid, Corporate, IT). Segmente
  gehören zu einer Domain; Segment-Seite, Applikationsliste, Kostenübersicht (Kosten pro Domain), Management-Roadmap,
  Dashboard und Portfolio (Farbe nach Domain) zeigen die Domain. Excel-Blatt «Domains», Spalte «Domain» bei Segmenten.
  Bestehende Daten erhalten beim Öffnen die vier Standard-Domains; bekannte Segmente werden zugeordnet.
- **Zusatzattribute (Prüfung 10.12.2026):** Bemerkungen auf jedem Objekt (auch in Excel); Reifegrad und strategische
  Bedeutung je Capability; Version und Lizenzmodell je Komponente; Ansprechperson und Website je Vendor; Link je
  Applikation; Projektleitung und Fortschritt je Projekt; Status je Epic; Eintrittswahrscheinlichkeit, Massnahmen und
  Fälligkeit je Risiko; Beschreibung je Segment und Zielbild. Namen in den Listen öffnen den Steckbrief.
- **Geschäftsprozesse in 3 Ebenen:** Prozesslandkarte (Ebene 1 → 2 → 3 mit Capabilities), Prozess-Capability-Matrix
  zum Zuordnen (eine Capability in beliebig vielen Prozessen), eigene Excel-Datei nur für Prozesse (Vorlage, Export,
  Import ersetzt nur die Prozesse; Capabilities über ihren Namen). Mehr als 3 Ebenen werden abgelehnt.
  Die Landkarte ist je Prozess und je Ebene auf- und zuklappbar, mit Suche (ausgelegt auf 10 / 50 / 200 Prozesse).
- **Capability-Roadmap:** Zeitachse mit den Business Capabilities und darunter den zugeordneten IT-Systemen mit
  ihren Lifecycle-Phasen (Plan, Aktiv, Phase-out, End of Life aus den Lifecycle-Daten der Applikationen); filterbar
  nach Ebene L0–L3 und Teilbaum, optional mit Systemen der Unter-Capabilities, dem geplanten Ausbau der Capability
  (Ausbau ab/bis, Zielreifegrad, Roadmap-Status, auch in Excel) und den Projekten.
- **Marktanalyse-Vorschläge (Datenversion 4, 11.12.2026):**
  - *Impact-Analyse* (Technologie & Risiko): System wählen → betroffene Systeme über Schnittstellen (mehrstufig),
    Datenobjekte, Capabilities (mit Hinweis «kein Ausweichsystem»), Prozesse, Organisationen, Projekte, KI-Systeme
    und Architekturentscheide, als Liste und Spalten-Grafik. Jeder Applikations-Steckbrief hat ein
    *Kontextdiagramm* (liefernde/beziehende Systeme, Capabilities, Plattform, Komponenten).
  - *Datenqualität & Aktualität:* «Angaben bestätigen» im Steckbrief (bestätigt am/von, nach 12 Monaten veraltet),
    Score je Bereich, Domain und verantwortlicher Person, «Meine offenen Punkte» (Feld Verantwortlich = Benutzername),
    Pflichtfelder je Typ für den ganzen Mandanten einstellbar.
  - *Architekturentscheide (ADR)* mit fester Nummer ADR-1, ADR-2 … (Kontext, Optionen, Entscheid, Konsequenzen,
    Status, Bezug zu Applikationen, Capabilities, Projekten, «ersetzt durch»), Excel-Blatt «Architekturentscheide».
  - *KI-Register:* KI-Systeme und Agenten mit Anbieter, Modell, Autonomiegrad, Datenklassifizierung, Risiko,
    EU-AI-Act-Klasse, Kosten, Applikation und Capabilities; Excel-Blatt «KI-Register».
  - *Verträge & Fristen* (Kosten): Vertragsende, Kündigungsfrist und Lizenzkosten je Applikation, Kündigungsfrist je
    Vendor; Kündigungskalender über 24 Monate, Status je Vertrag, Kosten je Capability (anteilig verteilt).
  - *Regulatorik Energie:* je System IT/OT, Schutzbedarf, Schutzniveau IKT-Minimalstandard (A/B/C), kritische
    Infrastruktur, RTO/RPO, Notfall-Kontakt; Liste der kritischen Systeme und Lückenliste für die Meldepflicht bei
    Cyberangriffen.
  - *Referenzmodell Energie:* Capability-Landkarte für Energieversorger und Netzbetreiber (9 Bereiche L0, L1, L2;
    eigener Inhalt) als Startinhalt beim Anlegen eines Mandanten oder unter *Excel* in bestehende Daten ergänzen.
  - *Szenarien* (Kern): Kopie des Ist anlegen, mit allen Ansichten bearbeiten (gelber Hinweis oben), mit dem Ist
    vergleichen und als Admin übernehmen. Übernehmen überträgt nur die Änderungen des Szenarios; wurde dasselbe Feld
    im Ist inzwischen anders geändert, zeigt die App die Konflikte und übernimmt erst nach Bestätigung.
  - *ArchiMate-Export* (Seite *Excel*): Open-Group-Austauschformat mit Elementen, Beziehungen und einer Kontextsicht
    je Applikation, für Archi (Datei › Importieren › Open Exchange XML Model).
- **Betrieb (11.12.2026):** gleichzeitiges Arbeiten ohne Überschreiben (Server führt Änderungen zusammen, Konflikte
  werden angezeigt), fremde Änderungen erscheinen nach spätestens 30 s, Speichern übersteht Updates und kurze
  Unterbrüche, Hinweis bei neuer App-Version, automatische Sicherungen (täglich, wöchentlich, vor jedem Update) mit
  Wiederherstellung per Befehl. Details: [docs/betrieb.md](docs/betrieb.md).
- **Tests:** [docs/testfaelle.md](docs/testfaelle.md) (Server- und Browser-Tests), Pen-Test:
  [docs/pentest-2026-12-10.md](docs/pentest-2026-12-10.md).

## Wo sie läuft

| Ort | Adresse | Wie |
|---|---|---|
| agadi.ch | https://agadi.ch/mythen | Container `mythen` im Agadi-Server, siehe [docs/betrieb.md](docs/betrieb.md) |
| Mac mini | http://localhost:8642 | `docker compose up -d` oder `./scripts/start-local.sh` |
| Azure Databricks | Databricks App `mythen` / `mythen-test` | Lakebase Postgres, Anmeldung über Entra-SSO, siehe [docs/databricks.md](docs/databricks.md) |

## Lokal starten

```bash
./scripts/start-local.sh create-admin martin   # Systemadmin, zeigt ein Einmalpasswort
./scripts/start-local.sh                       # http://localhost:8642
```

Tests: `python -m pytest -q` (nach `pip install -r requirements.txt -r requirements-dev.txt`).

## Aufbau

- `app/` – FastAPI-Server: `main.py` (API, Mandanten unter `api/t/<id>/…`), `auth.py` (Konten, Rollen, Sitzungen),
  `excel.py` (Import/Export), `sample.py` (Musterdaten), `db.py` (Schema und Migration), `cli.py`,
  `scenarios.py` (Vergleich und Drei-Wege-Abgleich, auch beim gleichzeitigen Speichern), `backup.py` (Sicherungen), `reference.py` (Referenzmodell Energie), `archimate.py`
- `web/` – Browser-App (Vanilla JS, ohne Build). `js/store.js` hält die Daten und speichert über `api/data`.
- `tests/` – API-, Rechte- und Excel-Tests.
- Docker-Image: `ghcr.io/martinniederoest/mythen`, gebaut von `.github/workflows/ci.yml`.

## Datenbank-Migration

Beim Start bringt die App ältere Datenbanken selbst auf den neuen Stand (`PRAGMA user_version`). Aus der Version ohne
Mandanten wird der Mandant **Standard** mit allen bisherigen Daten, Benutzern und dem Verlauf; bisherige Admins werden
Systemadmins. Der Mandant **Muster AG** kommt einmalig dazu und darf gelöscht werden.

**Benutzerkonten werden nie gelöscht** (Entscheid 10.12.2026): Wer aus einem Mandanten entfernt wird oder dessen
Mandant gelöscht wird, behält sein Konto (unter *Alle Konten*, ohne Mandant). Nicht mehr benötigte Konten sperrt man.
Updates, Musterdaten und Excel-Import ändern die Konten nicht; `tests/test_accounts_kept.py` prüft das.

**Zugriff je Mandant** (System → *Alle Konten & Zugriff*): Systemadmins legen Konten mit Rolle in einem oder allen
Mandanten an und schalten je Konto und Mandant «kein Zugriff», Leser, Bearbeiter oder Admin. Ähnliche Namen
(Tippfehler) werden vor dem Anlegen gemeldet. Ein neuer Mandant kann die Benutzer eines bestehenden übernehmen.
