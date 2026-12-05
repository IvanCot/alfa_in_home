import { Fragment, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, Eye, Flame, Info, Lock } from "lucide-react";
import type {
  AnalysisResult,
  EvaluationResult,
  ProblemSignal,
  StepEvaluation,
} from "../types";
import { fmtMin, fmtSignedMin } from "../utils/format";

export type GraphViewMode = "as_is" | "to_be" | "diff";

const SIGNAL_SHORT_LABELS: Record<string, string> = {
  HIGH_ACTIVE_TIME_SHARE: "Долгая работа",
  HIGH_WAITING_QUEUE: "Очередь ожидания",
  HIGH_ERROR_RATE: "Ошибки ≥5%",
  MODERATE_ERROR_RATE: "Риск ошибок",
  HIGH_MONTHLY_COST: "Высокая стоимость",
  REPETITIVE_MANUAL_WORK: "Рутина (allow)",
};

interface ProcessGraphCanvasProps {
  evaluation: EvaluationResult | null;
  analysis: AnalysisResult | null;
  viewMode: GraphViewMode;
  onChangeViewMode: (mode: GraphViewMode) => void;
  selectedStepId: string | null;
  onSelectStep: (stepId: string) => void;
  heatmapOn: boolean;
  onToggleHeatmap: () => void;
  activePresetKey: string;
  hasDefaultSampleScenario: boolean;
  onSelectAsIsOnly: () => void;
  onSelectDefaultSampleScenario: () => void;
  onSelectPreset: (presetKey: string) => void;
}

function StepBar({
  activeMin,
  waitMin,
  maxTotal,
}: {
  activeMin: number;
  waitMin: number;
  maxTotal: number;
}) {
  const safeMax = Math.max(maxTotal, 1);
  const activePct = Math.min((activeMin / safeMax) * 100, 100);
  const waitPct = Math.min((waitMin / safeMax) * 100, Math.max(0, 100 - activePct));
  return (
    <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
      <div
        style={{ width: `${activePct}%` }}
        className="bg-[#E05247]"
        title={`Активная работа: ${fmtMin(activeMin)} мин`}
      />
      <div
        style={{ width: `${waitPct}%` }}
        className="bar-hatched-dark"
        title={`Ожидание: ${fmtMin(waitMin)} мин`}
      />
    </div>
  );
}

