"""Sample data for the tenant "Muster AG": a fictitious Swiss energy utility.

Every collection is filled and every attribute and every list value (lifecycle status, criticality, category,
severity, ...) occurs at least once, so the sample shows all views of the app with content.
"""
from __future__ import annotations

from . import model


def sample_dataset() -> dict:
    uid = model.uid
    data: dict = {"version": model.DATA_VERSION}

    # ---- Domains (oberste Ebene) und Segmente
    dom = {n: {"id": uid(), "name": n, "description": d} for n, d in model.DEFAULT_DOMAINS}
    data["domains"] = list(dom.values())
    seg = {n: {"id": uid(), "name": n, "domainId": dom[model.SEGMENT_DOMAIN[n]]["id"]} for n in [
        "System Operations", "Operational Planning & Optimization", "Market Operations", "Data & Development",
        "Corporate Services",
    ]}
    data["segments"] = list(seg.values())

    # ---- Business Capabilities (3 Ebenen)
    caps: dict[str, dict] = {}

    def cap(name, parent=None, desc=""):
        caps[name] = {"id": uid(), "name": name, "parentId": caps[parent]["id"] if parent else None,
                      "description": desc}

    cap("Netzbetrieb", None, "Sicherer Betrieb des Übertragungsnetzes.")
    cap("Netzführung", "Netzbetrieb", "Echtzeit-Überwachung und Steuerung des Netzes.")
    cap("Störungsmanagement", "Netzführung", "Erkennen, Melden und Beheben von Störungen.")
    cap("Schaltauftragsmanagement", "Netzführung", "Planung und Freigabe von Schalthandlungen.")
    cap("Instandhaltung", "Netzbetrieb", "Wartung und Inspektion der Anlagen.")
    cap("Betriebsplanung", None, "Planung des Netzbetriebs von Jahr bis Tag.")
    cap("Kurzfristprognose", "Betriebsplanung", "Last- und Einspeiseprognosen für die nächsten Tage.")
    cap("Ausschaltplanung", "Betriebsplanung", "Koordination geplanter Ausschaltungen.")
    cap("Energiemarkt", None, "Teilnahme am Strommarkt.")
    cap("Bilanzgruppenmanagement", "Energiemarkt", "Abrechnung und Ausgleich der Bilanzgruppen.")
    cap("Regelenergie", "Energiemarkt", "Beschaffung und Abruf von Regelleistung.")
    cap("Finanzen", None, "Finanzielle Führung des Unternehmens.")
    cap("Fakturierung", "Finanzen", "Rechnungsstellung an Kunden und Partner.")
    cap("Controlling", "Finanzen", "Budget, Forecast und Kostenrechnung.")
    cap("Daten & Analytik", None, "Bereitstellung und Auswertung von Daten.")
    cap("Datenplattform", "Daten & Analytik", "Zentrale Ablage und Verteilung von Daten.")
    cap("Personal", None, "Personaladministration und -entwicklung.")
    data["capabilities"] = list(caps.values())

    # ---- Komponenten (alle Kategorien)
    comps: dict[str, dict] = {}

    def comp(name, category, eol, eos, notes):
        comps[name] = {"id": uid(), "name": name, "category": category, "eolDate": eol, "eosDate": eos,
                       "riskNotes": notes}

    comp("Oracle Database 12c", "Database", "2022-03-31", "2025-07-31", "Kein Hersteller-Support mehr, Migration nötig.")
    comp("PostgreSQL 16", "Database", "2028-11-09", "", "")
    comp(".NET Framework 4.8", "Framework", "2029-01-09", "", "Nur noch Sicherheitsupdates.")
    comp("Spring Boot 3.3", "Framework", "2026-06-30", "2027-12-31", "Update auf 3.5 planen.")
    comp("Windows Server 2016", "OS", "2027-01-12", "2027-01-12", "Ablösung durch Server 2022 bis Ende 2026.")
    comp("Red Hat Enterprise Linux 9", "OS", "2032-05-31", "", "")
    comp("IBM MQ 9.1", "Middleware", "2023-09-30", "2025-09-30", "Veraltet, Ersatz durch Kafka geplant.")
    comp("Apache Kafka 3.8", "Middleware", "2027-06-30", "", "")
    comp("Java 8", "Language", "2026-11-30", "2030-12-31", "Nur mit erweitertem Support.")
    comp("Python 3.13", "Language", "2029-10-31", "", "")
    comp("VMware vSphere 7", "Infrastructure", "2025-10-02", "2027-04-02", "Lizenzkosten stark gestiegen.")
    comp("Kubernetes 1.31", "Infrastructure", "2025-10-28", "", "Cluster-Update überfällig.")
    data["components"] = list(comps.values())

    # ---- Vendoren (alle Kritikalitäten)
    vend: dict[str, dict] = {}

    def vendor(name, crit, quality, contract_end, cost):
        vend[name] = {"id": uid(), "name": name, "criticality": crit, "qualityRating": quality,
                      "contractEnd": contract_end, "annualCost": cost}

    vendor("Helvetia Grid Software AG", "Critical", 4, "2029-12-31", 850000)
    vendor("Alpen Analytics GmbH", "High", 5, "2027-06-30", 240000)
    vendor("Rheintal IT Services", "Medium", 3, "2026-12-31", 120000)
    vendor("Cloudberg Solutions", "Medium", 4, "2028-03-31", 95000)
    vendor("Office Partner AG", "Low", 2, "2026-09-30", 30000)
    data["vendors"] = list(vend.values())

    # ---- Applikationen (alle Lifecycle-Status, alle Kritikalitäten, alle TIME-Quadranten)
    apps: dict[str, dict] = {}

    def app(name, desc, owner, status, dates, cap_names, crit, tfit, bfit, cost, vendors, components, segment):
        apps[name] = {
            "id": uid(), "name": name, "description": desc, "owner": owner, "lifecycleStatus": status,
            "lifecycleDates": dict(zip(["planned", "activeFrom", "phaseOutFrom", "retiredFrom"], dates)),
            "capabilityIds": [caps[c]["id"] for c in cap_names], "businessCriticality": crit,
            "technicalFit": tfit, "businessFit": bfit, "annualCost": cost, "successorApplicationId": None,
            "vendorIds": [vend[v]["id"] for v in vendors], "componentIds": [comps[c]["id"] for c in components],
            "segmentId": seg[segment]["id"],
        }

    app("GridControl SCADA", "Leitsystem für die Echtzeit-Netzführung.", "Netzführung IT", "Active",
        ["2015-01-01", "2016-04-01", "2027-07-01", "2028-06-30"], ["Netzführung", "Störungsmanagement"], "Critical", 3, 5, 1200000,
        ["Helvetia Grid Software AG"], ["Oracle Database 12c", "Windows Server 2016", "IBM MQ 9.1"], "System Operations")
    app("GridControl NextGen", "Nachfolger des Leitsystems auf moderner Plattform.", "Netzführung IT", "Plan",
        ["2026-01-01", "2027-07-01", "", ""], ["Netzführung", "Störungsmanagement", "Schaltauftragsmanagement"],
        "Critical", 5, 5, 900000, ["Helvetia Grid Software AG"],
        ["PostgreSQL 16", "Red Hat Enterprise Linux 9", "Apache Kafka 3.8", "Kubernetes 1.31"], "System Operations")
    app("SwitchOrder", "Erfassung und Freigabe von Schaltaufträgen.", "Netzführung IT", "PhaseOut",
        ["2012-01-01", "2012-09-01", "2026-01-01", "2027-12-31"], ["Schaltauftragsmanagement"], "High", 2, 3, 150000,
        ["Rheintal IT Services"], [".NET Framework 4.8", "Windows Server 2016"], "System Operations")
    app("MaintainIt", "Instandhaltungsplanung und Arbeitsaufträge.", "Asset Management", "Active",
        ["2018-01-01", "2018-10-01", "2031-01-01", ""], ["Instandhaltung"], "Medium", 4, 4, 210000,
        ["Cloudberg Solutions"], ["PostgreSQL 16", "Java 8"], "System Operations")
    app("ForecastPro", "Prognose von Last und Einspeisung.", "Betriebsplanung", "Active",
        ["2020-01-01", "2020-06-01", "2030-01-01", ""], ["Kurzfristprognose"], "High", 5, 4, 180000,
        ["Alpen Analytics GmbH"], ["Python 3.13", "Kubernetes 1.31"], "Operational Planning & Optimization")
    app("OutagePlanner", "Planung und Abstimmung von Ausschaltungen.", "Betriebsplanung", "Active",
        ["2017-01-01", "2017-05-01", "2029-12-31", ""], ["Ausschaltplanung"], "Medium", 2, 4, 90000,
        ["Rheintal IT Services"], ["Spring Boot 3.3", "Oracle Database 12c"], "Operational Planning & Optimization")
    app("BalanceHub", "Bilanzgruppenabrechnung.", "Market IT", "Active",
        ["2019-01-01", "2019-07-01", "2029-06-30", ""], ["Bilanzgruppenmanagement"], "High", 4, 2, 140000,
        ["Alpen Analytics GmbH"], ["PostgreSQL 16", "Spring Boot 3.3"], "Market Operations")
    app("Reserve Market Gateway", "Anbindung an die Regelenergie-Plattformen.", "Market IT", "Active",
        ["2021-01-01", "2021-03-01", "2029-12-31", ""], ["Regelenergie"], "Critical", 3, 2, 110000,
        ["Helvetia Grid Software AG"], ["IBM MQ 9.1", "Java 8"], "Market Operations")
    app("Legacy Billing", "Altes Fakturierungssystem.", "Finance IT", "Retired",
        ["2005-01-01", "2005-06-01", "2022-01-01", "2024-06-30"], ["Fakturierung"], "Low", 1, 1, 0,
        [], ["Oracle Database 12c"], "Corporate Services")
    app("Billing Engine", "Fakturierung für Netznutzung und Systemdienstleistungen.", "Finance IT", "Active",
        ["2022-01-01", "2024-07-01", "2032-12-31", ""], ["Fakturierung"], "High", 4, 5, 260000,
        ["Cloudberg Solutions"], ["PostgreSQL 16", "Red Hat Enterprise Linux 9"], "Corporate Services")
    app("FinanceSuite", "Finanzbuchhaltung und Controlling.", "Finance IT", "Active",
        ["2016-01-01", "2016-09-01", "2028-12-31", ""], ["Controlling", "Fakturierung"], "Medium", 3, 4, 320000,
        ["Rheintal IT Services"], ["VMware vSphere 7", "Windows Server 2016"], "Corporate Services")
    app("DataLake", "Zentrale Datenplattform für Auswertungen.", "Data Office", "Active",
        ["2022-01-01", "2023-01-01", "2033-12-31", ""], ["Datenplattform", "Kurzfristprognose"], "Medium", 5, 3, 200000,
        ["Cloudberg Solutions"], ["Apache Kafka 3.8", "Kubernetes 1.31", "Python 3.13"], "Data & Development")
    app("HR Portal", "Personaladministration und Self-Service.", "HR", "PhaseOut",
        ["2014-01-01", "2014-04-01", "2026-06-01", "2027-06-30"], ["Personal"], "Low", 2, 2, 60000,
        ["Office Partner AG"], [".NET Framework 4.8", "VMware vSphere 7"], "Corporate Services")
    app("Workforce Cloud", "Neue HR-Lösung als Software-as-a-Service.", "HR", "Plan",
        ["2026-03-01", "2026-11-01", "", ""], ["Personal"], "Low", 5, 4, 75000,
        ["Cloudberg Solutions"], [], "Corporate Services")
    apps["GridControl SCADA"]["successorApplicationId"] = apps["GridControl NextGen"]["id"]
    apps["SwitchOrder"]["successorApplicationId"] = apps["GridControl NextGen"]["id"]
    apps["Legacy Billing"]["successorApplicationId"] = apps["Billing Engine"]["id"]
    apps["HR Portal"]["successorApplicationId"] = apps["Workforce Cloud"]["id"]
    data["applications"] = list(apps.values())

    # ---- Projekte (alle Status, alle Werte)
    projs: dict[str, dict] = {}

    def project(name, desc, status, start, end, cap_names, app_names, value, risk):
        projs[name] = {"id": uid(), "name": name, "description": desc, "status": status, "startDate": start,
                       "endDate": end, "capabilityIds": [caps[c]["id"] for c in cap_names],
                       "applicationIds": [apps[a]["id"] for a in app_names], "strategicValue": value,
                       "riskLevel": risk}

    project("Leitsystem-Erneuerung", "Ablösung des SCADA durch GridControl NextGen.", "Active", "2025-09-01",
            "2028-06-30", ["Netzführung", "Störungsmanagement", "Schaltauftragsmanagement"],
            ["GridControl SCADA", "GridControl NextGen", "SwitchOrder"], "High", "High")
    project("Datenbank-Migration Oracle", "Migration aller Oracle-12c-Datenbanken auf PostgreSQL.", "Active",
            "2026-01-01", "2027-03-31", ["Ausschaltplanung", "Netzführung"], ["OutagePlanner", "GridControl SCADA"],
            "Medium", "Medium")
    project("HR in die Cloud", "Einführung von Workforce Cloud.", "Planned", "2026-03-01", "2027-06-30",
            ["Personal"], ["HR Portal", "Workforce Cloud"], "Low", "Low")
    project("Billing-Ablösung", "Einführung der Billing Engine.", "Done", "2022-01-01", "2024-06-30",
            ["Fakturierung"], ["Legacy Billing", "Billing Engine"], "High", "Medium")
    project("Prognose 2.0", "Prognosen mit Wetterdaten und maschinellem Lernen.", "Planned", "2026-09-01",
            "2027-12-31", ["Kurzfristprognose", "Datenplattform"], ["ForecastPro", "DataLake"], "High", "Low")
    data["projects"] = list(projs.values())

    # ---- Epics
    data["epics"] = [
        {"id": uid(), "name": "Netzführung 2030", "description": "Modernisierung der gesamten Netzführung.",
         "startDate": "2025-09-01", "endDate": "2030-12-31",
         "capabilityIds": [caps[c]["id"] for c in ["Netzführung", "Störungsmanagement", "Schaltauftragsmanagement"]],
         "applicationIds": [apps[a]["id"] for a in ["GridControl NextGen", "SwitchOrder"]],
         "projectIds": [projs["Leitsystem-Erneuerung"]["id"], projs["Datenbank-Migration Oracle"]["id"]]},
        {"id": uid(), "name": "Datengetriebene Planung", "description": "Bessere Entscheide dank gemeinsamer Daten.",
         "startDate": "2026-01-01", "endDate": "2028-12-31",
         "capabilityIds": [caps[c]["id"] for c in ["Kurzfristprognose", "Datenplattform"]],
         "applicationIds": [apps[a]["id"] for a in ["ForecastPro", "DataLake"]],
         "projectIds": [projs["Prognose 2.0"]["id"]]},
        {"id": uid(), "name": "Corporate Cloud", "description": "Unterstützende Systeme in die Cloud verlagern.",
         "startDate": "2026-03-01", "endDate": "2027-12-31",
         "capabilityIds": [caps["Personal"]["id"], caps["Fakturierung"]["id"]],
         "applicationIds": [apps["Workforce Cloud"]["id"], apps["Billing Engine"]["id"]],
         "projectIds": [projs["HR in die Cloud"]["id"], projs["Billing-Ablösung"]["id"]]},
    ]

    # ---- Risiken (alle Schweregrade, Status und Zieltypen)
    def risk(title, severity, status, desc, target_type, target):
        coll = comps if target_type == "component" else apps
        return {"id": uid(), "title": title, "severity": severity, "description": desc, "targetType": target_type,
                "targetId": coll[target]["id"], "status": status}

    data["riskFindings"] = [
        risk("Oracle 12c ohne Support", "Critical", "Open", "Keine Sicherheitspatches seit Juli 2025.",
             "component", "Oracle Database 12c"),
        risk("IBM MQ veraltet", "High", "Open", "Version 9.1 nicht mehr unterstützt.", "component", "IBM MQ 9.1"),
        risk("Windows Server 2016 Ende 2027", "Medium", "Mitigated", "Migrationsplan liegt vor.",
             "component", "Windows Server 2016"),
        risk("Java 8 im Einsatz", "Low", "Accepted", "Erweiterter Support bis 2030 bezahlt.", "component", "Java 8"),
        risk("Einzelanbieter Leitsystem", "High", "Accepted", "Abhängigkeit von einem Hersteller.",
             "application", "GridControl SCADA"),
        risk("Schwache Zugriffskontrolle", "Medium", "Open", "Gemeinsame Konten im Betrieb.",
             "application", "SwitchOrder"),
        risk("Schnittstelle unverschlüsselt", "Critical", "Mitigated", "TLS seit 2026 aktiv.",
             "application", "Reserve Market Gateway"),
    ]

    # ---- Zielbilder
    def entry(cap_name, app_name, note=""):
        return {"id": uid(), "capabilityId": caps[cap_name]["id"], "applicationId": apps[app_name]["id"], "note": note}

    data["zielbilder"] = [
        {"id": uid(), "name": "Zielbild 2028", "targetDate": "2028-12-31", "entries": [
            entry("Netzführung", "GridControl NextGen", "Leitsystem erneuert"),
            entry("Störungsmanagement", "GridControl NextGen"),
            entry("Schaltauftragsmanagement", "GridControl NextGen", "SwitchOrder abgelöst"),
            entry("Instandhaltung", "MaintainIt", "Bleibt"),
            entry("Kurzfristprognose", "ForecastPro"),
            entry("Fakturierung", "Billing Engine"),
            entry("Personal", "Workforce Cloud"),
            entry("Regelenergie", "Reserve Market Gateway", "Bleibt bis 2029, danach neu ausschreiben"),
        ]},
        {"id": uid(), "name": "Zielbild 2030", "targetDate": "2030-12-31", "entries": [
            entry("Datenplattform", "DataLake", "Zentrale Datenquelle für alle Bereiche"),
            entry("Controlling", "FinanceSuite"),
            entry("Bilanzgruppenmanagement", "BalanceHub"),
        ]},
    ]

    _add_leanix_extensions(data, caps, apps, comps, vend, projs)
    _add_market_analysis(data, caps, apps, vend, projs)
    _add_phases_and_procurement(apps, projs)
    _add_more_attributes(data, caps, apps, comps, vend, projs)
    return data


