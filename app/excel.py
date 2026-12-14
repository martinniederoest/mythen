"""Excel import and export of the whole EA dataset.

One sheet per collection. References between objects are written as names (several separated by ";"), so the
file can be filled in by hand. An optional "ID" column keeps identities stable across export -> edit -> import;
an empty ID creates a new object. An import always replaces the whole dataset (the previous one stays in the
history and can be restored).
"""
from __future__ import annotations

import copy
import datetime as dt
import io
import re
from dataclasses import dataclass, field

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter, quote_sheetname
from openpyxl.worksheet.datavalidation import DataValidation

from . import model

MAX_ROWS = 20000
MAX_ERRORS = 200
REF_SEP = re.compile(r"[;\n]")


@dataclass
class Col:
    header: str
    key: str  # attribute of the object; "lifecycleDates.planned" for nested values
    kind: str = "text"  # text | date | number | int | enum | ref | refs | list (Texte mit ";") | level (berechnet)
    required: bool = False
    options: list[str] | None = None  # enum values
    target: str | None = None  # collection for ref/refs
    default: object = ""
    min: float | None = None
    max: float | None = None


@dataclass
class Sheet:
    title: str
    collection: str
    cols: list[Col]
    has_id: bool = True
    name_key: str = "name"
    hint: str = ""


