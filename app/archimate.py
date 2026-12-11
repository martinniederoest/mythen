"""Export im ArchiMate Model Exchange File Format (The Open Group, ArchiMate 3.x), z. B. für den Import in Archi
(Datei > Importieren > Open Exchange XML Model).

Elemente: Capabilities, Applikationen, KI-Systeme, Datenobjekte, Prozesse, Organisationen, Vendoren, Plattformen,
Komponenten, Projekte, Ziele. Beziehungen nur mit Typen, die die ArchiMate-Beziehungstabelle erlaubt (sonst
Assoziation). Dazu je Applikation eine Kontextsicht (Applikation mit Schnittstellen-Partnern und Capabilities).
"""
from __future__ import annotations

import re
from xml.sax.saxutils import escape

NS = "http://www.opengroup.org/xsd/archimate/3.0/"
XSI = "http://www.w3.org/2001/XMLSchema-instance"

# collection -> (ArchiMate-Typ, Name-Schlüssel)
ELEMENT_TYPES = {
    "objectives": "Goal",
    "capabilities": "Capability",
    "processes": "BusinessProcess",
    "organizations": "BusinessActor",
    "vendors": "BusinessActor",
    "applications": "ApplicationComponent",
    "aiSystems": "ApplicationComponent",
    "dataObjects": "DataObject",
    "platforms": "Node",
    "components": "SystemSoftware",
    "projects": "WorkPackage",
}

PROPERTIES = {
    "applications": [("lifecycleStatus", "Lifecycle-Status"), ("businessCriticality", "Geschäftskritikalität"),
                     ("annualCost", "Jahreskosten"), ("hostingType", "Betriebsart"), ("owner", "Owner"),
                     ("protectionNeed", "Schutzbedarf"), ("systemType", "IT/OT")],
    "capabilities": [("maturity", "Reifegrad"), ("strategicImportance", "Strategische Bedeutung")],
    "dataObjects": [("classification", "Klassifizierung")],
    "components": [("version", "Version"), ("eolDate", "EOL-Datum")],
    "aiSystems": [("aiActClass", "EU-AI-Act-Klasse"), ("autonomy", "Autonomiegrad")],
    "projects": [("status", "Status"), ("startDate", "Start"), ("endDate", "Ende")],
}


def _ident(raw: str, prefix: str = "id-") -> str:
    return prefix + re.sub(r"[^A-Za-z0-9_.-]", "_", str(raw))


def _text(tag: str, value: str, indent: str) -> str:
    return f'{indent}<{tag} xml:lang="de">{escape(str(value))}</{tag}>\n'


