"""The EA data model shared by the API, the Excel import/export and the browser app (web/js/store.js)."""
from __future__ import annotations

import uuid

DATA_VERSION = 1

COLLECTIONS = [
    "capabilities", "applications", "projects", "zielbilder", "components",
    "vendors", "riskFindings", "segments", "epics",
]

LIFECYCLE_STATUSES = ["Plan", "Active", "PhaseOut", "Retired"]
PROJECT_STATUSES = ["Planned", "Active", "Done"]
CRITICALITY_LEVELS = ["Low", "Medium", "High", "Critical"]
COMPONENT_CATEGORIES = ["Database", "Framework", "OS", "Middleware", "Language", "Infrastructure"]
SEVERITY_LEVELS = ["Low", "Medium", "High", "Critical"]
RISK_STATUSES = ["Open", "Mitigated", "Accepted"]
STRATEGIC_VALUES = ["Low", "Medium", "High"]
RISK_TARGET_TYPES = ["application", "component"]

DEFAULT_SEGMENT_NAMES = [
    "System Operations", "Operational Planning & Optimization", "Market Operations", "Data & Development",
]

MAX_DATASET_BYTES = 20 * 1024 * 1024


def uid() -> str:
    return str(uuid.uuid4())


def empty_dataset() -> dict:
    data = {"version": DATA_VERSION}
    for key in COLLECTIONS:
        data[key] = []
    data["segments"] = [{"id": uid(), "name": name} for name in DEFAULT_SEGMENT_NAMES]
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
