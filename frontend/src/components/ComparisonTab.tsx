import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChevronDown, ChevronUp, Info } from "lucide-react";
import type { AnalysisResult, EvaluationResult } from "../types";
import { fmtHours, fmtMin, fmtPct, fmtRub } from "../utils/format";
import { InfoTooltip } from "./InfoTooltip";

interface ComparisonTabProps {
  evaluation: EvaluationResult | null;
  analysis: AnalysisResult | null;
  activePresetKey: string;
  onSelectPreset: (key: string) => void;
  onSelectAsIs: () => void;
}

export function ComparisonTab({
  evaluation,
  analysis,
  activePresetKey,
  onSelectPreset,
  onSelectAsIs,
}: ComparisonTabProps) {
  const [showTco, setShowTco] = useState(false);
  const [capexRub, setCapexRub] = useState<string>("600000");
  const [opexMonthlyRub, setOpexMonthlyRub] = useState<string>("45000");

  if (!evaluation) return null;

  const columns: Array<{
    key: string;
    label: string;
    isCurrent: boolean;
    activeMin: number;
    waitMin: number;
    cycleMin: number;
    hours: number;
    costRub: number;
    savingRub: number;
    activePct: number | null;
    action?: () => void;
  }> = [
    {
      key: "as_is",
      label: "Исходный As-Is",
      isCurrent: activePresetKey === "as_is",
      activeMin: evaluation.as_is_kpis.active_minutes,
      waitMin: evaluation.as_is_kpis.waiting_minutes,
      cycleMin: evaluation.as_is_kpis.cycle_minutes,
      hours: evaluation.as_is_kpis.monthly_labor_hours,
      costRub: evaluation.as_is_kpis.monthly_labor_cost_rub,
      savingRub: 0,
      activePct: 0,
      action: onSelectAsIs,
    },
  ];

  if (analysis) {
    for (const preset of analysis.scenarios) {
      const ev = preset.evaluation;
      columns.push({
        key: preset.key,
        label: preset.label,
        isCurrent: activePresetKey === preset.key,
        activeMin: ev.to_be_kpis.active_minutes,
        waitMin: ev.to_be_kpis.waiting_minutes,
        cycleMin: ev.to_be_kpis.cycle_minutes,
        hours: ev.to_be_kpis.monthly_labor_hours,
        costRub: ev.to_be_kpis.monthly_labor_cost_rub,
        savingRub: ev.delta.gross_labor_saving_rub_per_month,
        activePct: ev.delta.active_reduction_percent,
        action: () => onSelectPreset(preset.key),
      });
    }
  }

  if (activePresetKey === "custom" || activePresetKey === "sample_default") {
    columns.push({
      key: activePresetKey,
      label:
        activePresetKey === "sample_default"
          ? "Демо To-Be (P001)"
          : "Пользовательский To-Be",
      isCurrent: true,
      activeMin: evaluation.to_be_kpis.active_minutes,
      waitMin: evaluation.to_be_kpis.waiting_minutes,
      cycleMin: evaluation.to_be_kpis.cycle_minutes,
      hours: evaluation.to_be_kpis.monthly_labor_hours,
      costRub: evaluation.to_be_kpis.monthly_labor_cost_rub,
      savingRub: evaluation.delta.gross_labor_saving_rub_per_month,
      activePct: evaluation.delta.active_reduction_percent,
    });
  }

  const shortChartName = (key: string, label: string): string => {
    if (key === "as_is") return "As-Is";
    if (key === "non_ai_only") return "Non-AI";
    if (key === "recommended") return "Гибрид";
    if (key === "with_org_queues") return "Гибрид + орг.";
    if (key === "sample_default") return "Демо To-Be";
    if (key === "no_changes") return "Без изменений";
    if (key === "custom") return "Свой To-Be";
    return label.length > 16 ? `${label.slice(0, 15)}…` : label;
  };

  const scenarioChartData = columns.map((c) => ({
    name: shortChartName(c.key, c.label),
    "Активная работа (мин)": Number(c.activeMin.toFixed(2)),
    "Ожидание (мин)": Number(c.waitMin.toFixed(2)),
  }));

  const stepCostChartData = evaluation.steps.map((s) => ({
    name: s.name.length > 26 ? `${s.name.slice(0, 24)}…` : s.name,
    "As-Is (₽/мес)": Math.round(s.as_is_monthly_cost_rub),
    "To-Be (₽/мес)": Math.round(s.to_be_monthly_cost_rub),
  }));

  const capex = Math.max(parseFloat(capexRub) || 0, 0);
  const opex = Math.max(parseFloat(opexMonthlyRub) || 0, 0);
  const grossSaving = evaluation.delta.gross_labor_saving_rub_per_month;
  const netMonthlyEffect = grossSaving - opex;
  const paybackMonths = netMonthlyEffect > 0 ? capex / netMonthlyEffect : null;

  const tooltipStyle = {
    backgroundColor: "#0B0D12",
    border: "none",
    borderRadius: "12px",
    color: "#FFFFFF",
    fontSize: "12px",
    boxShadow: "0 10px 25px rgba(11,13,18,0.22)",
  };

  return (
    <div className="space-y-4">
      {/* Side-by-side Scenario Matrix */}
      <div className="fintech-card overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E8EC] px-5 py-3.5">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-[#0B0D12]">
                Сравнение вариантов оптимизации
              </h3>
              <InfoTooltip
                title="О методике сравнения сценариев"
                description="Все варианты (As-Is, Non-AI, Гибрид, Гибрид + орг. очереди) пересчитываются в едином контексте объёма и ставки. Условная экономия отражает только труд и не равна чистому ROI."
                align="left"
                widthClass="w-72"
              >
                <span className="inline-flex cursor-help items-center text-[#898E9A] hover:text-[#0B0D12]">
                  <Info className="h-3.5 w-3.5" />
                </span>
              </InfoTooltip>
            </div>
            <p className="text-xs text-[#5C606B]">
              Условия сравнения:{" "}
              <strong className="tabular-nums text-[#0B0D12]">
                {evaluation.context.effective_monthly_volume}
              </strong>{" "}
              опер./мес,{" "}
              <strong className="tabular-nums text-[#0B0D12]">
                {fmtRub(evaluation.context.effective_hourly_cost_rub)} ₽/час
              </strong>
            </p>
          </div>
        </div>

        <table className="w-full min-w-[720px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#E6E8EC] bg-[#F7F8FA] text-[#5C606B]">
              <th className="px-5 py-3 font-semibold">Показатель</th>
              {columns.map((col) => (
                <th key={col.key} className="px-4 py-3 font-bold text-[#0B0D12]">
                  <div className="flex flex-col gap-1.5">
                    <span>{col.label}</span>
                    {col.action && (
                      <button
                        type="button"
                        onClick={col.action}
                        className={`w-fit cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                          col.isCurrent
                            ? "bg-[#EF3124] text-white"
                            : "border border-[#E6E8EC] bg-white text-[#0B0D12] hover:border-[#0B0D12]"
                        }`}
                      >
                        {col.isCurrent ? "Активен" : "Активировать"}
                      </button>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E8EC] tabular-nums">
            <tr className="hover:bg-[#F7F8FA]/80">
              <td className="px-5 py-3 font-medium text-[#5C606B]">Активное время (мин)</td>
              {columns.map((c) => (
                <td key={c.key} className="px-4 py-3 font-semibold text-[#0B0D12]">
                  {fmtMin(c.activeMin)}
                </td>
              ))}
            </tr>
            <tr className="hover:bg-[#F7F8FA]/80">
              <td className="px-5 py-3 font-medium text-[#5C606B]">Время ожидания (мин)</td>
              {columns.map((c) => (
                <td key={c.key} className="px-4 py-3 text-[#5C606B]">
                  {fmtMin(c.waitMin)}
                </td>
              ))}
            </tr>
            <tr className="hover:bg-[#F7F8FA]/80">
              <td className="px-5 py-3 font-medium text-[#5C606B]">Полный цикл (мин)</td>
              {columns.map((c) => (
                <td key={c.key} className="px-4 py-3 font-bold text-[#0B0D12]">
                  {fmtMin(c.cycleMin)}
                </td>
              ))}
            </tr>
            <tr className="hover:bg-[#F7F8FA]/80">
              <td className="px-5 py-3 font-medium text-[#5C606B]">Трудозатраты (ч/мес)</td>
              {columns.map((c) => (
                <td key={c.key} className="px-4 py-3 text-[#0B0D12]">
                  {fmtHours(c.hours)}
                </td>
              ))}
            </tr>
            <tr className="hover:bg-[#F7F8FA]/80">
              <td className="px-5 py-3 font-medium text-[#5C606B]">Стоимость труда (₽/мес)</td>
              {columns.map((c) => (
                <td key={c.key} className="px-4 py-3 text-[#0B0D12]">
                  {fmtRub(c.costRub)} ₽
                </td>
              ))}
            </tr>
            <tr className="bg-[#F7F8FA]">
              <td className="px-5 py-3 font-bold text-[#0B0D12]">
                Условная валовая экономия (₽/мес)
              </td>
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={`px-4 py-3 font-bold ${
                    c.savingRub > 0
                      ? "text-[#0A9E58]"
                      : c.savingRub < 0
                      ? "text-[#D9261A]"
                      : "text-[#898E9A]"
                  }`}
                >
                  {c.savingRub === 0 ? "0 ₽" : `${fmtRub(c.savingRub)} ₽ (${fmtPct(c.activePct)})`}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="fintech-card p-5">
          <h4 className="mb-1 text-sm font-bold text-[#0B0D12]">
            Структура цикла по сценариям (мин / экземпляр)
          </h4>
          <p className="mb-3 text-xs text-[#5C606B]">
            Разделяет сокращение активной работы и гипотезу по очередям.
          </p>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scenarioChartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6E8EC" />
                <XAxis dataKey="name" interval={0} tick={{ fontSize: 11, fill: "#5C606B" }} />
                <YAxis tick={{ fontSize: 11, fill: "#5C606B" }} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgba(11,13,18,0.04)" }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Активная работа (мин)" fill="#0B0D12" radius={[8, 8, 0, 0]} />
                <Bar dataKey="Ожидание (мин)" fill="#D0D5DD" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="fintech-card p-5">
          <h4 className="mb-1 text-sm font-bold text-[#0B0D12]">
            Условные затраты по этапам: As-Is vs активный To-Be (₽/мес)
          </h4>
          <p className="mb-3 text-xs text-[#5C606B]">
            Вклад каждого шага в месячную стоимость активных трудозатрат.
          </p>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stepCostChartData}
                layout="vertical"
                margin={{ top: 8, right: 20, left: 10, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E6E8EC" />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: "#5C606B" }}
                  tickFormatter={(v) => Number(v).toLocaleString("ru-RU")}
                />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={175}
                  tick={{ fontSize: 11, fill: "#0B0D12" }}
                />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgba(10,158,88,0.06)" }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="As-Is (₽/мес)" fill="#CBD5E1" radius={[0, 6, 6, 0]} />
                <Bar dataKey="To-Be (₽/мес)" fill="#0A9E58" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Separate Optional TCO / Payback Module */}
      <div className="fintech-card">
        <InfoTooltip
          title="Опциональный калькулятор TCO и ROI"
          description="Позволяет оценить чистый эффект с учётом CAPEX внедрения и ежемесячного OPEX/API. Работает отдельно от обязательных формул процесса."
          align="left"
          widthClass="w-72"
          className="w-full"
          disabled={showTco}
        >
          <button
            type="button"
            onClick={() => setShowTco((v) => !v)}
            className="flex w-full cursor-pointer items-center justify-between px-5 py-3.5 text-left"
          >
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-[#0B0D12]">
                Опциональная модель TCO и окупаемости
              </span>
              <span className="rounded-full bg-[#FEF5E7] px-2.5 py-0.5 text-[10px] font-bold text-[#D97706]">
                Вне обязательных формул
              </span>
            </div>
            <div className="mt-0.5 text-xs text-[#5C606B]">
              Отдельная бизнес-гипотеза с учётом затрат на внедрение и сопровождение.
            </div>
          </div>
          {showTco ? (
            <ChevronUp className="h-4 w-4 text-[#5C606B]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#5C606B]" />
          )}
        </button>
        </InfoTooltip>

        {showTco && (
          <div className="border-t border-[#E6E8EC] p-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B0D12]">
                  Внедрение / CAPEX (₽)
                </label>
                <input
                  type="number"
                  min="0"
                  step="50000"
                  value={capexRub}
                  onChange={(e) => setCapexRub(e.target.value)}
                  className="w-full rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3 py-2 tabular-nums text-xs font-semibold text-[#0B0D12] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B0D12]">
                  Поддержка / API / OPEX (₽/мес)
                </label>
                <input
                  type="number"
                  min="0"
                  step="5000"
                  value={opexMonthlyRub}
                  onChange={(e) => setOpexMonthlyRub(e.target.value)}
                  className="w-full rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3 py-2 tabular-nums text-xs font-semibold text-[#0B0D12] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] p-3">
                <div className="text-[11px] text-[#5C606B]">Чистый эффект (гипотеза)</div>
                <div
                  className={`mt-1 tabular-nums text-sm font-bold ${
                    netMonthlyEffect > 0 ? "text-[#0A9E58]" : "text-[#D9261A]"
                  }`}
                >
                  {fmtRub(netMonthlyEffect)} ₽/мес
                </div>
              </div>
              <div className="rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] p-3">
                <div className="text-[11px] text-[#5C606B]">Окупаемость (простая)</div>
                <div className="mt-1 tabular-nums text-sm font-bold text-[#0B0D12]">
                  {paybackMonths !== null ? `${paybackMonths.toFixed(1)} мес` : "не окупается"}
                </div>
              </div>
            </div>
            <div className="mt-3 flex items-start gap-1.5 text-[11px] text-[#5C606B]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D97706]" />
              <span>
                Расчёт TCO отделён от обязательной методики и строится от условной валовой экономии (
                {fmtRub(grossSaving)} ₽/мес) минус введённые вами гипотезы CAPEX/OPEX.
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