def build_exchange(data: dict, model_name: str) -> str:
    elements: list[str] = []
    relationships: list[str] = []
    known: set[str] = set()
    prop_defs: dict[str, str] = {}

    def prop_ref(label: str) -> str:
        if label not in prop_defs:
            prop_defs[label] = f"propid-{len(prop_defs) + 1}"
        return prop_defs[label]

    for coll, typ in ELEMENT_TYPES.items():
        for item in data.get(coll, []) or []:
            if not isinstance(item, dict) or not item.get("id"):
                continue
            ident = _ident(item["id"])
            if ident in known:
                continue
            known.add(ident)
            name = item.get("name") or item.get("title") or "(ohne Name)"
            parts = [f'    <element identifier="{ident}" xsi:type="{typ}">\n', _text("name", name, "      ")]
            if item.get("description"):
                parts.append(_text("documentation", item["description"], "      "))
            props = [(label, item.get(key)) for key, label in PROPERTIES.get(coll, []) if item.get(key) not in (None, "", [])]
            if coll == "aiSystems":
                props.insert(0, ("Art", "KI-System"))
            if coll == "vendors":
                props.insert(0, ("Art", "Vendor"))
            if props:
                parts.append("      <properties>\n")
                for label, value in props:
                    parts.append(f'        <property propertyDefinitionRef="{prop_ref(label)}">\n')
                    parts.append(_text("value", value, "          "))
                    parts.append("        </property>\n")
                parts.append("      </properties>\n")
            parts.append("    </element>\n")
            elements.append("".join(parts))

    counter = [0]

    def rel(typ: str, source: str | None, target: str | None, name: str = "") -> str | None:
        if not source or not target:
            return None
        s, t = _ident(source), _ident(target)
        if s not in known or t not in known or s == t:
            return None
        counter[0] += 1
        ident = f"rel-{counter[0]}"
        body = f'    <relationship identifier="{ident}" source="{s}" target="{t}" xsi:type="{typ}"'
        relationships.append(body + (">\n" + _text("name", name, "      ") + "    </relationship>\n" if name else "/>\n"))
        return ident

    def parents(coll: str) -> None:
        for item in data.get(coll, []) or []:
            if item.get("parentId"):
                rel("Composition", item["parentId"], item["id"])

    for coll in ("capabilities", "processes", "organizations", "dataObjects"):
        parents(coll)

    app_caps: dict[str, list[str]] = {}
    for a in data.get("applications", []) or []:
        for cid in a.get("capabilityIds", []) or []:
            rid = rel("Realization", a["id"], cid)
            if rid:
                app_caps.setdefault(a["id"], []).append((rid, cid))
        for pid in a.get("processIds", []) or []:
            rel("Serving", a["id"], pid)
        for oid in a.get("organizationIds", []) or []:
            rel("Serving", a["id"], oid)
        if a.get("platformId"):
            rel("Serving", a["platformId"], a["id"])
        for cid in a.get("componentIds", []) or []:
            rel("Serving", cid, a["id"])
        for vid in a.get("vendorIds", []) or []:
            rel("Association", vid, a["id"], "liefert")
        if a.get("successorApplicationId"):
            rel("Association", a["successorApplicationId"], a["id"], "Nachfolger von")

    flows: list[tuple[str, str, str]] = []
    for i in data.get("interfaces", []) or []:
        rid = rel("Flow", i.get("providerApplicationId"), i.get("consumerApplicationId"), i.get("name", ""))
        if rid:
            flows.append((rid, i.get("providerApplicationId"), i.get("consumerApplicationId")))
        for did in i.get("dataObjectIds", []) or []:
            rel("Association", i.get("providerApplicationId"), did, i.get("name", ""))

    for p in data.get("processes", []) or []:
        for cid in p.get("capabilityIds", []) or []:
            rel("Realization", p["id"], cid)
    for s in data.get("aiSystems", []) or []:
        if s.get("applicationId"):
            rel("Composition", s["applicationId"], s["id"])
        for cid in s.get("capabilityIds", []) or []:
            rel("Realization", s["id"], cid)
    for p in data.get("projects", []) or []:
        for aid in p.get("applicationIds", []) or []:
            rel("Association", p["id"], aid)
        for cid in p.get("capabilityIds", []) or []:
            rel("Association", p["id"], cid)
    for o in data.get("objectives", []) or []:
        for cid in o.get("capabilityIds", []) or []:
            rel("Association", cid, o["id"], "zahlt ein auf")
        for pid in o.get("projectIds", []) or []:
            rel("Association", pid, o["id"], "zahlt ein auf")
    for c in data.get("components", []) or []:
        if c.get("vendorId"):
            rel("Association", c["vendorId"], c["id"], "liefert")

    views = _context_views(data, known, app_caps, flows)

    out = ['<?xml version="1.0" encoding="UTF-8"?>\n',
           f'<model xmlns="{NS}" xmlns:xsi="{XSI}" '
           f'xsi:schemaLocation="{NS} http://www.opengroup.org/xsd/archimate/3.1/archimate3_Diagram.xsd" '
           f'identifier="id-mythen-model">\n',
           _text("name", model_name, "  "),
           _text("documentation", "Export aus Mythen (EA Manager).", "  ")]
    out.append("  <elements>\n" + "".join(elements) + "  </elements>\n")
    if relationships:
        out.append("  <relationships>\n" + "".join(relationships) + "  </relationships>\n")
    if prop_defs:
        out.append("  <propertyDefinitions>\n")
        for label, ident in prop_defs.items():
            out.append(f'    <propertyDefinition identifier="{ident}" type="string">\n')
            out.append(_text("name", label, "      "))
            out.append("    </propertyDefinition>\n")
        out.append("  </propertyDefinitions>\n")
    if views:
        out.append("  <views>\n    <diagrams>\n" + "".join(views) + "    </diagrams>\n  </views>\n")
    out.append("</model>\n")
    return "".join(out)


def _context_views(data: dict, known: set[str], app_caps: dict, flows: list) -> list[str]:
    """Je aktive Applikation eine Kontextsicht: Mitte die Applikation, links Lieferanten, rechts Bezüger,
    oben Capabilities."""
    apps = {a["id"]: a for a in data.get("applications", []) or [] if isinstance(a, dict) and a.get("id")}
    views = []
    for n, (aid, app) in enumerate(apps.items(), start=1):
        if app.get("lifecycleStatus") == "Retired" or _ident(aid) not in known:
            continue
        incoming = [(rid, src) for rid, src, dst in flows if dst == aid and src in apps]
        outgoing = [(rid, dst) for rid, src, dst in flows if src == aid and dst in apps]
        caps = app_caps.get(aid, [])
        nodes: list[str] = []
        conns: list[str] = []
        W, H = 160, 50
        center = (400, 160 + max(len(incoming), len(outgoing), 1) * 35)

        def node(element: str, x: int, y: int) -> str:
            nid = f"v{n}-n{len(nodes) + 1}"
            nodes.append(f'        <node identifier="{nid}" elementRef="{_ident(element)}" xsi:type="Element" '
                         f'x="{x}" y="{y}" w="{W}" h="{H}"/>\n')
            return nid

        def conn(rid: str, source: str, target: str) -> None:
            conns.append(f'        <connection identifier="v{n}-c{len(conns) + 1}" relationshipRef="{rid}" '
                         f'xsi:type="Relationship" source="{source}" target="{target}"/>\n')

        c = node(aid, *center)
        for i, (rid, cid) in enumerate(caps):
            conn(rid, c, node(cid, 40 + i * 180, 20))
        for i, (rid, src) in enumerate(incoming):
            conn(rid, node(src, 40, 130 + i * 70), c)
        for i, (rid, dst) in enumerate(outgoing):
            conn(rid, c, node(dst, 760, 130 + i * 70))
        views.append(f'      <view identifier="view-{n}" xsi:type="Diagram">\n'
                     + _text("name", f"Kontext {app.get('name', '')}", "        ")
                     + "".join(nodes) + "".join(conns) + "      </view>\n")
    return views

