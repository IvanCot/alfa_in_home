import {
  POLICY_SHORT,
  TECHNOLOGY_LABELS,
  type AnalysisResult,
  type EvaluationResult,
  type TechnologyType,
} from "../types";
import { fmtHours, fmtMin, fmtPct, fmtRub } from "../utils/format";

interface PrintReportProps {
  evaluation: EvaluationResult | null;
  analysis: AnalysisResult | null;
}

export function PrintReport({ evaluation, analysis }: PrintReportProps) {
  if (!evaluation) return null;

  const { as_is_kpis, to_be_kpis, delta, context } = evaluation;

  return (
    <div className="print-only hidden bg-white p-2 text-[#0F172A]">
      <div className="border-b-2 border-[#0F172A] pb-3">
        <div className="text-xs text-[#64748B]">AI Process Architect — Отчёт по процессу</div>
        <h1 className="mt-1 text-xl font-bold">
          {evaluation.process_name} ({evaluation.process_id})
        </h1>
        <div className="mt-1 text-xs text-[#475569]">
          Условия сравнения: {context.effective_monthly_volume} операций/мес · ставка{" "}
          {fmtRub(context.effective_hourly_cost_rub)} ₽/час
          {evaluation.scenario_name ? ` · Сценарий To-Be: ${evaluation.scenario_name}` : ""}
        </div>
      </div>

      {analysis && (
        <div className="mt-4 rounded border border-[#DCE1E8] p-3 text-xs">
          <div className="font-semibold">Итог анализа ({analysis.overall_verdict}):</div>
          <p className="mt-1">{analysis.executive_summary}</p>
        </div>
      )}

      <h2 className="mt-4 text-sm font-bold">Сводные KPI (As-Is vs To-Be)</h2>
      <table className="mt-2 w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-[#0F172A] text-left">
            <th className="py-1.5">Показатель</th>
            <th className="py-1.5">As-Is</th>
            <th className="py-1.5">To-Be</th>
            <th className="py-1.5">Изменение</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#DCE1E8] font-mono-num">
          <tr>
            <td className="py-1.5 font-sans">Активное время (мин/экз.)</td>
            <td className="py-1.5">{fmtMin(as_is_kpis.active_minutes)}</td>
            <td className="py-1.5">{fmtMin(to_be_kpis.active_minutes)}</td>
            <td className="py-1.5">
              -{fmtMin(delta.active_saved_per_case_min)} мин ({fmtPct(delta.active_reduction_percent)})
            </td>
          </tr>
          <tr>
            <td className="py-1.5 font-sans">Ожидание (мин/экз.)</td>
            <td className="py-1.5">{fmtMin(as_is_kpis.waiting_minutes)}</td>
            <td className="py-1.5">{fmtMin(to_be_kpis.waiting_minutes)}</td>
            <td className="py-1.5">-{fmtMin(delta.waiting_saved_per_case_min)} мин</td>
          </tr>
          <tr>
            <td className="py-1.5 font-sans">Полный цикл (мин/экз.)</td>
            <td className="py-1.5">{fmtMin(as_is_kpis.cycle_minutes)}</td>
            <td className="py-1.5">{fmtMin(to_be_kpis.cycle_minutes)}</td>
            <td className="py-1.5">
              -{fmtMin(delta.cycle_saved_per_case_min)} мин ({fmtPct(delta.cycle_reduction_percent)})
            </td>
          </tr>
          <tr>
            <td className="py-1.5 font-sans">Трудозатраты (ч/мес)</td>
            <td className="py-1.5">{fmtHours(as_is_kpis.monthly_labor_hours)}</td>
            <td className="py-1.5">{fmtHours(to_be_kpis.monthly_labor_hours)}</td>
            <td className="py-1.5">-{fmtHours(delta.monthly_labor_hours_saved)} ч/мес</td>
          </tr>
          <tr>
            <td className="py-1.5 font-sans">Условная стоимость труда (₽/мес)</td>
            <td className="py-1.5">{fmtRub(as_is_kpis.monthly_labor_cost_rub)} ₽</td>
            <td className="py-1.5">{fmtRub(to_be_kpis.monthly_labor_cost_rub)} ₽</td>
            <td className="py-1.5">{fmtRub(delta.gross_labor_saving_rub_per_month)} ₽/мес</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-1.5 text-[10px] text-[#475569]">{delta.disclaimer}</p>

      <h2 className="mt-4 text-sm font-bold">Детализация по этапам</h2>
      <table className="mt-2 w-full border-collapse text-[11px]">
        <thead>
          <tr className="border-b border-[#0F172A] text-left">
            <th className="py-1">Шаг</th>
            <th className="py-1">Политика</th>
            <th className="py-1">As-Is (Р/О)</th>
            <th className="py-1">To-Be (Р/О)</th>
            <th className="py-1">Технология</th>
            <th className="py-1">Допущения и контроль</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#DCE1E8]">
          {evaluation.steps.map((s) => (
            <tr key={s.step_id}>
              <td className="py-1.5 pr-2">
                <strong>{s.step_id}</strong> {s.name}
              </td>
              <td className="py-1.5 pr-2">{POLICY_SHORT[s.automation_policy]}</td>
              <td className="py-1.5 pr-2 font-mono-num">
                {fmtMin(s.as_is_processing_min)}/{fmtMin(s.as_is_waiting_min)}
              </td>
              <td className="py-1.5 pr-2 font-mono-num">
                {fmtMin(s.to_be_processing_min)}/{fmtMin(s.to_be_waiting_min)}
              </td>
              <td className="py-1.5 pr-2">
                {s.technology
                  ? TECHNOLOGY_LABELS[s.technology as TechnologyType] || s.technology
                  : "—"}
              </td>
              <td className="py-1.5 text-[10px]">
                {s.rationale || "Без изменений"}
                {s.processing_assumption ? ` | Работа: ${s.processing_assumption}` : ""}
                {s.waiting_assumption ? ` | Ожидание: ${s.waiting_assumption}` : ""}
                {s.human_control ? ` | Контроль: ${s.human_control}` : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