SHEETS: list[Sheet] = [
    Sheet("Domains", "domains", [
        Col("Name", "name", required=True),
        Col("Beschreibung", "description"),
    ], hint="Oberste Ebene über den Segmenten (z. B. Market, Grid, Corporate, IT)."),
    Sheet("Segmente", "segments", [
        Col("Name", "name", required=True),
        Col("Domain", "domainId", "ref", target="domains", default=None),
        Col("Beschreibung", "description"),
    ], hint="Segmente zur Klassifizierung von Applikationen; Spalte 'Domain' = Name aus dem Blatt Domains."),
    Sheet("Capabilities", "capabilities", [
        Col("Name", "name", required=True),
        Col("Übergeordnete Capability", "parentId", "ref", target="capabilities", default=None),
        Col("Beschreibung", "description"),
        Col("Reifegrad (1-5)", "maturity", "int", default=None, min=1, max=5),
        Col("Strategische Bedeutung", "strategicImportance", "enum", options=model.CRITICALITY_LEVELS, default=""),
        Col("Zielreifegrad (1-5)", "targetMaturity", "int", default=None, min=1, max=5),
        Col("Ausbau ab", "plannedStart", "date"),
        Col("Ausbau bis", "plannedEnd", "date"),
        Col("Roadmap-Status", "roadmapStatus", "enum", options=model.CAPABILITY_ROADMAP_STATUSES, default=""),
    ], hint="Business Capabilities; Hierarchie über die Spalte 'Übergeordnete Capability' (Name). Ausbau ab/bis für die Capability-Roadmap."),
    Sheet("Komponenten", "components", [
        Col("Name", "name", required=True),
        Col("Kategorie", "category", "enum", options=model.COMPONENT_CATEGORIES, default="Database"),
        Col("Technologie-Kategorie", "techCategoryId", "ref", target="techCategories", default=None),
        Col("Technologie-Bewertung", "resolution", "enum", options=model.TECH_RESOLUTIONS, default=""),
        Col("Hersteller", "vendorId", "ref", target="vendors", default=None),
        Col("Version", "version"),
        Col("Lizenzmodell", "licenseModel", "enum", options=model.LICENSE_MODELS, default=""),
        Col("EOL-Datum", "eolDate", "date"),
        Col("EOS-Datum", "eosDate", "date"),
        Col("Risiko-Notizen", "riskNotes"),
    ], hint="Technologie-Komponenten mit End-of-Life / End-of-Support."),
    Sheet("Vendoren", "vendors", [
        Col("Name", "name", required=True),
        Col("Kritikalität", "criticality", "enum", options=model.CRITICALITY_LEVELS, default="Medium"),
        Col("Qualität (1-5)", "qualityRating", "int", default=0, min=0, max=5),
        Col("Vertragsende", "contractEnd", "date"),
        Col("Jahreskosten", "annualCost", "number", default=0, min=0),
        Col("Ansprechperson", "contactPerson"),
        Col("Website", "website"),
        Col("Kündigungsfrist (Monate)", "noticeMonths", "int", default=None, min=0, max=120),
    ]),
    Sheet("Applikationen", "applications", [
        Col("Name", "name", required=True),
        Col("Beschreibung", "description"),
        Col("Owner", "owner"),
        Col("Lifecycle-Status", "lifecycleStatus", "enum", options=model.LIFECYCLE_STATUSES, default="Plan"),
        Col("Geplant", "lifecycleDates.planned", "date"),
        Col("Aktiv ab", "lifecycleDates.activeFrom", "date"),
        Col("Phase-Out ab", "lifecycleDates.phaseOutFrom", "date"),
        Col("Retired ab", "lifecycleDates.retiredFrom", "date"),
        Col("Capabilities", "capabilityIds", "refs", target="capabilities", default=[]),
        Col("Geschäftskritikalität", "businessCriticality", "enum", options=model.CRITICALITY_LEVELS, default="Low"),
        Col("Technical Fit (1-5)", "technicalFit", "int", min=1, max=5),
        Col("Business Fit (1-5)", "businessFit", "int", min=1, max=5),
        Col("Jahreskosten", "annualCost", "number", default=0, min=0),
        Col("Nachfolger", "successorApplicationId", "ref", target="applications", default=None),
        Col("Vendoren", "vendorIds", "refs", target="vendors", default=[]),
        Col("Komponenten", "componentIds", "refs", target="components", default=[]),
        Col("Segment", "segmentId", "ref", target="segments", default=None),
        Col("Betriebsart", "hostingType", "enum", options=model.HOSTING_TYPES, default=""),
        Col("Anzahl Nutzende", "userCount", "int", default=None, min=0),
        Col("Link (URL)", "url"),
        Col("Unterstützte Prozesse", "processIds", "refs", target="processes", default=[]),
        Col("Nutzende Organisationen", "organizationIds", "refs", target="organizations", default=[]),
        Col("Plattform", "platformId", "ref", target="platforms", default=None),
        Col("Vertragsende", "contractEnd", "date"),
        Col("Kündigungsfrist (Monate)", "noticeMonths", "int", default=None, min=0, max=120),
        Col("Lizenzkosten pro Jahr", "licenseCost", "number", default=None, min=0),
        Col("Start Beschaffung Nachfolgelösung", "procurementStart", "date"),
        Col("IT/OT", "systemType", "enum", options=model.SYSTEM_TYPES, default=""),
        Col("Schutzbedarf", "protectionNeed", "enum", options=model.PROTECTION_NEEDS, default=""),
        Col("Schutzniveau IKT-Minimalstandard", "ictLevel", "enum", options=model.ICT_LEVELS, default=""),
        Col("Kritische Infrastruktur", "criticalInfrastructure", "enum", options=model.YES_NO, default=""),
        Col("RTO (Stunden)", "rtoHours", "number", default=None, min=0),
        Col("RPO (Stunden)", "rpoHours", "number", default=None, min=0),
        Col("Notfall-Kontakt", "emergencyContact"),
    ], hint="Mehrere Capabilities, Vendoren, Komponenten, Prozesse oder Organisationen mit ';' trennen."),
    Sheet("Projekte", "projects", [
        Col("Name", "name", required=True),
        Col("Beschreibung", "description"),
        Col("Status", "status", "enum", options=model.PROJECT_STATUSES, default="Planned"),
        Col("Start", "startDate", "date"),
        Col("Ende", "endDate", "date"),
        Col("Budget", "budget", "number", default=None, min=0),
        Col("Projektleitung", "projectManager"),
        Col("Fortschritt (%)", "progress", "int", default=None, min=0, max=100),
        Col("Capabilities", "capabilityIds", "refs", target="capabilities", default=[]),
        Col("Applikationen", "applicationIds", "refs", target="applications", default=[]),
        Col("Strategischer Wert", "strategicValue", "enum", options=model.STRATEGIC_VALUES, default="Medium"),
        Col("Risiko", "riskLevel", "enum", options=model.STRATEGIC_VALUES, default="Medium"),
        *[Col(f"{label} {part}", f"phaseDates.{key}{suffix}", "date")
          for key, label in model.PROJECT_PHASES for part, suffix in (("von", "From"), ("bis", "To"))],
    ], hint="Konzept-, Beschaffungs- und Realisierungsphase je mit Von/Bis (Datum)."),
    Sheet("Epics", "epics", [
        Col("Name", "name", required=True),
        Col("Beschreibung", "description"),
        Col("Start", "startDate", "date"),
        Col("Ende", "endDate", "date"),
        Col("Capabilities", "capabilityIds", "refs", target="capabilities", default=[]),
        Col("Applikationen", "applicationIds", "refs", target="applications", default=[]),
        Col("Projekte", "projectIds", "refs", target="projects", default=[]),
        Col("Status", "status", "enum", options=model.PROJECT_STATUSES, default=""),
    ]),
    Sheet("Risiken", "riskFindings", [
        Col("Titel", "title", required=True),
        Col("Schweregrad", "severity", "enum", options=model.SEVERITY_LEVELS, default="Medium"),
        Col("Status", "status", "enum", options=model.RISK_STATUSES, default="Open"),
        Col("Beschreibung", "description"),
        Col("Betrifft Typ", "targetType", "enum", options=model.RISK_TARGET_TYPES, default="component"),
        Col("Betrifft", "targetId", "text"),  # name of an application or component, resolved by targetType
        Col("Eintrittswahrscheinlichkeit", "probability", "enum", options=model.CRITICALITY_LEVELS, default=""),
        Col("Massnahmen", "mitigation"),
        Col("Fällig bis", "dueDate", "date"),
    ], name_key="title", hint="'Betrifft Typ' ist application oder component, 'Betrifft' der Name."),
    Sheet("Ziele", "objectives", [
        Col("Name", "name", required=True),
        Col("Beschreibung", "description"),
        Col("Messgrösse (KPI)", "kpi"),
        Col("Zieldatum", "targetDate", "date"),
        Col("Status", "status", "enum", options=model.OBJECTIVE_STATUSES, default="Geplant"),
        Col("Fortschritt (%)", "progress", "int", default=None, min=0, max=100),
        Col("Capabilities", "capabilityIds", "refs", target="capabilities", default=[]),
        Col("Projekte", "projectIds", "refs", target="projects", default=[]),
    ], hint="Strategische Ziele mit Capabilities und Projekten, die darauf einzahlen."),
    Sheet("Prozesse", "processes", [
        Col("Name", "name", required=True),
        Col("Ebene", "level", "level"),
        Col("Art", "type", "enum", options=model.PROCESS_TYPES, default="Prozess"),
        Col("Übergeordnet", "parentId", "ref", target="processes", default=None),
        Col("Beschreibung", "description"),
        Col("Capabilities", "capabilityIds", "refs", target="capabilities", default=[]),
    ], hint="Geschäftsprozesse in bis zu 3 Ebenen ('Übergeordnet' = Name des Prozesses eine Ebene höher; 'Ebene' "
            "wird berechnet). Capabilities mit ';' trennen – eine Capability darf in mehreren Prozessen vorkommen."),
    Sheet("Organisationen", "organizations", [
        Col("Name", "name", required=True),
        Col("Art", "type", "enum", options=model.ORGANIZATION_TYPES, default="Abteilung"),
        Col("Übergeordnet", "parentId", "ref", target="organizations", default=None),
        Col("Beschreibung", "description"),
        Col("Mitarbeitende", "headcount", "int", default=None, min=0),
    ], hint="Geschäftsbereiche, Abteilungen, Teams, Regionen."),
    Sheet("Plattformen", "platforms", [
        Col("Name", "name", required=True),
        Col("Beschreibung", "description"),
        Col("Lifecycle-Status", "lifecycleStatus", "enum", options=model.LIFECYCLE_STATUSES, default="Active"),
    ], hint="Gruppierung von Applikationen (Zuordnung im Blatt Applikationen, Spalte 'Plattform')."),
    Sheet("Technologie-Kategorien", "techCategories", [
        Col("Name", "name", required=True),
        Col("Übergeordnet", "parentId", "ref", target="techCategories", default=None),
        Col("Beschreibung", "description"),
    ], hint="Gliederung des Tech-Stacks (Zuordnung im Blatt Komponenten)."),
    Sheet("Datenobjekte", "dataObjects", [
        Col("Name", "name", required=True),
        Col("Übergeordnet", "parentId", "ref", target="dataObjects", default=None),
        Col("Klassifizierung", "classification", "enum", options=model.DATA_CLASSIFICATIONS, default="Intern"),
        Col("Personendaten", "personalData", "enum", options=model.YES_NO, default="Nein"),
        Col("Beschreibung", "description"),
    ], hint="Fachliche Datenobjekte mit Schutzbedarf."),
    Sheet("Schnittstellen", "interfaces", [
        Col("Name", "name", required=True),
        Col("Liefernde Applikation", "providerApplicationId", "ref", target="applications", required=True),
        Col("Beziehende Applikation", "consumerApplicationId", "ref", target="applications", required=True),
        Col("Datenobjekte", "dataObjectIds", "refs", target="dataObjects", default=[]),
        Col("Technologie", "technology", "enum", options=model.INTERFACE_TECHNOLOGIES, default="REST"),
        Col("Häufigkeit", "frequency", "enum", options=model.INTERFACE_FREQUENCIES, default="Täglich"),
        Col("Kritikalität", "businessCriticality", "enum", options=model.CRITICALITY_LEVELS, default="Medium"),
        Col("Komponenten", "componentIds", "refs", target="components", default=[]),
        Col("Beschreibung", "description"),
    ], hint="Datenflüsse zwischen Applikationen (Namen aus dem Blatt Applikationen)."),
    Sheet("Architekturentscheide", "decisions", [
        Col("Nummer", "code"),
        Col("Titel", "name", required=True),
        Col("Status", "status", "enum", options=model.ADR_STATUSES, default="Vorgeschlagen"),
        Col("Entscheiddatum", "decisionDate", "date"),
        Col("Kontext", "context"),
        Col("Optionen", "options"),
        Col("Entscheid", "decision"),
        Col("Konsequenzen", "consequences"),
        Col("Applikationen", "applicationIds", "refs", target="applications", default=[]),
        Col("Capabilities", "capabilityIds", "refs", target="capabilities", default=[]),
        Col("Projekte", "projectIds", "refs", target="projects", default=[]),
        Col("Ersetzt durch", "supersededById", "ref", target="decisions", default=None),
    ], hint="Architecture Decision Records. 'Nummer' (ADR-1, ADR-2 …) leer lassen = wird fortlaufend vergeben."),
    Sheet("KI-Register", "aiSystems", [
        Col("Name", "name", required=True),
        Col("Zweck", "description"),
        Col("Anbieter", "provider"),
        Col("Modell", "model"),
        Col("Autonomiegrad", "autonomy", "enum", options=model.AI_AUTONOMY, default=""),
        Col("Datenklassifizierung", "dataClassification", "enum", options=model.DATA_CLASSIFICATIONS, default=""),
        Col("Risiko", "riskLevel", "enum", options=model.CRITICALITY_LEVELS, default=""),
        Col("EU-AI-Act-Klasse", "aiActClass", "enum", options=model.AI_ACT_CLASSES, default=""),
        Col("Lifecycle-Status", "lifecycleStatus", "enum", options=model.LIFECYCLE_STATUSES, default="Plan"),
        Col("Kosten pro Jahr", "annualCost", "number", default=None, min=0),
        Col("Läuft in Applikation", "applicationId", "ref", target="applications", default=None),
        Col("Capabilities", "capabilityIds", "refs", target="capabilities", default=[]),
    ], hint="KI-Systeme und Agenten mit Risiko und Einstufung nach EU AI Act."),
]