def _add_leanix_extensions(data, caps, apps, comps, vend, projs) -> None:
    """Datenversion 2: Ziele, Prozesse, Organisationen, Plattformen, Schnittstellen, Datenobjekte,
    Technologie-Kategorien sowie Zusatzfelder, Verantwortliche, Tags und Kommentare."""
    uid = model.uid

    # ---- Organisationen (alle Arten, Hierarchie)
    orgs: dict[str, dict] = {}

    def org(name, typ, parent, desc, headcount):
        orgs[name] = {"id": uid(), "name": name, "type": typ, "parentId": orgs[parent]["id"] if parent else None,
                      "description": desc, "headcount": headcount}

    org("Muster AG", "Gesellschaft", None, "Fiktive Netzbetreiberin.", 820)
    org("Netze", "Geschäftsbereich", "Muster AG", "Betrieb und Planung des Netzes.", 430)
    org("Netzführung", "Abteilung", "Netze", "Leitstelle im 24/7-Betrieb.", 120)
    org("Leitstelle Ost", "Team", "Netzführung", "Schichtteam der Leitstelle.", 35)
    org("Markt & Handel", "Geschäftsbereich", "Muster AG", "Energiemarkt und Abrechnung.", 90)
    org("Finanzen & HR", "Abteilung", "Muster AG", "Unterstützende Funktionen.", 110)
    org("Region Süd", "Region", "Netze", "Instandhaltung im Süden.", 80)
    org("Externe Dienstleister", "Extern", None, "Partnerfirmen mit Zugriff auf Systeme.", 60)
    data["organizations"] = list(orgs.values())

    # ---- Prozesse / Wertströme / Customer Journeys
    procs: dict[str, dict] = {}

    def proc(name, typ, parent, desc, cap_names):
        procs[name] = {"id": uid(), "name": name, "type": typ, "parentId": procs[parent]["id"] if parent else None,
                       "description": desc, "capabilityIds": [caps[c]["id"] for c in cap_names]}

    proc("Netz sicher betreiben", "Wertstrom", None, "Vom Messwert bis zur Schalthandlung.", ["Netzbetrieb"])
    proc("Störung beheben", "Prozess", "Netz sicher betreiben", "Störung erkennen, eingrenzen, beheben.",
         ["Störungsmanagement", "Netzführung"])
    proc("Schaltung durchführen", "Prozess", "Netz sicher betreiben", "Schaltauftrag planen, freigeben, ausführen.",
         ["Schaltauftragsmanagement", "Ausschaltplanung"])
    # Ebene 3 (Prozessschritte); Capabilities kommen bewusst in mehreren Prozessen vor
    proc("Störung erkennen", "Prozess", "Störung beheben", "Alarm im Leitsystem bewerten.",
         ["Störungsmanagement", "Netzführung"])
    proc("Störung eingrenzen", "Prozess", "Störung beheben", "Fehlerort bestimmen.", ["Störungsmanagement"])
    proc("Versorgung wiederherstellen", "Prozess", "Störung beheben", "Umschalten und Wiederzuschalten.",
         ["Netzführung", "Schaltauftragsmanagement"])
    proc("Schaltauftrag planen", "Prozess", "Schaltung durchführen", "Schaltprogramm erstellen.",
         ["Schaltauftragsmanagement", "Ausschaltplanung"])
    proc("Schaltung freigeben", "Prozess", "Schaltung durchführen", "Vier-Augen-Freigabe.", ["Schaltauftragsmanagement"])
    proc("Anlagen bewirtschaften", "Wertstrom", None, "Anlagen über den ganzen Lebenszyklus betreuen.",
         ["Instandhaltung", "Controlling"])
    proc("Anlage warten", "Prozess", "Anlagen bewirtschaften", "Inspektion und Wartung der Anlagen.", ["Instandhaltung"])
    proc("Inspektion planen", "Prozess", "Anlage warten", "Inspektionen terminieren.", ["Instandhaltung", "Ausschaltplanung"])
    proc("Wartung ausführen", "Prozess", "Anlage warten", "Arbeiten vor Ort durchführen.", ["Instandhaltung"])
    proc("Abrechnen", "Wertstrom", None, "Von Messdaten bis zum Zahlungseingang.", ["Finanzen", "Energiemarkt"])
    proc("Rechnung stellen", "Prozess", "Abrechnen", "Netznutzung abrechnen.", ["Fakturierung", "Bilanzgruppenmanagement"])
    proc("Messdaten übernehmen", "Prozess", "Rechnung stellen", "Zählerdaten prüfen und übernehmen.",
         ["Bilanzgruppenmanagement", "Datenplattform"])
    proc("Rechnung erstellen", "Prozess", "Rechnung stellen", "Rechnung erzeugen und versenden.", ["Fakturierung"])
    proc("Zahlung überwachen", "Prozess", "Rechnung stellen", "Zahlungseingang und Mahnwesen.",
         ["Fakturierung", "Controlling"])
    proc("Partner-Onboarding", "Customer Journey", None, "Neuer Marktpartner bis zur ersten Abrechnung.",
         ["Bilanzgruppenmanagement", "Regelenergie"])
    data["processes"] = list(procs.values())

    # ---- Plattformen
    plats = {
        "Leitsystem-Plattform": {"id": uid(), "name": "Leitsystem-Plattform", "lifecycleStatus": "Active",
                                 "description": "Alle Systeme der Echtzeit-Netzführung."},
        "Daten-Plattform": {"id": uid(), "name": "Daten-Plattform", "lifecycleStatus": "Plan",
                            "description": "Gemeinsame Datenhaltung und Auswertung."},
        "Corporate-Plattform": {"id": uid(), "name": "Corporate-Plattform", "lifecycleStatus": "PhaseOut",
                                "description": "Klassische Büro- und Verwaltungssysteme on-premise."},
    }
    data["platforms"] = list(plats.values())

    # ---- Technologie-Kategorien (Hierarchie)
    tcs: dict[str, dict] = {}

    def tc(name, parent, desc=""):
        tcs[name] = {"id": uid(), "name": name, "parentId": tcs[parent]["id"] if parent else None, "description": desc}

    tc("Datenhaltung", None, "Datenbanken und Speicher.")
    tc("Relationale Datenbanken", "Datenhaltung")
    tc("Integration", None, "Messaging und Schnittstellen.")
    tc("Laufzeitumgebungen", None, "Sprachen und Frameworks.")
    tc("Betriebssysteme", None)
    tc("Virtualisierung & Container", None)
    data["techCategories"] = list(tcs.values())

    comp_extra = {
        "Oracle Database 12c": ("Relationale Datenbanken", "Verboten", None),
        "PostgreSQL 16": ("Relationale Datenbanken", "Standard", None),
        ".NET Framework 4.8": ("Laufzeitumgebungen", "Auslaufend", "Rheintal IT Services"),
        "Spring Boot 3.3": ("Laufzeitumgebungen", "Zulässig", None),
        "Windows Server 2016": ("Betriebssysteme", "Auslaufend", "Rheintal IT Services"),
        "Red Hat Enterprise Linux 9": ("Betriebssysteme", "Standard", "Cloudberg Solutions"),
        "IBM MQ 9.1": ("Integration", "Verboten", "Helvetia Grid Software AG"),
        "Apache Kafka 3.8": ("Integration", "Standard", "Cloudberg Solutions"),
        "Java 8": ("Laufzeitumgebungen", "Auslaufend", None),
        "Python 3.13": ("Laufzeitumgebungen", "Standard", None),
        "VMware vSphere 7": ("Virtualisierung & Container", "Zulässig", "Rheintal IT Services"),
        "Kubernetes 1.31": ("Virtualisierung & Container", "Standard", "Cloudberg Solutions"),
    }
    for name, (cat, resolution, vendor) in comp_extra.items():
        comps[name].update({"techCategoryId": tcs[cat]["id"], "resolution": resolution,
                            "vendorId": vend[vendor]["id"] if vendor else None})

    # ---- Zusatzfelder Applikationen (alle Betriebsarten)
    app_extra = {
        "GridControl SCADA": ("On-Premise", 180, ["Störung beheben", "Schaltung durchführen"],
                              ["Netzführung", "Leitstelle Ost"], "Leitsystem-Plattform"),
        "GridControl NextGen": ("Private Cloud", 200, ["Störung beheben", "Schaltung durchführen"],
                                ["Netzführung", "Leitstelle Ost"], "Leitsystem-Plattform"),
        "SwitchOrder": ("On-Premise", 60, ["Schaltung durchführen"], ["Netzführung"], "Leitsystem-Plattform"),
        "MaintainIt": ("PaaS", 150, ["Anlage warten"], ["Region Süd", "Externe Dienstleister"], None),
        "ForecastPro": ("IaaS", 25, ["Netz sicher betreiben"], ["Netze"], "Daten-Plattform"),
        "OutagePlanner": ("On-Premise", 40, ["Schaltung durchführen"], ["Netze"], None),
        "BalanceHub": ("PaaS", 30, ["Rechnung stellen", "Partner-Onboarding"], ["Markt & Handel"], None),
        "Reserve Market Gateway": ("IaaS", 12, ["Partner-Onboarding"], ["Markt & Handel"], None),
        "Legacy Billing": ("On-Premise", 0, [], [], "Corporate-Plattform"),
        "Billing Engine": ("SaaS", 45, ["Rechnung stellen"], ["Finanzen & HR", "Markt & Handel"], None),
        "FinanceSuite": ("On-Premise", 110, ["Rechnung stellen"], ["Finanzen & HR"], "Corporate-Plattform"),
        "DataLake": ("Private Cloud", 70, ["Netz sicher betreiben"], ["Netze", "Markt & Handel"], "Daten-Plattform"),
        "HR Portal": ("On-Premise", 820, [], ["Muster AG"], "Corporate-Plattform"),
        "Workforce Cloud": ("SaaS", 820, [], ["Muster AG"], None),
    }
    for name, (hosting, users, proc_names, org_names, platform) in app_extra.items():
        apps[name].update({
            "hostingType": hosting, "userCount": users,
            "processIds": [procs[p]["id"] for p in proc_names],
            "organizationIds": [orgs[o]["id"] for o in org_names],
            "platformId": plats[platform]["id"] if platform else None,
        })

    budgets = {"Leitsystem-Erneuerung": 8500000, "Datenbank-Migration Oracle": 1200000, "HR in die Cloud": 450000,
               "Billing-Ablösung": 2100000, "Prognose 2.0": 900000}
    for name, budget in budgets.items():
        projs[name]["budget"] = budget

    # ---- Datenobjekte (alle Klassifizierungen, mit/ohne Personendaten)
    dos: dict[str, dict] = {}

    def dobj(name, parent, classification, personal, desc):
        dos[name] = {"id": uid(), "name": name, "parentId": dos[parent]["id"] if parent else None,
                     "classification": classification, "personalData": personal, "description": desc}

    dobj("Netztopologie", None, "Vertraulich", "Nein", "Aufbau des Netzes mit Schaltzuständen.")
    dobj("Messwert", None, "Intern", "Nein", "Echtzeit-Messwerte aus den Unterwerken.")
    dobj("Lastprognose", "Messwert", "Intern", "Nein", "Berechnete Last je Viertelstunde.")
    dobj("Schaltauftrag", None, "Vertraulich", "Nein", "Geplante Schalthandlung.")
    dobj("Kunde / Marktpartner", None, "Vertraulich", "Ja", "Stammdaten der Marktpartner.")
    dobj("Rechnung", None, "Vertraulich", "Ja", "Rechnungen an Marktpartner.")
    dobj("Mitarbeitende", None, "Streng vertraulich", "Ja", "Personaldaten.")
    dobj("Strompreis", None, "Öffentlich", "Nein", "Publizierte Tarife.")
    data["dataObjects"] = list(dos.values())

    # ---- Schnittstellen (alle Technologien, Häufigkeiten, Kritikalitäten)
    def iface(name, provider, consumer, do_names, tech, freq, crit, comp_names, desc=""):
        return {"id": uid(), "name": name, "providerApplicationId": apps[provider]["id"],
                "consumerApplicationId": apps[consumer]["id"], "dataObjectIds": [dos[d]["id"] for d in do_names],
                "technology": tech, "frequency": freq, "businessCriticality": crit,
                "componentIds": [comps[c]["id"] for c in comp_names], "description": desc}

    data["interfaces"] = [
        iface("SCADA → DataLake Messwerte", "GridControl SCADA", "DataLake", ["Messwert"], "Messaging", "Echtzeit",
              "High", ["IBM MQ 9.1"], "Messwerte für Auswertungen."),
        iface("DataLake → ForecastPro", "DataLake", "ForecastPro", ["Messwert", "Lastprognose"], "REST", "Stündlich",
              "Medium", ["Apache Kafka 3.8"]),
        iface("ForecastPro → OutagePlanner", "ForecastPro", "OutagePlanner", ["Lastprognose"], "Datei", "Täglich",
              "Low", []),
        iface("SwitchOrder → SCADA Schaltaufträge", "SwitchOrder", "GridControl SCADA", ["Schaltauftrag"], "SOAP",
              "Bei Bedarf", "Critical", [], "Freigegebene Schaltaufträge ins Leitsystem."),
        iface("BalanceHub → Billing Engine", "BalanceHub", "Billing Engine", ["Kunde / Marktpartner", "Rechnung"],
              "REST", "Täglich", "High", []),
        iface("Billing Engine → FinanceSuite", "Billing Engine", "FinanceSuite", ["Rechnung"], "Datenbank",
              "Wöchentlich", "Medium", ["PostgreSQL 16"]),
        iface("HR Portal → FinanceSuite Lohn", "HR Portal", "FinanceSuite", ["Mitarbeitende"], "Andere", "Wöchentlich",
              "Low", [], "Lohndaten, wird mit Workforce Cloud ersetzt."),
        iface("Reserve Market Gateway → BalanceHub", "Reserve Market Gateway", "BalanceHub", ["Strompreis"],
              "Messaging", "Echtzeit", "Critical", ["IBM MQ 9.1"]),
        iface("SCADA → MaintainIt Netztopologie", "GridControl SCADA", "MaintainIt", ["Netztopologie"], "REST",
              "Täglich", "Medium", []),
    ]

    # ---- Strategische Ziele (alle Status)
    def objective(name, desc, kpi, target, status, progress, cap_names, proj_names):
        return {"id": uid(), "name": name, "description": desc, "kpi": kpi, "targetDate": target, "status": status,
                "progress": progress, "capabilityIds": [caps[c]["id"] for c in cap_names],
                "projectIds": [projs[p]["id"] for p in proj_names]}

    data["objectives"] = [
        objective("Versorgungssicherheit erhöhen", "Weniger und kürzere Störungen.", "SAIDI < 10 Min./Jahr",
                  "2028-12-31", "Auf Kurs", 45, ["Netzführung", "Störungsmanagement"], ["Leitsystem-Erneuerung"]),
        objective("Technische Schulden abbauen", "Keine Komponenten ohne Hersteller-Support.",
                  "0 Komponenten nach End-of-Support", "2027-12-31", "Gefährdet", 30,
                  ["Netzführung", "Ausschaltplanung"], ["Datenbank-Migration Oracle"]),
        objective("Datengetrieben planen", "Prognosen und Planung auf gemeinsamer Datenbasis.",
                  "Prognosefehler < 3 %", "2028-06-30", "Geplant", 0, ["Kurzfristprognose", "Datenplattform"],
                  ["Prognose 2.0"]),
        objective("Abrechnung automatisieren", "Rechnungen ohne manuelle Nacharbeit.", "95 % Dunkelverarbeitung",
                  "2024-12-31", "Erreicht", 100, ["Fakturierung"], ["Billing-Ablösung"]),
        objective("Cloud-Anteil 50 %", "Hälfte der Applikationen in der Cloud.", "Anteil Cloud-Applikationen",
                  "2025-12-31", "Verfehlt", 35, ["Personal"], ["HR in die Cloud"]),
    ]

    # ---- Verantwortliche, Tags, Kommentare (auf allen Fact-Sheet-Typen)
    people = ["Anna Keller", "Beat Meier", "Claudia Frei", "Daniel Huber", "Eva Brunner"]
    tag_sets = [["Kernsystem"], ["Cloud"], ["Regulatorisch", "Kernsystem"], [], ["Quick Win"]]
    n = 0
    for key in ["domains", "objectives", "capabilities", "processes", "organizations", "segments", "applications", "platforms",
                "interfaces", "dataObjects", "components", "techCategories", "vendors", "projects", "epics",
                "riskFindings"]:
        for i, item in enumerate(data[key]):
            if i % 4 == 3:
                continue  # einige bewusst ohne Verantwortliche – zeigt die Datenqualität
            item["responsible"] = people[n % len(people)]
            item["accountable"] = people[(n + 2) % len(people)]
            item["tags"] = list(tag_sets[n % len(tag_sets)])
            n += 1
    apps["GridControl SCADA"]["comments"] = [
        {"id": uid(), "author": "admin", "ts": "2026-11-20T09:15:00Z",
         "text": "Ablösung durch NextGen bestätigt, Go-live Juli 2027."},
    ]
    comps["Oracle Database 12c"]["comments"] = [
        {"id": uid(), "author": "admin", "ts": "2026-12-01T14:00:00Z",
         "text": "Migration auf PostgreSQL läuft, 2 von 4 Datenbanken erledigt."},
    ]