export function ProcessGraphCanvas({
  evaluation,
  analysis,
  viewMode,
  onChangeViewMode,
  selectedStepId,
  onSelectStep,
  heatmapOn,
  onToggleHeatmap,
  activePresetKey,
  hasDefaultSampleScenario,
  onSelectAsIsOnly,
  onSelectDefaultSampleScenario,
  onSelectPreset,
}: ProcessGraphCanvasProps) {
  const [signalPopoverOpen, setSignalPopoverOpen] = useState(false);

  if (!evaluation) return null;

  const signalsByStep = new Map<string, ProblemSignal[]>();
  if (analysis) {
    for (const rec of analysis.step_recommendations) {
      signalsByStep.set(rec.step_id, rec.signals);
    }
  }

  let highStepCount = 0;
  let medStepCount = 0;
  for (const step of evaluation.steps) {
    const stepSignals = signalsByStep.get(step.step_id) || [];
    if (stepSignals.some((s) => s.severity === "high")) {
      highStepCount += 1;
    } else if (stepSignals.some((s) => s.severity === "medium")) {
      medStepCount += 1;
    }
  }
  const totalSignalSteps = highStepCount + medStepCount;
  const cleanStepCount = Math.max(0, evaluation.steps.length - totalSignalSteps);

  const maxStepTotal = Math.max(
    ...evaluation.steps.map((s) =>
      Math.max(
        s.as_is_processing_min + s.as_is_waiting_min,
        s.to_be_processing_min + s.to_be_waiting_min
      )
    ),
    1
  );

  // Build rows of 3 for boustrophedon snaking flow (01 -> 02 -> 03 -> ↓ -> 06 <- 05 <- 04)
  const indexedSteps = evaluation.steps.map((step, idx) => ({ step, idx }));
  const rows: Array<{
    rowIndex: number;
    isOdd: boolean;
    slots: Array<{ step: StepEvaluation; idx: number } | null>;
  }> = [];

  for (let start = 0; start < indexedSteps.length; start += 3) {
    const rowIndex = Math.floor(start / 3);
    const isOdd = rowIndex % 2 === 1;
    const chunk = indexedSteps.slice(start, start + 3);
    if (isOdd) {
      const reversed: Array<{ step: StepEvaluation; idx: number } | null> = [
        ...chunk,
      ].reverse();
      while (reversed.length < 3) {
        reversed.unshift(null);
      }
      rows.push({ rowIndex, isOdd, slots: reversed });
    } else {
      const normal: Array<{ step: StepEvaluation; idx: number } | null> = [...chunk];
      while (normal.length < 3 && indexedSteps.length > 3) {
        normal.push(null);
      }
      rows.push({ rowIndex, isOdd, slots: normal });
    }
  }

  const renderStepCard = (step: StepEvaluation, idx: number) => {
    const selected = selectedStepId === step.step_id;
    const signals = signalsByStep.get(step.step_id) || [];
    const hasHighSignal = signals.some((s) => s.severity === "high");
    const hasMedSignal = signals.some((s) => s.severity === "medium");

    const asIsTotal = step.as_is_processing_min + step.as_is_waiting_min;
    const toBeTotal = step.to_be_processing_min + step.to_be_waiting_min;
    const totalSaved = step.processing_delta_min + step.waiting_delta_min;

    let cardClasses =
      "border-white/[0.08] bg-[#1D1F24] hover:border-white/20 hover:-translate-y-0.5";
    if (heatmapOn) {
      if (hasHighSignal) {
        cardClasses =
          "border-[#EF3124]/80 bg-gradient-to-b from-[#3A1619] via-[#26171A] to-[#1D1F24] shadow-[0_0_24px_rgba(239,49,36,0.18)] hover:border-[#EF3124] hover:-translate-y-0.5";
      } else if (hasMedSignal) {
        cardClasses =
          "border-[#F59E0B]/75 bg-gradient-to-b from-[#332612] via-[#241E16] to-[#1D1F24] shadow-[0_0_20px_rgba(245,158,11,0.14)] hover:border-[#F59E0B] hover:-translate-y-0.5";
      } else {
        cardClasses =
          "border-[#10B981]/30 bg-[#181D1C]/90 opacity-75 hover:opacity-100 hover:border-[#10B981]/55 hover:-translate-y-0.5";
      }
      if (selected) {
        cardClasses += " ring-2 ring-white/85 ring-offset-2 ring-offset-[#141517] opacity-100";
      }
    } else if (selected) {
      cardClasses =
        "border-[#EF3124]/70 bg-gradient-to-b from-[#2B181A] to-[#1D1F24] shadow-[0_0_0_1px_rgba(239,49,36,0.28)]";
    }

    const sortedSignals = [...signals].sort((a, b) => {
      const rank = { high: 0, medium: 1, low: 2 };
      return rank[a.severity] - rank[b.severity];
    });
    const visibleSignals = sortedSignals.slice(0, 2);
    const hiddenSignals = sortedSignals.slice(2);

    const numStr = String(idx + 1).padStart(2, "0");

    const numBadgeClasses = heatmapOn
      ? hasHighSignal
        ? "bg-[#EF3124] text-white shadow-[0_0_10px_rgba(239,49,36,0.45)]"
        : hasMedSignal
        ? "bg-[#F59E0B] text-[#111214]"
        : "bg-[#10B981]/20 text-[#4ADE80]"
      : selected
      ? "bg-[#EF3124]/25 text-[#FF8A80]"
      : "bg-white/10 text-[#A1A5B0]";

    return (
      <button
        key={step.step_id}
        type="button"
        onClick={() => onSelectStep(step.step_id)}
        className={`relative flex h-full w-full cursor-pointer flex-col justify-between overflow-hidden rounded-[18px] border p-4 text-left transition-all duration-200 ${cardClasses}`}
      >
        {heatmapOn && (
          <div
            className={`absolute inset-x-0 top-0 h-[3px] ${
              hasHighSignal
                ? "bg-[#EF3124]"
                : hasMedSignal
                ? "bg-[#F59E0B]"
                : "bg-[#10B981]/55"
            }`}
          />
        )}
        <div>
          {/* Header */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <span
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md tabular-nums text-[11px] font-bold transition-colors ${numBadgeClasses}`}
              >
                {numStr}
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-bold leading-snug text-white">
                  {step.name}
                </div>
                <div className="mt-0.5 text-[11px] text-[#9CA3AF]">{step.role}</div>
              </div>
            </div>

            {step.automation_policy === "manual_only" ? (
              <span
                title="Только вручную (manual_only)"
                className="shrink-0 rounded-md bg-[#F59E0B]/15 p-1 text-[#FBBF24]"
              >
                <Lock className="h-3 w-3" />
              </span>
            ) : step.automation_policy === "human_review" ? (
              <span
                title="Контроль человека (human_review)"
                className="shrink-0 rounded-md bg-white/10 p-1 text-[#C4B5FD]"
              >
                <Eye className="h-3 w-3" />
              </span>
            ) : null}
          </div>

          {/* Signal Chips (visible only when Signals mode is ON) */}
          {heatmapOn && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {visibleSignals.length > 0 ? (
                <>
                  {visibleSignals.map((sig) => {
                    const isHigh = sig.severity === "high";
                    return (
                      <span
                        key={sig.code}
                        title={`${sig.title}: ${sig.fact}`}
                        className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-tight ${
                          isHigh
                            ? "border-[#EF3124]/45 bg-[#EF3124]/20 text-[#FFA39B]"
                            : "border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#FCD34D]"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            isHigh ? "bg-[#EF3124]" : "bg-[#F59E0B]"
                          }`}
                        />
                        {SIGNAL_SHORT_LABELS[sig.code] || sig.title}
                      </span>
                    );
                  })}
                  {hiddenSignals.length > 0 && (
                    <span
                      title={hiddenSignals.map((s) => `${s.title}: ${s.fact}`).join("\n")}
                      className="inline-flex items-center rounded-md border border-white/15 bg-white/[0.08] px-1.5 py-0.5 tabular-nums text-[10px] font-semibold text-[#D1D5DB]"
                    >
                      +{hiddenSignals.length}
                    </span>
                  )}
                </>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md border border-[#10B981]/30 bg-[#10B981]/12 px-1.5 py-0.5 text-[10px] font-semibold leading-tight text-[#4ADE80]">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" />
                  Норма · без сигналов
                </span>
              )}
            </div>
          )}

          {/* Metrics & Bars */}
          {viewMode === "diff" ? (
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[10px] font-medium text-[#8E939E]">As-Is</div>
                <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-xs font-bold text-white">
                    {fmtMin(asIsTotal)} мин
                  </span>
                  <span className="text-[10px] text-[#8E939E]">
                    {fmtMin(step.as_is_processing_min)} + {fmtMin(step.as_is_waiting_min)}
                  </span>
                </div>
                <StepBar
                  activeMin={step.as_is_processing_min}
                  waitMin={step.as_is_waiting_min}
                  maxTotal={maxStepTotal}
                />
              </div>

              <div>
                <div className="text-[10px] font-medium text-[#8E939E]">To-Be</div>
                <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-xs font-bold text-white">
                    {fmtMin(toBeTotal)} мин
                  </span>
                  <span className="text-[10px] text-[#8E939E]">
                    {fmtMin(step.to_be_processing_min)} + {fmtMin(step.to_be_waiting_min)}
                  </span>
                </div>
                <StepBar
                  activeMin={step.to_be_processing_min}
                  waitMin={step.to_be_waiting_min}
                  maxTotal={maxStepTotal}
                />
              </div>
            </div>
          ) : (
            <div className="mt-4">
              <div className="text-[10px] font-medium text-[#8E939E]">
                {viewMode === "as_is" ? "As-Is" : "To-Be"}
              </div>
              <div className="mt-0.5 flex items-baseline justify-between gap-2 tabular-nums">
                <span className="text-sm font-bold text-white">
                  {fmtMin(viewMode === "as_is" ? asIsTotal : toBeTotal)} мин
                </span>
                <span className="text-[11px] text-[#9CA3AF]">
                  {fmtMin(
                    viewMode === "as_is" ? step.as_is_processing_min : step.to_be_processing_min
                  )}{" "}
                  +{" "}
                  {fmtMin(
                    viewMode === "as_is" ? step.as_is_waiting_min : step.to_be_waiting_min
                  )}
                </span>
              </div>
              <StepBar
                activeMin={
                  viewMode === "as_is" ? step.as_is_processing_min : step.to_be_processing_min
                }
                waitMin={
                  viewMode === "as_is" ? step.as_is_waiting_min : step.to_be_waiting_min
                }
                maxTotal={maxStepTotal}
              />
            </div>
          )}
        </div>

        {/* Footer: Effect */}
        <div className="mt-3.5 flex items-center justify-between border-t border-white/[0.08] pt-2.5 text-[11px]">
          <span className="text-[#8E939E]">Эффект</span>
          <span
            className={`tabular-nums font-bold ${
              totalSaved > 1e-6
                ? "text-[#4ADE80]"
                : totalSaved < -1e-6
                ? "text-[#FF8A80]"
                : "text-[#8E939E]"
            }`}
          >
            {fmtSignedMin(totalSaved)}
          </span>
        </div>
      </button>
    );
  };

  return (
    <div className="dark-stage p-5 sm:p-6">
      {/* Stage Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white">Граф процесса</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#9CA3AF]">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-3 rounded-xs bg-[#E05247]" />
              Активная работа
            </span>
            <span className="flex items-center gap-1.5">
              <span className="bar-hatched-dark inline-block h-2 w-3 rounded-xs" />
              Ожидание
            </span>
            {heatmapOn && analysis && (
              <>
                <span className="hidden h-3 w-px bg-white/15 sm:inline-block" />
                <span className="flex items-center gap-1.5 tabular-nums text-[#FFA39B]">
                  <span className="h-2 w-2 rounded-full bg-[#EF3124]" />
                  Критично · {highStepCount}
                </span>
                <span className="flex items-center gap-1.5 tabular-nums text-[#FCD34D]">
                  <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
                  Внимание · {medStepCount}
                </span>
                <span className="flex items-center gap-1.5 tabular-nums text-[#4ADE80]">
                  <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                  Норма · {cleanStepCount}
                </span>
              </>
            )}
          </div>
        </div>

        {/* View Mode Pills + Signals Toggle with Hover Legend */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl bg-[#1F2126] p-1 text-xs">
            {(
              [
                { id: "as_is", label: "As-Is" },
                { id: "to_be", label: "To-Be" },
                { id: "diff", label: "Сравнение" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeViewMode(m.id)}
                className={`cursor-pointer rounded-lg px-3 py-1 font-semibold transition-colors ${
                  viewMode === m.id
                    ? "bg-[#111214] text-white ring-1 ring-white/15"
                    : "text-[#9CA3AF] hover:text-white"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div
            className="relative"
            onMouseEnter={() => setSignalPopoverOpen(true)}
            onMouseLeave={() => setSignalPopoverOpen(false)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setSignalPopoverOpen(false);
              }
            }}
          >
            <button
              type="button"
              onClick={onToggleHeatmap}
              onFocus={() => setSignalPopoverOpen(true)}
              aria-pressed={heatmapOn}
              className={`flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all duration-200 ${
                heatmapOn
                  ? totalSignalSteps > 0
                    ? "border-[#EF3124] bg-[#EF3124] text-white shadow-[0_0_18px_rgba(239,49,36,0.38)] hover:bg-[#D9261A]"
                    : "border-[#10B981]/60 bg-[#10B981]/20 text-[#4ADE80] hover:bg-[#10B981]/30"
                  : "border-white/15 bg-[#1F2126] text-[#9CA3AF] hover:border-white/30 hover:text-white"
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              <span>Сигналы</span>
              {analysis && (
                <span
                  className={`rounded-full px-1.5 py-0.5 tabular-nums text-[10px] font-bold leading-none ${
                    heatmapOn
                      ? totalSignalSteps > 0
                        ? "bg-black/25 text-white"
                        : "bg-[#10B981]/25 text-[#4ADE80]"
                      : "bg-white/10 text-[#D1D5DB]"
                  }`}
                >
                  {totalSignalSteps}
                </span>
              )}
              <Info className="h-3 w-3 opacity-75" />
            </button>

            {signalPopoverOpen && (
              <div
                role="tooltip"
                className="absolute right-0 top-full z-50 w-[310px] pt-2 sm:w-[356px]"
              >
                <div className="modal-pop rounded-2xl border border-white/15 bg-[#1A1C21] p-4 text-left text-white shadow-[0_20px_48px_rgba(0,0,0,0.55)]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <Flame className="h-3.5 w-3.5 text-[#EF3124]" />
                      <span>Диагностика «Сигналы»</span>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        heatmapOn
                          ? "bg-[#10B981]/20 text-[#4ADE80]"
                          : "bg-white/10 text-[#9CA3AF]"
                      }`}
                    >
                      {heatmapOn ? "Вкл" : "Выкл"}
                    </span>
                  </div>

                  <p className="mt-2 text-[11px] leading-relaxed text-[#D1D5DB]">
                    Подсвечивает проблемные этапы процесса As-Is по порогам анализатора:
                    узкие места по времени, очереди ожидания, ошибки, стоимость и рутину.
                  </p>

                  <div className="mt-3 border-t border-white/10 pt-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#9CA3AF]">
                      Легенда подсветки
                    </div>
                    <div className="mt-2 space-y-2 text-[11px]">
                      <div className="flex items-start gap-2.5">
                        <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#EF3124] shadow-[0_0_8px_rgba(239,49,36,0.6)]" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 font-semibold text-white">
                            <span>Критично</span>
                            <span className="tabular-nums text-[10px] text-[#FFA39B]">
                              {highStepCount} эт.
                            </span>
                          </div>
                          <p className="mt-0.5 text-[10px] leading-snug text-[#9CA3AF]">
                            Работа ≥20% цикла (или ≥15 мин), очередь ≥60 мин / ≥35%,
                            ошибки ≥5% или затраты этапа ≥100 тыс. ₽/мес.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#F59E0B] shadow-[0_0_8px_rgba(245,158,11,0.5)]" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 font-semibold text-white">
                            <span>Внимание</span>
                            <span className="tabular-nums text-[10px] text-[#FCD34D]">
                              {medStepCount} эт.
                            </span>
                          </div>
                          <p className="mt-0.5 text-[10px] leading-snug text-[#9CA3AF]">
                            Очередь ≥15 мин (wait/active ≥2×), ошибки 2,5–5% или рутинная
                            ручная операция с открытой автоматизацией.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#10B981]" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 font-semibold text-white">
                            <span>Норма</span>
                            <span className="tabular-nums text-[10px] text-[#4ADE80]">
                              {cleanStepCount} эт.
                            </span>
                          </div>
                          <p className="mt-0.5 text-[10px] leading-snug text-[#9CA3AF]">
                            Явных проблем не найдено; карточки приглушаются, чтобы фокус
                            оставался на узких местах.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 border-t border-white/10 pt-2 text-[10px] leading-snug text-[#9CA3AF]">
                    Кликните кнопку, чтобы включить или выключить подсветку на графе.
                    Нажатие на этап откроет разбор справа.
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Scenario Switcher Bar */}
      <div className="mt-4 flex flex-wrap items-center gap-1.5 border-b border-white/[0.08] pb-4 text-xs">
        <span className="mr-1 text-[#8E939E]">Сценарий:</span>
        <button
          type="button"
          onClick={onSelectAsIsOnly}
          className={`cursor-pointer rounded-lg px-2.5 py-1 font-semibold transition-colors ${
            activePresetKey === "as_is"
              ? "bg-white text-[#111214]"
              : "bg-white/[0.06] text-[#D1D5DB] hover:bg-white/[0.12]"
          }`}
        >
          Исходный As-Is
        </button>

        {hasDefaultSampleScenario && (
          <button
            type="button"
            onClick={onSelectDefaultSampleScenario}
            className={`cursor-pointer rounded-lg px-2.5 py-1 font-semibold transition-colors ${
              activePresetKey === "sample_default"
                ? "bg-[#EF3124] text-white"
                : "bg-white/[0.06] text-[#D1D5DB] hover:bg-white/[0.12]"
            }`}
          >
            Демо To-Be (P001)
          </button>
        )}

        {analysis?.scenarios.map((preset) => (
          <button
            key={preset.key}
            type="button"
            onClick={() => onSelectPreset(preset.key)}
            title={preset.description}
            className={`cursor-pointer rounded-lg px-2.5 py-1 font-semibold transition-colors ${
              activePresetKey === preset.key
                ? "bg-[#EF3124] text-white"
                : "bg-white/[0.06] text-[#D1D5DB] hover:bg-white/[0.12]"
            }`}
          >
            {preset.label}
          </button>
        ))}

        {activePresetKey === "custom" && (
          <span className="rounded-lg bg-[#EF3124]/20 px-2.5 py-1 font-semibold text-[#FF8A80]">
            Свой сценарий
          </span>
        )}
      </div>

      {/* Snaking 3-Column Step Flow Grid */}
      <div className="mt-5 space-y-2.5">
        {rows.map((row, rIdx) => {
          const hasNextRow = rIdx < rows.length - 1;
          // For 1-3 steps, use exact grid cols matching step count
          const gridColsClass =
            evaluation.steps.length === 1
              ? "grid-cols-1"
              : evaluation.steps.length === 2
              ? "grid-cols-1 md:grid-cols-[1fr_auto_1fr]"
              : "grid-cols-1 md:grid-cols-[1fr_20px_1fr_20px_1fr]";

          return (
            <div key={row.rowIndex}>
              <div className={`grid items-stretch gap-2.5 md:gap-1.5 ${gridColsClass}`}>
                {row.slots.map((slot, sIdx) => {
                  const connector =
                    sIdx < row.slots.length - 1 ? (
                      <div
                        key={`conn-${row.rowIndex}-${sIdx}`}
                        className="hidden items-center justify-center text-[#6B7280] md:flex"
                      >
                        {slot !== null && row.slots[sIdx + 1] !== null ? (
                          row.isOdd ? (
                            <ArrowLeft className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowRight className="h-3.5 w-3.5" />
                          )
                        ) : null}
                      </div>
                    ) : null;

                  return (
                    <Fragment key={`cell-${row.rowIndex}-${sIdx}`}>
                      <div className="min-w-0">
                        {slot ? renderStepCard(slot.step, slot.idx) : null}
                      </div>
                      {connector}
                    </Fragment>
                  );
                })}
              </div>

              {/* Row-turn downward arrow */}
              {hasNextRow && (
                <div className="hidden grid-cols-[1fr_20px_1fr_20px_1fr] py-1 md:grid">
                  {row.isOdd ? (
                    <div className="flex justify-center text-[#6B7280]">
                      <ArrowDown className="h-3.5 w-3.5" />
                    </div>
                  ) : (
                    <>
                      <div />
                      <div />
                      <div />
                      <div />
                      <div className="flex justify-center text-[#6B7280]">
                        <ArrowDown className="h-3.5 w-3.5" />
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