# Felder, die jedes Blatt zusätzlich hat (wie die Steckbriefe in der App).
COMMON_COLS = [
    Col("Verantwortlich", "responsible"),
    Col("Rechenschaftspflichtig", "accountable"),
    Col("Tags", "tags", "list", default=[]),
    Col("Bemerkungen", "notes"),
    Col("Bestätigt am", "confirmedAt", "date"),
    Col("Bestätigt von", "confirmedBy"),
]
for _sheet in SHEETS:
    _sheet.cols.extend(COMMON_COLS)

ZIELBILD_SHEET = "Zielbilder"
ZIELBILD_COLS = ["Zielbild", "Zieldatum", "Beschreibung", "Capability", "Applikation", "Notiz"]

HEADER_FILL = PatternFill("solid", fgColor="1F3A5F")
HEADER_FONT = Font(bold=True, color="FFFFFF")


# ---------------------------------------------------------------- export

def _get(item: dict, key: str):
    if "." in key:
        outer, inner = key.split(".", 1)
        return (item.get(outer) or {}).get(inner, "")
    return item.get(key, "")


def _names(data: dict, collection: str, name_key: str = "name") -> dict[str, str]:
    return {i["id"]: str(i.get(name_key, "")) for i in data.get(collection, []) if isinstance(i, dict)}


