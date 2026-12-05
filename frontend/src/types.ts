export type ActionType =
  | "data_entry"
  | "document_analysis"
  | "rule_check"
  | "data_lookup"
  | "expert_judgment"
  | "approval"
  | "notification"
  | "reporting"
  | "other";

export type AutomationPolicy = "allow" | "human_review" | "manual_only";

export type TechnologyType =
  | "manual"
  | "rules_api"
  | "rpa"
  | "classic_ml"
  | "ocr_llm_human_review"
  | "llm_assistant"
  | "template_automation"
  | "none";

export interface ProcessStep {
  step_id: string;
  name: string;
  role: string;
  action_type: ActionType;
  processing_min: number;
  waiting_min: number;
  error_rate?: number;
  automation_policy: AutomationPolicy;
  next_steps: string[];
  description?: string;
}

export interface ProcessData {
  process_id: string;
  name: string;
  description?: string;
  monthly_volume: number;
  hourly_cost_rub: number;
  steps: ProcessStep[];
}

export interface ComparisonContext {
  monthly_volume?: number;
  hourly_cost_rub?: number;
}

export interface StepOverride {
  step_id: string;
  technology: TechnologyType;
  rationale: string;
  processing_min?: number;
  processing_factor?: number;
  waiting_min?: number;
  waiting_factor?: number;
  processing_assumption?: string;
  waiting_assumption?: string;
  human_control?: string;
}

export interface ToBeScenario {
  scenario_id: string;
  process_id: string;
  name: string;
  note?: string;
  comparison_context?: ComparisonContext;
  step_overrides: StepOverride[];
}

export interface ValidationIssue {
  code: string;
  path: string;
  message: string;
  severity: "error" | "warning";
}

export interface ValidationReport {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  step_count: number;
  edge_count: number;
}

export interface KpiMetrics {
  active_minutes: number;
  waiting_minutes: number;
  cycle_minutes: number;
  monthly_labor_hours: number;
  monthly_labor_cost_rub: number;
  formula_traces: Record<string, string>;
}

export interface KpiDelta {
  active_saved_per_case_min: number;
  waiting_saved_per_case_min: number;
  cycle_saved_per_case_min: number;
  monthly_labor_hours_saved: number;
  gross_labor_saving_rub_per_month: number;
  active_reduction_percent: number | null;
  cycle_reduction_percent: number | null;
  disclaimer: string;
}

export interface StepEvaluation {
  step_id: string;
  name: string;
  role: string;
  action_type: ActionType;
  automation_policy: AutomationPolicy;
  error_rate: number | null;
  description: string | null;
  next_steps: string[];
  as_is_processing_min: number;
  as_is_waiting_min: number;
  to_be_processing_min: number;
  to_be_waiting_min: number;
  processing_delta_min: number;
  waiting_delta_min: number;
  as_is_monthly_cost_rub: number;
  to_be_monthly_cost_rub: number;
  monthly_cost_delta_rub: number;
  technology: TechnologyType | null;
  rationale: string | null;
  processing_assumption: string | null;
  waiting_assumption: string | null;
  human_control: string | null;
  is_modified: boolean;
}

export interface ContextSummary {
  original_monthly_volume: number;
  original_hourly_cost_rub: number;
  effective_monthly_volume: number;
  effective_hourly_cost_rub: number;
  is_overridden: boolean;
}

export interface EvaluationResult {
  process_id: string;
  process_name: string;
  scenario_id: string | null;
  scenario_name: string | null;
  scenario_note: string | null;
  context: ContextSummary;
  as_is_kpis: KpiMetrics;
  to_be_kpis: KpiMetrics;
  delta: KpiDelta;
  steps: StepEvaluation[];
  warnings: ValidationIssue[];
}

export interface ProblemSignal {
  code: string;
  severity: "high" | "medium" | "low";
  category: "active_time" | "waiting_queue" | "error_rate" | "cost" | "routine_manual";
  title: string;
  fact: string;
  threshold_rule: string;
}

export interface TechnologyAlternative {
  technology: TechnologyType;
  verdict: "selected" | "rejected" | "acceptable";
  reason: string;
}

export interface StepRecommendation {
  step_id: string;
  step_name: string;
  role: string;
  action_type: ActionType;
  automation_policy: AutomationPolicy;
  facts: string[];
  signals: ProblemSignal[];
  recommended_technology: TechnologyType;
  rationale: string;
  alternatives: TechnologyAlternative[];
  constraints: string[];
  risks: string[];
  human_control: string | null;
  suggested_processing_factor: number | null;
  processing_assumption: string | null;
  suggested_waiting_factor: number | null;
  waiting_assumption: string | null;
  is_already_automated: boolean;
  action_needed: boolean;
}

export interface ScenarioPreset {
  key: string;
  label: string;
  description: string;
  scenario: ToBeScenario;
  evaluation: EvaluationResult;
}

export interface AnalysisModeInfo {
  mode: "deterministic" | "hybrid_llm";
  llm_requested: boolean;
  llm_model: string | null;
  fallback_reason: string | null;
  guardrails_triggered: string[];
}

export interface AnalysisResult {
  process_id: string;
  process_name: string;
  overall_verdict: "optimization_recommended" | "organizational_only" | "no_changes_needed";
  optimization_recommended: boolean;
  executive_summary: string;
  methodology_thresholds: Record<string, number>;
  step_recommendations: StepRecommendation[];
  scenarios: ScenarioPreset[];
  mode_info: AnalysisModeInfo;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatResponse {
  reply: string;
  mode_info: AnalysisModeInfo;
}

export interface SampleMeta {
  process_id: string;
  name: string;
  description?: string;
  step_count: number;
  monthly_volume: number;
  hourly_cost_rub: number;
  has_default_scenario: boolean;
}

export interface HealthInfo {
  status: string;
  mode: "hybrid_ready" | "deterministic";
  llm_configured: boolean;
  default_model: string;
}

export const ACTION_TYPE_LABELS: Record<ActionType, string> = {
  data_entry: "Ввод данных",
  document_analysis: "Анализ документов",
  rule_check: "Проверка по правилам",
  data_lookup: "Поиск и выгрузка данных",
  expert_judgment: "Экспертная оценка",
  approval: "Согласование",
  notification: "Уведомление",
  reporting: "Подготовка отчётности",
  other: "Прочее действие",
};

export const TECHNOLOGY_LABELS: Record<TechnologyType, string> = {
  manual: "Ручное выполнение",
  rules_api: "Правила и API",
  rpa: "RPA (UI-робот)",
  classic_ml: "Классический ML",
  ocr_llm_human_review: "OCR + LLM с контролем человека",
  llm_assistant: "LLM-ассистент",
  template_automation: "Шаблонная автоматизация",
  none: "Без изменений",
};

export const POLICY_LABELS: Record<AutomationPolicy, string> = {
  allow: "Автоматизация разрешена",
  human_review: "Контроль человека (human-in-the-loop)",
  manual_only: "Только вручную (запрет автоматизации)",
};

export const POLICY_SHORT: Record<AutomationPolicy, string> = {
  allow: "Allow",
  human_review: "Human Review",
  manual_only: "Manual Only",
};
