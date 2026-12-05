import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import exampleOne from '../case-data/processes/P001.json'
import exampleTwo from '../case-data/processes/P002.json'
import exampleThree from '../case-data/processes/P003.json'
import exampleScenario from '../case-data/scenario_P001_to_be.json'
import { compare, emptyScenario, technologies, type Metrics, type Process, type Scenario, type Step, type StepOverride } from './process'
import { readProcess, readScenario, validateScenario } from './validation'
import { ContextEditor, StepEditor } from './ScenarioEditor'
import { Recommendations } from './Recommendations'

const examples = [exampleOne, exampleTwo, exampleThree]
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })
export const format = (value: number) => number.format(value)

export function App() {
  const [process, setProcess] = useState(() => readProcess(JSON.stringify(exampleOne)))
  const [source, setSource] = useState('Пример P001')
  const [problem, setProblem] = useState('')
  const [revision, setRevision] = useState(0)
  const readId = useRef(0)

  function load(text: string, label: string) {
    try {
      setProcess(readProcess(text))
      setSource(label)
      setRevision((value) => value + 1)
      setProblem('')
    } catch (error) {
      setProblem((error as Error).message)
    }
  }

  async function upload(file: File) {
    const id = ++readId.current
    try {
      const text = await file.text()
      if (id === readId.current) load(text, file.name)
    } catch {
      if (id === readId.current) setProblem('Не удалось прочитать файл процесса.')
    }
  }

  return (
    <>
      <a className="skip" href="#workspace">К карте процесса</a>
      <header>
        <div className="wrap nav">
          <a href="#workspace" className="wordmark"><span className="mark" aria-hidden="true" />AI Process Architect</a>
          <nav aria-label="Разделы приложения"><a href="#workspace">Карта процесса</a><a href="#scenario">Сценарий</a><a href="#analysis-title">Рекомендации</a></nav>
          <span className="case">HACK IN HOME · 2026</span>
        </div>
      </header>
      <main>
        <Workspace key={revision} process={process} initialCompare={revision === 0} source={source} controls={<>
          <div className="action">
            <label className="upload file-button">Загрузить процесс <span aria-hidden="true">↑</span>
              <input aria-label="Загрузить процесс" type="file" accept=".json,application/json" onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                if (file) void upload(file)
              }} />
            </label>
            <span className="filetype">JSON</span>
          </div>
          <div className="example-list" aria-label="Тестовые процессы">
            <span>Примеры</span>
            {examples.map((example) => <button key={example.process_id} type="button"
              aria-pressed={source === `Пример ${example.process_id}`} onClick={() => {
                readId.current++
                load(JSON.stringify(example), `Пример ${example.process_id}`)
              }}>{example.process_id}</button>)}
          </div>
          {problem && <p className="error" role="alert">{problem}</p>}
        </>} />
      </main>
    </>
  )
}

