import { useState } from "react";
import { Calculator, Info } from "lucide-react";
import type { EvaluationResult } from "../types";
import { fmtHours, fmtMin, fmtPct, fmtRub, fmtSignedMin } from "../utils/format";
import { AnimatedNumber } from "./AnimatedNumber";

interface KpiLedgerStripProps {
  evaluation: EvaluationResult | null;
}

type TraceKey =
  | "active_minutes"
  | "waiting_minutes"
  | "cycle_minutes"
  | "monthly_labor_hours"
  | "monthly_labor_cost_rub";

export function KpiLedgerStrip({ evaluation }: KpiLedgerStripProps) {
  const [openTrace, setOpenTrace] = useState<TraceKey | null>(null);

  if (!evaluation) return null;

  const { as_is_kpis, to_be_kpis, delta } = evaluation;

  const cards: Array<{
    key: TraceKey;
    label: string;
    numericHero: number;
    formatHero: (v: number) => string;
    asIsVal: string;
    deltaText: string;
    isPositive: boolean;
    isNegative: boolean;
    subNote?: string;
    highlightSaving?: boolean;
  }> = [
    {
      key: "active_minutes",
      label: "Активное время",
      numericHero: to_be_kpis.active_minutes,
      formatHero: (v) => `${fmtMin(v)} мин`,
      asIsVal: `As-Is: ${fmtMin(as_is_kpis.active_minutes)} мин`,
      deltaText:
        Math.abs(delta.active_saved_per_case_min) < 1e-6
          ? "Без изменений"
          : `${fmtSignedMin(delta.active_saved_per_case_min)} (${delta.active_saved_per_case_min > 0 ? "−" : "+"}${fmtPct(delta.active_reduction_percent !== null ? Math.abs(delta.active_reduction_percent) : null)})`,
      isPositive: delta.active_saved_per_case_min > 1e-6,
      isNegative: delta.active_saved_per_case_min < -1e-6,
    },
    {
      key: "waiting_minutes",
      label: "Время ожидания",
      numericHero: to_be_kpis.waiting_minutes,
      formatHero: (v) => `${fmtMin(v)} мин`,
      asIsVal: `As-Is: ${fmtMin(as_is_kpis.waiting_minutes)} мин`,
      deltaText:
        Math.abs(delta.waiting_saved_per_case_min) < 1e-6
          ? "Без изменений"
          : fmtSignedMin(delta.waiting_saved_per_case_min),
      isPositive: delta.waiting_saved_per_case_min > 1e-6,
      isNegative: delta.waiting_saved_per_case_min < -1e-6,
      subNote: "очередь",
    },
    {
      key: "cycle_minutes",
      label: "Полный цикл",
      numericHero: to_be_kpis.cycle_minutes,
      formatHero: (v) => `${fmtMin(v)} мин`,
      asIsVal: `As-Is: ${fmtMin(as_is_kpis.cycle_minutes)} мин`,
      deltaText:
        Math.abs(delta.cycle_saved_per_case_min) < 1e-6
          ? "Без изменений"
          : `${fmtSignedMin(delta.cycle_saved_per_case_min)} (${delta.cycle_saved_per_case_min > 0 ? "−" : "+"}${fmtPct(delta.cycle_reduction_percent !== null ? Math.abs(delta.cycle_reduction_percent) : null)})`,
      isPositive: delta.cycle_saved_per_case_min > 1e-6,
      isNegative: delta.cycle_saved_per_case_min < -1e-6,
    },
    {
      key: "monthly_labor_hours",
      label: "Трудозатраты / мес",
      numericHero: to_be_kpis.monthly_labor_hours,
      formatHero: (v) => `${fmtHours(v)} ч`,
      asIsVal: `As-Is: ${fmtHours(as_is_kpis.monthly_labor_hours)} ч`,
      deltaText:
        Math.abs(delta.monthly_labor_hours_saved) < 1e-6
          ? "0 ч/мес"
          : `${delta.monthly_labor_hours_saved > 0 ? "−" : "+"}${fmtHours(Math.abs(delta.monthly_labor_hours_saved))} ч/мес`,
      isPositive: delta.monthly_labor_hours_saved > 1e-6,
      isNegative: delta.monthly_labor_hours_saved < -1e-6,
    },
    {
      key: "monthly_labor_cost_rub",
      label: "Условная стоимость / мес",
      numericHero: to_be_kpis.monthly_labor_cost_rub,
      formatHero: (v) => `${fmtRub(Math.round(v * 100) / 100)} ₽`,
      asIsVal: `As-Is: ${fmtRub(as_is_kpis.monthly_labor_cost_rub)} ₽`,
      deltaText:
        Math.abs(delta.gross_labor_saving_rub_per_month) < 1e-6
          ? "Экономия 0 ₽/мес"
          : `${delta.gross_labor_saving_rub_per_month > 0 ? "−" : "+"}${fmtRub(Math.abs(delta.gross_labor_saving_rub_per_month))} ₽/мес`,
      isPositive: delta.gross_labor_saving_rub_per_month > 1e-6,
      isNegative: delta.gross_labor_saving_rub_per_month < -1e-6,
      subNote: "не ROI",
      highlightSaving: delta.gross_labor_saving_rub_per_month > 1e-6,
    },
  ];

  return (
    <section className="no-print">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {cards.map((card) => {
          const isOpen = openTrace === card.key;
          return (
            <div key={card.key} className="relative">
              <button
                type="button"
                onClick={() => setOpenTrace(isOpen ? null : card.key)}
                title="Нажмите, чтобы увидеть точную формулу расчёта"
                className={`fintech-card fintech-card-interactive flex h-full w-full cursor-pointer flex-col justify-between p-4 text-left ${
                  isOpen
                    ? "!border-[#0B0D12] ring-1 ring-[#0B0D12]/15"
                    : card.highlightSaving
                    ? "!border-[#0A9E58]/35"
                    : ""
                }`}
              >
                <div className="w-full">
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#5C606B]">{card.label}</span>
                    <Calculator className="h-3.5 w-3.5 shrink-0 text-[#898E9A]" />
                  </div>

                  <div className="mt-2 whitespace-nowrap text-[22px] font-bold tracking-tight text-[#0B0D12] tabular-nums">
                    <AnimatedNumber value={card.numericHero} format={card.formatHero} />
                  </div>
                </div>

                <div className="mt-2.5 flex w-full flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="whitespace-nowrap text-[11px] font-medium text-[#898E9A] tabular-nums">
                      {card.asIsVal}
                    </span>
                    {card.subNote && (
                      <span className="shrink-0 text-[10px] font-medium text-[#898E9A]">
                        {card.subNote}
                      </span>
                    )}
                  </div>
                  <span
                    className={`w-fit whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                      card.isPositive
                        ? "bg-[#E7F7EF] text-[#0A9E58]"
                        : card.isNegative
                        ? "bg-[#FEECEB] text-[#D9261A]"
                        : "bg-[#F2F3F5] text-[#5C606B]"
                    }`}
                  >
                    {card.deltaText}
                  </span>
                </div>
              </button>

              {isOpen && (
                <div className="modal-pop absolute left-0 top-full z-40 mt-2 w-80 rounded-2xl bg-[#0B0D12] p-4 text-white shadow-2xl">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-xs font-bold text-white">
                      Формула: {card.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpenTrace(null)}
                      className="cursor-pointer text-[11px] font-medium text-[#898E9A] hover:text-white"
                    >
                      Закрыть
                    </button>
                  </div>
                  <div className="space-y-2 text-[11px]">
                    <div className="rounded-xl bg-white/5 p-2.5">
                      <div className="font-semibold text-[#898E9A]">As-Is:</div>
                      <div className="mt-0.5 break-words font-code text-white">
                        {as_is_kpis.formula_traces[card.key]}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#EF3124]/40 bg-[#EF3124]/15 p-2.5">
                      <div className="font-semibold text-[#FCA5A5]">To-Be:</div>
                      <div className="mt-0.5 break-words font-code text-white">
                        {to_be_kpis.formula_traces[card.key]}
                      </div>
                    </div>
                    {card.key === "monthly_labor_cost_rub" && (
                      <div className="flex items-start gap-1.5 pt-1 text-[11px] text-[#FCD34D]">
                        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{delta.disclaimer}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
