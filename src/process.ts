export interface Step {
  step_id: string
  name: string
  role: string
  action_type: 'data_entry' | 'document_analysis' | 'rule_check' | 'data_lookup' | 'expert_judgment' | 'approval' | 'notification' | 'reporting' | 'other'
  processing_min: number
  waiting_min: number
  automation_policy: 'allow' | 'human_review' | 'manual_only'
  next_steps: string[]
  description?: string
  error_rate?: number
}

export interface Context {
  monthly_volume: number
  hourly_cost_rub: number
}

export interface Process extends Context {
  process_id: string
  name: string
  description?: string
  steps: Step[]
}

export const technologies = {
  manual: 'Ручная работа',
  rules_api: 'Правила / API',
  rpa: 'RPA',
  classic_ml: 'Классическое ML',
  ocr_llm_human_review: 'OCR / LLM с проверкой',
  llm_assistant: 'LLM-помощник',
  template_automation: 'Автоматизация по шаблону',
  none: 'Без изменений',
} as const

export type Technology = keyof typeof technologies

export interface StepOverride {
  step_id: string
  technology: Technology
  rationale: string
  processing_min?: number
  processing_factor?: number
  processing_assumption?: string
  waiting_min?: number
  waiting_factor?: number
  waiting_assumption?: string
  human_control?: string
}

export interface Scenario {
  scenario_id: string
  process_id: string
  name: string
  note?: string
  comparison_context?: Partial<Context>
  step_overrides: StepOverride[]
}

export function calculate(steps: readonly Step[], context: Context) {
  const active = steps.reduce((total, step) => total + step.processing_min, 0)
  const waiting = steps.reduce((total, step) => total + step.waiting_min, 0)
  const hours = (context.monthly_volume * active) / 60
  return { active, waiting, cycle: active + waiting, hours, cost: hours * context.hourly_cost_rub }
}

export type Metrics = ReturnType<typeof calculate>

export function emptyScenario(process: Process): Scenario {
  return { scenario_id: `${process.process_id}-scenario`, process_id: process.process_id, name: 'Пользовательский сценарий', step_overrides: [] }
}

export function compare(process: Process, scenario: Scenario) {
  const context = {
    monthly_volume: scenario.comparison_context?.monthly_volume ?? process.monthly_volume,
    hourly_cost_rub: scenario.comparison_context?.hourly_cost_rub ?? process.hourly_cost_rub,
  }
  const overrides = new Map(scenario.step_overrides.map((override) => [override.step_id, override]))
  const steps = process.steps.map((step) => {
    const change = overrides.get(step.step_id)
    return {
      ...step,
      processing_min: change?.processing_min ?? step.processing_min * (change?.processing_factor ?? 1),
      waiting_min: change?.waiting_min ?? step.waiting_min * (change?.waiting_factor ?? 1),
    }
  })
  const before = calculate(process.steps, context)
  const after = calculate(steps, context)
  const activeSaved = before.active - after.active
  const cycleSaved = before.cycle - after.cycle
  return {
    context, steps, before, after, activeSaved, cycleSaved,
    hoursSaved: before.hours - after.hours,
    grossSaving: before.cost - after.cost,
    activePercent: before.active > 0 ? (activeSaved / before.active) * 100 : null,
    cyclePercent: before.cycle > 0 ? (cycleSaved / before.cycle) * 100 : null,
  }
}