def _add_more_attributes(data, caps, apps, comps, vend, projs) -> None:
    """Zusatzattribute (Prüfung 10.12.2026): Reifegrad und Bedeutung je Capability, Version und Lizenz je Komponente,
    Ansprechperson und Website je Vendor, Projektleitung und Fortschritt, Epic-Status, Risiko-Massnahmen,
    Beschreibungen von Segmenten und Zielbildern sowie Bemerkungen auf allen Objekten."""
    levels = model.CRITICALITY_LEVELS
    # vierte Ebene (L3) für die Capability-Roadmap (11.12.2026)
    by_name = {c["name"]: c for c in data["capabilities"]}
    for name, parent in (("Störungsmeldung erfassen", "Störungsmanagement"), ("Störungsanalyse", "Störungsmanagement"),
                         ("Schaltprogramm erstellen", "Schaltauftragsmanagement")):
        if parent in by_name:
            data["capabilities"].append({"id": model.uid(), "name": name, "parentId": by_name[parent]["id"],
                                         "description": f"Teilfähigkeit von {parent}."})
    for i, c in enumerate(data["capabilities"]):
        c["maturity"] = i % 5 + 1
        c["strategicImportance"] = levels[i % len(levels)]
        # Capability-Roadmap (11.12.2026): Ausbau-Zeitraum, Zielreifegrad und Status für die meisten Capabilities
        if i % 4 != 3:
            year, month = 2026 + i % 3, (i * 5) % 12 + 1
            c["plannedStart"] = f"{year}-{month:02d}-01"
            end_month = (month + 5 + i % 7) % 12 + 1
            c["plannedEnd"] = f"{year + 1 + (i % 2)}-{end_month:02d}-28"
            c["targetMaturity"] = min(5, c["maturity"] + 1 + i % 2)
            c["roadmapStatus"] = model.CAPABILITY_ROADMAP_STATUSES[i % 3]
    versions = {"Oracle Database 12c": "12.2", "PostgreSQL 16": "16.4", ".NET Framework 4.8": "4.8.1",
                "Spring Boot 3.3": "3.3.5", "Windows Server 2016": "1607", "Red Hat Enterprise Linux 9": "9.4",
                "IBM MQ 9.1": "9.1.0", "Apache Kafka 3.8": "3.8.0", "Java 8": "8u421", "Python 3.13": "3.13.1",
                "VMware vSphere 7": "7.0 U3", "Kubernetes 1.31": "1.31.2"}
    licences = {"PostgreSQL 16": "Open Source", "Apache Kafka 3.8": "Open Source", "Python 3.13": "Open Source",
                "Kubernetes 1.31": "Open Source", "Spring Boot 3.3": "Open Source", "Red Hat Enterprise Linux 9": "Abonnement",
                "VMware vSphere 7": "Abonnement", "Java 8": "Abonnement"}
    for name, comp in comps.items():
        comp["version"] = versions[name]
        comp["licenseModel"] = licences.get(name, "Kauflizenz")
    comps["Python 3.13"]["licenseModel"] = "Open Source"
    data["components"].append({
        "id": model.uid(), "name": "GridControl Adapter", "category": "Framework", "eolDate": "", "eosDate": "",
        "riskNotes": "", "techCategoryId": comps["Java 8"]["techCategoryId"], "resolution": "Zulässig",
        "vendorId": None, "version": "2.1", "licenseModel": "Eigenentwicklung",
    })
    contacts = {"Helvetia Grid Software AG": ("Reto Brunner", "https://grid-software.example"),
                "Alpen Analytics GmbH": ("Sara Wyss", "https://alpen-analytics.example"),
                "Rheintal IT Services": ("Marco Rossi", "https://rheintal-it.example"),
                "Cloudberg Solutions": ("Lea Fischer", "https://cloudberg.example"),
                "Office Partner AG": ("Jonas Graf", "https://office-partner.example")}
    for name, (person, web) in contacts.items():
        vend[name]["contactPerson"] = person
        vend[name]["website"] = web
    for name, app in apps.items():
        app["url"] = "https://" + name.lower().replace(" ", "-") + ".muster.example"
    progress = {"Leitsystem-Erneuerung": ("Anna Keller", 45), "Datenbank-Migration Oracle": ("Daniel Huber", 50),
                "HR in die Cloud": ("Eva Brunner", 0), "Billing-Ablösung": ("Beat Meier", 100),
                "Prognose 2.0": ("Claudia Frei", 5)}
    for name, (pm, pct) in progress.items():
        projs[name]["projectManager"] = pm
        projs[name]["progress"] = pct
    for epic, status in zip(data["epics"], model.PROJECT_STATUSES):
        epic["status"] = status
    measures = ["Migration auf PostgreSQL bis 03/2027", "Umstieg auf Kafka im Projekt Leitsystem-Erneuerung",
                "Migrationsplan Server 2022", "Support-Vertrag verlängert", "Zweitanbieter prüfen",
                "Persönliche Konten einführen", "TLS 1.3 und Zertifikatsüberwachung"]
    due = ["2027-03-31", "2027-06-30", "2026-12-31", "2030-12-31", "2027-12-31", "2026-09-30", "2026-06-30"]
    for i, r in enumerate(data["riskFindings"]):
        r["probability"] = levels[(i + 1) % len(levels)]
        r["mitigation"] = measures[i]
        r["dueDate"] = due[i]
    seg_desc = {"System Operations": "Echtzeit-Betrieb des Netzes", "Operational Planning & Optimization": "Planung bis Day-Ahead",
                "Market Operations": "Strommarkt und Bilanzgruppen", "Data & Development": "Daten und Analytik",
                "Corporate Services": "Finanzen und Personal"}
    for seg in data["segments"]:
        seg["description"] = seg_desc.get(seg["name"], "")
    for z, desc in zip(data["zielbilder"], ["Leitsystem und Kernprozesse erneuert", "Datengetriebene Organisation"]):
        z["description"] = desc
    notes = ["Jährlich im Architektur-Board prüfen.", "Daten aus Workshop 11/2026.", "", "Abgestimmt mit Fachbereich."]
    n = 0
    for key in model.COLLECTIONS:
        if key == "zielbilder":
            continue
        for item in data[key]:
            note = notes[n % len(notes)]
            n += 1
            if note:
                item["notes"] = note