def _style_header(ws, ncols: int) -> None:
    for c in range(1, ncols + 1):
        cell = ws.cell(row=1, column=c)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(vertical="center")
        ws.column_dimensions[get_column_letter(c)].width = max(14, min(40, len(str(cell.value)) + 6))
    ws.freeze_panes = "A2"


def build_workbook(data: dict | None, only: list[str] | None = None) -> bytes:
    """Excel file with all data; with data=None an empty template. With only=[collection, ...] just those sheets
    (e.g. only=["processes"] for the separate process file); references to other areas stay names."""
    data = data or {k: [] for k in model.COLLECTIONS}
    sheets = _sheets(only)
    wb = Workbook()
    info = wb.active
    info.title = "Anleitung"
    _write_instructions(info, sheets, zielbilder=only is None)

    lists = wb.create_sheet("Listen")
    enum_ranges: dict[tuple, str] = {}
    col_idx = 1
    for sheet in sheets:
        for col in sheet.cols:
            if col.kind == "enum":
                key = tuple(col.options)
                if key in enum_ranges:
                    continue
                letter = get_column_letter(col_idx)
                lists.cell(row=1, column=col_idx, value=col.header)
                for r, opt in enumerate(col.options, start=2):
                    lists.cell(row=r, column=col_idx, value=opt)
                enum_ranges[key] = f"{quote_sheetname('Listen')}!${letter}$2:${letter}${len(col.options) + 1}"
                col_idx += 1
    lists.sheet_state = "hidden"

    for sheet in sheets:
        ws = wb.create_sheet(sheet.title)
        headers = (["ID"] if sheet.has_id else []) + [c.header for c in sheet.cols]
        ws.append(headers)
        _style_header(ws, len(headers))
        offset = 2 if sheet.has_id else 1
        for col_no, col in enumerate(sheet.cols, start=offset):
            if col.kind == "enum":
                dv = DataValidation(type="list", formula1=enum_ranges[tuple(col.options)], allow_blank=True)
                dv.error = "Bitte einen Wert aus der Liste wählen."
                letter = get_column_letter(col_no)
                dv.add(f"{letter}2:{letter}{MAX_ROWS}")
                ws.add_data_validation(dv)
        items = data.get(sheet.collection, [])
        depth = {}
        if sheet.collection == "processes":
            items = _tree_order(items)
            depth = _depths(items)
        for item in items:
            row = [item.get("id", "")] if sheet.has_id else []
            for col in sheet.cols:
                value = _get(item, col.key)
                if col.kind == "level":
                    value = depth.get(item.get("id"), "")
                elif col.kind == "ref" or (sheet.collection == "riskFindings" and col.key == "targetId"):
                    target = col.target
                    if col.key == "targetId":
                        target = "components" if item.get("targetType") == "component" else "applications"
                    value = _names(data, target).get(value, "") if value else ""
                elif col.kind == "refs":
                    names = _names(data, col.target)
                    value = "; ".join(names[i] for i in (value or []) if i in names)
                elif col.kind == "list":
                    value = "; ".join(str(v) for v in (value or []))
                elif col.kind == "date" and value:
                    value = _to_date(value) or value
                row.append(value if value is not None else "")
            ws.append(row)
            for c in range(1, len(row) + 1):
                cell = ws.cell(row=ws.max_row, column=c)
                if isinstance(cell.value, dt.date):
                    cell.number_format = "DD.MM.YYYY"
                _as_text(cell)
        if sheet.has_id:
            ws.column_dimensions["A"].hidden = False
            ws.column_dimensions["A"].width = 12

    if only is not None:
        buf = io.BytesIO()
        wb.save(buf)
        return buf.getvalue()

    ws = wb.create_sheet(ZIELBILD_SHEET)
    ws.append(ZIELBILD_COLS)
    _style_header(ws, len(ZIELBILD_COLS))
    caps = _names(data, "capabilities")
    apps = _names(data, "applications")
    for z in data.get("zielbilder", []):
        target = _to_date(z.get("targetDate", "")) or z.get("targetDate", "")
        entries = z.get("entries") or []
        desc = z.get("description", "")
        if not entries:
            ws.append([z.get("name", ""), target, desc, "", "", ""])
        for e in entries:
            ws.append([z.get("name", ""), target, desc, caps.get(e.get("capabilityId"), ""),
                       apps.get(e.get("applicationId"), ""), e.get("note", "")])
            for c in range(1, len(ZIELBILD_COLS) + 1):
                _as_text(ws.cell(row=ws.max_row, column=c))
        if not entries:
            _as_text(ws.cell(row=ws.max_row, column=1))
        for r in range(2, ws.max_row + 1):
            if isinstance(ws.cell(row=r, column=2).value, dt.date):
                ws.cell(row=r, column=2).number_format = "DD.MM.YYYY"

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _as_text(cell) -> None:
    """Text that starts with '=' would become an Excel formula (formula injection): always store it as text."""
    if cell.data_type == "f" and isinstance(cell.value, str):
        cell.data_type = "s"


