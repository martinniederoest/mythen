"""Referenzmodell Energie: eine Capability-Landkarte für Energieversorger und Netzbetreiber als Startvorlage.

Eigener Inhalt (Marktanalyse 11.12.2026, Vorschlag 11), angelehnt an die übliche Gliederung der Branche:
Erzeugung, Übertragung/Verteilung, Netzbetrieb, Messwesen, Markt und Handel, Vertrieb, Assets, Unterstützung.
Ebenen: L0 (oberste) bis L2. Beim Anlegen eines Mandanten wählbar oder in bestehende Daten ergänzbar.
"""
from __future__ import annotations

from . import model

# (Name, Beschreibung, [(L1-Name, Beschreibung, [L2-Namen])])
ENERGY_MODEL: list[tuple[str, str, list[tuple[str, str, list[str]]]]] = [
    ("Strategie & Regulierung", "Unternehmenssteuerung im regulierten Umfeld.", [
        ("Unternehmensstrategie", "Ziele, Portfolio und Investitionsplanung.", ["Strategieentwicklung", "Investitionsplanung", "Nachhaltigkeitsmanagement"]),
        ("Regulierungsmanagement", "Umsetzung der Vorgaben von Gesetzgeber und Regulator.", ["Tarifierung und Kostenrechnung Netz", "Regulatorisches Reporting", "Compliance-Management"]),
        ("Risikomanagement", "Unternehmensrisiken erkennen und steuern.", ["Unternehmensrisiken", "Versicherungen"]),
    ]),
    ("Erzeugung", "Produktion von Energie aus eigenen Anlagen.", [
        ("Kraftwerkseinsatzplanung", "Fahrpläne für Kraftwerke und Speicher.", ["Fahrplanerstellung", "Speicherbewirtschaftung"]),
        ("Kraftwerksbetrieb", "Überwachung und Steuerung der Anlagen.", ["Anlagenleittechnik", "Wasserbewirtschaftung"]),
        ("Dezentrale Erzeugung", "Photovoltaik, Wind und Kleinkraftwerke.", ["Anschluss Produktionsanlagen", "Herkunftsnachweise"]),
    ]),
    ("Netzbetrieb", "Sicherer Betrieb des Netzes in Echtzeit.", [
        ("Netzführung", "Überwachen und Steuern des Netzes.", ["Netzüberwachung", "Schalthandlungen", "Spannungs- und Blindleistungshaltung"]),
        ("Störungsmanagement", "Störungen erkennen, beheben und auswerten.", ["Störungserkennung", "Entstördienst", "Störungsauswertung"]),
        ("Betriebsplanung", "Planung des Netzbetriebs von Jahr bis Day-Ahead.", ["Ausschaltplanung", "Last- und Einspeiseprognose", "Engpassmanagement"]),
        ("Systemdienstleistungen", "Regelleistung und Netzstabilität.", ["Regelenergieabruf", "Flexibilitätsmanagement"]),
    ]),
    ("Netzplanung & Bau", "Ausbau und Erneuerung des Netzes.", [
        ("Netzplanung", "Ziel- und Ausbauplanung des Netzes.", ["Zielnetzplanung", "Netzberechnung", "Netzanschlussprüfung"]),
        ("Projektabwicklung Netzbau", "Bauprojekte von Bewilligung bis Inbetriebnahme.", ["Bewilligungsverfahren", "Bauausführung", "Dokumentation Netz (GIS)"]),
    ]),
    ("Asset Management", "Lebenszyklus der Betriebsmittel.", [
        ("Asset-Strategie", "Instandhaltungs- und Erneuerungsstrategie.", ["Zustandsbewertung", "Erneuerungsplanung"]),
        ("Instandhaltung", "Inspektion, Wartung und Reparatur.", ["Arbeitsauftragsmanagement", "Ersatzteilmanagement", "Mobile Instandhaltung"]),
        ("Anlagenstammdaten", "Betriebsmittel und ihre Eigenschaften.", ["Betriebsmittelverzeichnis", "Technische Dokumentation"]),
    ]),
    ("Messwesen & Daten", "Messdaten von Zählern und Netz.", [
        ("Zählermanagement", "Smart Meter und Zählerprozesse.", ["Zählerinstallation", "Smart-Meter-Rollout", "Gerätemanagement"]),
        ("Messdatenmanagement", "Erfassung, Plausibilisierung und Verteilung von Messdaten.", ["Messdatenerfassung", "Plausibilisierung und Ersatzwerte", "Datenaustausch mit Marktpartnern"]),
    ]),
    ("Energiemarkt & Handel", "Beschaffung, Handel und Bilanzierung.", [
        ("Energiehandel", "Kauf und Verkauf von Energie.", ["Handelsabwicklung", "Portfoliomanagement", "Preisprognose"]),
        ("Bilanzgruppenmanagement", "Bilanzierung und Ausgleichsenergie.", ["Fahrplanmanagement", "Ausgleichsenergieabrechnung"]),
        ("Marktkommunikation", "Datenaustausch nach Branchenstandards.", ["Wechselprozesse", "Stammdatenaustausch"]),
    ]),
    ("Kunden & Vertrieb", "Kundenbeziehung, Produkte und Abrechnung.", [
        ("Produktmanagement", "Tarife und Energieprodukte.", ["Tarifgestaltung", "Produkte für Eigenverbrauch und E-Mobilität"]),
        ("Kundenservice", "Anliegen von Kunden bearbeiten.", ["Kundenportal", "Kontaktcenter", "Beschwerdemanagement"]),
        ("Abrechnung", "Rechnungsstellung für Energie und Netz.", ["Verbrauchsabrechnung", "Forderungsmanagement"]),
    ]),
    ("Unterstützung", "Querschnittsfunktionen.", [
        ("Finanzen & Controlling", "Rechnungswesen und Steuerung.", ["Finanzbuchhaltung", "Controlling", "Anlagenbuchhaltung"]),
        ("Personal", "Personaladministration und -entwicklung.", ["Personaladministration", "Aus- und Weiterbildung", "Pikettplanung"]),
        ("Beschaffung", "Einkauf und Lieferanten.", ["Einkauf", "Lieferantenmanagement", "Vertragsmanagement"]),
        ("Informationssicherheit", "Schutz von IT und OT.", ["Security Operations", "Notfall- und Krisenmanagement", "Meldewesen Cybervorfälle"]),
        ("IT-Betrieb", "Betrieb von Infrastruktur und Applikationen.", ["Infrastrukturbetrieb", "Servicedesk", "Datenplattform"]),
    ]),
]


