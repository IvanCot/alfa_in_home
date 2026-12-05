"""Immutable To-Be scenario evaluation engine preserving As-Is snapshot and graph topology."""

from __future__ import annotations

import copy
from decimal import Decimal
from typing import Any, Optional

from .calculator import calculate_delta_exact, calculate_kpis_exact, step_monthly_cost_rub
from .models import (
    ContextSummary,
    EvaluationResult,
    StepEvaluation,
    ValidationIssue,
    ValidationReport,
)
from .validator import validate_process, validate_to_be_scenario


def _resolve_comparison_context(
    as_is_process: dict[str, Any],
    scenario: Optional[dict[str, Any]],
    override_context: Optional[dict[str, Any]],
) -> tuple[Optional[ContextSummary], list[ValidationIssue]]:
    """Resolve effective monthly_volume and hourly_cost_rub without mutating As-Is."""
    orig_vol = int(as_is_process["monthly_volume"])
    orig_rate = float(Decimal(str(as_is_process["hourly_cost_rub"])))

    eff_vol: Any = orig_vol
    eff_rate: Any = as_is_process["hourly_cost_rub"]

    scenario_ctx = scenario.get("comparison_context") if isinstance(scenario, dict) else None
    if isinstance(scenario_ctx, dict):
        if scenario_ctx.get("monthly_volume") is not None:
            eff_vol = scenario_ctx["monthly_volume"]
        if scenario_ctx.get("hourly_cost_rub") is not None:
            eff_rate = scenario_ctx["hourly_cost_rub"]

    if isinstance(override_context, dict):
        if override_context.get("monthly_volume") is not None:
            eff_vol = override_context["monthly_volume"]
        if override_context.get("hourly_cost_rub") is not None:
            eff_rate = override_context["hourly_cost_rub"]

    errors: list[ValidationIssue] = []
    if not isinstance(eff_vol, int) or isinstance(eff_vol, bool) or eff_vol < 1:
        errors.append(
            ValidationIssue(
                code="INVALID_COMPARISON_VOLUME",
                path="comparison_context.monthly_volume",
                message="`comparison_context.monthly_volume` должен быть целым числом >= 1.",
            )
        )
    if not isinstance(eff_rate, (int, float)) or isinstance(eff_rate, bool) or eff_rate < 0:
        errors.append(
            ValidationIssue(
                code="INVALID_COMPARISON_RATE",
                path="comparison_context.hourly_cost_rub",
                message="`comparison_context.hourly_cost_rub` должен быть числом >= 0.",
            )
        )

    if errors:
        return None, errors

    eff_rate_dec = Decimal(str(eff_rate))
    orig_rate_dec = Decimal(str(as_is_process["hourly_cost_rub"]))
    is_overridden = eff_vol != orig_vol or eff_rate_dec != orig_rate_dec

    return (
        ContextSummary(
            original_monthly_volume=orig_vol,
            original_hourly_cost_rub=orig_rate,
            effective_monthly_volume=eff_vol,
            effective_hourly_cost_rub=float(eff_rate_dec),
            is_overridden=is_overridden,
        ),
        [],
    )