def _sheets(only: list[str] | None) -> list[Sheet]:
    return SHEETS if only is None else [s for s in SHEETS if s.collection in only]


def _parents(items: list[dict]) -> dict:
    return {i["id"]: i.get("parentId") for i in items if isinstance(i, dict) and i.get("id")}


def _depths(items: list[dict]) -> dict[str, int]:
    """Ebene je Objekt (1 = oberste); bei Kreisen wird abgebrochen."""
    parents = _parents(items)
    out = {}
    for start in parents:
        depth, cur, seen = 1, parents.get(start), {start}
        while cur and cur in parents and cur not in seen:
            seen.add(cur)
            depth += 1
            cur = parents.get(cur)
        out[start] = depth
    return out


def _tree_order(items: list[dict]) -> list[dict]:
    """Eltern vor ihren Kindern, Geschwister in der bisherigen Reihenfolge."""
    ids = {i["id"] for i in items}
    children: dict = {}
    for i in items:
        parent = i.get("parentId") if i.get("parentId") in ids else None
        children.setdefault(parent, []).append(i)
    out, done = [], set()

    def walk(parent):
        for c in children.get(parent, []):
            if c["id"] not in done:
                done.add(c["id"])
                out.append(c)
                walk(c["id"])

    walk(None)
    out.extend(i for i in items if i["id"] not in done)  # Kreise: trotzdem ausgeben
    return out


def _write_instructions(ws, sheets: list[Sheet] | None = None, zielbilder: bool = True) -> None:
    sheets = SHEETS if sheets is None else sheets
    partial = not zielbilder
    lines = [
        ("MythenApp – Excel-Import" + (" (nur " + ", ".join(s.title for s in sheets) + ")" if partial else ""), True),
        ("", False),
        ("So geht's:", True),
        ("1. Jedes Blatt entspricht einem Bereich der App (Applikationen, Capabilities, Projekte, ...).", False),
        ("2. Erste Zeile = Spaltennamen, nicht ändern. Die Reihenfolge der Spalten ist egal.", False),
        ("3. Verweise (z. B. Capabilities einer Applikation) über den Namen; mehrere mit ';' trennen.", False),
        ("4. Namen müssen je Blatt eindeutig sein, damit Verweise klar sind.", False),
        ("5. Spalte ID: leer lassen für neue Einträge; bei exportierten Daten unverändert lassen.", False),
        ("6. Datum als Excel-Datum oder TT.MM.JJJJ.", False),
        ("7. Beim Hochladen prüft die App zuerst alles und zeigt Fehler mit Blatt und Zeile.", False),
    ]
    if partial:
        lines += [
            ("8. Übernehmen ersetzt NUR " + ", ".join(s.title for s in sheets) + "; alle anderen Daten bleiben.", False),
            ("   Verweise auf andere Bereiche (z. B. Capabilities) müssen dort schon existieren.", False),
            ("   Der vorherige Stand bleibt im Verlauf und kann von einem Admin wiederhergestellt werden.", False),
        ]
    else:
        lines += [
            ("8. Übernehmen ersetzt ALLE Daten der App. Der vorherige Stand bleibt im Verlauf und kann", False),
            ("   von einem Admin wiederhergestellt werden.", False),
        ]
    lines += [("", False), ("Blätter:", True)]
    for sheet in sheets:
        lines.append((f"• {sheet.title}: {sheet.hint}" if sheet.hint else f"• {sheet.title}", False))
    if zielbilder:
        lines.append((f"• {ZIELBILD_SHEET}: eine Zeile je Zuordnung Capability → Applikation.", False))
    for i, (text, bold) in enumerate(lines, start=1):
        cell = ws.cell(row=i, column=1, value=text)
        if bold:
            cell.font = Font(bold=True, size=13 if i == 1 else 11)
    ws.column_dimensions["A"].width = 110


