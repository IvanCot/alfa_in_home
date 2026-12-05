"""Strict JSON Schema (Draft 2020-12) and logical validation for As-Is processes and To-Be scenarios."""

from __future__ import annotations

from decimal import Decimal, InvalidOperation
from typing import Any

from jsonschema import ValidationError

from .models import ValidationIssue, ValidationReport
from .schemas_loader import get_process_validator, get_to_be_validator


def _format_path(error: ValidationError) -> str:
    """Convert a jsonschema error path deque into readable dotted/indexed notation."""
    parts: list[str] = []
    for item in error.absolute_path:
        if isinstance(item, int):
            if parts:
                parts[-1] = f"{parts[-1]}[{item}]"
            else:
                parts.append(f"[{item}]")
        else:
            parts.append(str(item))
    return ".".join(parts) if parts else "$"


def _translate_schema_error(error: ValidationError) -> tuple[str, str, str]:
    """Translate a jsonschema ValidationError into (code, path, russian_message)."""
    path = _format_path(error)
    validator = error.validator
    val = error.validator_value

    if validator == "required":
        missing = error.message.split("'")[1] if "'" in error.message else "обязательное поле"
        full_path = f"{path}.{missing}" if path != "$" else missing
        return (
            "SCHEMA_REQUIRED",
            full_path,
            f"Отсутствует обязательное поле `{missing}` (путь: {path}).",
        )
    if validator == "additionalProperties":
        return (
            "SCHEMA_ADDITIONAL_PROPERTY",
            path,
            f"Обнаружено недопустимое лишнее поле в `{path}`: {error.message}",
        )
    if validator == "type":
        return (
            "SCHEMA_TYPE",
            path,
            f"Поле `{path}` имеет неверный тип данных: ожидается `{val}`.",
        )
    if validator == "minimum":
        return (
            "SCHEMA_MINIMUM",
            path,
            f"Поле `{path}` должно быть >= {val} (получено: {error.instance!r}).",
        )
    if validator == "maximum":
        return (
            "SCHEMA_MAXIMUM",
            path,
            f"Поле `{path}` должно быть <= {val} (получено: {error.instance!r}).",
        )
    if validator == "minLength":
        return (
            "SCHEMA_MIN_LENGTH",
            path,
            f"Строковое поле `{path}` не должно быть пустым (минимум {val} симв.).",
        )
    if validator == "minItems":
        return (
            "SCHEMA_MIN_ITEMS",
            path,
            f"Список `{path}` должен содержать не менее {val} элемента(ов).",
        )
    if validator == "maxItems":
        return (
            "SCHEMA_MAX_ITEMS",
            path,
            f"Список `{path}` не может содержать более {val} элементов.",
        )
    if validator == "uniqueItems":
        return (
            "SCHEMA_UNIQUE_ITEMS",
            path,
            f"Элементы списка `{path}` должны быть уникальными.",
        )
    if validator == "enum":
        allowed = ", ".join(str(x) for x in val)
        return (
            "SCHEMA_ENUM",
            path,
            f"Недопустимое значение `{error.instance!r}` в `{path}`. Допустимые: {allowed}.",
        )
    return (
        "SCHEMA_VALIDATION_ERROR",
        path,
        f"Ошибка схемы в `{path}`: {error.message}",
    )


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _to_decimal(value: Any) -> Decimal | None:
    if not _is_number(value):
        return None
    try:
        return Decimal(str(value))
    except InvalidOperation:
        return None


def _deduplicate_issues(issues: list[ValidationIssue]) -> list[ValidationIssue]:
    seen: set[tuple[str, str, str]] = set()
    result: list[ValidationIssue] = []
    for issue in issues:
        key = (issue.code, issue.path, issue.message)
        if key not in seen:
            seen.add(key)
            result.append(issue)
    return result


