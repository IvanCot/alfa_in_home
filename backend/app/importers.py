"""CSV importer converting tabular step definitions into schema-validated linear process JSON."""

from __future__ import annotations

import csv
import io
from typing import Any, Optional

from .models import ValidationIssue, ValidationReport
from .validator import validate_process


def _parse_float(raw: Any, field_name: str, row_idx: int, errors: list[ValidationIssue]) -> Optional[float]:
    text = str(raw).strip().replace(",", ".")
    if not text:
        return None
    try:
        return float(text)
    except ValueError:
        errors.append(
            ValidationIssue(
                code="CSV_INVALID_NUMBER",
                path=f"steps[{row_idx}].{field_name}",
                message=f"Строка {row_idx + 1}: некорректное число в колонке `{field_name}` ('{raw}').",
            )
        )
        return None


def parse_csv_to_process(
    csv_text: str,
    process_id: str = "P_CSV",
    name: str = "Импортированный процесс (CSV)",
    monthly_volume: int = 100,
    hourly_cost_rub: float = 1200.0,
) -> tuple[Optional[dict[str, Any]], ValidationReport]:
    """Parse CSV text (comma or semicolon separated) into a validated As-Is process dict."""
    cleaned = csv_text.lstrip("\ufeff").strip()
    if not cleaned:
        return None, ValidationReport(
            valid=False,
            errors=[
                ValidationIssue(
                    code="CSV_EMPTY",
                    path="$",
                    message="CSV-файл пуст. Добавьте строку заголовков и хотя бы один этап.",
                )
            ],
        )

    first_line = cleaned.splitlines()[0]
    delimiter = ";" if first_line.count(";") >= first_line.count(",") and ";" in first_line else ","

    reader = csv.DictReader(io.StringIO(cleaned), delimiter=delimiter)
    if not reader.fieldnames:
        return None, ValidationReport(
            valid=False,
            errors=[
                ValidationIssue(
                    code="CSV_NO_HEADER",
                    path="$",
                    message="Не удалось распознать заголовки колонок CSV.",
                )
            ],
        )

    rows = [
        {str(k).strip().lower(): (v.strip() if isinstance(v, str) else "") for k, v in row.items() if k is not None}
        for row in reader
    ]
    rows = [r for r in rows if any(val != "" for val in r.values())]

    if not rows:
        return None, ValidationReport(
            valid=False,
            errors=[
                ValidationIssue(
                    code="CSV_NO_ROWS",
                    path="steps",
                    message="В CSV присутствуют только заголовки, но нет ни одной строки этапа.",
                )
            ],
        )

    parse_errors: list[ValidationIssue] = []
    pre_ids = [r.get("step_id") or f"s{i + 1}" for i, r in enumerate(rows)]
    has_next_col = any("next_steps" in r for r in rows)

    steps: list[dict[str, Any]] = []
    for idx, row in enumerate(rows):
        sid = pre_ids[idx]
        proc_val = _parse_float(row.get("processing_min", ""), "processing_min", idx, parse_errors)
        wait_val = _parse_float(row.get("waiting_min", ""), "waiting_min", idx, parse_errors)

        step: dict[str, Any] = {
            "step_id": sid,
            "name": row.get("name", ""),
            "role": row.get("role", ""),
            "action_type": row.get("action_type", ""),
            "processing_min": proc_val if proc_val is not None else -999,  # triggers schema/parse error
            "waiting_min": wait_val if wait_val is not None else -999,
            "automation_policy": row.get("automation_policy", ""),
            "next_steps": [],
        }

        if row.get("processing_min", "") == "":
            parse_errors.append(
                ValidationIssue(
                    code="CSV_MISSING_VALUE",
                    path=f"steps[{idx}].processing_min",
                    message=f"Строка {idx + 1}: не заполнено обязательное поле `processing_min`.",
                )
            )
        if row.get("waiting_min", "") == "":
            parse_errors.append(
                ValidationIssue(
                    code="CSV_MISSING_VALUE",
                    path=f"steps[{idx}].waiting_min",
                    message=f"Строка {idx + 1}: не заполнено обязательное поле `waiting_min`.",
                )
            )

        err_raw = row.get("error_rate", "")
        if err_raw != "":
            err_val = _parse_float(err_raw, "error_rate", idx, parse_errors)
            if err_val is not None:
                step["error_rate"] = err_val

        desc = row.get("description", "")
        if desc:
            step["description"] = desc

        if has_next_col and row.get("next_steps", "") != "":
            raw_next = row["next_steps"]
            if raw_next in {"[]", "-", "none", "NONE"}:
                step["next_steps"] = []
            else:
                step["next_steps"] = [x.strip() for x in raw_next.replace("|", ",").split(",") if x.strip()]
        elif not has_next_col:
            step["next_steps"] = [pre_ids[idx + 1]] if idx < len(rows) - 1 else []
        else:
            # Explicit next_steps column exists and cell is empty: last row -> [], otherwise -> [] (caught by linear validation if not last)
            step["next_steps"] = []

        steps.append(step)

    if parse_errors:
        return None, ValidationReport(valid=False, errors=parse_errors, step_count=len(steps))

    process_dict: dict[str, Any] = {
        "process_id": process_id.strip() or "P_CSV",
        "name": name.strip() or "Импортированный процесс (CSV)",
        "monthly_volume": int(monthly_volume),
        "hourly_cost_rub": float(hourly_cost_rub),
        "steps": steps,
    }
    report = validate_process(process_dict)
    return process_dict, report
