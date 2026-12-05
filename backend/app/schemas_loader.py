"""Utilities for loading and caching JSON schemas, sample processes, and scenarios."""

from __future__ import annotations

import copy
import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator

ROOT_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT_DIR / "data"
SCHEMAS_DIR = DATA_DIR / "schemas"
PROCESSES_DIR = DATA_DIR / "processes"
SCENARIOS_DIR = DATA_DIR / "scenarios"
EXPECTED_DIR = DATA_DIR / "expected"


@lru_cache(maxsize=4)
def _load_json_cached(path_str: str) -> dict[str, Any]:
    path = Path(path_str)
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def get_process_schema() -> dict[str, Any]:
    """Return a copy of the official As-Is process JSON Schema (Draft 2020-12)."""
    return copy.deepcopy(_load_json_cached(str(SCHEMAS_DIR / "process.schema.json")))


def get_to_be_schema() -> dict[str, Any]:
    """Return a copy of the official To-Be scenario JSON Schema (Draft 2020-12)."""
    return copy.deepcopy(_load_json_cached(str(SCHEMAS_DIR / "to_be.schema.json")))


@lru_cache(maxsize=1)
def get_process_validator() -> Draft202012Validator:
    """Return a cached Draft 2020-12 validator for As-Is processes."""
    schema = _load_json_cached(str(SCHEMAS_DIR / "process.schema.json"))
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


@lru_cache(maxsize=1)
def get_to_be_validator() -> Draft202012Validator:
    """Return a cached Draft 2020-12 validator for To-Be scenarios."""
    schema = _load_json_cached(str(SCHEMAS_DIR / "to_be.schema.json"))
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


def list_sample_processes() -> list[dict[str, Any]]:
    """List available sample processes and whether they have a paired default scenario."""
    samples: list[dict[str, Any]] = []
    if not PROCESSES_DIR.exists():
        return samples
    for file_path in sorted(PROCESSES_DIR.glob("*.json")):
        data = copy.deepcopy(_load_json_cached(str(file_path)))
        pid = data.get("process_id", file_path.stem)
        scenario_path = SCENARIOS_DIR / f"scenario_{pid}_to_be.json"
        samples.append(
            {
                "process_id": pid,
                "name": data.get("name", pid),
                "description": data.get("description"),
                "step_count": len(data.get("steps", [])),
                "monthly_volume": data.get("monthly_volume"),
                "hourly_cost_rub": data.get("hourly_cost_rub"),
                "has_default_scenario": scenario_path.exists(),
            }
        )
    return samples


def load_sample_process(process_id: str) -> dict[str, Any] | None:
    """Load a sample process JSON by ID (e.g., 'P001'), or return None if missing."""
    candidate = PROCESSES_DIR / f"{process_id}.json"
    if not candidate.exists():
        return None
    return copy.deepcopy(_load_json_cached(str(candidate)))


def load_sample_scenario(process_id: str) -> dict[str, Any] | None:
    """Load the paired sample To-Be scenario for a process ID, or None if missing."""
    candidate = SCENARIOS_DIR / f"scenario_{process_id}_to_be.json"
    if not candidate.exists():
        return None
    return copy.deepcopy(_load_json_cached(str(candidate)))


def load_expected_metrics() -> dict[str, Any]:
    """Load reference expected public metrics for self-tests."""
    return copy.deepcopy(_load_json_cached(str(EXPECTED_DIR / "expected_public_metrics.json")))
