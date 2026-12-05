import { ArrowDown, ArrowLeft, ArrowRight, Eye, Flame, Lock } from "lucide-react";
import type {
  AnalysisResult,
  EvaluationResult,
  ProblemSignal,
  StepEvaluation,
} from "../types";
import { fmtMin, fmtSignedMin } from "../utils/format";

export type GraphViewMode = "as_is" | "to_be" | "diff";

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
  if (!evaluation) return null;

  const signalsByStep = new Map<string, ProblemSignal[]>();
  if (analysis) {
    for (const rec of analysis.step_recommendations) {
      signalsByStep.set(rec.step_id, rec.signals);
    }
  }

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
    if (selected) {
      cardClasses =
        "border-[#EF3124]/65 bg-gradient-to-b from-[#2B181A] to-[#1D1F24] shadow-[0_0_0_1px_rgba(239,49,36,0.25)]";
    } else if (heatmapOn && hasHighSignal) {
      cardClasses =
        "border-[#EF3124]/30 bg-[#1D1F24] hover:border-[#EF3124]/55";
    } else if (heatmapOn && hasMedSignal) {
      cardClasses =
        "border-[#F59E0B]/30 bg-[#1D1F24] hover:border-[#F59E0B]/55";
    }

    const numStr = String(idx + 1).padStart(2, "0");

    return (
      <button
        key={step.step_id}
        type="button"
        onClick={() => onSelectStep(step.step_id)}
        className={`flex h-full w-full cursor-pointer flex-col justify-between rounded-[18px] border p-4 text-left transition-all duration-200 ${cardClasses}`}
      >
        <div>
          {/* Header */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <span
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md tabular-nums text-[11px] font-bold ${
                  selected
                    ? "bg-[#EF3124]/25 text-[#FF8A80]"
                    : "bg-white/10 text-[#A1A5B0]"
                }`}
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
          <div className="mt-1.5 flex flex-wrap items-center gap-4 text-[11px] text-[#9CA3AF]">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-3 rounded-xs bg-[#E05247]" />
              Активная работа
            </span>
            <span className="flex items-center gap-1.5">
              <span className="bar-hatched-dark inline-block h-2 w-3 rounded-xs" />
              Ожидание
            </span>
          </div>
        </div>

        {/* View Mode Pills + Heatmap */}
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

          <button
            type="button"
            onClick={onToggleHeatmap}
            title="Подсвечивать проблемные этапы"
            className={`flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              heatmapOn
                ? "border-[#EF3124]/40 bg-[#EF3124]/15 text-[#FF8A80]"
                : "border-white/10 bg-white/[0.04] text-[#9CA3AF] hover:text-white"
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Сигналы</span>
          </button>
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
                    <>
                      <div key={`slot-${row.rowIndex}-${sIdx}`} className="min-w-0">
                        {slot ? renderStepCard(slot.step, slot.idx) : null}
                      </div>
                      {connector}
                    </>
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
