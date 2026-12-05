import { describe, expect, it } from 'vitest'
import exampleOne from '../case-data/processes/P001.json'
import exampleTwo from '../case-data/processes/P002.json'
import exampleThree from '../case-data/processes/P003.json'
import expected from '../case-data/tests/expected_public_metrics.json'
import exampleScenario from '../case-data/scenario_P001_to_be.json'
import { calculate, compare, emptyScenario, type Metrics, type StepOverride } from './process'
import { readProcess, readScenario, validateScenario } from './validation'
import { analyze } from './analysis'

const load = (data: unknown) => readProcess(JSON.stringify(data))

type Expected = typeof expected.P001_as_is

function expectMetrics(actual: Metrics, target: Expected) {
  expect(actual.active).toBeCloseTo(target.active_minutes, 7)
  expect(actual.waiting).toBeCloseTo(target.waiting_minutes, 7)
  expect(actual.cycle).toBeCloseTo(target.cycle_minutes, 7)
  expect(actual.hours).toBeCloseTo(target.monthly_labor_hours, 2)
  expect(actual.cost).toBeCloseTo(target.monthly_labor_cost_rub, 2)
}

describe('Импорт и As-Is', () => {
  it('P01: строит цепочку из шести этапов и пяти связей', () => {
    const process = load(exampleOne)
    expect(process.steps).toHaveLength(6)
    expect(process.steps.flatMap((step) => step.next_steps)).toHaveLength(5)
  })

  it.each([
    ['P02 / P001', exampleOne, expected.P001_as_is],
    ['P08 / P002', exampleTwo, expected.P002_as_is],
    ['P003', exampleThree, expected.P003_as_is],
  ])('%s: сверяет KPI с эталоном', (_label, data, target) => {
    const process = load(data)
    expectMetrics(calculate(process.steps, process), target)
  })

  it('P06: объясняет отрицательное время и ошибки синтаксиса', () => {
    const data = structuredClone(exampleOne)
    data.steps[0].processing_min = -1
    expect(() => load(data)).toThrow('steps.0.processing_min')
    expect(() => readProcess('{')).toThrow('некорректный JSON')
  })

  it('P07: объясняет битую ссылку, повтор ID и пропуск этапа', () => {
    const data = structuredClone(exampleOne)
    data.steps[0].next_steps = ['unknown']
    expect(() => load(data)).toThrow('неизвестный шаг')
    data.steps[0].next_steps = [data.steps[2].step_id]
    expect(() => load(data)).toThrow('один следующий этап')
    data.steps[1].step_id = data.steps[0].step_id
    expect(() => load(data)).toThrow('уникальными')
  })

  it('принимает новый идентификатор, один шаг, BOM и нулевую ставку', () => {
    const step = { ...exampleOne.steps[0], step_id: 'start-end', next_steps: [], processing_min: 7.5, waiting_min: 0 }
    const data = { ...exampleOne, hourly_cost_rub: 0, process_id: 'unseen', steps: [step] }
    const process = readProcess(`\uFEFF${JSON.stringify(data)}`)
    expect(calculate(process.steps, process)).toEqual({ active: 7.5, waiting: 0, cycle: 7.5, hours: 125, cost: 0 })
  })
})

describe('Рекомендации по данным', () => {
  it('P09: допускает сохранение параметров P003', () => {
    expect(analyze(load(exampleThree))).toEqual([])
  })

  it('P10 / P14: оставляет согласование ручным и предлагает проверку результата анализа документов', () => {
    const p001 = load(exampleOne)
    const findings = analyze(p001)
    const documents = findings.find((item) => item.step.action_type === 'document_analysis')!
    expect(documents.recommendation.technology).toBe('ocr_llm_human_review')
    expect(documents.recommendation.human_control).toContain(documents.step.role)
    expect(documents.signals).toContainEqual({ kind: 'errors', rate: 0.08 })
    const fixedRules = findings.find((item) => item.step.action_type === 'rule_check')!
    expect(fixedRules.recommendation.technology).toBe('rules_api')
    const approval = analyze(load(exampleTwo)).find((item) => item.step.action_type === 'approval')!
    expect(approval.signals).toContainEqual({ kind: 'waiting', minutes: 480 })
    expect(approval.recommendation.technology).toBe('manual')
    expect(approval.recommendation.waiting_min).toBeUndefined()
    expect(approval.hypothesis).toContain('расписания')
    expect(() => validateScenario({ ...emptyScenario(p001), step_overrides: findings.map((item) => item.recommendation) }, p001)).not.toThrow()
  })

  it('обнаруживает узкое место на новых данных и оставляет время гипотезой', () => {
    const input = structuredClone(exampleThree)
    input.process_id = 'another-process'
    input.steps[0] = { ...input.steps[0], processing_min: 16, waiting_min: 31 }
    const process = load(input)
    const [finding] = analyze(process)
    expect(finding.step.step_id).toBe(input.steps[0].step_id)
    expect(finding.recommendation.technology).toBe('rules_api')
    expect(compare(process, { ...emptyScenario(process), step_overrides: [finding.recommendation] }).activeSaved).toBe(0)
  })
})

