import { useEffect, useId, useRef } from "react";
import type { EvaluationResult } from "../types";
import { fmtHours, fmtRub } from "../utils/format";

const METRICS = {
  active_minutes: {
    title: "Активная работа",
    description: "Складываем время работы по всем этапам одной операции.",
    savingsKey: "active_saved_per_case_min",
  },
  waiting_minutes: {
    title: "Ожидание",
    description: "Складываем время ожидания по всем этапам одной операции.",
    savingsKey: "waiting_saved_per_case_min",
  },
  cycle_minutes: {
    title: "Длительность цикла",
    description: "К активной работе прибавляем время ожидания на одну операцию.",
    savingsKey: "cycle_saved_per_case_min",
  },
  monthly_labor_cost_rub: {
    title: "Условная экономия",
    description: "Из стоимости труда до изменений вычитаем стоимость после изменений.",
    savingsKey: "gross_labor_saving_rub_per_month",
  },
} as const;

export type KpiCalculationMetric = keyof typeof METRICS;

interface CalculationRow {
  label: string;
  before: string;
  after: string;
}

interface KpiCalculationDialogProps {
  metric: KpiCalculationMetric;
  evaluation: EvaluationResult;
  onClose: () => void;
}

const minuteFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 4 });

function formatMinutes(value: number) {
  if (value > 0 && value < 0.0001) return "< 0,0001";
  return minuteFormat.format(value);
}

function formatMoney(value: number) {
  return value > 0 && value < 0.01 ? "< 0,01" : fmtRub(value);
}

function getCalculationRows(metric: KpiCalculationMetric, evaluation: EvaluationResult): CalculationRow[] {
  const { as_is_kpis: before, to_be_kpis: after, steps } = evaluation;
  const active = {
    label: "Активная работа, мин",
    before: formatMinutes(before.active_minutes),
    after: formatMinutes(after.active_minutes),
  };

  if (metric === "cycle_minutes") {
    return [
      active,
      {
        label: "Ожидание, мин",
        before: formatMinutes(before.waiting_minutes),
        after: formatMinutes(after.waiting_minutes),
      },
    ];
  }

  if (metric === "monthly_labor_cost_rub") {
    return [
      active,
      {
        label: "Трудозатраты за месяц, ч",
        before: fmtHours(before.monthly_labor_hours),
        after: fmtHours(after.monthly_labor_hours),
      },
    ];
  }

  const isActive = metric === "active_minutes";
  return steps.map((step) => ({
    label: step.name,
    before: formatMinutes(isActive ? step.as_is_processing_min : step.as_is_waiting_min),
    after: formatMinutes(isActive ? step.to_be_processing_min : step.to_be_waiting_min),
  }));
}