def _add_market_analysis(data, caps, apps, vend, projs) -> None:
    """Datenversion 4 (Marktanalyse 11.12.2026): Verträge und Fristen, Regulatorik Energie, Bestätigung der Angaben,
    Architekturentscheide (ADR) und KI-Register."""
    uid = model.uid
    # Verträge: Vertragsende, Kündigungsfrist (Monate), Lizenzkosten
    contracts = {
        "GridControl SCADA": ("2028-06-30", 12, 350000), "GridControl NextGen": ("2033-06-30", 12, 420000),
        "SwitchOrder": ("2027-12-31", 6, 40000), "MaintainIt": ("2027-09-30", 6, 85000),
        "ForecastPro": ("2027-03-31", 3, 60000), "OutagePlanner": ("2027-06-30", 6, 25000),
        "BalanceHub": ("2028-12-31", 6, 55000), "Reserve Market Gateway": ("2027-12-31", 9, 30000),
        "Billing Engine": ("2029-06-30", 12, 120000), "FinanceSuite": ("2027-04-30", 3, 140000),
        "DataLake": ("2028-03-31", 6, 90000), "HR Portal": ("2027-06-30", 6, 20000),
        "Workforce Cloud": ("2029-10-31", 3, 75000),
    }
    for name, (end, months, cost) in contracts.items():
        apps[name].update({"contractEnd": end, "noticeMonths": months, "licenseCost": cost})
    for i, v in enumerate(vend.values()):
        v["noticeMonths"] = [6, 3, 12, 6, 3][i % 5]
    # Regulatorik: IT/OT, Schutzbedarf, Schutzniveau IKT-Minimalstandard, kritische Infrastruktur, RTO/RPO, Notfall
    reg = {
        "GridControl SCADA": ("OT", "Sehr hoch", "C", "Ja", 1, 0.25, "Leitstelle 24/7, +41 00 000 00 01"),
        "GridControl NextGen": ("OT", "Sehr hoch", "C", "Ja", 1, 0.25, ""),  # Lücke: Notfall-Kontakt fehlt
        "SwitchOrder": ("OT", "Hoch", "B", "Ja", 4, 1, "Leitstelle 24/7, +41 00 000 00 01"),
        "Reserve Market Gateway": ("IT", "Sehr hoch", "B", "Ja", 2, None, "Market IT Pikett"),  # Lücke: RPO
        "ForecastPro": ("IT", "Hoch", "B", "Nein", 8, 4, "Betriebsplanung Pikett"),
        "OutagePlanner": ("IT", "Hoch", "A", "Nein", 24, 8, "Betriebsplanung Pikett"),
        "BalanceHub": ("IT", "Hoch", "B", "Nein", 24, 4, "Market IT Pikett"),
        "MaintainIt": ("IT", "Normal", "A", "Nein", 48, 24, "Servicedesk"),
        "Billing Engine": ("IT", "Hoch", "A", "Nein", 24, 4, "Servicedesk"),
        "FinanceSuite": ("IT", "Normal", "A", "Nein", 72, 24, "Servicedesk"),
        "DataLake": ("IT", "Normal", "A", "Nein", 48, 24, "Data Office"),
    }
    for name, (typ, need, level, kritis, rto, rpo, contact) in reg.items():
        a = apps[name]
        a.update({"systemType": typ, "protectionNeed": need, "ictLevel": level, "criticalInfrastructure": kritis,
                  "rtoHours": rto, "emergencyContact": contact})
        if rpo is not None:
            a["rpoHours"] = rpo
    # Bestätigung der Angaben: einige aktuell, einige veraltet, der Rest nie bestätigt
    people = ["Anna Keller", "Beat Meier", "Claudia Frei"]
    for i, a in enumerate(data["applications"]):
        if i % 3 == 0:
            a["confirmedAt"], a["confirmedBy"] = "2026-11-15", people[i % 3]
        elif i % 3 == 1:
            a["confirmedAt"], a["confirmedBy"] = "2025-05-20", people[i % 3]
    for i, c in enumerate(data["capabilities"][:6]):
        c["confirmedAt"], c["confirmedBy"] = "2026-10-01", people[i % 3]

    # Architekturentscheide (ADR) – alle Status
    adr = [
        ("Leitsystem auf Kubernetes betreiben", "Akzeptiert", "2025-09-15",
         "Das neue Leitsystem braucht hohe Verfügbarkeit und schnelle Updates.",
         "1) Virtuelle Maschinen wie bisher  2) Kubernetes on-premise  3) Public Cloud",
         "Kubernetes on-premise im eigenen Rechenzentrum (OT-Zone), keine Public Cloud für Netzführung.",
         "Betriebsteam braucht Kubernetes-Know-how; Kosten für Schulung eingeplant.",
         ["GridControl NextGen"], ["Netzführung"], ["Leitsystem-Erneuerung"]),
        ("PostgreSQL als Standard-Datenbank", "Akzeptiert", "2025-03-01",
         "Oracle-Lizenzen sind teuer, Oracle 12c ist ausser Support.", "1) Oracle 19c  2) PostgreSQL  3) SQL Server",
         "PostgreSQL wird Standard; Oracle nur noch auslaufend.", "Migration bestehender Datenbanken bis 2027.",
         ["MaintainIt", "Billing Engine"], ["Datenplattform"], ["Datenbank-Migration Oracle"]),
        ("Datenaustausch über Kafka statt IBM MQ", "Vorgeschlagen", "",
         "IBM MQ 9.1 läuft aus; neue Systeme setzen auf Event-Streaming.", "1) IBM MQ aktualisieren  2) Kafka",
         "", "", ["Reserve Market Gateway", "DataLake"], ["Regelenergie"], []),
        ("HR-Lösung selbst entwickeln", "Abgelehnt", "2025-11-10", "Das HR Portal muss abgelöst werden.",
         "1) Eigenentwicklung  2) SaaS-Lösung", "SaaS-Lösung (Workforce Cloud) statt Eigenentwicklung.",
         "Abhängigkeit vom SaaS-Anbieter; Exit-Strategie im Vertrag.", ["HR Portal", "Workforce Cloud"], ["Personal"],
         ["HR in die Cloud"]),
        ("Oracle 19c als Zwischenschritt", "Ersetzt", "2024-06-01", "Oracle 12c ausser Support.",
         "Upgrade auf 19c", "Upgrade auf 19c", "", ["GridControl SCADA"], [], []),
        ("Fakturierung im Altsystem", "Veraltet", "2015-02-01", "Historischer Entscheid.", "", "Legacy Billing",
         "", ["Legacy Billing"], ["Fakturierung"], []),
    ]
    decisions = []
    for i, (name, status, date, ctx, opts, dec, cons, app_names, cap_names, proj_names) in enumerate(adr, start=1):
        decisions.append({
            "id": uid(), "code": f"ADR-{i}", "name": name, "status": status, "decisionDate": date, "context": ctx,
            "options": opts, "decision": dec, "consequences": cons,
            "applicationIds": [apps[n]["id"] for n in app_names], "capabilityIds": [caps[n]["id"] for n in cap_names],
            "projectIds": [projs[n]["id"] for n in proj_names], "supersededById": None,
            "responsible": people[i % 3],
        })
    decisions[4]["supersededById"] = decisions[1]["id"]
    data["decisions"] = decisions

    # KI-Register – alle Autonomiegrade und EU-AI-Act-Klassen
    ai = [
        ("Lastprognose-Modell", "Prognose der Netzlast für den Folgetag.", "Alpen Analytics GmbH", "Gradient Boosting (eigenes Modell)",
         "Teilautonom", "Intern", "Medium", "Minimales Risiko", "Active", 40000, "ForecastPro", ["Kurzfristprognose"]),
        ("Servicedesk-Assistent", "Beantwortet interne IT-Fragen und erstellt Tickets.", "Cloudberg Solutions", "Sprachmodell (Cloud)",
         "Assistenz", "Intern", "Low", "Begrenztes Risiko", "Active", 25000, "DataLake", ["Datenplattform"]),
        ("Störungsklassifikation", "Ordnet Alarme im Leitsystem automatisch Störungstypen zu.", "Helvetia Grid Software AG",
         "Klassifikator", "Teilautonom", "Vertraulich", "High", "Hochrisiko", "Plan", 60000, "GridControl NextGen",
         ["Störungsmanagement"]),
        ("Bewerbungs-Vorselektion", "Idee: Bewerbungen automatisch vorsortieren.", "Office Partner AG", "Sprachmodell",
         "Autonom", "Streng vertraulich", "Critical", "Hochrisiko", "Plan", 15000, "Workforce Cloud", ["Personal"]),
        ("Emotionserkennung Kundenkontakt", "Geprüft und verworfen (unzulässig am Arbeitsplatz).", "Extern", "–",
         "Autonom", "Streng vertraulich", "Critical", "Unzulässig", "Retired", 0, None, []),
        ("Code-Assistent", "Unterstützt Entwickler beim Programmieren.", "Extern", "Sprachmodell (Cloud)",
         "Assistenz", "Öffentlich", "Low", "Nicht anwendbar", "Active", 12000, None, ["Datenplattform"]),
    ]
    data["aiSystems"] = [{
        "id": uid(), "name": n, "description": d, "provider": p, "model": m, "autonomy": au, "dataClassification": dc,
        "riskLevel": r, "aiActClass": cls, "lifecycleStatus": lc, "annualCost": cost,
        "applicationId": apps[app]["id"] if app else None, "capabilityIds": [caps[c]["id"] for c in cap_names],
        "responsible": people[i % 3],
    } for i, (n, d, p, m, au, dc, r, cls, lc, cost, app, cap_names) in enumerate(ai)]