function Workspace({ process, initialCompare, source, controls }: { process: Process; initialCompare: boolean; source: string; controls: ReactNode }) {
  const [selectedId, setSelectedId] = useState(() => (initialCompare ? process.steps.find((step) => step.automation_policy === 'human_review') : undefined)?.step_id ?? process.steps[0].step_id)
  const [scenario, setScenario] = useState(() => initialCompare ? validateScenario(exampleScenario, process) : emptyScenario(process))
  const [revision, setRevision] = useState(0)
  const [feedback, setFeedback] = useState('')
  const [problem, setProblem] = useState('')
  const request = useRef(0)
  const step = process.steps.find((item) => item.step_id === selectedId)!
  const override = scenario.step_overrides.find((item) => item.step_id === selectedId)
  const result = compare(process, scenario)
  const hasContext = Object.keys(scenario.comparison_context ?? {}).length > 0
  const hasScenario = scenario.step_overrides.length > 0 || hasContext
  const mapId = 'process-map-title'

  function apply(candidate: unknown, message: string) {
    request.current++
    try {
      setScenario(validateScenario(candidate, process))
      setRevision((value) => value + 1)
      setFeedback(message)
      setProblem('')
    } catch (error) {
      setFeedback('')
      setProblem((error as Error).message)
    }
  }

  async function uploadScenario(file: File) {
    const id = ++request.current
    try {
      const text = await file.text()
      if (id === request.current) apply(readScenario(text, process), `Загружен сценарий «${file.name}».`)
    } catch (error) {
      if (id === request.current) {
        setFeedback('')
        setProblem(error instanceof Error ? error.message : 'Не удалось прочитать сценарий.')
      }
    }
  }

  function updateStep(id: string, change?: StepOverride) {
    const step_overrides = scenario.step_overrides.filter((item) => item.step_id !== id)
    if (change) step_overrides.push(change)
    apply({ ...scenario, step_overrides }, change ? 'Изменение этапа применено.' : 'Параметры этапа восстановлены.')
  }

  return (
    <>
      <section className="hero" id="workspace" tabIndex={-1} aria-labelledby="page-title" data-enter>
        <div className="wrap">
          <div className="hero-text">
            <div className="eyebrow">Модель процесса · {source}</div>
            <h1 id="page-title">{process.name}</h1>
            <p className="lede">Сравните, сколько времени занимает каждый этап до и после изменений.</p>
            {controls}
            <KpiCards before={result.before} after={hasScenario ? result.after : undefined} />
          </div>
          <ProcessMap headingId={mapId} steps={process.steps} toBe={hasScenario ? result.steps : undefined}
            selectedId={selectedId} onSelect={setSelectedId} selectedOverride={override} />
        </div>
      </section>
      <section className="configuration" id="scenario" aria-labelledby="scenario-title">
        <div className="wrap">
          <div className="section-title">
            <h2 id="scenario-title">Сценарий To-Be</h2>
            <p>Задайте изменения этапов и проверьте, как они влияют на показатели процесса.</p>
          </div>
          <div className="workbench">
            <div className="panel detail" aria-labelledby="step-title">
              <div className="panel-head"><h3 id="step-title">{step.name}</h3><span>{step.role}</span></div>
              <label className="step-choice">Этап сценария<select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
                {process.steps.map((item, index) => <option key={item.step_id} value={item.step_id}>{index + 1}. {item.name}</option>)}
              </select></label>
              {step.description && <p>{step.description}</p>}
              <p>As-Is · Работа {format(step.processing_min)} мин · Ожидание {format(step.waiting_min)} мин</p>
              {!override && hasScenario && <p>To-Be · Исходные параметры сохранены.</p>}
              <StepEditor key={`${selectedId}-${revision}`} step={step} override={override} onSave={(change) => updateStep(selectedId, change)} />
            </div>
            <div className="panel scenario" aria-labelledby="context-title">
              <div className="panel-head"><h3 id="context-title">Условия сравнения</h3></div>
              <div className="button-row">
                <label className="file-button button">Загрузить сценарий
                  <input aria-label="Загрузить сценарий" type="file" accept=".json,application/json" onChange={(event) => {
                    const file = event.currentTarget.files?.[0]
                    event.currentTarget.value = ''
                    if (file) void uploadScenario(file)
                  }} />
                </label>
                {process.process_id === exampleOne.process_id && <button className="button" type="button"
                  onClick={() => apply(exampleScenario, 'Применён контрольный сценарий P001.')}>Контрольный To-Be</button>}
                {hasScenario && <button className="button" type="button"
                  onClick={() => apply(emptyScenario(process), 'Восстановлены исходные параметры.')}>Сбросить сценарий</button>}
              </div>
              {hasScenario && <p className="muted">{scenario.name}</p>}
              {scenario.note && <p className="muted">{scenario.note}</p>}
              <ContextEditor key={revision} context={result.context} active={hasContext}
                onSave={(context) => apply({ ...scenario, comparison_context: context }, 'Условия сравнения обновлены.')} />
              {problem && <p className="error" role="alert">{problem}</p>}
              <p className="feedback" role="status">{feedback}</p>
            </div>
          </div>
        </div>
      </section>
      <Recommendations process={process} onApply={(change) => {
        setSelectedId(change.step_id)
        const saved = scenario.step_overrides.find((item) => item.step_id === change.step_id)
        const { human_control: _oldReview, ...savedParameters } = saved ?? {}
        updateStep(change.step_id, { ...savedParameters, ...change })
      }} />
    </>
  )
}

