import Ajv2020 from 'ajv/dist/2020.js'
import type { ErrorObject, ValidateFunction } from 'ajv'
import processSchema from '../case-data/process.schema.json'
import scenarioSchema from '../case-data/to_be.schema.json'
import { compare, emptyScenario, type Process, type Scenario } from './process'

const ajv = new Ajv2020({ allErrors: true, strictRequired: false })
const processValidator = ajv.compile<Process>(processSchema)
const scenarioValidator = ajv.compile<Scenario>(scenarioSchema)

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('Файл содержит некорректный JSON. Проверьте кавычки, запятые и скобки.')
  }
}

function explain(error: ErrorObject) {
  const path = error.instancePath.split('/').filter(Boolean).join('.') || 'Документ'
  switch (error.keyword) {
    case 'required': return `${path}: заполните «${error.params.missingProperty}».`
    case 'additionalProperties': return `${path}: неизвестное поле «${error.params.additionalProperty}».`
    case 'minimum': return `${path}: значение должно быть не меньше ${error.params.limit}.`
    case 'maximum': return `${path}: значение должно быть не больше ${error.params.limit}.`
    case 'minLength': return `${path}: укажите непустое значение.`
    case 'type': return `${path}: неверный тип значения (${error.params.type}).`
    case 'enum': return `${path}: допустимые значения — ${error.params.allowedValues.join(', ')}.`
    case 'minItems': return `${path}: нужен хотя бы один этап.`
    case 'maxItems': return `${path}: разрешено не более ${error.params.limit} этапов.`
    default: return `${path}: значение не соответствует схеме (${error.message}).`
  }
}

function validate<T>(validator: ValidateFunction<T>, data: unknown): T {
  if (!validator(data)) {
    const error = validator.errors?.[0]
    throw new Error(error ? explain(error) : 'Данные не соответствуют схеме.')
  }
  return data
}

export function readProcess(text: string): Process {
  const process = validate(processValidator, parseJson(text))
  const ids = new Set(process.steps.map((step) => step.step_id))
  if (ids.size !== process.steps.length) throw new Error('Идентификаторы step_id должны быть уникальными.')

  for (const [index, step] of process.steps.entries()) {
    const missing = step.next_steps.find((id) => !ids.has(id))
    if (missing !== undefined) throw new Error(`Этап «${step.name}» ссылается на неизвестный шаг «${missing}».`)
    const next = process.steps[index + 1]
    if (!next && step.next_steps.length !== 0) throw new Error(`Последний этап «${step.name}» должен завершать процесс.`)
    if (next && (step.next_steps.length !== 1 || step.next_steps[0] !== next.step_id)) {
      throw new Error(`После этапа «${step.name}» должен идти один следующий этап «${next.name}».`)
    }
  }
  ensureFiniteMetrics(process, emptyScenario(process))
  return process
}

export function readScenario(text: string, process: Process): Scenario {
  return validateScenario(parseJson(text), process)
}

export function validateScenario(input: unknown, process: Process): Scenario {
  if (!scenarioValidator(input)) {
    const errors = scenarioValidator.errors ?? []
    const conflict = errors.find((error) => error.keyword === 'not' && error.instancePath.includes('step_overrides'))
    if (conflict) {
      const step = conflict.instancePath.split('/').at(-1)
      throw new Error(`Изменение №${Number(step) + 1}: для одного показателя укажите минуты или коэффициент.`)
    }
    const detail = errors.find((error) => error.keyword !== 'if')
    throw new Error(detail ? explain(detail) : 'Сценарий не соответствует схеме.')
  }
  if (input.process_id !== process.process_id) throw new Error('Сценарий относится к другому процессу.')
  const steps = new Map(process.steps.map((step) => [step.step_id, step]))
  const used = new Set<string>()
  for (const change of input.step_overrides) {
    const step = steps.get(change.step_id)
    if (!step) throw new Error(`В процессе нет этапа «${change.step_id}».`)
    if (used.has(change.step_id)) throw new Error(`Изменение для этапа «${step.name}» задано дважды.`)
    used.add(change.step_id)
    if (!change.rationale.trim()) throw new Error(`Для этапа «${step.name}» укажите обоснование технологии.`)
    const automated = change.technology !== 'manual' && change.technology !== 'none'
    if (step.automation_policy === 'manual_only' && automated) throw new Error(`Этап «${step.name}» выполняется вручную.`)
    const activeTime = change.processing_min ?? step.processing_min * (change.processing_factor ?? 1)
    if (step.automation_policy === 'manual_only' && activeTime < step.processing_min) {
      throw new Error(`Этап «${step.name}» выполняется вручную. В MVP его активное время можно сохранить или увеличить.`)
    }
    if (step.automation_policy === 'human_review' && automated && !change.human_control?.trim()) {
      throw new Error(`Для этапа «${step.name}» укажите, кто и как проверяет результат.`)
    }
    if ((change.processing_min !== undefined || change.processing_factor !== undefined) && !change.processing_assumption?.trim()) {
      throw new Error(`Для этапа «${step.name}» объясните изменение активного времени.`)
    }
    if ((change.waiting_min !== undefined || change.waiting_factor !== undefined) && !change.waiting_assumption?.trim()) {
      throw new Error(`Для этапа «${step.name}» объясните изменение ожидания отдельно.`)
    }
  }
  ensureFiniteMetrics(process, input)
  return input
}

function ensureFiniteMetrics(process: Process, scenario: Scenario) {
  const comparison = compare(process, scenario)
  if (![...Object.values(comparison.before), ...Object.values(comparison.after), comparison.activePercent ?? 0, comparison.cyclePercent ?? 0].every(Number.isFinite)) {
    throw new Error('Числа слишком велики для расчёта. Уменьшите значения времени, объёма, ставки или коэффициентов.')
  }
}
