import type { Process, Step, StepOverride, Technology } from './process'

export const limits = {
  activeMinutes: 5,
  activeShare: 0.2,
  monthlyHours: 20,
  waitingMinutes: 30,
  errorRate: 0.05,
  monthlyErrors: 2,
}

type Signal =
  | { kind: 'processing'; minutes: number; hours: number }
  | { kind: 'waiting'; minutes: number }
  | { kind: 'errors'; rate: number }

const options: Record<Step['action_type'], Technology> = {
  data_entry: 'rules_api',
  document_analysis: 'ocr_llm_human_review',
  rule_check: 'rules_api',
  data_lookup: 'rules_api',
  expert_judgment: 'manual',
  approval: 'manual',
  notification: 'template_automation',
  reporting: 'llm_assistant',
  other: 'none',
}

const rationale: Record<Technology, string> = {
  manual: 'Оставить выполнение за ответственным сотрудником.',
  rules_api: 'Проверить, можно ли обработать структурированные данные по фиксированным правилам или через API.',
  template_automation: 'Проверить, достаточно ли шаблона и подстановки переменных для стандартной операции.',
  ocr_llm_human_review: 'Проверить извлечение и предзаполнение полей из документов. Подтверждение сохраняется за сотрудником.',
  llm_assistant: 'Проверить подготовку черновика отчёта. Ответственный сверяет факты и цифры с источником.',
  none: 'Зафиксировать причину задержки и уточнить тип операции перед выбором технологии.',
  classic_ml: 'Оценить доступность размеченной истории и проверить качество на новых данных.',
  rpa: 'Проверить стабильность интерфейса и возможность поддержки сценария.',
}

export interface Finding {
  step: Step
  signals: Signal[]
  recommendation: StepOverride
  qualification: string
  hypothesis: string
}

export function analyze(process: Process): Finding[] {
  const active = process.steps.reduce((sum, step) => sum + step.processing_min, 0)
  return process.steps.flatMap((step): Finding[] => {
    const hours = (step.processing_min * process.monthly_volume) / 60
    const signals: Signal[] = []
    if (step.processing_min >= limits.activeMinutes && (step.processing_min >= active * limits.activeShare || hours >= limits.monthlyHours)) {
      signals.push({ kind: 'processing', minutes: step.processing_min, hours })
    }
    const waiting = step.waiting_min >= limits.waitingMinutes && step.waiting_min >= step.processing_min
    if (waiting) signals.push({ kind: 'waiting', minutes: step.waiting_min })
    if (step.error_rate !== undefined && step.error_rate >= limits.errorRate && step.error_rate * process.monthly_volume >= limits.monthlyErrors) {
      signals.push({ kind: 'errors', rate: step.error_rate })
    }
    if (signals.length === 0) return []

    const onlyQueue = signals.length === 1 && waiting
    const technology = step.automation_policy === 'manual_only' ? 'manual' : onlyQueue ? 'none' : options[step.action_type]
    const automated = technology !== 'manual' && technology !== 'none'
    const review = automated && (step.automation_policy === 'human_review' || technology === 'ocr_llm_human_review' || technology === 'llm_assistant')
    const queueOnly = waiting && !automated
    const recommendation: StepOverride = {
      step_id: step.step_id,
      technology,
      rationale: queueOnly ? `${technology === 'manual' ? rationale.manual + ' ' : ''}Замерить очередь и проверить расписание обработки.` : rationale[technology],
      ...(review ? { human_control: `Роль «${step.role}» сверяет результат с источником и подтверждает его до передачи на следующий этап.` } : {}),
    }
    const qualification = step.automation_policy === 'manual_only'
      ? 'Ответственное действие выполняет человек.'
      : review
        ? recommendation.human_control!
        : automated ? 'Уточнить форматы данных, доступность источников и покрытие исключений.' : 'Сначала нужны данные о причинах задержек или ошибок.'
    const hypothesis = queueOnly
      ? 'Изменение расписания или распределения заявок может сократить очередь. Проверьте это отдельно от трудозатрат.'
      : automated ? 'Пилот может сократить время типовой работы. Измерьте остаточное время с учётом проверки и исключений.'
        : 'Оцените эффект после замера причин и проверки процесса на реальных примерах.'
    return [{ step, signals, recommendation, qualification, hypothesis }]
  })
}