describe('Сценарий To-Be', () => {
  const process = load(exampleOne)
  const baseline = () => readScenario(JSON.stringify(exampleScenario), process)
  const withStep = (override: StepOverride) => ({ ...emptyScenario(process), step_overrides: [override] })
  const review = { step_id: 's2', technology: 'ocr_llm_human_review', rationale: 'Извлечение полей из документов.' } as const

  it('P03 / P16: сохраняет граф и исходный снимок, считает эффект, затем сбрасывает сценарий', () => {
    const snapshot = structuredClone(process)
    const result = compare(process, baseline())
    expectMetrics(result.before, expected.P001_as_is)
    expectMetrics(result.after, expected.P001_to_be)
    expect(result.grossSaving).toBeCloseTo(expected.P001_delta.gross_labor_saving_rub_per_month, 2)
    expect(result.activeSaved).toBe(expected.P001_delta.active_saved_per_case_min)
    expect(result.cycleSaved).toBe(expected.P001_delta.cycle_saved_per_case_min)
    expect(result.hoursSaved).toBeCloseTo(expected.P001_delta.monthly_labor_hours_saved, 2)
    expect(result.activePercent).toBeCloseTo(expected.P001_delta.active_reduction_percent, 3)
    expect(result.cyclePercent).toBeCloseTo(expected.P001_delta.cycle_reduction_percent, 3)
    const edges = (steps: typeof process.steps) => steps.map(({ step_id, next_steps }) => [step_id, next_steps])
    expect(edges(result.steps)).toEqual(edges(process.steps))
    expect(process).toEqual(snapshot)
    const reset = compare(process, emptyScenario(process))
    expect(reset.after).toEqual(reset.before)
    expect(reset.context).toEqual({ monthly_volume: 1000, hourly_cost_rub: 1200 })
  })

  it.each([
    ['P04', { monthly_volume: 2000 }, 2, 2],
    ['P05', { hourly_cost_rub: 1500 }, 1, 1.25],
  ] as const)('%s: применяет общий контекст к обеим моделям', (_label, context, hoursFactor, costFactor) => {
    const initial = compare(process, baseline())
    const scenario = validateScenario({ ...baseline(), comparison_context: context }, process)
    const changed = compare(process, scenario)
    for (const state of ['before', 'after'] as const) {
      expect(changed[state].active).toBe(initial[state].active)
      expect(changed[state].cycle).toBe(initial[state].cycle)
      expect(changed[state].hours).toBeCloseTo(initial[state].hours * hoursFactor, 2)
      expect(changed[state].cost).toBeCloseTo(initial[state].cost * costFactor, 2)
    }
  })

  it('P10: запрещает технологию для ручного этапа и принимает обоснованное изменение его ожидания', () => {
    const change = { step_id: 's5', technology: 'rules_api', rationale: 'Проверка этапа.' } as const
    expect(() => validateScenario(withStep(change), process)).toThrow('выполняется вручную')
    expect(() => validateScenario(withStep({ ...change, technology: 'manual', processing_factor: 0.5, processing_assumption: 'Допущение.' }), process)).toThrow('активное время')
    const accepted = validateScenario(withStep({ ...change, technology: 'manual', waiting_min: 110, waiting_assumption: 'Два слота согласования в день.' }), process)
    const step = compare(process, accepted).steps[4]
    expect(step.processing_min).toBe(process.steps[4].processing_min)
    expect(step.waiting_min).toBe(110)
  })

  it('P11: отклоняет одновременное задание времени и коэффициента', () => {
    const scenario = withStep({ ...review, processing_min: 9, processing_factor: 0.5, processing_assumption: 'Предзаполнение.' })
    expect(() => validateScenario(scenario, process)).toThrow('минуты или коэффициент')
  })

  it('P12: коэффициент всегда считается от As-Is', () => {
    const scenario = validateScenario(withStep({ ...review, processing_factor: 0.5, processing_assumption: 'Предзаполнение.', human_control: 'Аналитик проверяет поля.' }), process)
    const first = compare(process, scenario)
    expect(first.steps[1].processing_min).toBe(9)
    expect(compare(process, scenario).steps[1].processing_min).toBe(9)
    expect(first.steps[1].waiting_min).toBe(40)
    expect(process.steps[1].processing_min).toBe(18)
  })

  it('P13: отклоняет чужой процесс, неизвестные и повторяющиеся этапы', () => {
    const scenario = baseline()
    expect(() => validateScenario({ ...scenario, process_id: 'unseen' }, process)).toThrow('другому процессу')
    expect(() => validateScenario(withStep({ ...review, step_id: 'unseen' }), process)).toThrow('нет этапа')
    expect(() => validateScenario({ ...scenario, step_overrides: [...scenario.step_overrides, scenario.step_overrides[0]] }, process)).toThrow('задано дважды')
  })

  it('P14: подтверждение человеком обязательно при автоматизации human_review', () => {
    expect(() => validateScenario(withStep(review), process)).toThrow('кто и как проверяет')
    expect(() => validateScenario(withStep({ ...review, human_control: '  ' }), process)).toThrow('кто и как проверяет')
    expect(() => validateScenario(withStep({ ...review, human_control: 'Аналитик подтверждает поля до отправки.' }), process)).not.toThrow()
  })

  it('P15: уменьшение ожидания требует собственного допущения', () => {
    const change = { ...review, waiting_factor: 0.5, human_control: 'Аналитик подтверждает поля.' }
    expect(() => validateScenario(withStep(change), process)).toThrow('waiting_assumption')
    expect(() => validateScenario(withStep({ ...change, waiting_assumption: 'Вводим расписание обработки очереди.' }), process)).not.toThrow()
  })

  it('показывает отрицательный эффект и неопределённые проценты при нулевой базе', () => {
    const empty = { ...process, steps: process.steps.map((step) => ({ ...step, processing_min: 0, waiting_min: 0 })) }
    const scenario = withStep({ ...review, technology: 'manual', processing_min: 1, processing_assumption: 'Добавлена сверка.' })
    const result = compare(empty, validateScenario(scenario, empty))
    expect(result.grossSaving).toBe(-20_000)
    expect(result.activePercent).toBeNull()
    expect(result.cyclePercent).toBeNull()
  })
})