def _add_phases_and_procurement(apps, projs) -> None:
    """Datenversion 5 (14.12.2026): Start Beschaffung Nachfolgelösung je Applikation und Projektphasen (Konzept,
    Beschaffung, Realisierung) je mit Von/Bis. Enthält bewusst Fälle für die Hinweise der Zeitachse."""
    procurement = {
        "GridControl SCADA": "2024-01-15",  # Nachfolger GridControl NextGen
        "HR Portal": "2025-06-01",  # Nachfolger Workforce Cloud
        "ForecastPro": "2026-10-01",
        "FinanceSuite": "2027-03-01",  # startet nach dem Kündigungstermin (Hinweis)
    }
    for a in apps.values():
        a["procurementStart"] = procurement.get(a["name"], "")
    phases = {
        "Leitsystem-Erneuerung": ("2025-09-01", "2026-02-28", "2026-03-01", "2026-12-31", "2027-01-01", "2028-06-30"),
        "Datenbank-Migration Oracle": ("2026-01-01", "2026-03-31", "", "", "2026-04-01", "2027-03-31"),
        "HR in die Cloud": ("2026-03-01", "2026-05-31", "2026-06-01", "2026-10-31", "2026-11-01", "2027-06-30"),
        "Billing-Ablösung": ("2022-01-01", "2022-06-30", "2022-07-01", "2022-12-31", "2023-01-01", "2024-06-30"),
        "Prognose 2.0": ("2026-09-01", "2026-12-31", "", "", "", ""),
    }
    for p in projs.values():
        p["phaseDates"] = dict(zip(model.PHASE_KEYS, phases.get(p["name"], ("",) * 6)))