def validate_process(raw_process: Any) -> ValidationReport:
    """Validate an As-Is process against process.schema.json and linear graph rules."""
    errors: list[ValidationIssue] = []
    warnings: list[ValidationIssue] = []

    if not isinstance(raw_process, dict):
        errors.append(
            ValidationIssue(
                code="INVALID_ROOT_TYPE",
                path="$",
                message="Входной JSON процесса должен быть объектом (словарём).",
            )
        )
        return ValidationReport(valid=False, errors=errors, warnings=warnings)

    validator = get_process_validator()
    for err in sorted(validator.iter_errors(raw_process), key=lambda e: list(e.absolute_path)):
        code, path, message = _translate_schema_error(err)
        errors.append(ValidationIssue(code=code, path=path, message=message))

    steps = raw_process.get("steps")
    step_count = 0
    edge_count = 0

    if isinstance(steps, list):
        step_count = len(steps)
        step_ids: list[str] = []
        seen_ids: set[str] = set()

        for idx, step in enumerate(steps):
            if not isinstance(step, dict):
                continue
            sid = step.get("step_id")
            if isinstance(sid, str) and sid:
                if sid in seen_ids:
                    errors.append(
                        ValidationIssue(
                            code="DUPLICATE_STEP_ID",
                            path=f"steps[{idx}].step_id",
                            message=f"Дублирующийся `step_id`: '{sid}'. Идентификаторы шагов должны быть уникальны.",
                        )
                    )
                else:
                    seen_ids.add(sid)
                step_ids.append(sid)
            else:
                step_ids.append("")

            if step.get("role") == "Сервис":
                warnings.append(
                    ValidationIssue(
                        code="SERVICE_ROLE_TIMING_NOTE",
                        path=f"steps[{idx}].role",
                        message=(
                            f"Шаг '{sid or idx}' имеет роль `Сервис`: в учебном калькуляторе его активные минуты "
                            "учитываются на общих основаниях (в реальной экономике машинное время и труд сотрудников разделяют)."
                        ),
                        severity="warning",
                    )
                )

        valid_id_set = {sid for sid in step_ids if sid}

        for idx, step in enumerate(steps):
            if not isinstance(step, dict):
                continue
            sid = step.get("step_id", f"#{idx}")
            next_steps = step.get("next_steps")
            if not isinstance(next_steps, list):
                continue

            for target in next_steps:
                if isinstance(target, str) and target in valid_id_set:
                    edge_count += 1
                else:
                    errors.append(
                        ValidationIssue(
                            code="UNKNOWN_NEXT_STEP",
                            path=f"steps[{idx}].next_steps",
                            message=f"Шаг '{sid}' ссылается на несуществующий `next_steps` '{target}'.",
                        )
                    )

            # Strict linear order checks (only flag when targets are valid or structural mismatch exists)
            is_last = idx == len(steps) - 1
            if is_last:
                if len(next_steps) != 0:
                    errors.append(
                        ValidationIssue(
                            code="NON_LINEAR_CHAIN",
                            path=f"steps[{idx}].next_steps",
                            message=(
                                f"Последний шаг '{sid}' не должен иметь исходящих связей (`next_steps` должен быть `[]`), "
                                f"получено: {next_steps}."
                            ),
                        )
                    )
            else:
                expected_next = steps[idx + 1].get("step_id") if isinstance(steps[idx + 1], dict) else None
                if len(next_steps) > 1:
                    errors.append(
                        ValidationIssue(
                            code="NON_LINEAR_CHAIN",
                            path=f"steps[{idx}].next_steps",
                            message=(
                                f"Шаг '{sid}' содержит ветвление ({len(next_steps)} связей). "
                                "В базовом MVP поддерживаются только линейные процессы без ветвлений."
                            ),
                        )
                    )
                elif len(next_steps) == 0:
                    errors.append(
                        ValidationIssue(
                            code="NON_LINEAR_CHAIN",
                            path=f"steps[{idx}].next_steps",
                            message=(
                                f"Промежуточный шаг '{sid}' не имеет следующего шага (`next_steps` пуст), "
                                f"ожидалась ссылка на '{expected_next}'."
                            ),
                        )
                    )
                elif expected_next and next_steps[0] in valid_id_set and next_steps[0] != expected_next:
                    if next_steps[0] == sid:
                        detail = f"обнаружена петля на самого себя ('{sid}')"
                    else:
                        detail = f"указан '{next_steps[0]}' вместо следующего по порядку '{expected_next}'"
                    errors.append(
                        ValidationIssue(
                            code="NON_LINEAR_CHAIN",
                            path=f"steps[{idx}].next_steps",
                            message=(
                                f"Нарушена линейная последовательность на шаге '{sid}': {detail}."
                            ),
                        )
                    )

    errors = _deduplicate_issues(errors)
    warnings = _deduplicate_issues(warnings)
    return ValidationReport(
        valid=len(errors) == 0,
        errors=errors,
        warnings=warnings,
        step_count=step_count,
        edge_count=edge_count,
    )