# ---------------------------------------------------------------- import

@dataclass
class ImportResult:
    data: dict | None = None
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    counts: dict[str, int] = field(default_factory=dict)

    def error(self, msg: str) -> None:
        if len(self.errors) < MAX_ERRORS:
            self.errors.append(msg)


def _to_date(value) -> dt.date | None:
    if isinstance(value, dt.datetime):
        return value.date()
    if isinstance(value, dt.date):
        return value
    text = str(value).strip()
    for fmt in ("%Y-%m-%d", "%d.%m.%Y", "%d.%m.%y", "%Y-%m-%dT%H:%M:%S"):
        try:
            return dt.datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def _clean(value) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).strip()


def _read_rows(ws, result: ImportResult, title: str):
    rows = ws.iter_rows(values_only=True)
    try:
        header = next(rows)
    except StopIteration:
        return {}, []
    index = {}
    for i, h in enumerate(header):
        name = _clean(h).lower()
        if name and name not in index:
            index[name] = i
    out = []
    for n, row in enumerate(rows, start=2):
        if n > MAX_ROWS + 1:
            result.error(f"{title}: mehr als {MAX_ROWS} Zeilen.")
            break
        if row is None or all(_clean(v) == "" for v in row):
            continue
        out.append((n, row))
    return index, out


