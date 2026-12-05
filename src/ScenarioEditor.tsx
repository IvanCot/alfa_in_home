import { useState, type FormEvent } from 'react'
import { technologies, type Context, type Step, type StepOverride, type Technology } from './process'

const policies = {
  allow: 'Автоматизация допустима',
  human_review: 'Автоматизация с проверкой человеком',
  manual_only: 'Этап выполняется вручную',
}

export function StepEditor({ step, override, onSave }: {
  step: Step; override?: StepOverride; onSave: (change?: StepOverride) => void
}) {
  const [technology, setTechnology] = useState<Technology>(override?.technology ?? (step.automation_policy === 'manual_only' ? 'manual' : 'none'))
  const review = step.automation_policy === 'human_review' && technology !== 'manual' && technology !== 'none'
  const options = step.automation_policy === 'manual_only' ? (['manual', 'none'] as const) : (Object.keys(technologies) as Technology[])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const change: StepOverride = { step_id: step.step_id, technology, rationale: String(form.get('rationale') ?? '').trim() }
    if (review) change.human_control = String(form.get('human_control') ?? '').trim()
    for (const kind of ['processing', 'waiting'] as const) {
      const mode = form.get(`${kind}_mode`)
      if (mode === 'min' || mode === 'factor') {
        change[`${kind}_${mode}`] = Number(form.get(`${kind}_value`))
        change[`${kind}_assumption`] = String(form.get(`${kind}_assumption`) ?? '').trim()
      }
    }
    onSave(change)
  }

  return (
    <form className="editor" onSubmit={submit}>
      <p className="policy">{policies[step.automation_policy]}</p>
      <div className="field-row">
        <label>Технология
          <select value={technology} onChange={(event) => setTechnology(event.target.value as Technology)}>
            {options.map((key) => <option key={key} value={key}>{technologies[key]}</option>)}
          </select>
        </label>
        <label>Обоснование технологии
          <input name="rationale" required defaultValue={override?.rationale ?? ''} />
        </label>
      </div>
      {review && <label>Кто и как подтверждает результат
        <input name="human_control" required defaultValue={override?.human_control ?? ''} />
      </label>}
      <div className="field-row">
        <TimeFields kind="processing" title="Активная работа" minutes={override?.processing_min}
          factor={override?.processing_factor} assumption={override?.processing_assumption}
          manualBaseline={step.automation_policy === 'manual_only' ? step.processing_min : undefined} />
        <TimeFields kind="waiting" title="Ожидание" minutes={override?.waiting_min}
          factor={override?.waiting_factor} assumption={override?.waiting_assumption} />
      </div>
      <div className="button-row">
        <button type="submit" className="button primary">Применить к этапу</button>
        {override && <button type="button" className="button" onClick={() => onSave()}>Сбросить этап</button>}
      </div>
    </form>
  )
}

function TimeFields({ kind, title, minutes, factor, assumption, manualBaseline }: {
  kind: 'processing' | 'waiting'; title: string; minutes?: number; factor?: number; assumption?: string; manualBaseline?: number
}) {
  const [mode, setMode] = useState(minutes !== undefined ? 'min' : factor !== undefined ? 'factor' : 'original')
  const minimum = manualBaseline === undefined ? 0 : mode === 'min' ? manualBaseline : Number(manualBaseline > 0)
  return (
    <fieldset>
      <legend>{title}</legend>
      <label className="visually-hidden" htmlFor={`${kind}-mode`}>Способ задать {kind === 'waiting' ? 'ожидание' : 'активное время'}</label>
      <select id={`${kind}-mode`} name={`${kind}_mode`} value={mode} onChange={(event) => setMode(event.target.value)}>
        <option value="original">Как в As-Is</option><option value="min">Задать минуты</option><option value="factor">Применить коэффициент</option>
      </select>
      {mode !== 'original' && <>
        <label>{mode === 'min' ? 'Минуты' : 'Коэффициент'}
          <input key={mode} name={`${kind}_value`} type="number" min={minimum} step="any" required defaultValue={mode === 'min' ? minutes : factor} />
        </label>
        <label>{kind === 'waiting' ? 'Допущение об ожидании' : 'Допущение об активном времени'}
          <input name={`${kind}_assumption`} required defaultValue={assumption ?? ''} />
        </label>
      </>}
    </fieldset>
  )
}

export function ContextEditor({ context, active, onSave }: { context: Context; active: boolean; onSave: (context?: Context) => void }) {
  return (
    <form className="editor" onSubmit={(event) => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      onSave({ monthly_volume: Number(data.get('monthly_volume')), hourly_cost_rub: Number(data.get('hourly_cost_rub')) })
    }}>
      <p className="muted">{active ? 'Сценарные условия действуют для As-Is и To-Be.' : 'Общие условия для As-Is и To-Be.'}</p>
      <label>Объём, заявок в месяц
        <input name="monthly_volume" type="number" min="1" step="1" required defaultValue={context.monthly_volume} />
      </label>
      <label>Ставка, ₽/ч
        <input name="hourly_cost_rub" type="number" min="0" step="any" required defaultValue={context.hourly_cost_rub} />
      </label>
      <div className="button-row">
        <button className="button" type="submit">Пересчитать</button>
        {active && <button className="button" type="button" onClick={() => onSave()}>Исходные условия</button>}
      </div>
    </form>
  )
}
