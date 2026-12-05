"""Pydantic v2 data models for validation, KPI calculation, and To-Be evaluation."""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field


class ValidationIssue(BaseModel):
    """Single schema or logical validation finding."""

    code: str
    path: str
    message: str
    severity: Literal["error", "warning"] = "error"


class ValidationReport(BaseModel):
    """Structured validation outcome with clear errors, warnings, and graph counts."""

    valid: bool
    errors: list[ValidationIssue] = Field(default_factory=list)
    warnings: list[ValidationIssue] = Field(default_factory=list)
    step_count: int = 0
    edge_count: int = 0


class ComparisonContext(BaseModel):
    """Shared scenario context applied identically to As-Is and To-Be."""

    monthly_volume: Optional[int] = Field(default=None, ge=1)
    hourly_cost_rub: Optional[float] = Field(default=None, ge=0)


class KpiMetrics(BaseModel):
    """Deterministic KPI totals and formula traces for one state (As-Is or To-Be)."""

    active_minutes: float
    waiting_minutes: float
    cycle_minutes: float
    monthly_labor_hours: float
    monthly_labor_cost_rub: float
    formula_traces: dict[str, str] = Field(default_factory=dict)


class KpiDelta(BaseModel):
    """Comparison metrics between As-Is and To-Be under the same comparison context."""

    active_saved_per_case_min: float
    waiting_saved_per_case_min: float
    cycle_saved_per_case_min: float
    monthly_labor_hours_saved: float
    gross_labor_saving_rub_per_month: float
    active_reduction_percent: Optional[float] = None
    cycle_reduction_percent: Optional[float] = None
    disclaimer: str


class StepEvaluation(BaseModel):
    """Combined As-Is and To-Be view for a single step in the process."""

    step_id: str
    name: str
    role: str
    action_type: str
    automation_policy: str
    error_rate: Optional[float] = None
    description: Optional[str] = None
    next_steps: list[str] = Field(default_factory=list)
    as_is_processing_min: float
    as_is_waiting_min: float
    to_be_processing_min: float
    to_be_waiting_min: float
    processing_delta_min: float
    waiting_delta_min: float
    as_is_monthly_cost_rub: float
    to_be_monthly_cost_rub: float
    monthly_cost_delta_rub: float
    technology: Optional[str] = None
    rationale: Optional[str] = None
    processing_assumption: Optional[str] = None
    waiting_assumption: Optional[str] = None
    human_control: Optional[str] = None
    is_modified: bool = False


class ContextSummary(BaseModel):
    """Effective vs. original volume and hourly cost used in calculation."""

    original_monthly_volume: int
    original_hourly_cost_rub: float
    effective_monthly_volume: int
    effective_hourly_cost_rub: float
    is_overridden: bool


class EvaluationResult(BaseModel):
    """Full immutable As-Is vs. To-Be evaluation output."""

    process_id: str
    process_name: str
    scenario_id: Optional[str] = None
    scenario_name: Optional[str] = None
    scenario_note: Optional[str] = None
    context: ContextSummary
    as_is_kpis: KpiMetrics
    to_be_kpis: KpiMetrics
    delta: KpiDelta
    steps: list[StepEvaluation]
    warnings: list[ValidationIssue] = Field(default_factory=list)


class ProblemSignal(BaseModel):
    """Diagnostic signal detected from process metrics and thresholds."""

    code: str
    severity: Literal["high", "medium", "low"]
    category: Literal["active_time", "waiting_queue", "error_rate", "cost", "routine_manual"]
    title: str
    fact: str
    threshold_rule: str


class TechnologyAlternative(BaseModel):
    """Evaluated technology candidate (selected, acceptable, or rejected with reason)."""

    technology: str
    verdict: Literal["selected", "rejected", "acceptable"]
    reason: str


class StepRecommendation(BaseModel):
    """Explainable optimization recommendation and guardrails for a single step."""

    step_id: str
    step_name: str
    role: str
    action_type: str
    automation_policy: str
    facts: list[str] = Field(default_factory=list)
    signals: list[ProblemSignal] = Field(default_factory=list)
    recommended_technology: str
    rationale: str
    alternatives: list[TechnologyAlternative] = Field(default_factory=list)
    constraints: list[str] = Field(default_factory=list)
    risks: list[str] = Field(default_factory=list)
    human_control: Optional[str] = None
    suggested_processing_factor: Optional[float] = None
    processing_assumption: Optional[str] = None
    suggested_waiting_factor: Optional[float] = None
    waiting_assumption: Optional[str] = None
    is_already_automated: bool = False
    action_needed: bool = False


class ScenarioPreset(BaseModel):
    """Named To-Be scenario preset paired with its verified evaluation."""

    key: str
    label: str
    description: str
    scenario: dict[str, Any]
    evaluation: EvaluationResult


class AnalysisModeInfo(BaseModel):
    """Transparent disclosure of deterministic vs. hybrid LLM mode and guardrails."""

    mode: Literal["deterministic", "hybrid_llm"]
    llm_requested: bool = False
    llm_model: Optional[str] = None
    fallback_reason: Optional[str] = None
    guardrails_triggered: list[str] = Field(default_factory=list)


class AnalysisResult(BaseModel):
    """Full explainable process analysis, recommendations, and validated To-Be presets."""

    process_id: str
    process_name: str
    overall_verdict: Literal["optimization_recommended", "organizational_only", "no_changes_needed"]
    optimization_recommended: bool
    executive_summary: str
    methodology_thresholds: dict[str, Any]
    step_recommendations: list[StepRecommendation]
    scenarios: list[ScenarioPreset]
    mode_info: AnalysisModeInfo


class ChatMessage(BaseModel):
    """Single message in process chat."""

    role: Literal["user", "assistant"]
    content: str


class ChatResponse(BaseModel):
    """Reply from process chat with active mode disclosure."""

    reply: str
    mode_info: AnalysisModeInfo