export function KpiCalculationDialog({ metric, evaluation, onClose }: KpiCalculationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const { title, description, savingsKey } = METRICS[metric];
  const isMoney = metric === "monthly_labor_cost_rub";
  const isStepBreakdown = metric === "active_minutes" || metric === "waiting_minutes";
  const format = isMoney ? formatMoney : formatMinutes;
  const unit = isMoney ? "₽/мес" : "мин";
  const saved = evaluation.delta[savingsKey];
  const rows = getCalculationRows(metric, evaluation);
  const { effective_monthly_volume: volume, effective_hourly_cost_rub: rate } = evaluation.context;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.setAttribute("closedby", "any");
    dialog.showModal();
  }, []);

  const savingsLabel = isMoney ? "Экономия" : "Сокращение на";
  const increaseLabel = isMoney ? "Рост затрат на" : "Рост на";
  const summary = saved === 0
    ? "Без изменений"
    : `${saved > 0 ? savingsLabel : increaseLabel} ${format(Math.abs(saved))} ${unit}`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh_-_1.5rem)] w-[calc(100%_-_1.5rem)] max-w-xl flex-col overflow-hidden overscroll-contain rounded-2xl border border-[#E5E7EB] bg-white p-0 text-[#111214] shadow-2xl open:flex backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-[#0B0D12]/50"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#E5E7EB] px-4 py-3 sm:px-6 sm:py-4">
        <h1 id={titleId} className="text-lg font-extrabold leading-tight sm:text-xl">{title}</h1>
        <form method="dialog" className="shrink-0">
          <button type="submit" className="min-h-10 cursor-pointer rounded-lg border border-[#E5E7EB] px-3 text-xs font-semibold hover:bg-[#F6F7F8]">
            Закрыть
          </button>
        </form>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-label="Подробности расчёта"
        className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#EF3124] sm:p-6"
      >
        <p id={descriptionId} className="text-sm leading-relaxed text-[#5C606B]">{description}</p>
        <dl className="grid grid-cols-2 divide-x divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-[#F6F7F8]">
          <div className="min-w-0 px-3 py-2.5 sm:px-4">
            <dt className="text-xs font-semibold text-[#5C606B]">До изменений</dt>
            <dd className="mt-1 wrap-anywhere text-lg font-extrabold leading-snug tabular-nums sm:text-2xl">
              {format(evaluation.as_is_kpis[metric])} <span className="whitespace-nowrap text-xs font-semibold">{unit}</span>
            </dd>
          </div>
          <div className="min-w-0 px-3 py-2.5 sm:px-4">
            <dt className="text-xs font-semibold text-[#5C606B]">После изменений</dt>
            <dd className="mt-1 wrap-anywhere text-lg font-extrabold leading-snug tabular-nums sm:text-2xl">
              {format(evaluation.to_be_kpis[metric])} <span className="whitespace-nowrap text-xs font-semibold">{unit}</span>
            </dd>
          </div>
        </dl>
        <p className={`text-sm font-bold ${saved > 0 ? "text-[#087A49]" : saved < 0 ? "text-[#B42318]" : "text-[#5C606B]"}`}>
          {summary}
        </p>

        {isMoney && (
          <div className="space-y-2 border-t border-[#E5E7EB] pt-3 text-sm text-[#5C606B]">
            <dl className="flex flex-wrap gap-x-5 gap-y-1">
              <div className="flex flex-wrap gap-x-1.5">
                <dt>Объём</dt><dd className="font-bold text-[#111214]">{volume.toLocaleString("ru-RU")} опер./мес</dd>
              </div>
              <div className="flex flex-wrap gap-x-1.5">
                <dt>Ставка</dt><dd className="font-bold text-[#111214]">{formatMoney(rate)} ₽/ч</dd>
              </div>
            </dl>
            <p>Часы за месяц = объём × активное время ÷ 60. Стоимость = часы за месяц × ставка.</p>
          </div>
        )}

        <table className="w-full table-fixed border-separate border-spacing-0 text-left text-xs sm:text-sm">
          <caption className="sr-only">{isStepBreakdown ? "Время по этапам, минуты" : "Из чего складывается расчёт"}</caption>
          <thead className="sticky top-0 bg-white text-[#5C606B]">
            <tr>
              <th scope="col" className="w-[53%] border-b border-[#E5E7EB] py-2 pr-2">
                {isStepBreakdown ? "Этап" : "Показатель"}
              </th>
              <th scope="col" className="border-b border-[#E5E7EB] px-1 py-2 text-right">
                {isStepBreakdown ? "До, мин" : "До"}
              </th>
              <th scope="col" className="border-b border-[#E5E7EB] py-2 pl-1 text-right">
                {isStepBreakdown ? "После, мин" : "После"}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                <th scope="row" className="wrap-anywhere border-b border-[#E5E7EB] py-2.5 pr-2 font-medium">
                  {row.label}
                </th>
                <td className="wrap-anywhere border-b border-[#E5E7EB] px-1 py-2.5 text-right tabular-nums">{row.before}</td>
                <td className="wrap-anywhere border-b border-[#E5E7EB] py-2.5 pl-1 text-right tabular-nums">{row.after}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {isMoney && (
          <p className="text-xs leading-relaxed text-[#5C606B]">
            Часы показаны с округлением. При расчёте стоимости учитываются полные значения.
            Экономия относится только к труду. Расходы на внедрение и сопровождение считаются отдельно.
          </p>
        )}
      </div>
    </dialog>
  );
}
