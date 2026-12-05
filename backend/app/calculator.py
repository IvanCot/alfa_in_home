"""Deterministic KPI calculator following CALCULATION_RULES.md using exact Decimal math."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from .models import KpiDelta, KpiMetrics

GROSS_SAVING_DISCLAIMER = (
    "Условная валовая экономия трудозатрат (не ROI и не чистая экономия): "
    "не учтены затраты на разработку, API, лицензии, инфраструктуру, сопровождение и контроль качества."
)


@dataclass(frozen=True)
class ExactKpiBundle:
    """Internal exact Decimal representation alongside serializable KpiMetrics."""

    active_minutes: Decimal
    waiting_minutes: Decimal
    cycle_minutes: Decimal
    monthly_labor_hours: Decimal
    monthly_labor_cost_rub: Decimal
    metrics: KpiMetrics


def _fmt(val: Decimal, places: int = 2) -> str:
    """Format Decimal cleanly for formula trace display without trailing noise."""
    normalized = val.normalize()
    if normalized == normalized.to_integral():
        return str(normalized.to_integral())
    rounded = round(val, places)
    s = f"{rounded:.{places}f}".rstrip("0").rstrip(".")
    return s


def calculate_kpis_exact(
    steps: list[dict[str, Any]],
    monthly_volume: int,
    hourly_cost_rub: float | int | Decimal,
) -> ExactKpiBundle:
    """Calculate As-Is or To-Be KPIs without intermediate rounding."""
    active_dec = sum((Decimal(str(step["processing_min"])) for step in steps), Decimal("0"))
    waiting_dec = sum((Decimal(str(step["waiting_min"])) for step in steps), Decimal("0"))
    cycle_dec = active_dec + waiting_dec

    volume_dec = Decimal(int(monthly_volume))
    rate_dec = Decimal(str(hourly_cost_rub))

    hours_dec = (volume_dec * active_dec) / Decimal("60")
    cost_dec = hours_dec * rate_dec

    proc_parts = " + ".join(_fmt(Decimal(str(s["processing_min"])), 4) for s in steps) or "0"
    wait_parts = " + ".join(_fmt(Decimal(str(s["waiting_min"])), 4) for s in steps) or "0"

    formula_traces = {
        "active_minutes": f"sum(processing_min) = {proc_parts} = {_fmt(active_dec, 4)} мин",
        "waiting_minutes": f"sum(waiting_min) = {wait_parts} = {_fmt(waiting_dec, 4)} мин",
        "cycle_minutes": (
            f"active + waiting = {_fmt(active_dec, 4)} + {_fmt(waiting_dec, 4)} = {_fmt(cycle_dec, 4)} мин"
        ),
        "monthly_labor_hours": (
            f"N × active / 60 = {monthly_volume} × {_fmt(active_dec, 4)} / 60 = {_fmt(hours_dec, 4)} ч/мес"
        ),
        "monthly_labor_cost_rub": (
            f"hours × rate = {_fmt(hours_dec, 4)} × {_fmt(rate_dec, 2)} = {_fmt(cost_dec, 2)} ₽/мес"
        ),
    }

    metrics = KpiMetrics(
        active_minutes=float(active_dec),
        waiting_minutes=float(waiting_dec),
        cycle_minutes=float(cycle_dec),
        monthly_labor_hours=float(hours_dec),
        monthly_labor_cost_rub=float(cost_dec),
        formula_traces=formula_traces,
    )
    return ExactKpiBundle(
        active_minutes=active_dec,
        waiting_minutes=waiting_dec,
        cycle_minutes=cycle_dec,
        monthly_labor_hours=hours_dec,
        monthly_labor_cost_rub=cost_dec,
        metrics=metrics,
    )


def calculate_kpis(
    steps: list[dict[str, Any]],
    monthly_volume: int,
    hourly_cost_rub: float | int | Decimal,
) -> KpiMetrics:
    """Public wrapper returning serializable KpiMetrics."""
    return calculate_kpis_exact(steps, monthly_volume, hourly_cost_rub).metrics


def calculate_delta_exact(as_is: ExactKpiBundle, to_be: ExactKpiBundle) -> KpiDelta:
    """Compute exact comparison deltas (supports negative deltas and zero-denominator guards)."""
    active_saved = as_is.active_minutes - to_be.active_minutes
    waiting_saved = as_is.waiting_minutes - to_be.waiting_minutes
    cycle_saved = as_is.cycle_minutes - to_be.cycle_minutes
    hours_saved = as_is.monthly_labor_hours - to_be.monthly_labor_hours
    cost_saved = as_is.monthly_labor_cost_rub - to_be.monthly_labor_cost_rub

    active_pct: float | None = None
    if as_is.active_minutes > Decimal("0"):
        active_pct = float((active_saved / as_is.active_minutes) * Decimal("100"))

    cycle_pct: float | None = None
    if as_is.cycle_minutes > Decimal("0"):
        cycle_pct = float((cycle_saved / as_is.cycle_minutes) * Decimal("100"))

    return KpiDelta(
        active_saved_per_case_min=float(active_saved),
        waiting_saved_per_case_min=float(waiting_saved),
        cycle_saved_per_case_min=float(cycle_saved),
        monthly_labor_hours_saved=float(hours_saved),
        gross_labor_saving_rub_per_month=float(cost_saved),
        active_reduction_percent=active_pct,
        cycle_reduction_percent=cycle_pct,
        disclaimer=GROSS_SAVING_DISCLAIMER,
    )


def step_monthly_cost_rub(
    processing_min: float | int | Decimal,
    monthly_volume: int,
    hourly_cost_rub: float | int | Decimal,
) -> float:
    """Compute monthly labor cost in RUB for a single step."""
    proc_dec = Decimal(str(processing_min))
    vol_dec = Decimal(int(monthly_volume))
    rate_dec = Decimal(str(hourly_cost_rub))
    cost = (vol_dec * proc_dec / Decimal("60")) * rate_dec
    return float(cost)