def parse_workbook(content: bytes, only: list[str] | None = None, base: dict | None = None) -> ImportResult:
    """Reads an Excel file. With only=[collection, ...] just those sheets are read and replace these areas in
    `base` (the current data); names in other areas are resolved against `base`, which otherwise stays as it is."""
    result = ImportResult()
    sheets = _sheets(only)
    partial = only is not None
    try:
        wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception:
        result.error("Die Datei ist keine gültige Excel-Datei (.xlsx).")
        return result

    data = {"version": model.DATA_VERSION}
    pending = []  # (sheet, item, row_no, raw refs)
    name_maps: dict[str, dict[str, str]] = {}
    seen_ids: set[str] = set()
    if partial:
        base = model.normalize(copy.deepcopy(base or model.empty_dataset()))
        for s in SHEETS:
            if s.collection not in only:
                name_maps[s.collection] = {str(i.get(s.name_key, "")).strip().lower(): i["id"]
                                           for i in base.get(s.collection, []) if isinstance(i, dict) and i.get("id")}

    for sheet in sheets:
        data[sheet.collection] = []
        if sheet.title not in wb.sheetnames:
            result.warnings.append(f"Blatt '{sheet.title}' fehlt – {sheet.title} werden geleert.")
            continue
        index, rows = _read_rows(wb[sheet.title], result, sheet.title)
        missing = [c.header for c in sheet.cols if c.required and c.header.lower() not in index]
        if missing:
            result.error(f"{sheet.title}: Spalte(n) fehlen: {', '.join(missing)}.")
            continue
        unknown_cols = [c.header for c in sheet.cols if c.header.lower() not in index and c.kind != "level"]
        if unknown_cols:
            result.warnings.append(f"{sheet.title}: Spalten nicht vorhanden, Standardwerte: {', '.join(unknown_cols)}.")
        names: dict[str, str] = {}
        for row_no, row in rows:
            where = f"{sheet.title}, Zeile {row_no}"

            def cell(header: str):
                i = index.get(header.lower())
                return row[i] if i is not None and i < len(row) else None

            item_id = _clean(cell("ID")) if sheet.has_id else ""
            if item_id and item_id in seen_ids:
                result.error(f"{where}: ID {item_id} kommt doppelt vor.")
                item_id = ""
            item = {"id": item_id or model.uid()}
            seen_ids.add(item["id"])
            refs = {}
            for col in sheet.cols:
                raw = cell(col.header)
                text = _clean(raw)
                value = col.default if not isinstance(col.default, list) else []
                if col.required and not text:
                    result.error(f"{where}: '{col.header}' ist leer.")
                if col.kind == "text":
                    value = text if text else (col.default if col.default is not None else "")
                elif col.kind == "date":
                    if text:
                        d = _to_date(raw)
                        if d is None:
                            result.error(f"{where}: '{col.header}' ist kein Datum ({text}).")
                            value = ""
                        else:
                            value = d.isoformat()
                    else:
                        value = ""
                elif col.kind in ("number", "int"):
                    if text:
                        try:
                            num = float(text.replace("'", "").replace(",", "."))
                            if col.kind == "int":
                                if not num.is_integer():
                                    raise ValueError
                                num = int(num)
                            elif num.is_integer():
                                num = int(num)
                            if (col.min is not None and num < col.min) or (col.max is not None and num > col.max):
                                result.error(f"{where}: '{col.header}' muss zwischen {col.min:g} und {col.max:g} liegen."
                                             if col.max is not None else f"{where}: '{col.header}' darf nicht negativ sein.")
                            value = num
                        except ValueError:
                            result.error(f"{where}: '{col.header}' ist keine {'ganze ' if col.kind == 'int' else ''}Zahl ({text}).")
                    else:
                        value = col.default
                elif col.kind == "enum":
                    if text:
                        match = next((o for o in col.options if o.lower() == text.lower()), None)
                        if match is None:
                            result.error(f"{where}: '{col.header}' = '{text}' ist ungültig. Erlaubt: {', '.join(col.options)}.")
                        value = match or col.default
                    else:
                        value = col.default
                elif col.kind == "level":
                    continue  # wird aus 'Übergeordnet' berechnet
                elif col.kind == "list":
                    value = []
                    for part in REF_SEP.split(text):
                        if part.strip() and part.strip() not in value:
                            value.append(part.strip())
                elif col.kind in ("ref", "refs"):
                    refs[col.key] = text
                    value = None if col.kind == "ref" else []
                if "." in col.key:
                    outer, inner = col.key.split(".", 1)
                    item.setdefault(outer, {})[inner] = value
                else:
                    item[col.key] = value
            if sheet.collection == "riskFindings":
                refs["targetId"] = item.pop("targetId", "")
            name = _clean(item.get(sheet.name_key, ""))
            if name and sheet.collection != "riskFindings":
                key = name.lower()
                if key in names:
                    result.error(f"{where}: Name '{name}' kommt in {sheet.title} mehrfach vor.")
                names[key] = item["id"]
            data[sheet.collection].append(item)
            pending.append((sheet, item, where, refs))
        name_maps[sheet.collection] = names

    def resolve(target: str, name: str, where: str, header: str):
        found = name_maps.get(target, {}).get(name.strip().lower())
        if found is None:
            result.error(f"{where}: {header} '{name.strip()}' nicht gefunden.")
        return found

    for sheet, item, where, refs in pending:
        cols = {c.key: c for c in sheet.cols}
        for key, text in refs.items():
            if sheet.collection == "riskFindings" and key == "targetId":
                target = "components" if item.get("targetType") == "component" else "applications"
                item["targetId"] = (resolve(target, text, where, "Betrifft") or "") if text else ""
                if not text:
                    result.error(f"{where}: 'Betrifft' ist leer.")
                continue
            col = cols[key]
            if col.kind == "ref":
                item[key] = resolve(col.target, text, where, col.header) if text else None
            else:
                ids = []
                for part in REF_SEP.split(text):
                    if part.strip():
                        found = resolve(col.target, part, where, col.header)
                        if found and found not in ids:
                            ids.append(found)
                item[key] = ids

    for coll, title in (("capabilities", "Capabilities"), ("processes", "Prozesse"),
                        ("organizations", "Organisationen"), ("dataObjects", "Datenobjekte"),
                        ("techCategories", "Technologie-Kategorien")):
        _check_cycles(data, coll, title, result)
    for app in data.get("applications", []):
        if app.get("successorApplicationId") == app["id"]:
            result.error(f"Applikationen: '{app['name']}' kann nicht ihr eigener Nachfolger sein.")
    for proj in data.get("projects", []):
        ph = proj.get("phaseDates") or {}
        for key, label in model.PROJECT_PHASES:
            start, end = ph.get(f"{key}From") or "", ph.get(f"{key}To") or ""
            if start and end and end < start:
                result.error(f"Projekte: '{proj.get('name', '')}' – {label} endet vor ihrem Beginn.")
    for iface in data.get("interfaces", []):
        if iface.get("providerApplicationId") and iface.get("providerApplicationId") == iface.get("consumerApplicationId"):
            result.error(f"Schnittstellen: '{iface['name']}' verbindet eine Applikation mit sich selbst.")

    _check_levels(data, result)
    _number_decisions(data)

    if partial:
        merged = base
        for key in only:
            merged[key] = data[key]
        _drop_dangling(merged, only)
        merged["version"] = model.DATA_VERSION
        for key in only:
            result.counts[key] = len(merged[key])
        if not result.errors:
            result.data = merged
        return result

    data["zielbilder"] = _parse_zielbilder(wb, name_maps, result)

    for key in model.COLLECTIONS:
        result.counts[key] = len(data.get(key, []))
    if not data["segments"]:
        result.warnings.append("Keine Segmente – die Standard-Segmente werden angelegt.")
        domains, segments = model.default_domains_and_segments()
        if not data["domains"]:
            data["domains"] = domains
            result.counts["domains"] = len(domains)
        else:
            for s in segments:
                s["domainId"] = None
        data["segments"] = segments
        result.counts["segments"] = len(data["segments"])
    if not result.errors:
        result.data = data
    return result


def _check_levels(data: dict, result: ImportResult) -> None:
    """Geschäftsprozesse haben höchstens MAX_PROCESS_LEVELS Ebenen."""
    procs = data.get("processes", [])
    names = {p["id"]: p.get("name", "") for p in procs}
    for pid, depth in _depths(procs).items():
        if depth > model.MAX_PROCESS_LEVELS:
            result.error(f"Prozesse: '{names.get(pid)}' liegt auf Ebene {depth}; erlaubt sind höchstens "
                         f"{model.MAX_PROCESS_LEVELS} Ebenen.")


