import { Fragment, useState } from "react";
import {
  CheckCircle2,
  Eye,
  Flame,
  GitBranch,
  Info,
  Lock,
  Play,
  Workflow,
} from "lucide-react";
import type {
  AnalysisResult,
  EvaluationResult,
  ProblemSignal,
  StepEvaluation,
  StepRecommendation,
} from "../types";
import { fmtMin, fmtSignedMin } from "../utils/format";
import { InfoTooltip } from "./InfoTooltip";

export type GraphViewMode = "as_is" | "to_be" | "diff";
export type GraphLayoutMode = "snake" | "stream";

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

const SIGNAL_SHORT_LABELS: Record<string, string> = {
  HIGH_ACTIVE_TIME_SHARE: "Долгая работа",
  HIGH_WAITING_QUEUE: "Очередь ожидания",
  HIGH_ERROR_RATE: "Ошибки ≥5%",
  MODERATE_ERROR_RATE: "Риск ошибок",
  HIGH_MONTHLY_COST: "Высокая стоимость",
  REPETITIVE_MANUAL_WORK: "Рутина (allow)",
};

const VIEW_MODE_TOOLTIPS: Record<GraphViewMode, { title: string; desc: string }> = {
  as_is: {
    title: "Режим просмотра As-Is",
    desc: "Показывает исходное время активной работы и ожидания каждого этапа до любых изменений.",
  },
  to_be: {
    title: "Режим просмотра To-Be",
    desc: "Показывает целевое время этапов после применения выбранного сценария оптимизации.",
  },
  diff: {
    title: "Сравнение As-Is и To-Be",
    desc: "Отображает два столбика рядом на каждом узле графа, чтобы видеть сокращение работы и ожидания по шагам.",
  },
};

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

function GraphEdge({
  direction,
  active,
  label,
  compact = false,
}: {
  direction: "right" | "left" | "down";
  active: boolean;
  label?: string;
  compact?: boolean;
}) {
  const baseStroke = active ? "#E5E7EB" : "#5D6575";
  const flowStroke = active ? "#EF3124" : "#9CA3AF";
  const arrowFill = active ? "#EF3124" : "#8B93A4";

  if (direction === "down") {
    const h = compact ? 36 : 44;
    return (
      <div
        className="relative flex flex-col items-center justify-center select-none"
        style={{ height: `${h}px` }}
        aria-hidden="true"
      >
        <svg
          width="24"
          height={h}
          viewBox={`0 0 24 ${h}`}
          className="overflow-visible"
        >
          <line
            x1="12"
            y1="2"
            x2="12"
            y2={h - 12}
            stroke={baseStroke}
            strokeWidth={active ? 2.4 : 1.8}
            strokeLinecap="round"
          />
          <line
            x1="12"
            y1="2"
            x2="12"
            y2={h - 12}
            stroke={flowStroke}
            strokeOpacity={active ? 0.9 : 0.45}
            strokeWidth={active ? 2.2 : 1.6}
            strokeLinecap="round"
            className="graph-edge-flow"
          />
          <polygon
            points={`7,${h - 14} 12,${h - 2} 17,${h - 14}`}
            fill={arrowFill}
          />
        </svg>
        {label && (
          <span
            className={`pointer-events-none absolute left-1/2 top-1/2 ml-4 -translate-y-1/2 rounded px-1.5 py-0.5 font-code text-[9px] font-semibold ${
              active
                ? "bg-[#20232A] text-white ring-1 ring-white/20"
                : "bg-[#15171C]/90 text-[#6B7280]"
            }`}
          >
            {label}
          </span>
        )}
      </div>
    );
  }

  const widthPx = compact ? 52 : 64;
  return (
    <div
      className="relative flex items-center justify-center select-none"
      style={{ width: `${widthPx}px`, height: "36px" }}
      aria-hidden="true"
    >
      <svg
        width={widthPx}
        height="24"
        viewBox={`0 0 ${widthPx} 24`}
        className="overflow-visible"
      >
        {direction === "right" ? (
          <>
            <line
              x1="2"
              y1="12"
              x2={widthPx - 13}
              y2="12"
              stroke={baseStroke}
              strokeWidth={active ? 2.4 : 1.8}
              strokeLinecap="round"
            />
            <line
              x1="2"
              y1="12"
              x2={widthPx - 13}
              y2="12"
              stroke={flowStroke}
              strokeOpacity={active ? 0.9 : 0.45}
              strokeWidth={active ? 2.2 : 1.6}
              strokeLinecap="round"
              className="graph-edge-flow"
            />
            <polygon
              points={`${widthPx - 15},7 ${widthPx - 3},12 ${widthPx - 15},17`}
              fill={arrowFill}
            />
          </>
        ) : (
          <>
            <line
              x1={widthPx - 2}
              y1="12"
              x2="13"
              y2="12"
              stroke={baseStroke}
              strokeWidth={active ? 2.4 : 1.8}
              strokeLinecap="round"
            />
            <line
              x1={widthPx - 2}
              y1="12"
              x2="13"
              y2="12"
              stroke={flowStroke}
              strokeOpacity={active ? 0.9 : 0.45}
              strokeWidth={active ? 2.2 : 1.6}
              strokeLinecap="round"
              className="graph-edge-flow"
            />
            <polygon points="15,7 3,12 15,17" fill={arrowFill} />
          </>
        )}
      </svg>
      {label && (
        <span
          className={`pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded px-1.5 py-0.5 font-code text-[9px] font-semibold ${
            active
              ? "bg-[#20232A] text-white ring-1 ring-white/20"
              : "text-[#6B7280]"
          }`}
        >
          {label}
        </span>
      )}
    </div>
  );
}

