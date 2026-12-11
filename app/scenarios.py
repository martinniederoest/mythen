"""Szenarien: Kopie des Datenstands eines Mandanten, die man getrennt bearbeitet, mit dem Ist vergleicht und
übernimmt (Marktanalyse 11.12.2026, Vorschlag 13).

Übernehmen ist ein Drei-Wege-Abgleich: Basis (Ist beim Anlegen), Szenario und aktuelles Ist. Änderungen des
Szenarios werden auf das aktuelle Ist übertragen. Hat jemand im Ist dasselbe Feld inzwischen anders geändert,
ist das ein Konflikt; ohne «trotzdem übernehmen» wird dann nichts geändert.
"""
from __future__ import annotations

import copy

from . import model

IGNORED_FIELDS = {"comments"}
MAX_PER_TENANT = 20


def _name(item: dict) -> str:
    return str(item.get("name") or item.get("title") or item.get("id"))


def _by_id(items) -> dict[str, dict]:
    return {i["id"]: i for i in items or [] if isinstance(i, dict) and i.get("id")}


def _changed_fields(a: dict, b: dict) -> list[str]:
    keys = (set(a) | set(b)) - IGNORED_FIELDS
    return sorted(k for k in keys if a.get(k) != b.get(k))


def diff(old: dict, new: dict) -> dict:
    """Unterschiede je Bereich: neu, entfernt, geändert (mit Feldern)."""
    out = {}
    for key in model.COLLECTIONS:
        a, b = _by_id(old.get(key)), _by_id(new.get(key))
        added = [{"id": i, "name": _name(b[i])} for i in b if i not in a]
        removed = [{"id": i, "name": _name(a[i])} for i in a if i not in b]
        changed = []
        for i in a.keys() & b.keys():
            fields = _changed_fields(a[i], b[i])
            if fields:
                changed.append({"id": i, "name": _name(b[i]), "fields": fields,
                                "before": {f: a[i].get(f) for f in fields}, "after": {f: b[i].get(f) for f in fields}})
        if added or removed or changed:
            out[key] = {"added": added, "removed": removed, "changed": sorted(changed, key=lambda c: c["name"])}
    return out


def summary(d: dict) -> dict:
    return {k: sum(len(v[x]) for x in ("added", "removed", "changed")) for k, v in d.items()}


def merge(base: dict, scenario: dict, current: dict) -> tuple[dict, list[dict]]:
    """Überträgt die Änderungen Basis -> Szenario auf das aktuelle Ist. Gibt (Ergebnis, Konflikte) zurück.
    Bei Konflikten gewinnt im Ergebnis das Szenario."""
    result = copy.deepcopy(current)
    conflicts: list[dict] = []
    for key in model.COLLECTIONS:
        b, s, c = _by_id(base.get(key)), _by_id(scenario.get(key)), _by_id(current.get(key))
        items = result.setdefault(key, [])
        index = {i["id"]: n for n, i in enumerate(items) if isinstance(i, dict) and i.get("id")}
        drop: set[str] = set()
        # neu im Szenario
        for i, item in s.items():
            if i not in b and i not in c:
                items.append(copy.deepcopy(item))
        # im Szenario entfernt
        for i, item in b.items():
            if i in s or i not in c:
                continue
            if _changed_fields(item, c[i]):
                conflicts.append({"collection": key, "id": i, "name": _name(c[i]), "kind": "removed_changed",
                                  "reason": "im Szenario entfernt, im Ist inzwischen geändert"})
            drop.add(i)
        # im Szenario geändert
        for i, item in s.items():
            if i not in b:
                continue
            fields = _changed_fields(b[i], item)
            if not fields:
                continue
            if i not in c:
                conflicts.append({"collection": key, "id": i, "name": _name(item), "kind": "changed_removed",
                                  "reason": "im Szenario geändert, im Ist inzwischen entfernt"})
                items.append(copy.deepcopy(item))
                continue
            target = items[index[i]]
            for f in fields:
                ist_changed = b[i].get(f) != c[i].get(f)
                if ist_changed and c[i].get(f) != item.get(f):
                    conflicts.append({"collection": key, "id": i, "name": _name(item), "field": f, "kind": "field",
                                      "theirs": copy.deepcopy(c[i].get(f)), "mine": copy.deepcopy(item.get(f)),
                                      "reason": "Feld im Szenario und im Ist unterschiedlich geändert"})
                if f in item:
                    target[f] = copy.deepcopy(item[f])
                else:
                    target.pop(f, None)
        if drop:
            result[key] = [i for i in items if not (isinstance(i, dict) and i.get("id") in drop)]
    if scenario.get("settings") != base.get("settings"):
        result["settings"] = copy.deepcopy(scenario.get("settings"))
    _drop_dangling(result)
    result["version"] = model.DATA_VERSION
    return result, conflicts


def _drop_dangling(data: dict) -> None:
    """Verweise auf Objekte, die es nach dem Übernehmen nicht mehr gibt, entfernen (…Id / …Ids)."""
    ids = set()
    for key in model.COLLECTIONS:
        ids |= set(_by_id(data.get(key)))
    for key in model.COLLECTIONS:
        for item in data.get(key) or []:
            if not isinstance(item, dict):
                continue
            for f, v in list(item.items()):
                if f == "id" or f == "targetId":
                    continue
                if f.endswith("Ids") and isinstance(v, list):
                    item[f] = [x for x in v if x in ids]
                elif f.endswith("Id") and isinstance(v, str) and v and v not in ids:
                    item[f] = None
