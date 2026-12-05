import { technologies, type Process, type StepOverride } from './process'
import { analyze, limits } from './analysis'

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })

export function Recommendations({ process, onApply }: { process: Process; onApply: (change: StepOverride) => void }) {
  const findings = analyze(process)
  return (
    <section className="analysis" aria-labelledby="analysis-title">
      <div className="wrap">
      <div className="section-title"><h2 id="analysis-title">Узкие места и рекомендации</h2></div>
      {findings.length === 0 ? <p className="muted">Существенных проблем по заданным порогам не обнаружено. Текущие параметры можно сохранить.</p>
        : <div className="findings">
          {findings.map(({ step, signals, recommendation, qualification, hypothesis }) => (
            <article key={step.step_id} className="finding">
              <div>
              <h3>{step.name}</h3>
              <ul className="signals">
                {signals.map((signal) => <li key={signal.kind}>{signal.kind === 'waiting'
                  ? `Ожидание ${number.format(signal.minutes)} мин`
                  : signal.kind === 'errors' ? `Ошибки ${number.format(signal.rate * 100)}%`
                    : `Работа ${number.format(signal.minutes)} мин · ${number.format(signal.hours)} ч/мес.`}</li>)}
              </ul>
              </div>
              <dl>
                <dt>{technologies[recommendation.technology]}</dt><dd>{recommendation.rationale}</dd>
                <dt>Условия и контроль</dt><dd>{qualification}</dd>
                <dt>Гипотеза эффекта</dt><dd>{hypothesis}</dd>
              </dl>
              <button className="button" type="button" onClick={() => onApply(recommendation)}
                aria-label={`Внести в To-Be: ${step.name}`}>Внести в To-Be</button>
            </article>
          ))}
        </div>}
      <details className="thresholds">
        <summary>Пороги анализа</summary>
        <ul>
          <li>Работа от {limits.activeMinutes} мин. Дополнительно нужна доля от {limits.activeShare * 100}% активного времени процесса либо нагрузка от {limits.monthlyHours} ч в месяц.</li>
          <li>Ожидание от {limits.waitingMinutes} мин и не короче активной работы этапа.</li>
          <li>Доля ошибок от {limits.errorRate * 100}% и оценочно от {limits.monthlyErrors} ошибок в месяц по объёму заявок.</li>
        </ul>
      </details>
      </div>
    </section>
  )
}