function TerminalNode({
  kind,
  label,
  sublabel,
}: {
  kind: "start" | "finish";
  label: string;
  sublabel: string;
}) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-[#181A20] px-3 py-1.5 text-[11px] shadow-sm">
      {kind === "start" ? (
        <Play className="h-3 w-3 fill-[#10B981] text-[#10B981]" />
      ) : (
        <CheckCircle2 className="h-3.5 w-3.5 text-[#EF3124]" />
      )}
      <span className="font-bold text-white">{label}</span>
      <span className="text-[#8E939E]">{sublabel}</span>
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
  const [layoutMode, setLayoutMode] = useState<GraphLayoutMode>("snake");

  if (!evaluation) return null;

  const signalsByStep = new Map<string, ProblemSignal[]>();
  const recByStep = new Map<string, StepRecommendation>();
  if (analysis) {
    for (const rec of analysis.step_recommendations) {
      signalsByStep.set(rec.step_id, rec.signals);
      recByStep.set(rec.step_id, rec);
    }
  }

  let actionableStepCount = 0;
  let constrainedStepCount = 0;
  for (const step of evaluation.steps) {
    const rec = recByStep.get(step.step_id);
    const stepSignals = signalsByStep.get(step.step_id) || [];
    if (rec?.action_needed) {
      actionableStepCount += 1;
    } else if (stepSignals.length > 0) {
      constrainedStepCount += 1;
    }
  }
  const cleanStepCount = Math.max(
    0,
    evaluation.steps.length - actionableStepCount - constrainedStepCount
  );
  const badgeCount =
    actionableStepCount > 0 ? actionableStepCount : constrainedStepCount;

  const maxStepTotal = Math.max(
    ...evaluation.steps.map((s) =>
      Math.max(
        s.as_is_processing_min + s.as_is_waiting_min,
        s.to_be_processing_min + s.to_be_waiting_min
      )
    ),
    1
  );

  // Build 2-column snaking rows for desktop node-edge graph:
  // Row 0 (even): [01] -> [02], Row 1 (odd): [04] <- [03], Row 2 (even): [05] -> [06]
  const totalSteps = evaluation.steps.length;
  const snakeRows: Array<{
    rowIndex: number;
    isOdd: boolean;
    leftStep: { step: StepEvaluation; idx: number } | null;
    rightStep: { step: StepEvaluation; idx: number } | null;
    firstStep: { step: StepEvaluation; idx: number };
    secondStep: { step: StepEvaluation; idx: number } | null;
  }> = [];

  for (let start = 0; start < totalSteps; start += 2) {
    const rowIndex = Math.floor(start / 2);
    const isOdd = rowIndex % 2 === 1;
    const first = { step: evaluation.steps[start], idx: start };
    const second =
      start + 1 < totalSteps
        ? { step: evaluation.steps[start + 1], idx: start + 1 }
        : null;
    snakeRows.push({
      rowIndex,
      isOdd,
      leftStep: isOdd ? second : first,
      rightStep: isOdd ? first : second,
      firstStep: first,
      secondStep: second,
    });
  }

  const isEdgeActive = (fromId?: string, toId?: string) =>
    Boolean(
      selectedStepId &&
        ((fromId && selectedStepId === fromId) || (toId && selectedStepId === toId))
    );

  const renderStepCard = (
    step: StepEvaluation,
    idx: number,
    ports: { top?: boolean; bottom?: boolean; left?: boolean; right?: boolean }
  ) => {
    const selected = selectedStepId === step.step_id;
    const rec = recByStep.get(step.step_id);
    const signals = signalsByStep.get(step.step_id) || [];
    const status: "actionable" | "constrained" | "normal" = rec?.action_needed
      ? "actionable"
      : signals.length > 0
      ? "constrained"
      : "normal";

    const asIsTotal = step.as_is_processing_min + step.as_is_waiting_min;
    const toBeTotal = step.to_be_processing_min + step.to_be_waiting_min;
    const totalSaved = step.processing_delta_min + step.waiting_delta_min;

    let cardClasses =
      "border-white/[0.09] bg-[#191B20] hover:border-white/25 hover:-translate-y-0.5";
    if (heatmapOn) {
      if (status === "actionable") {
        cardClasses =
          "border-[#EF3124]/35 bg-[#191B20] hover:border-[#EF3124]/55 hover:-translate-y-0.5";
      } else if (status === "constrained") {
        cardClasses =
          "border-[#F59E0B]/35 bg-[#191B20] hover:border-[#F59E0B]/55 hover:-translate-y-0.5";
      } else {
        cardClasses =
          "border-[#10B981]/25 bg-[#191B20] opacity-75 hover:opacity-100 hover:border-[#10B981]/45 hover:-translate-y-0.5";
      }
      if (selected) {
        cardClasses +=
          " !border-white/55 !bg-[#20232A] shadow-[0_0_0_1px_rgba(255,255,255,0.2)] !opacity-100";
      }
    } else if (selected) {
      cardClasses =
        "border-white/55 bg-[#20232A] shadow-[0_0_0_1px_rgba(255,255,255,0.2)]";
    }

    const sortedSignals = [...signals].sort((a, b) => {
      const rank = { high: 0, medium: 1, low: 2 };
      return rank[a.severity] - rank[b.severity];
    });
    const visibleSignals = sortedSignals.slice(0, 2);
    const hiddenSignals = sortedSignals.slice(2);

    const numStr = String(idx + 1).padStart(2, "0");

    const numBadgeClasses = heatmapOn
      ? status === "actionable"
        ? "bg-white/[0.08] text-white ring-1 ring-[#EF3124]/50"
        : status === "constrained"
        ? "bg-white/[0.08] text-white ring-1 ring-[#F59E0B]/50"
        : "bg-white/[0.08] text-white ring-1 ring-[#10B981]/40"
      : selected
      ? "bg-[#EF3124]/20 text-[#FCA5A5]"
      : "bg-white/[0.08] text-[#A1A5B0]";

    const portClass = selected
      ? "border-white bg-[#EF3124]"
      : "border-[#525866] bg-[#0F1013]";

    return (
      <button
        key={step.step_id}
        type="button"
        onClick={() => onSelectStep(step.step_id)}
        className={`relative flex h-full w-full cursor-pointer flex-col justify-between rounded-[16px] border p-4 text-left transition-all duration-200 ${cardClasses}`}
      >
        {/* Subtle 2px top accent inside rounded clip */}
        {heatmapOn && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[16px]">
            <div
              className={`h-[2px] w-full ${
                status === "actionable"
                  ? "bg-[#EF3124]/70"
                  : status === "constrained"
                  ? "bg-[#F59E0B]/70"
                  : "bg-[#10B981]/45"
              }`}
            />
          </div>
        )}

        {/* Graph Port Anchors */}
        {ports.top && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -top-[5px] left-1/2 z-10 h-[9px] w-[9px] -translate-x-1/2 rounded-full border-2 transition-colors ${portClass}`}
          />
        )}
        {ports.bottom && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -bottom-[5px] left-1/2 z-10 h-[9px] w-[9px] -translate-x-1/2 rounded-full border-2 transition-colors ${portClass}`}
          />
        )}
        {ports.left && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -left-[5px] top-1/2 z-10 h-[9px] w-[9px] -translate-y-1/2 rounded-full border-2 transition-colors ${portClass}`}
          />
        )}
        {ports.right && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -right-[5px] top-1/2 z-10 h-[9px] w-[9px] -translate-y-1/2 rounded-full border-2 transition-colors ${portClass}`}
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
              <InfoTooltip
                title="Только вручную (manual_only)"
                description="Политика запрещает замену или сокращение активного времени автоматизацией. Можно снижать только очереди ожидания."
                align="right"
                widthClass="w-60"
                disabled={layoutMode === "stream"}
              >
                <span
                  title={layoutMode === "stream" ? "Только вручную (manual_only)" : undefined}
                  className="shrink-0 rounded-md bg-[#F59E0B]/15 p-1 text-[#FBBF24]"
                >
                  <Lock className="h-3 w-3" />
                </span>
              </InfoTooltip>
            ) : step.automation_policy === "human_review" ? (
              <InfoTooltip
                title="Контроль человека (human_review)"
                description="Допускается вспомогательная автоматизация, но с обязательной верификацией результата сотрудником."
                align="right"
                widthClass="w-60"
                disabled={layoutMode === "stream"}
              >
                <span
                  title={layoutMode === "stream" ? "Контроль человека (human_review)" : undefined}
                  className="shrink-0 rounded-md bg-white/10 p-1 text-[#C4B5FD]"
                >
                  <Eye className="h-3 w-3" />
                </span>
              </InfoTooltip>
            ) : null}
          </div>

          {/* Restrained Signal Chips (visible when Signals mode is ON) */}
          {heatmapOn && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {visibleSignals.length > 0 ? (
                <>
                  {visibleSignals.map((sig) => {
                    const dotColor =
                      status === "constrained"
                        ? "#F59E0B"
                        : sig.severity === "high"
                        ? "#EF3124"
                        : sig.severity === "medium"
                        ? "#F59E0B"
                        : "#10B981";
                    return (
                      <span
                        key={sig.code}
                        title={`${sig.title}: ${sig.fact}`}
                        className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.09] bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium leading-tight text-[#D1D5DB]"
                      >
                        <span
                          style={{ backgroundColor: dotColor }}
                          className="h-[5px] w-[5px] shrink-0 rounded-full"
                        />
                        {SIGNAL_SHORT_LABELS[sig.code] || sig.title}
                      </span>
                    );
                  })}
                  {hiddenSignals.length > 0 && (
                    <span
                      title={hiddenSignals.map((s) => `${s.title}: ${s.fact}`).join("\n")}
                      className="inline-flex items-center rounded-md border border-white/[0.09] bg-white/[0.04] px-1.5 py-0.5 tabular-nums text-[10px] font-semibold text-[#9CA3AF]"
                    >
                      +{hiddenSignals.length}
                    </span>
                  )}
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.09] bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium leading-tight text-[#9CA3AF]">
                  <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#10B981]" />
                  Норма
                </span>
              )}
            </div>
          )}

          {/* Metrics & Bars */}
          {viewMode === "diff" ? (
            <div className="mt-3.5 grid grid-cols-2 gap-3">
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
            <div className="mt-3.5">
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
        <div className="mt-3 flex items-center justify-between border-t border-white/[0.08] pt-2.5 text-[11px]">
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

  const lastStep = evaluation.steps[totalSteps - 1];
  const lastRow = snakeRows[snakeRows.length - 1];
  const finishInRightCol = Boolean(
    lastRow &&
      ((!lastRow.isOdd && lastRow.rightStep) || (lastRow.isOdd && !lastRow.leftStep))
  );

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
                <span className="flex items-center gap-1.5 tabular-nums text-[#D1D5DB]">
                  <span className="h-2 w-2 rounded-full bg-[#EF3124]" />
                  К автоматизации · {actionableStepCount}
                </span>
                <span className="flex items-center gap-1.5 tabular-nums text-[#D1D5DB]">
                  <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
                  Ручные / очереди · {constrainedStepCount}
                </span>
                <span className="flex items-center gap-1.5 tabular-nums text-[#9CA3AF]">
                  <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                  Норма · {cleanStepCount}
                </span>
              </>
            )}
          </div>
        </div>

        {/* View Mode + Layout Mode + Restrained Signals Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          {/* As-Is / To-Be / Diff */}
          <div className="flex items-center rounded-xl bg-[#1F2126] p-1 text-xs">
            {(
              [
                { id: "as_is", label: "As-Is" },
                { id: "to_be", label: "To-Be" },
                { id: "diff", label: "Сравнение" },
              ] as const
            ).map((m) => (
              <InfoTooltip
                key={m.id}
                title={VIEW_MODE_TOOLTIPS[m.id].title}
                description={VIEW_MODE_TOOLTIPS[m.id].desc}
                align="center"
                widthClass="w-64"
              >
                <button
                  type="button"
                  onClick={() => onChangeViewMode(m.id)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                    viewMode === m.id
                      ? "bg-[#111214] text-white ring-1 ring-white/15"
                      : "text-[#9CA3AF] hover:text-white"
                  }`}
                >
                  {m.label}
                </button>
              </InfoTooltip>
            ))}
          </div>

          {/* Layout Toggle: Snake vs Stream */}
          <div className="flex items-center rounded-xl bg-[#1F2126] p-1 text-xs">
            <InfoTooltip
              title="Раскладка «Змейка»"
              description="Двухколоночный граф переходов слева-направо и справа-налево с вертикальными поворотами — весь процесс виден сразу без прокрутки."
              align="center"
              widthClass="w-64"
            >
              <button
                type="button"
                onClick={() => setLayoutMode("snake")}
                className={`flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                  layoutMode === "snake"
                    ? "bg-[#111214] text-white ring-1 ring-white/15"
                    : "text-[#9CA3AF] hover:text-white"
                }`}
              >
                <GitBranch className="h-3 w-3" />
                <span>Змейка</span>
              </button>
            </InfoTooltip>

            <InfoTooltip
              title="Раскладка «Поток →»"
              description="Классический горизонтальный конвейер узлов слева направо с прокруткой для длинных цепочек."
              align="right"
              widthClass="w-64"
            >
              <button
                type="button"
                onClick={() => setLayoutMode("stream")}
                className={`flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                  layoutMode === "stream"
                    ? "bg-[#111214] text-white ring-1 ring-white/15"
                    : "text-[#9CA3AF] hover:text-white"
                }`}
              >
                <Workflow className="h-3 w-3" />
                <span>Поток →</span>
              </button>
            </InfoTooltip>
          </div>

          {/* Restrained Signals Toggle with Hover Legend Tooltip */}
          <InfoTooltip
            title="Диагностика «Сигналы»"
            badge={heatmapOn ? "Вкл" : "Выкл"}
            badgeTone={heatmapOn ? "green" : "neutral"}
            description="Согласованная с разделом «Анализ и технологии» подсветка этапов As-Is: отделяет шаги к автоматизации от защищённых ручных этапов и нормы."
            align="right"
            widthClass="w-[320px] sm:w-[356px]"
            items={[
              {
                dotColor: "#EF3124",
                label: "К автоматизации",
                value: `${actionableStepCount} эт.`,
                detail:
                  "Есть проблемные сигналы и рекомендовано внедрение технологии (соответствует счётчику на вкладке «Анализ и технологии»).",
              },
              {
                dotColor: "#F59E0B",
                label: "Ручные / только очереди",
                value: `${constrainedStepCount} эт.`,
                detail:
                  "Есть сигналы (например, очереди ожидания), но автоматизация не применяется (manual_only и др.); возможны орг. меры по очередям.",
              },
              {
                dotColor: "#10B981",
                label: "Норма",
                value: `${cleanStepCount} эт.`,
                detail: "Проблем не выявлено, изменения не требуются.",
              },
            ]}
            footer="Кликните кнопку, чтобы включить или выключить подсветку на графе. Нажатие на узел откроет разбор справа."
          >
            <button
              type="button"
              onClick={onToggleHeatmap}
              aria-pressed={heatmapOn}
              className={`flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all duration-200 ${
                heatmapOn
                  ? actionableStepCount > 0
                    ? "border-[#EF3124]/45 bg-[#EF3124]/14 text-[#FCA5A5] hover:bg-[#EF3124]/22"
                    : constrainedStepCount > 0
                    ? "border-[#F59E0B]/45 bg-[#F59E0B]/14 text-[#FCD34D] hover:bg-[#F59E0B]/22"
                    : "border-[#10B981]/40 bg-[#10B981]/12 text-[#6EE7B7] hover:bg-[#10B981]/20"
                  : "border-white/10 bg-white/[0.04] text-[#9CA3AF] hover:border-white/20 hover:text-white"
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              <span>Сигналы</span>
              {analysis && (
                <span
                  className={`rounded-full px-1.5 py-0.5 tabular-nums text-[10px] font-bold leading-none ${
                    heatmapOn
                      ? actionableStepCount > 0
                        ? "bg-[#EF3124]/25 text-[#FECACA]"
                        : constrainedStepCount > 0
                        ? "bg-[#F59E0B]/25 text-[#FDE68A]"
                        : "bg-[#10B981]/20 text-[#6EE7B7]"
                      : "bg-white/10 text-[#9CA3AF]"
                  }`}
                >
                  {badgeCount}
                </span>
              )}
              <Info className="h-3 w-3 opacity-70" />
            </button>
          </InfoTooltip>
        </div>
      </div>

      {/* Scenario Switcher Bar */}
      <div className="mt-4 flex flex-wrap items-center gap-1.5 border-b border-white/[0.08] pb-4 text-xs">
        <span className="mr-1 text-[#8E939E]">Сценарий:</span>

        <InfoTooltip
          title="Исходный процесс As-Is"
          description="Сбрасывает все гипотезы автоматизации и показывает текущее состояние процесса без изменений."
          align="left"
          widthClass="w-64"
        >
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
        </InfoTooltip>

        {hasDefaultSampleScenario && (
          <InfoTooltip
            title="Эталонный сценарий P001"
            description="Контрольный пример To-Be, встроенный в набор данных P001 для быстрой сверки экономии."
            align="left"
            widthClass="w-64"
          >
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
          </InfoTooltip>
        )}

        {analysis?.scenarios.map((preset) => (
          <InfoTooltip
            key={preset.key}
            title={preset.label}
            description={preset.description}
            align="left"
            widthClass="w-72"
            footer="Нажмите, чтобы применить этот пресет ко всем узлам графа."
          >
            <button
              type="button"
              onClick={() => onSelectPreset(preset.key)}
              className={`cursor-pointer rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                activePresetKey === preset.key
                  ? "bg-[#EF3124] text-white"
                  : "bg-white/[0.06] text-[#D1D5DB] hover:bg-white/[0.12]"
              }`}
            >
              {preset.label}
            </button>
          </InfoTooltip>
        ))}

        {activePresetKey === "custom" && (
          <span className="rounded-lg bg-[#EF3124]/20 px-2.5 py-1 font-semibold text-[#FCA5A5]">
            Свой сценарий
          </span>
        )}
      </div>

      {/* Recessed Node-Edge Dot-Grid Graph Stage */}
      <div className="graph-dot-grid mt-4 rounded-2xl border border-white/[0.07] p-4 sm:p-5">
        {/* Topology Meta Strip */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8E939E]">
          <div className="flex items-center gap-2 font-medium">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            <span>Топология: линейный поток ({totalSteps} этапов)</span>
          </div>
          <span>Нажмите на узел графа для разбора справа</span>
        </div>

        {layoutMode === "stream" ? (
          /* Horizontal Scrollable Stream Pipeline */
          <div className="overflow-x-auto pb-2 pt-2">
            <div className="flex w-max items-center">
              <TerminalNode kind="start" label="Старт" sublabel="Вход" />
              <GraphEdge
                direction="right"
                active={isEdgeActive(undefined, evaluation.steps[0]?.step_id)}
                compact
              />
              {evaluation.steps.map((step, idx) => {
                const nextStep = evaluation.steps[idx + 1];
                return (
                  <Fragment key={step.step_id}>
                    <div className="w-[260px] shrink-0">
                      {renderStepCard(step, idx, { left: true, right: true })}
                    </div>
                    {nextStep ? (
                      <GraphEdge
                        direction="right"
                        active={isEdgeActive(step.step_id, nextStep.step_id)}
                        label={`${String(idx + 1).padStart(2, "0")}→${String(idx + 2).padStart(
                          2,
                          "0"
                        )}`}
                        compact
                      />
                    ) : (
                      <GraphEdge
                        direction="right"
                        active={isEdgeActive(step.step_id, undefined)}
                        compact
                      />
                    )}
                  </Fragment>
                );
              })}
              <TerminalNode kind="finish" label="Финиш" sublabel="Итог" />
            </div>
          </div>
        ) : (
          /* Default Snaking 2-Column Node-Edge Graph */
          <>
            {/* Desktop 2-Column Snaking Node-Edge Flow */}
            <div className="hidden md:block">
              {/* Start Anchor above Step 01 (left col) */}
              <div className="grid grid-cols-[1fr_64px_1fr]">
                <div className="flex flex-col items-center">
                  <TerminalNode kind="start" label="Старт" sublabel="Вход заявки" />
                  <GraphEdge
                    direction="down"
                    active={isEdgeActive(undefined, evaluation.steps[0]?.step_id)}
                    compact
                  />
                </div>
                <div />
                <div />
              </div>

              {snakeRows.map((row, rIdx) => {
                const hasNextRow = rIdx < snakeRows.length - 1;
                const nextRowFirst = hasNextRow
                  ? snakeRows[rIdx + 1].firstStep
                  : null;
                const rowOutStep = row.secondStep || row.firstStep;

                const horizontalActive = Boolean(
                  row.secondStep &&
                    isEdgeActive(row.firstStep.step.step_id, row.secondStep.step.step_id)
                );
                const horizontalLabel = row.secondStep
                  ? `${String(row.firstStep.idx + 1).padStart(2, "0")}→${String(
                      row.secondStep.idx + 1
                    ).padStart(2, "0")}`
                  : undefined;

                const turnActive = Boolean(
                  hasNextRow &&
                    nextRowFirst &&
                    isEdgeActive(rowOutStep.step.step_id, nextRowFirst.step.step_id)
                );
                const turnLabel =
                  hasNextRow && nextRowFirst
                    ? `${String(rowOutStep.idx + 1).padStart(2, "0")}↓${String(
                        nextRowFirst.idx + 1
                      ).padStart(2, "0")}`
                    : undefined;

                const computePorts = (
                  entry: { step: StepEvaluation; idx: number } | null
                ) => {
                  if (!entry) return {};
                  const i = entry.idx;
                  const rowPos = i % 2; // 0 = entry of row, 1 = exit of row
                  if (!row.isOdd) {
                    return {
                      top: rowPos === 0,
                      right: rowPos === 0 && Boolean(row.secondStep),
                      left: rowPos === 1,
                      bottom:
                        (rowPos === 1 && (hasNextRow || i === totalSteps - 1)) ||
                        (rowPos === 0 && !row.secondStep && i === totalSteps - 1),
                    };
                  }
                  return {
                    top: rowPos === 0,
                    left: rowPos === 0 && Boolean(row.secondStep),
                    right: rowPos === 1,
                    bottom:
                      (rowPos === 1 && (hasNextRow || i === totalSteps - 1)) ||
                      (rowPos === 0 && !row.secondStep && i === totalSteps - 1),
                  };
                };

                return (
                  <div key={row.rowIndex}>
                    <div className="grid grid-cols-[1fr_64px_1fr] items-stretch">
                      <div className="min-w-0">
                        {row.leftStep
                          ? renderStepCard(
                              row.leftStep.step,
                              row.leftStep.idx,
                              computePorts(row.leftStep)
                            )
                          : null}
                      </div>

                      <div className="flex items-center justify-center">
                        {row.secondStep ? (
                          <GraphEdge
                            direction={row.isOdd ? "left" : "right"}
                            active={horizontalActive}
                            label={horizontalLabel}
                          />
                        ) : null}
                      </div>

                      <div className="min-w-0">
                        {row.rightStep
                          ? renderStepCard(
                              row.rightStep.step,
                              row.rightStep.idx,
                              computePorts(row.rightStep)
                            )
                          : null}
                      </div>
                    </div>

                    {hasNextRow && (
                      <div className="grid grid-cols-[1fr_64px_1fr]">
                        <div className="flex justify-center">
                          {row.isOdd && (
                            <GraphEdge
                              direction="down"
                              active={turnActive}
                              label={turnLabel}
                            />
                          )}
                        </div>
                        <div />
                        <div className="flex justify-center">
                          {!row.isOdd && (
                            <GraphEdge
                              direction="down"
                              active={turnActive}
                              label={turnLabel}
                            />
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Finish Anchor under Final Step */}
              <div className="grid grid-cols-[1fr_64px_1fr]">
                <div className="flex flex-col items-center">
                  {!finishInRightCol && (
                    <>
                      <GraphEdge
                        direction="down"
                        active={isEdgeActive(lastStep?.step_id, undefined)}
                        compact
                      />
                      <TerminalNode kind="finish" label="Финиш" sublabel="Итог цикла" />
                    </>
                  )}
                </div>
                <div />
                <div className="flex flex-col items-center">
                  {finishInRightCol && (
                    <>
                      <GraphEdge
                        direction="down"
                        active={isEdgeActive(lastStep?.step_id, undefined)}
                        compact
                      />
                      <TerminalNode kind="finish" label="Финиш" sublabel="Итог цикла" />
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Mobile Vertical 1-Column Graph */}
            <div className="flex flex-col items-center md:hidden">
              <TerminalNode kind="start" label="Старт" sublabel="Вход заявки" />
              <GraphEdge
                direction="down"
                active={isEdgeActive(undefined, evaluation.steps[0]?.step_id)}
                compact
              />
              {evaluation.steps.map((step, idx) => {
                const nextStep = evaluation.steps[idx + 1];
                return (
                  <div key={step.step_id} className="flex w-full flex-col items-center">
                    <div className="w-full">
                      {renderStepCard(step, idx, { top: true, bottom: true })}
                    </div>
                    {nextStep ? (
                      <GraphEdge
                        direction="down"
                        active={isEdgeActive(step.step_id, nextStep.step_id)}
                        label={`${String(idx + 1).padStart(2, "0")}↓${String(idx + 2).padStart(
                          2,
                          "0"
                        )}`}
                        compact
                      />
                    ) : (
                      <GraphEdge
                        direction="down"
                        active={isEdgeActive(step.step_id, undefined)}
                        compact
                      />
                    )}
                  </div>
                );
              })}
              <TerminalNode kind="finish" label="Финиш" sublabel="Итог цикла" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
