import { useEffect, useState } from "react";
import { Calculator, Info, RotateCcw } from "lucide-react";
import type { ComparisonContext, EvaluationResult, ProcessData, SampleMeta } from "../types";
import { fmtHours, fmtMin, fmtPct, fmtRub, fmtSignedMin } from "../utils/format";
import { AnimatedNumber } from "./AnimatedNumber";
import { InfoTooltip } from "./InfoTooltip";

interface KpiLedgerStripProps {
  activeProcess: ProcessData | null;
  samples: SampleMeta[];
  evaluation: EvaluationResult | null;
  onSelectSample: (processId: string) => void;
  onApplyContext: (ctx: ComparisonContext) => void;
  onResetContext: () => void;
  onResetToBe: () => void;
  hasActiveScenario: boolean;
  loading: boolean;
}

type TraceKey =
  | "active_minutes"
  | "waiting_minutes"
  | "cycle_minutes"
  | "monthly_labor_hours"
  | "monthly_labor_cost_rub";

function pluralSteps(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} этап`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} этапа`;
  return `${n} этапов`;
}

export function KpiLedgerStrip({
  activeProcess,
  samples,
  evaluation,
  onSelectSample,
  onApplyContext,
  onResetContext,
  onResetToBe,
  hasActiveScenario,
  loading,
}: KpiLedgerStripProps) {
  const [openTrace, setOpenTrace] = useState<TraceKey | null>(null);
  const [showWarnings, setShowWarnings] = useState(false);
  const [volInput, setVolInput] = useState("");
  const [rateInput, setRateInput] = useState("");

  useEffect(() => {
    if (!evaluation) return;
    setVolInput(String(evaluation.context.effective_monthly_volume));
    setRateInput(String(evaluation.context.effective_hourly_cost_rub));
  }, [
    evaluation?.context.effective_monthly_volume,
    evaluation?.context.effective_hourly_cost_rub,
    evaluation?.process_id,
  ]);

  if (!evaluation || !activeProcess) return null;

  const { as_is_kpis, to_be_kpis, delta, context, warnings } = evaluation;

  const handleContextSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const parsedVol = parseInt(volInput, 10);
    const parsedRate = parseFloat(rateInput);
    if (Number.isNaN(parsedVol) || parsedVol < 1) return;
    if (Number.isNaN(parsedRate) || parsedRate < 0) return;
    onApplyContext({ monthly_volume: parsedVol, hourly_cost_rub: parsedRate });
  };

  const renderInspector = (key: TraceKey, title: string, alignRight = false) => {
    if (openTrace !== key) return null;
    return (
      <div
        className={`modal-pop absolute top-full z-40 mt-2 w-80 rounded-2xl bg-[#111214] p-4 text-white shadow-2xl ${
          alignRight ? "right-0" : "left-0"
        }`}
      >
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-xs font-bold text-white">Формула: {title}</span>
          <button
            type="button"
            onClick={() => setOpenTrace(null)}
            className="cursor-pointer text-[11px] font-medium text-[#9CA3AF] hover:text-white"
          >
            Закрыть
          </button>
        </div>
        <div className="space-y-2 text-[11px]">
          <div className="rounded-xl bg-white/[0.06] p-2.5">
            <div className="font-semibold text-[#9CA3AF]">As-Is:</div>
            <div className="mt-0.5 break-words font-code text-white">
              {as_is_kpis.formula_traces[key]}
            </div>
          </div>
          <div className="rounded-xl border border-[#EF3124]/40 bg-[#EF3124]/15 p-2.5">
            <div className="font-semibold text-[#FCA5A5]">To-Be:</div>
            <div className="mt-0.5 break-words font-code text-white">
              {to_be_kpis.formula_traces[key]}
            </div>
          </div>
          {key === "monthly_labor_cost_rub" && (
            <div className="space-y-1.5 pt-1 text-[11px]">
              <div className="rounded-xl bg-white/[0.06] p-2 font-code text-white/90">
                Трудозатраты: {to_be_kpis.formula_traces.monthly_labor_hours}
              </div>
              <div className="flex items-start gap-1.5 text-[#FCD34D]">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{delta.disclaimer}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const cycleSaved = delta.cycle_saved_per_case_min;
  const activeSaved = delta.active_saved_per_case_min;
  const waitSaved = delta.waiting_saved_per_case_min;
  const grossSaving = delta.gross_labor_saving_rub_per_month;

  return (
    <section className="no-print space-y-4">
      {/* Top Split Hero */}
      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
        {/* Left: Meta Pills + Big Headline + Comparison Context */}
        <div className="flex flex-col justify-between gap-4 lg:col-span-7">
          <div>
            {/* Meta row + Sample Switcher */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 font-code text-xs font-bold text-[#111214]">
                {activeProcess.process_id}
              </span>
              <span className="text-xs font-medium text-[#6B7280]">
                Учебный сценарий · {pluralSteps(activeProcess.steps.length)}
              </span>

              <div className="flex items-center gap-1 rounded-xl border border-[#E5E7EB] bg-white p-0.5">
                {samples.map((s) => {
                  const active = activeProcess.process_id === s.process_id;
                  return (
                    <button
                      key={s.process_id}
                      type="button"
                      disabled={loading}
                      onClick={() => onSelectSample(s.process_id)}
                      className={`cursor-pointer rounded-lg px-2 py-0.5 font-code text-[11px] font-semibold transition-colors ${
                        active
                          ? "bg-[#111214] text-white"
                          : "text-[#6B7280] hover:text-[#111214]"
                      }`}
                    >
                      {s.process_id}
                    </button>
                  );
                })}
              </div>

              {warnings.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowWarnings((v) => !v)}
                    className="flex cursor-pointer items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#6B7280] hover:text-[#111214]"
                  >
                    <Info className="h-3 w-3 text-[#EF3124]" />
                    <span>Примечания ({warnings.length})</span>
                  </button>
                  {showWarnings && (
                    <div className="modal-pop absolute left-0 top-full z-40 mt-2 w-80 rounded-2xl border border-[#E5E7EB] bg-white p-3.5 text-xs text-[#6B7280] shadow-xl">
                      <div className="mb-1.5 flex items-center justify-between font-bold text-[#111214]">
                        <span>Примечания методики</span>
                        <button
                          type="button"
                          onClick={() => setShowWarnings(false)}
                          className="cursor-pointer text-[11px] font-medium text-[#6B7280]"
                        >
                          Закрыть
                        </button>
                      </div>
                      <div className="space-y-1.5">
                        {warnings.map((w, i) => (
                          <div key={i} className="rounded-xl bg-[#F6F7F8] p-2">
                            {w.message}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Huge Bold Editorial Headline */}
            <h1 className="mt-3 text-3xl font-extrabold leading-[1.06] tracking-[-0.03em] text-[#111214] sm:text-[44px]">
              {activeProcess.name}
            </h1>

            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#6B7280]">
              Сравните активную работу и ожидание по шагам и посмотрите, какие изменения сокращают цикл.
            </p>
          </div>

          {/* Slim Comparison Context Bar */}
          <form
            onSubmit={handleContextSubmit}
            className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 shadow-[0_2px_8px_rgba(17,18,20,0.02)]"
          >
            <InfoTooltip
              title="Единый контекст сравнения"
              description="Объём операций в месяц и часовая ставка применяются сразу к As-Is и к To-Be для честного сравнения без искажения исходных цифр."
              align="left"
              widthClass="w-72"
            >
              <span className="inline-flex cursor-help items-center gap-1 text-xs font-semibold text-[#6B7280]">
                <span>Контекст:</span>
                <Info className="h-3 w-3 text-[#9CA3AF]" />
              </span>
            </InfoTooltip>
            <label className="flex items-center gap-1.5 text-xs text-[#111214]">
              <span className="text-[#6B7280]">Объём</span>
              <input
                type="number"
                min={1}
                step={1}
                value={volInput}
                onChange={(e) => setVolInput(e.target.value)}
                onBlur={() => handleContextSubmit()}
                className="w-20 rounded-lg border border-[#E5E7EB] bg-[#F6F7F8] px-2 py-1 tabular-nums text-xs font-bold text-[#111214] focus:border-[#111214] focus:bg-white focus:outline-none"
              />
              <span className="text-[#9CA3AF]">/мес</span>
            </label>

            <label className="flex items-center gap-1.5 text-xs text-[#111214]">
              <span className="text-[#6B7280]">Ставка</span>
              <input
                type="number"
                min={0}
                step={50}
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value)}
                onBlur={() => handleContextSubmit()}
                className="w-20 rounded-lg border border-[#E5E7EB] bg-[#F6F7F8] px-2 py-1 tabular-nums text-xs font-bold text-[#111214] focus:border-[#111214] focus:bg-white focus:outline-none"
              />
              <span className="text-[#9CA3AF]">₽/ч</span>
            </label>

            <button
              type="submit"
              className="cursor-pointer rounded-lg bg-[#111214] px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#272A30]"
            >
              Ок
            </button>

            {context.is_overridden && (
              <button
                type="button"
                onClick={onResetContext}
                className="flex cursor-pointer items-center gap-1 rounded-lg bg-[#FEF5E7] px-2.5 py-1 text-[11px] font-semibold text-[#D97706] hover:bg-[#FDE68A]/60"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Сброс контекста</span>
              </button>
            )}

            {hasActiveScenario && (
              <button
                type="button"
                onClick={onResetToBe}
                className="ml-auto flex cursor-pointer items-center gap-1 rounded-lg border border-[#E5E7EB] px-2.5 py-1 text-[11px] font-semibold text-[#6B7280] hover:border-[#EF3124]/40 hover:text-[#EF3124]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Сбросить To-Be</span>
              </button>
            )}
          </form>
        </div>

        {/* Right: Dark Hero Cycle Card matching mockup */}
        <div className="relative lg:col-span-5">
          <InfoTooltip
            title="Длительность полного цикла"
            description="Сумма активного времени и времени ожидания по всем этапам на 1 экземпляр процесса."
            footer="Нажмите на карточку, чтобы раскрыть пошаговую формулу."
            align="right"
            widthClass="w-72"
            className="h-full w-full"
            disabled={openTrace === "cycle_minutes"}
          >
            <button
              type="button"
              onClick={() => setOpenTrace(openTrace === "cycle_minutes" ? null : "cycle_minutes")}
              className="dark-stage relative flex h-full w-full cursor-pointer flex-col justify-between overflow-hidden p-7 text-left transition-transform duration-200 hover:-translate-y-0.5"
            >
            {/* Decorative translucent crimson ring arc */}
            <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full border-[28px] border-[#EF3124]/25" />

            <div className="relative z-10 flex w-full items-center justify-between">
              <span className="text-sm font-medium text-[#A1A5B0]">Длительность цикла</span>
              <Calculator className="h-4 w-4 text-[#6B7280]" />
            </div>

            <div className="relative z-10 my-4 flex items-baseline gap-2.5">
              <span className="tabular-nums text-5xl font-extrabold leading-none tracking-[-0.04em] text-white sm:text-[64px]">
                <AnimatedNumber value={to_be_kpis.cycle_minutes} format={fmtMin} />
              </span>
              <span className="text-lg font-medium text-[#A1A5B0]">мин</span>
            </div>

            <div className="relative z-10 flex flex-wrap items-center gap-2.5">
              <span className="tabular-nums text-xs font-medium text-[#9CA3AF]">
                As-Is · {fmtMin(as_is_kpis.cycle_minutes)} мин
              </span>
              <span
                className={`rounded-full px-3 py-1 tabular-nums text-xs font-bold ${
                  cycleSaved > 1e-6
                    ? "bg-[#10B981]/20 text-[#4ADE80]"
                    : cycleSaved < -1e-6
                    ? "bg-[#EF3124]/25 text-[#FF8A80]"
                    : "bg-white/10 text-[#9CA3AF]"
                }`}
              >
                {Math.abs(cycleSaved) < 1e-6
                  ? "Без изменений"
                  : `${fmtSignedMin(cycleSaved)} · ${cycleSaved > 0 ? "−" : "+"}${fmtPct(
                      delta.cycle_reduction_percent !== null
                        ? Math.abs(delta.cycle_reduction_percent)
                        : null
                    )}`}
              </span>
            </div>
          </button>
          </InfoTooltip>
          {renderInspector("cycle_minutes", "Полный цикл", true)}
        </div>
      </div>

      {/* 3-Card Secondary KPI Row */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Card 1: Active Work */}
        <div className="relative">
          <InfoTooltip
            title="Активная работа (processing)"
            description="Суммарное время непосредственной работы исполнителей/сервисов. Напрямую определяет трудозатраты и стоимость."
            footer="Нажмите, чтобы раскрыть формулу расчёта."
            align="left"
            widthClass="w-72"
            className="h-full w-full"
            disabled={openTrace === "active_minutes"}
          >
            <button
              type="button"
              onClick={() => setOpenTrace(openTrace === "active_minutes" ? null : "active_minutes")}
              className="editorial-card editorial-card-interactive flex h-full w-full cursor-pointer flex-col justify-between p-5 text-left"
            >
            <div className="flex w-full items-center justify-between">
              <span className="text-xs font-semibold text-[#6B7280]">Активная работа</span>
              <Calculator className="h-3.5 w-3.5 text-[#9CA3AF]" />
            </div>
            <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5 tabular-nums">
                <span className="text-2xl font-extrabold text-[#111214]">
                  {fmtMin(as_is_kpis.active_minutes)} →{" "}
                  <AnimatedNumber value={to_be_kpis.active_minutes} format={fmtMin} />
                </span>
                <span className="text-xs font-medium text-[#6B7280]">мин</span>
              </div>
              {Math.abs(activeSaved) >= 1e-6 && (
                <span
                  className={`rounded-full px-2.5 py-0.5 tabular-nums text-[11px] font-bold ${
                    activeSaved > 0
                      ? "bg-[#E7F7EF] text-[#0A9E58]"
                      : "bg-[#FEECEB] text-[#D9261A]"
                  }`}
                >
                  {fmtSignedMin(activeSaved)}
                </span>
              )}
            </div>
          </button>
          </InfoTooltip>
          {renderInspector("active_minutes", "Активная работа")}
        </div>

        {/* Card 2: Waiting */}
        <div className="relative">
          <InfoTooltip
            title="Время ожидания (waiting)"
            description="Межоперационные очереди и простои. Увеличивают полный цикл заявки, но не входят в стоимость активного труда."
            footer="Нажмите, чтобы раскрыть формулу расчёта."
            align="center"
            widthClass="w-72"
            className="h-full w-full"
            disabled={openTrace === "waiting_minutes"}
          >
            <button
              type="button"
              onClick={() => setOpenTrace(openTrace === "waiting_minutes" ? null : "waiting_minutes")}
              className="editorial-card editorial-card-interactive flex h-full w-full cursor-pointer flex-col justify-between p-5 text-left"
            >
            <div className="flex w-full items-center justify-between">
              <span className="text-xs font-semibold text-[#6B7280]">Ожидание</span>
              <Calculator className="h-3.5 w-3.5 text-[#9CA3AF]" />
            </div>
            <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5 tabular-nums">
                <span className="text-2xl font-extrabold text-[#111214]">
                  {fmtMin(as_is_kpis.waiting_minutes)} →{" "}
                  <AnimatedNumber value={to_be_kpis.waiting_minutes} format={fmtMin} />
                </span>
                <span className="text-xs font-medium text-[#6B7280]">мин</span>
              </div>
              {Math.abs(waitSaved) >= 1e-6 && (
                <span
                  className={`rounded-full px-2.5 py-0.5 tabular-nums text-[11px] font-bold ${
                    waitSaved > 0
                      ? "bg-[#E7F7EF] text-[#0A9E58]"
                      : "bg-[#FEECEB] text-[#D9261A]"
                  }`}
                >
                  {fmtSignedMin(waitSaved)}
                </span>
              )}
            </div>
          </button>
          </InfoTooltip>
          {renderInspector("waiting_minutes", "Время ожидания")}
        </div>

        {/* Card 3: Conditional Gross Savings */}
        <div className="relative">
          <InfoTooltip
            title="Условная валовая экономия (не ROI)"
            description="Разница месячной стоимости активных трудозатрат As-Is и To-Be. НЕ учитывает CAPEX внедрения, лицензии, API и поддержку (для этого есть вкладка TCO)."
            footer="Нажмите, чтобы раскрыть точную формулу расчёта."
            align="right"
            widthClass="w-72"
            className="h-full w-full"
            disabled={openTrace === "monthly_labor_cost_rub"}
          >
            <button
              type="button"
              onClick={() =>
                setOpenTrace(
                  openTrace === "monthly_labor_cost_rub" ? null : "monthly_labor_cost_rub"
                )
              }
              className={`editorial-card-interactive flex h-full w-full cursor-pointer flex-col justify-between rounded-[20px] border p-5 text-left ${
                grossSaving > 1e-6
                  ? "border-[#BBF7D0] bg-[#ECFDF5] shadow-[0_2px_12px_rgba(10,158,88,0.06)]"
                  : grossSaving < -1e-6
                  ? "border-[#FCD6D2] bg-[#FFF1EF] shadow-[0_2px_12px_rgba(239,49,36,0.05)]"
                  : "border-[#E5E7EB] bg-white shadow-[0_2px_12px_rgba(17,18,20,0.03)]"
              }`}
            >
            <div className="flex w-full items-center justify-between">
              <span className="text-xs font-semibold text-[#6B7280]">
                Условная экономия
              </span>
              <span className="tabular-nums text-[11px] font-semibold text-[#6B7280]">
                {fmtHours(to_be_kpis.monthly_labor_hours)} ч/мес · не ROI
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5 tabular-nums">
                <span
                  className={`text-[26px] font-extrabold tracking-tight ${
                    grossSaving > 1e-6
                      ? "text-[#0A9E58]"
                      : grossSaving < -1e-6
                      ? "text-[#D9261A]"
                      : "text-[#111214]"
                  }`}
                >
                  <AnimatedNumber
                    value={grossSaving}
                    format={(v) => fmtRub(Math.round(v * 100) / 100)}
                  />
                </span>
                <span className="text-xs font-semibold text-[#6B7280]">₽/мес.</span>
              </div>
              <span className="tabular-nums text-[11px] font-medium text-[#6B7280]">
                {fmtRub(as_is_kpis.monthly_labor_cost_rub)} →{" "}
                {fmtRub(to_be_kpis.monthly_labor_cost_rub)} ₽
              </span>
            </div>
          </button>
          </InfoTooltip>
          {renderInspector("monthly_labor_cost_rub", "Условная стоимость и экономия", true)}
        </div>
      </div>
    </section>
  );
}