def validate_to_be_scenario(raw_process: dict[str, Any], raw_scenario: Any) -> ValidationReport:
    """Validate a To-Be scenario against to_be.schema.json and all TO_BE_RULES.md constraints."""
    errors: list[ValidationIssue] = []
    warnings: list[ValidationIssue] = []

    if not isinstance(raw_scenario, dict):
        errors.append(
            ValidationIssue(
                code="INVALID_ROOT_TYPE",
                path="$",
                message="Сценарий To-Be должен быть JSON-объектом.",
            )
        )
        return ValidationReport(valid=False, errors=errors, warnings=warnings)

    steps = raw_process.get("steps", []) if isinstance(raw_process, dict) else []
    step_by_id: dict[str, dict[str, Any]] = {
        s["step_id"]: s for s in steps if isinstance(s, dict) and isinstance(s.get("step_id"), str)
    }

    # Pre-check step_overrides explicitly for clean messages on mutual exclusion and assumptions
    overrides = raw_scenario.get("step_overrides")
    suppressed_schema_paths: set[tuple[str, str]] = set()

    if isinstance(overrides, list):
        seen_override_ids: set[str] = set()
        for idx, ov in enumerate(overrides):
            if not isinstance(ov, dict):
                continue
            ov_path = f"step_overrides[{idx}]"
            sid = ov.get("step_id")

            # Mutual exclusion: processing_min vs processing_factor (P11)
            if "processing_min" in ov and "processing_factor" in ov:
                errors.append(
                    ValidationIssue(
                        code="CONFLICTING_PROCESSING_OVERRIDE",
                        path=ov_path,
                        message=(
                            f"Шаг '{sid or idx}': нельзя одновременно задавать `processing_min` и `processing_factor`."
                        ),
                    )
                )
                suppressed_schema_paths.add((ov_path, "not"))

            # Mutual exclusion: waiting_min vs waiting_factor
            if "waiting_min" in ov and "waiting_factor" in ov:
                errors.append(
                    ValidationIssue(
                        code="CONFLICTING_WAITING_OVERRIDE",
                        path=ov_path,
                        message=(
                            f"Шаг '{sid or idx}': нельзя одновременно задавать `waiting_min` и `waiting_factor`."
                        ),
                    )
                )
                suppressed_schema_paths.add((ov_path, "not"))

            # Required assumptions when times/factors are provided
            has_proc_change = "processing_min" in ov or "processing_factor" in ov
            proc_assumption = ov.get("processing_assumption")
            if has_proc_change and (not isinstance(proc_assumption, str) or not proc_assumption.strip()):
                errors.append(
                    ValidationIssue(
                        code="MISSING_PROCESSING_ASSUMPTION",
                        path=f"{ov_path}.processing_assumption",
                        message=(
                            f"Шаг '{sid or idx}': при изменении `processing_min` или задании `processing_factor` "
                            "обязательно укажите объяснение в `processing_assumption`."
                        ),
                    )
                )
                suppressed_schema_paths.add((ov_path, "required"))

            has_wait_change = "waiting_min" in ov or "waiting_factor" in ov
            wait_assumption = ov.get("waiting_assumption")
            if has_wait_change and (not isinstance(wait_assumption, str) or not wait_assumption.strip()):
                errors.append(
                    ValidationIssue(
                        code="MISSING_WAITING_ASSUMPTION",
                        path=f"{ov_path}.waiting_assumption",
                        message=(
                            f"Шаг '{sid or idx}': при изменении `waiting_min` или задании `waiting_factor` "
                            "обязательно укажите отдельную гипотезу в `waiting_assumption`."
                        ),
                    )
                )
                suppressed_schema_paths.add((ov_path, "required"))

            # Duplicate and unknown step_id checks (P13)
            if isinstance(sid, str) and sid:
                if sid in seen_override_ids:
                    errors.append(
                        ValidationIssue(
                            code="DUPLICATE_STEP_OVERRIDE",
                            path=f"{ov_path}.step_id",
                            message=f"Шаг '{sid}' указан в `step_overrides` более одного раза.",
                        )
                    )
                else:
                    seen_override_ids.add(sid)

                orig_step = step_by_id.get(sid)
                if orig_step is None:
                    errors.append(
                        ValidationIssue(
                            code="UNKNOWN_STEP_ID",
                            path=f"{ov_path}.step_id",
                            message=f"Шаг '{sid}' из сценария To-Be отсутствует в исходном процессе As-Is.",
                        )
                    )
                else:
                    policy = orig_step.get("automation_policy")
                    tech = ov.get("technology")

                    # Policy enforcement: manual_only (P10)
                    if policy == "manual_only":
                        if isinstance(tech, str) and tech not in {"manual", "none"}:
                            errors.append(
                                ValidationIssue(
                                    code="MANUAL_ONLY_TECH_FORBIDDEN",
                                    path=f"{ov_path}.technology",
                                    message=(
                                        f"Шаг '{sid}' имеет политику `manual_only`: допустимы только технологии "
                                        f"`manual` или `none`, но указано `{tech}`."
                                    ),
                                )
                            )

                        orig_proc = _to_decimal(orig_step.get("processing_min"))
                        new_proc: Decimal | None = None
                        if "processing_min" in ov:
                            new_proc = _to_decimal(ov.get("processing_min"))
                        elif "processing_factor" in ov and orig_proc is not None:
                            factor = _to_decimal(ov.get("processing_factor"))
                            if factor is not None:
                                new_proc = orig_proc * factor

                        if orig_proc is not None and new_proc is not None and new_proc < orig_proc:
                            errors.append(
                                ValidationIssue(
                                    code="MANUAL_ONLY_PROCESSING_REDUCTION",
                                    path=ov_path,
                                    message=(
                                        f"Шаг '{sid}' имеет политику `manual_only`: сокращение активного времени "
                                        f"({orig_proc} -> {new_proc} мин) за счёт автоматизации недопустимо."
                                    ),
                                )
                            )

                    # Policy enforcement: human_review (P14)
                    if policy == "human_review" and isinstance(tech, str) and tech not in {"manual", "none"}:
                        human_ctrl = ov.get("human_control")
                        if not isinstance(human_ctrl, str) or not human_ctrl.strip():
                            errors.append(
                                ValidationIssue(
                                    code="HUMAN_REVIEW_MISSING_CONTROL",
                                    path=f"{ov_path}.human_control",
                                    message=(
                                        f"Шаг '{sid}' имеет политику `human_review`: при выборе технологии `{tech}` "
                                        "обязательно укажите механизм проверки человеком в `human_control`."
                                    ),
                                )
                            )

    # JSON Schema validation for to_be.schema.json
    validator = get_to_be_validator()
    for err in sorted(validator.iter_errors(raw_scenario), key=lambda e: list(e.absolute_path)):
        path = _format_path(err)
        if (path, err.validator) in suppressed_schema_paths:
            continue
        code, translated_path, message = _translate_schema_error(err)
        errors.append(ValidationIssue(code=code, path=translated_path, message=message))

    # Cross-check process_id (P13)
    expected_pid = raw_process.get("process_id") if isinstance(raw_process, dict) else None
    actual_pid = raw_scenario.get("process_id")
    if isinstance(expected_pid, str) and isinstance(actual_pid, str) and actual_pid != expected_pid:
        errors.append(
            ValidationIssue(
                code="PROCESS_ID_MISMATCH",
                path="process_id",
                message=(
                    f"`process_id` сценария ('{actual_pid}') не совпадает с исходным процессом ('{expected_pid}')."
                ),
            )
        )

    errors = _deduplicate_issues(errors)
    warnings = _deduplicate_issues(warnings)
    return ValidationReport(
        valid=len(errors) == 0,
        errors=errors,
        warnings=warnings,
        step_count=len(steps) if isinstance(steps, list) else 0,
        edge_count=max(len(steps) - 1, 0) if isinstance(steps, list) else 0,
    )