def evaluate_process_and_scenario(
    raw_process: dict[str, Any],
    raw_scenario: Optional[dict[str, Any]] = None,
    comparison_context: Optional[dict[str, Any]] = None,
) -> tuple[ValidationReport, Optional[EvaluationResult]]:
    """Validate As-Is (+ optional To-Be scenario) and compute immutable comparison metrics."""
    process_snapshot = copy.deepcopy(raw_process)
    scenario_snapshot = copy.deepcopy(raw_scenario) if raw_scenario is not None else None
    context_snapshot = copy.deepcopy(comparison_context) if comparison_context is not None else None

    proc_report = validate_process(process_snapshot)
    if not proc_report.valid:
        return proc_report, None

    all_warnings = list(proc_report.warnings)

    if scenario_snapshot is not None:
        scen_report = validate_to_be_scenario(process_snapshot, scenario_snapshot)
        all_warnings.extend(scen_report.warnings)
        if not scen_report.valid:
            combined = ValidationReport(
                valid=False,
                errors=scen_report.errors,
                warnings=all_warnings,
                step_count=proc_report.step_count,
                edge_count=proc_report.edge_count,
            )
            return combined, None

    ctx_summary, ctx_errors = _resolve_comparison_context(
        process_snapshot, scenario_snapshot, context_snapshot
    )
    if ctx_errors or ctx_summary is None:
        return (
            ValidationReport(
                valid=False,
                errors=ctx_errors,
                warnings=all_warnings,
                step_count=proc_report.step_count,
                edge_count=proc_report.edge_count,
            ),
            None,
        )

    override_by_step: dict[str, dict[str, Any]] = {}
    if scenario_snapshot is not None:
        for ov in scenario_snapshot.get("step_overrides", []):
            override_by_step[ov["step_id"]] = ov

    as_is_steps: list[dict[str, Any]] = process_snapshot["steps"]
    to_be_steps: list[dict[str, Any]] = []
    step_evals: list[StepEvaluation] = []

    eff_vol = ctx_summary.effective_monthly_volume
    eff_rate_dec = Decimal(str(ctx_summary.effective_hourly_cost_rub))

    for step in as_is_steps:
        sid = step["step_id"]
        orig_proc_dec = Decimal(str(step["processing_min"]))
        orig_wait_dec = Decimal(str(step["waiting_min"]))

        ov = override_by_step.get(sid)
        to_be_proc_dec = orig_proc_dec
        to_be_wait_dec = orig_wait_dec
        technology: str | None = None
        rationale: str | None = None
        proc_assumption: str | None = None
        wait_assumption: str | None = None
        human_control: str | None = None
        is_modified = False

        if ov is not None:
            is_modified = True
            technology = ov.get("technology")
            rationale = ov.get("rationale")
            proc_assumption = ov.get("processing_assumption")
            wait_assumption = ov.get("waiting_assumption")
            human_control = ov.get("human_control")

            if "processing_min" in ov:
                to_be_proc_dec = Decimal(str(ov["processing_min"]))
            elif "processing_factor" in ov:
                to_be_proc_dec = orig_proc_dec * Decimal(str(ov["processing_factor"]))

            if "waiting_min" in ov:
                to_be_wait_dec = Decimal(str(ov["waiting_min"]))
            elif "waiting_factor" in ov:
                to_be_wait_dec = orig_wait_dec * Decimal(str(ov["waiting_factor"]))

        to_be_step = copy.deepcopy(step)
        to_be_step["processing_min"] = float(to_be_proc_dec)
        to_be_step["waiting_min"] = float(to_be_wait_dec)
        to_be_steps.append(to_be_step)

        as_is_step_cost = step_monthly_cost_rub(orig_proc_dec, eff_vol, eff_rate_dec)
        to_be_step_cost = step_monthly_cost_rub(to_be_proc_dec, eff_vol, eff_rate_dec)

        step_evals.append(
            StepEvaluation(
                step_id=sid,
                name=step["name"],
                role=step["role"],
                action_type=step["action_type"],
                automation_policy=step["automation_policy"],
                error_rate=step.get("error_rate"),
                description=step.get("description"),
                next_steps=list(step["next_steps"]),
                as_is_processing_min=float(orig_proc_dec),
                as_is_waiting_min=float(orig_wait_dec),
                to_be_processing_min=float(to_be_proc_dec),
                to_be_waiting_min=float(to_be_wait_dec),
                processing_delta_min=float(orig_proc_dec - to_be_proc_dec),
                waiting_delta_min=float(orig_wait_dec - to_be_wait_dec),
                as_is_monthly_cost_rub=as_is_step_cost,
                to_be_monthly_cost_rub=to_be_step_cost,
                monthly_cost_delta_rub=as_is_step_cost - to_be_step_cost,
                technology=technology,
                rationale=rationale,
                processing_assumption=proc_assumption,
                waiting_assumption=wait_assumption,
                human_control=human_control,
                is_modified=is_modified,
            )
        )

    as_is_bundle = calculate_kpis_exact(as_is_steps, eff_vol, eff_rate_dec)
    to_be_bundle = calculate_kpis_exact(to_be_steps, eff_vol, eff_rate_dec)
    delta = calculate_delta_exact(as_is_bundle, to_be_bundle)

    result = EvaluationResult(
        process_id=process_snapshot["process_id"],
        process_name=process_snapshot["name"],
        scenario_id=scenario_snapshot.get("scenario_id") if scenario_snapshot else None,
        scenario_name=scenario_snapshot.get("name") if scenario_snapshot else None,
        scenario_note=scenario_snapshot.get("note") if scenario_snapshot else None,
        context=ctx_summary,
        as_is_kpis=as_is_bundle.metrics,
        to_be_kpis=to_be_bundle.metrics,
        delta=delta,
        steps=step_evals,
        warnings=all_warnings,
    )

    valid_report = ValidationReport(
        valid=True,
        errors=[],
        warnings=all_warnings,
        step_count=proc_report.step_count,
        edge_count=proc_report.edge_count,
    )
    return valid_report, result