export function KpiCards({ before, after }: { before: Metrics; after?: Metrics }) {
  const saving = after ? before.cost - after.cost : 0
  const metric = (key: 'active' | 'waiting' | 'hours' | 'cost') => `${format(before[key])}${after ? ` → ${format(after[key])}` : ''}`
  return (
    <div className="headline-result" aria-label="Показатели процесса">
      <p className="kpi-label">Длительность цикла</p>
      <p className="cycle"><span>{format(before.cycle)}</span>{after && <><span className="arrow" aria-hidden="true">→</span><strong aria-label={`To-Be ${format(after.cycle)} минут`}>{format(after.cycle)}</strong></>}<small>мин</small></p>
      <dl className="metrics">
        <div><dt>Активная работа</dt><dd>{metric('active')} мин</dd></div>
        {after ? <div><dt>Условная экономия</dt><dd className={saving < 0 ? 'negative' : undefined}>{format(saving)} ₽/мес.</dd></div>
          : <div><dt>Ожидание</dt><dd>{metric('waiting')} мин</dd></div>}
      </dl>
      <details className="all-metrics">
        <summary>Все показатели</summary>
        <dl>
          {after && <div><dt>Ожидание</dt><dd>{metric('waiting')} мин</dd></div>}
          <div><dt>Трудозатраты</dt><dd>{metric('hours')} ч/мес.</dd></div>
          <div><dt>Стоимость труда</dt><dd>{metric('cost')} ₽/мес.</dd></div>
        </dl>
      </details>
    </div>
  )
}

function ProcessMap({ headingId, steps, toBe, selectedId, onSelect, selectedOverride }: {
  headingId: string; steps: Step[]; toBe?: Step[]; selectedId: string; onSelect: (id: string) => void; selectedOverride?: StepOverride
}) {
  const total = (step: Step) => step.processing_min + step.waiting_min
  const scale = Math.max(1, ...steps.map(total), ...(toBe?.map(total) ?? []))
  const selectedIndex = steps.findIndex((step) => step.step_id === selectedId)
  const technician = selectedOverride ? technologies[selectedOverride.technology] : undefined
  const suffix = selectedOverride?.human_control ?? selectedOverride?.rationale ?? steps[selectedIndex]?.description
  return (
    <div className="diagram app-frame" data-visual>
      <div className="diagram-title">
        <div><h2 id={headingId}>Карта процесса</h2><p>{steps.length} эт. · {steps.length - 1} связей</p></div>
        <div className="legend" aria-label="Длительность в минутах"><span><i aria-hidden="true"/>Работа</span><span><i className="wait" aria-hidden="true"/>Ожидание</span></div>
      </div>
      <div className="map">
        <div className="map-row map-head" aria-hidden="true"><span/><span>Этап и роль</span><span>As-Is, мин</span><span>To-Be, мин</span></div>
        <ol aria-labelledby={headingId}>
          {steps.map((step, index) => <li key={step.step_id}>
            <button type="button" className="map-row node" aria-pressed={selectedId === step.step_id} onClick={() => onSelect(step.step_id)}>
              <span className="rail" aria-hidden="true"><span className="rail-number">{String(index + 1).padStart(2, '0')}</span></span>
              <span><span className="step-name">{step.name}</span><span className="step-role">{step.role}</span></span>
              <Phase step={step} scale={scale} />
              {toBe ? <Phase step={toBe[index]} scale={scale} after /> : <span className="empty-phase" aria-label="To-Be не задан">—</span>}
            </button>
          </li>)}
        </ol>
      </div>
      <div className="diagram-foot" aria-live="polite">
        <span>Этап {String(selectedIndex + 1).padStart(2, '0')} · {selectedOverride ? 'To-Be' : 'As-Is'}</span>
        <strong>{technician && <>{technician}{suffix ? '. ' : ''}</>}{suffix ?? (!technician ? steps[selectedIndex].name : '')}</strong>
        <a href="#scenario">К настройкам <span aria-hidden="true">↓</span></a>
      </div>
    </div>
  )
}

function Phase({ step, scale, after = false }: { step: Step; scale: number; after?: boolean }) {
  const bars = { '--active': `${100 * (step.processing_min / scale)}%`, '--waiting': `${100 * (step.waiting_min / scale)}%` } as CSSProperties
  return <span className={`phase${after ? ' after' : ''}`}>
    <span aria-hidden="true">{format(step.processing_min)} <em>+ {format(step.waiting_min)}</em></span>
    <span className="visually-hidden">{after ? 'To-Be' : 'As-Is'}. Работа {format(step.processing_min)} мин, ожидание {format(step.waiting_min)} мин.</span>
    <i style={bars} aria-hidden="true" />
  </span>
}