def energy_capabilities() -> list[dict]:
    """Alle Capabilities des Referenzmodells als neue Objekte (L0 zuerst)."""
    out: list[dict] = []
    for l0, desc0, children in ENERGY_MODEL:
        root = {"id": model.uid(), "name": l0, "parentId": None, "description": desc0, "tags": ["Referenzmodell Energie"]}
        out.append(root)
        for l1, desc1, leaves in children:
            mid = {"id": model.uid(), "name": l1, "parentId": root["id"], "description": desc1,
                   "tags": ["Referenzmodell Energie"]}
            out.append(mid)
            for l2 in leaves:
                out.append({"id": model.uid(), "name": l2, "parentId": mid["id"], "description": "",
                            "tags": ["Referenzmodell Energie"]})
    return out


def energy_dataset() -> dict:
    data = model.empty_dataset()
    data["capabilities"] = energy_capabilities()
    return data


def add_energy_model(data: dict) -> int:
    """Ergänzt bestehende Daten um das Referenzmodell. Capabilities mit gleichem Namen werden nicht doppelt angelegt;
    ihre Unter-Capabilities hängen dann an der bestehenden. Gibt die Anzahl neuer Capabilities zurück."""
    caps = data.setdefault("capabilities", [])
    by_name = {str(c.get("name", "")).strip().lower(): c for c in caps if isinstance(c, dict)}
    id_map: dict[str, str] = {}
    added = 0
    for c in energy_capabilities():
        parent = id_map.get(c["parentId"]) if c["parentId"] else None
        existing = by_name.get(c["name"].lower())
        if existing is not None:
            id_map[c["id"]] = existing["id"]
            continue
        c["parentId"] = parent
        id_map[c["id"]] = c["id"]
        caps.append(c)
        by_name[c["name"].lower()] = c
        added += 1
    return added
