"""The EA data model shared by the API, the Excel import/export and the browser app (web/js/store.js)."""
from __future__ import annotations

import uuid

DATA_VERSION = 5

V1_COLLECTIONS = [
    "capabilities", "applications", "projects", "zielbilder", "components",
    "vendors", "riskFindings", "segments", "epics",
]
# seit Datenversion 2 (LeanIX-Abgleich)
V2_COLLECTIONS = ["objectives", "processes", "organizations", "platforms", "interfaces", "dataObjects", "techCategories"]
# seit Datenversion 3: Domains über den Segmenten
V3_COLLECTIONS = ["domains"]
# seit Datenversion 4 (Marktanalyse 11.12.2026): Architekturentscheide und KI-Register
V4_COLLECTIONS = ["decisions", "aiSystems"]
COLLECTIONS = V1_COLLECTIONS + V2_COLLECTIONS + V3_COLLECTIONS + V4_COLLECTIONS

LIFECYCLE_STATUSES = ["Plan", "Active", "PhaseOut", "Retired"]
PROJECT_STATUSES = ["Planned", "Active", "Done"]
CRITICALITY_LEVELS = ["Low", "Medium", "High", "Critical"]
COMPONENT_CATEGORIES = ["Database", "Framework", "OS", "Middleware", "Language", "Infrastructure"]
SEVERITY_LEVELS = ["Low", "Medium", "High", "Critical"]
RISK_STATUSES = ["Open", "Mitigated", "Accepted"]
STRATEGIC_VALUES = ["Low", "Medium", "High"]
RISK_TARGET_TYPES = ["application", "component"]
HOSTING_TYPES = ["On-Premise", "Private Cloud", "IaaS", "PaaS", "SaaS"]
ORGANIZATION_TYPES = ["Geschäftsbereich", "Abteilung", "Team", "Region", "Gesellschaft", "Extern"]
PROCESS_TYPES = ["Prozess", "Wertstrom", "Customer Journey"]
OBJECTIVE_STATUSES = ["Geplant", "Auf Kurs", "Gefährdet", "Verfehlt", "Erreicht"]
DATA_CLASSIFICATIONS = ["Öffentlich", "Intern", "Vertraulich", "Streng vertraulich"]
INTERFACE_FREQUENCIES = ["Echtzeit", "Stündlich", "Täglich", "Wöchentlich", "Bei Bedarf"]
INTERFACE_TECHNOLOGIES = ["REST", "SOAP", "Messaging", "Datei", "Datenbank", "Andere"]
TECH_RESOLUTIONS = ["Standard", "Zulässig", "Auslaufend", "Verboten"]
YES_NO = ["Nein", "Ja"]
LICENSE_MODELS = ["Open Source", "Kauflizenz", "Abonnement", "Eigenentwicklung"]
ADR_STATUSES = ["Vorgeschlagen", "Akzeptiert", "Abgelehnt", "Ersetzt", "Veraltet"]
AI_AUTONOMY = ["Assistenz", "Teilautonom", "Autonom"]
AI_ACT_CLASSES = ["Unzulässig", "Hochrisiko", "Begrenztes Risiko", "Minimales Risiko", "Nicht anwendbar"]
PROTECTION_NEEDS = ["Normal", "Hoch", "Sehr hoch"]
ICT_LEVELS = ["A", "B", "C"]
SYSTEM_TYPES = ["IT", "OT"]

DEFAULT_SEGMENT_NAMES = [
    "System Operations", "Operational Planning & Optimization", "Market Operations", "Data & Development",
]

DEFAULT_DOMAINS = [
    ("Market", "Energiemarkt, Handel und Abrechnung mit Marktpartnern."),
    ("Grid", "Betrieb, Planung und Instandhaltung des Netzes."),
    ("Corporate", "Unterstützende Funktionen wie Finanzen und Personal."),
    ("IT", "Daten, Plattformen und IT-Betrieb."),
]
# Standard-Segmente und ihre Domain
SEGMENT_DOMAIN = {
    "System Operations": "Grid", "Operational Planning & Optimization": "Grid", "Market Operations": "Market",
    "Data & Development": "IT", "Corporate Services": "Corporate",
}

# seit Datenversion 5: Projektphasen je mit Von/Bis (phaseDates.<phase>From/To) und bei Applikationen
# «Start Beschaffung Nachfolgelösung» (procurementStart)
PROJECT_PHASES = [("concept", "Konzeptphase"), ("procurement", "Beschaffungsphase"), ("realization", "Realisierungsphase")]
PHASE_KEYS = [f"{k}{s}" for k, _ in PROJECT_PHASES for s in ("From", "To")]

CAPABILITY_ROADMAP_STATUSES = ["Geplant", "In Umsetzung", "Umgesetzt", "Zurückgestellt"]
MAX_PROCESS_LEVELS = 3  # Geschäftsprozesse: Ebene 1 bis 3

MAX_DATASET_BYTES = 20 * 1024 * 1024


def uid() -> str:
    return str(uuid.uuid4())


def empty_dataset() -> dict:
    data = {"version": DATA_VERSION}
    for key in COLLECTIONS:
        data[key] = []
    data["domains"], data["segments"] = default_domains_and_segments()
    return data


def default_domains_and_segments() -> tuple[list[dict], list[dict]]:
    domains = [{"id": uid(), "name": n, "description": d} for n, d in DEFAULT_DOMAINS]
    by_name = {d["name"]: d["id"] for d in domains}
    segments = [{"id": uid(), "name": n, "domainId": by_name.get(SEGMENT_DOMAIN.get(n))} for n in DEFAULT_SEGMENT_NAMES]
    return domains, segments


def normalize(data: dict) -> dict:
    """Fills collections that older datasets (version 1) do not have yet, so every client sees all lists."""
    if isinstance(data, dict):
        for key in V2_COLLECTIONS + V3_COLLECTIONS + V4_COLLECTIONS:
            if key not in data:
                data[key] = []
    return data


def check_dataset(data) -> list[str]:
    """Structural check for a dataset sent by the browser: every collection is a list of objects with an id."""
    if not isinstance(data, dict):
        return ["Daten müssen ein Objekt sein."]
    errors = []
    for key in COLLECTIONS:
        items = data.get(key)
        if not isinstance(items, list):
            errors.append(f'"{key}" fehlt oder ist keine Liste.')
            continue
        for i, item in enumerate(items):
            if not isinstance(item, dict) or not isinstance(item.get("id"), str) or not item["id"]:
                errors.append(f'"{key}"[{i}] hat keine gültige id.')
                break
    return errors