def _drop_dangling(data: dict, replaced: list[str]) -> None:
    """Nach einem Teil-Import: Verweise aus anderen Bereichen auf nicht mehr vorhandene Objekte entfernen."""
    for coll in replaced:
        ids = {i["id"] for i in data.get(coll, [])}
        for sheet in SHEETS:
            for col in sheet.cols:
                if col.target != coll or sheet.collection in replaced:
                    continue
                for item in data.get(sheet.collection, []):
                    value = item.get(col.key)
                    if col.kind == "refs" and isinstance(value, list):
                        item[col.key] = [v for v in value if v in ids]
                    elif col.kind == "ref" and value and value not in ids:
                        item[col.key] = None
    if "capabilities" in replaced or "applications" in replaced:
        caps = {c["id"] for c in data.get("capabilities", [])}
        apps = {a["id"] for a in data.get("applications", [])}
        for z in data.get("zielbilder", []):
            z["entries"] = [e for e in z.get("entries", []) if e.get("capabilityId") in caps
                            and (not e.get("applicationId") or e.get("applicationId") in apps)]


def _number_decisions(data: dict) -> None:
    """Architekturentscheide ohne Nummer bekommen die nächste freie ADR-Nummer."""
    decisions = data.get("decisions")
    if not decisions:
        return
    used = [int(m.group(1)) for d in decisions if (m := re.fullmatch(r"ADR-(\d+)", str(d.get("code") or "")))]
    nxt = max(used, default=0) + 1
    for d in decisions:
        if not d.get("code"):
            d["code"] = f"ADR-{nxt}"
            nxt += 1


def keep_comments(old: dict, new: dict) -> None:
    """Comments and tenant settings are not part of the Excel file: keep them (comments for objects whose ID is
    still there)."""
    if isinstance(old.get("settings"), dict) and "settings" not in new:
        new["settings"] = old["settings"]
    for key in model.COLLECTIONS:
        old_comments = {i.get("id"): i.get("comments") for i in old.get(key, []) or []
                        if isinstance(i, dict) and i.get("comments")}
        for item in new.get(key, []) or []:
            if item.get("id") in old_comments and not item.get("comments"):
                item["comments"] = old_comments[item["id"]]


def _check_cycles(data: dict, collection: str, title: str, result: ImportResult) -> None:
    parents = {c["id"]: c.get("parentId") for c in data.get(collection, [])}
    names = {c["id"]: c.get("name", "") for c in data.get(collection, [])}
    for start in parents:
        seen = set()
        cur = start
        while cur:
            if cur in seen:
                result.error(f"{title}: Kreis in der Hierarchie bei '{names.get(start)}'.")
                return
            seen.add(cur)
            cur = parents.get(cur)


def _parse_zielbilder(wb, name_maps, result: ImportResult) -> list[dict]:
    if ZIELBILD_SHEET not in wb.sheetnames:
        result.warnings.append(f"Blatt '{ZIELBILD_SHEET}' fehlt – Zielbilder werden geleert.")
        return []
    index, rows = _read_rows(wb[ZIELBILD_SHEET], result, ZIELBILD_SHEET)
    if "zielbild" not in index:
        result.error(f"{ZIELBILD_SHEET}: Spalte 'Zielbild' fehlt.")
        return []
    out: dict[str, dict] = {}
    for row_no, row in rows:
        where = f"{ZIELBILD_SHEET}, Zeile {row_no}"

        def cell(h):
            i = index.get(h.lower())
            return row[i] if i is not None and i < len(row) else None

        name = _clean(cell("Zielbild"))
        if not name:
            result.error(f"{where}: 'Zielbild' ist leer.")
            continue
        z = out.get(name.lower())
        if z is None:
            z = {"id": model.uid(), "name": name, "targetDate": "", "description": "", "entries": []}
            out[name.lower()] = z
        if _clean(cell("Beschreibung")) and not z["description"]:
            z["description"] = _clean(cell("Beschreibung"))
        raw_date = cell("Zieldatum")
        if _clean(raw_date):
            d = _to_date(raw_date)
            if d is None:
                result.error(f"{where}: 'Zieldatum' ist kein Datum.")
            else:
                z["targetDate"] = d.isoformat()
        cap = _clean(cell("Capability"))
        app = _clean(cell("Applikation"))
        if not cap and not app:
            continue
        cap_id = name_maps.get("capabilities", {}).get(cap.lower()) if cap else None
        app_id = name_maps.get("applications", {}).get(app.lower()) if app else None
        if not cap:
            result.error(f"{where}: 'Capability' ist leer.")
        elif cap_id is None:
            result.error(f"{where}: Capability '{cap}' nicht gefunden.")
        if app and app_id is None:
            result.error(f"{where}: Applikation '{app}' nicht gefunden.")
        z["entries"].append({"id": model.uid(), "capabilityId": cap_id or "", "applicationId": app_id or "",
                             "note": _clean(cell("Notiz"))})
    return list(out.values())
