import { useMemo } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { CheckCircle2, Eye, Flame, Lock } from "lucide-react";
import {
  ACTION_TYPE_LABELS,
  POLICY_SHORT,
  TECHNOLOGY_LABELS,
  type AnalysisResult,
  type EvaluationResult,
  type ProblemSignal,
  type StepEvaluation,
  type TechnologyType,
} from "../types";
import { fmtMin, fmtRub, fmtSignedMin } from "../utils/format";

export type GraphViewMode = "as_is" | "to_be" | "diff";

interface ProcessNodeData extends Record<string, unknown> {
  index: number;
  step: StepEvaluation;
  viewMode: GraphViewMode;
  heatmapOn: boolean;
  maxCycle: number;
  signals: ProblemSignal[];
  selected: boolean;
}

function ProcessStepNode({ data }: NodeProps<Node<ProcessNodeData>>) {
  const { index, step, viewMode, heatmapOn, maxCycle, signals, selected } = data;

  const isToBe = viewMode === "to_be";
  const isDiff = viewMode === "diff";

  const activeVal = isToBe ? step.to_be_processing_min : step.as_is_processing_min;
  const waitVal = isToBe ? step.to_be_waiting_min : step.as_is_waiting_min;
  const safeMax = Math.max(maxCycle, 1);

  const activePct = Math.min((activeVal / safeMax) * 100, 100);
  const waitPct = Math.min((waitVal / safeMax) * 100, Math.max(0, 100 - activePct));

  const hasHighSignal = signals.some((s) => s.severity === "high");
  const hasMedSignal = signals.some((s) => s.severity === "medium");
  const hasImprovement =
    step.processing_delta_min > 1e-6 || step.waiting_delta_min > 1e-6;

  let borderClass =
    "border-[#E6E8EC] bg-white shadow-[0_4px_16px_rgba(11,13,18,0.06)] hover:border-[#D0D5DD]";
  let topBarColor = "bg-[#E6E8EC]";

  if (selected) {
    borderClass =
      "border-[#0B0D12] bg-white shadow-[0_12px_28px_rgba(11,13,18,0.12)] ring-2 ring-[#0B0D12]/10";
    topBarColor = "bg-[#EF3124]";
  } else if (heatmapOn) {
    if ((isDiff || isToBe) && hasImprovement) {
      borderClass =
        "border-[#0A9E58]/40 bg-white shadow-[0_4px_16px_rgba(10,158,88,0.08)]";
      topBarColor = "bg-[#0A9E58]";
    } else if (hasHighSignal) {
      borderClass =
        "border-[#EF3124]/40 bg-white shadow-[0_4px_16px_rgba(239,49,36,0.08)]";
      topBarColor = "bg-[#EF3124]";
    } else if (hasMedSignal) {
      borderClass =
        "border-[#D97706]/40 bg-white shadow-[0_4px_16px_rgba(217,119,6,0.07)]";
      topBarColor = "bg-[#D97706]";
    }
  }

  const PolicyIcon =
    step.automation_policy === "manual_only"
      ? Lock
      : step.automation_policy === "human_review"
      ? Eye
      : CheckCircle2;

  const policyBadgeClass =
    step.automation_policy === "manual_only"
      ? "bg-[#FEF5E7] text-[#D97706]"
      : step.automation_policy === "human_review"
      ? "bg-[#EEF0FE] text-[#3B49DF]"
      : "bg-[#E7F7EF] text-[#0A9E58]";

  const techLabel = step.technology
    ? TECHNOLOGY_LABELS[step.technology as TechnologyType] || step.technology
    : null;

  return (
    <div
      className={`w-[258px] overflow-hidden rounded-2xl border transition-all duration-200 ${borderClass}`}
    >
      <div className={`h-1 w-full ${topBarColor}`} />

      <div className="p-3.5">
        <Handle
          type="target"
          position={Position.Left}
          className="!h-2.5 !w-2.5 !border-2 !border-white !bg-[#0B0D12]"
        />

        {/* Top row */}
        <div className="flex items-center justify-between gap-2">
          <span className="font-code text-[11px] font-semibold text-[#898E9A]">
            0{index + 1} · {step.step_id}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${policyBadgeClass}`}
          >
            <PolicyIcon className="h-2.5 w-2.5" />
            {POLICY_SHORT[step.automation_policy]}
          </span>
        </div>

        {/* Title & role */}
        <div className="mt-2 text-[13px] font-bold leading-snug text-[#0B0D12]">
          {step.name}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#5C606B]">
          <span className="font-semibold text-[#0B0D12]">{step.role}</span>
          <span className="text-[#D0D5DD]">/</span>
          <span>{ACTION_TYPE_LABELS[step.action_type] || step.action_type}</span>
        </div>

        {/* Proportional timeline bar */}
        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between tabular-nums text-[11px]">
            <span className="text-[#0B0D12]">
              Раб: <strong>{fmtMin(activeVal)}</strong> м
            </span>
            <span className="text-[#5C606B]">
              Ож: <strong>{fmtMin(waitVal)}</strong> м
            </span>
          </div>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#E6E8EC]">
            <div
              style={{ width: `${activePct}%` }}
              className={
                (isDiff || isToBe) && hasImprovement ? "bg-[#0A9E58]" : "bg-[#0B0D12]"
              }
              title={`Активное время: ${fmtMin(activeVal)} мин`}
            />
            <div
              style={{ width: `${waitPct}%` }}
              className="bg-[#B8BEC9]"
              title={`Ожидание: ${fmtMin(waitVal)} мин`}
            />
          </div>
        </div>

        {/* Diff / To-Be overlay */}
        {(isToBe || isDiff) && (
          <div className="mt-2.5 space-y-1.5 border-t border-[#E6E8EC] pt-2 text-[11px]">
            {techLabel && (
              <div className="inline-block rounded-lg bg-[#F2F3F5] px-2 py-0.5 text-[10px] font-bold text-[#0B0D12]">
                {techLabel}
              </div>
            )}
            {isDiff && (
              <div className="flex items-center justify-between tabular-nums text-[11px]">
                <span
                  className={
                    step.processing_delta_min > 1e-6
                      ? "font-bold text-[#0A9E58]"
                      : step.processing_delta_min < -1e-6
                      ? "font-bold text-[#D9261A]"
                      : "text-[#898E9A]"
                  }
                >
                  Раб: {fmtSignedMin(step.processing_delta_min)}
                </span>
                <span
                  className={
                    step.waiting_delta_min > 1e-6
                      ? "font-bold text-[#0A9E58]"
                      : step.waiting_delta_min < -1e-6
                      ? "font-bold text-[#D9261A]"
                      : "text-[#898E9A]"
                  }
                >
                  Ож: {fmtSignedMin(step.waiting_delta_min)}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="mt-2.5 flex items-center justify-between border-t border-[#F2F3F5] pt-2 text-[10px]">
          <span className="tabular-nums font-medium text-[#5C606B]">
            {fmtRub(isToBe ? step.to_be_monthly_cost_rub : step.as_is_monthly_cost_rub)} ₽/мес
          </span>
          <div className="flex items-center gap-1.5">
            {step.error_rate !== null && (
              <span
                className={`tabular-nums ${
                  step.error_rate >= 0.05 ? "font-bold text-[#D9261A]" : "text-[#898E9A]"
                }`}
              >
                err {(step.error_rate * 100).toFixed(1)}%
              </span>
            )}
            {heatmapOn && signals.length > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 font-bold ${
                  hasHighSignal
                    ? "bg-[#FEECEB] text-[#D9261A]"
                    : "bg-[#FEF5E7] text-[#D97706]"
                }`}
              >
                {signals.length} сигн.
              </span>
            )}
          </div>
        </div>

        <Handle
          type="source"
          position={Position.Right}
          className="!h-2.5 !w-2.5 !border-2 !border-white !bg-[#0B0D12]"
        />
      </div>
    </div>
  );
}

const nodeTypes = {
  processStep: ProcessStepNode,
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
  const { nodes, edges } = useMemo(() => {
    if (!evaluation) return { nodes: [], edges: [] };

    const signalsByStep = new Map<string, ProblemSignal[]>();
    if (analysis) {
      for (const rec of analysis.step_recommendations) {
        signalsByStep.set(rec.step_id, rec.signals);
      }
    }

    const maxCycle = Math.max(
      ...evaluation.steps.map((s) =>
        Math.max(
          s.as_is_processing_min + s.as_is_waiting_min,
          s.to_be_processing_min + s.to_be_waiting_min
        )
      ),
      1
    );

    const cols = evaluation.steps.length > 4 ? 3 : evaluation.steps.length;
    const flowNodes: Node<ProcessNodeData>[] = evaluation.steps.map((step, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      return {
        id: step.step_id,
        type: "processStep",
        position: { x: col * 304, y: row * 272 + 20 },
        data: {
          index: idx,
          step,
          viewMode,
          heatmapOn,
          maxCycle,
          signals: signalsByStep.get(step.step_id) || [],
          selected: selectedStepId === step.step_id,
        },
        draggable: false,
      };
    });

    const flowEdges: Edge[] = [];
    for (const step of evaluation.steps) {
      for (const target of step.next_steps) {
        const isHighlighted = viewMode !== "as_is" && step.is_modified;
        flowEdges.push({
          id: `${step.step_id}->${target}`,
          source: step.step_id,
          target,
          type: "smoothstep",
          animated: isHighlighted,
          style: {
            stroke: isHighlighted ? "#EF3124" : "#9CA3AF",
            strokeWidth: isHighlighted ? 2.2 : 1.75,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: isHighlighted ? "#EF3124" : "#9CA3AF",
            width: 16,
            height: 16,
          },
        });
      }
    }

    return { nodes: flowNodes, edges: flowEdges };
  }, [evaluation, analysis, viewMode, heatmapOn, selectedStepId]);

  if (!evaluation) return null;

  return (
    <div className="fintech-card flex flex-col overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E6E8EC] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl bg-[#F2F3F5] p-1 text-xs">
            {(
              [
                { id: "as_is", label: "As-Is" },
                { id: "to_be", label: "To-Be" },
                { id: "diff", label: "Сравнение (Diff)" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeViewMode(m.id)}
                className={`cursor-pointer rounded-lg px-3 py-1 font-semibold transition-all duration-150 ${
                  viewMode === m.id
                    ? "bg-white text-[#0B0D12] shadow-xs"
                    : "text-[#5C606B] hover:text-[#0B0D12]"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleHeatmap}
            className={`flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              heatmapOn
                ? "border-[#D97706]/30 bg-[#FEF5E7] text-[#D97706]"
                : "border-[#E6E8EC] bg-white text-[#5C606B] hover:text-[#0B0D12]"
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            <span>Тепловая карта</span>
          </button>
        </div>

        {/* Scenario presets */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-medium text-[#898E9A]">Сценарий:</span>
          <button
            type="button"
            onClick={onSelectAsIsOnly}
            className={`cursor-pointer rounded-xl px-2.5 py-1 font-semibold transition-colors ${
              activePresetKey === "as_is"
                ? "bg-[#0B0D12] text-white"
                : "border border-[#E6E8EC] bg-white text-[#5C606B] hover:bg-[#F7F8FA] hover:text-[#0B0D12]"
            }`}
          >
            Исходный As-Is
          </button>

          {hasDefaultSampleScenario && (
            <button
              type="button"
              onClick={onSelectDefaultSampleScenario}
              className={`cursor-pointer rounded-xl px-2.5 py-1 font-semibold transition-colors ${
                activePresetKey === "sample_default"
                  ? "bg-[#EF3124] text-white"
                  : "border border-[#E6E8EC] bg-white text-[#5C606B] hover:bg-[#F7F8FA] hover:text-[#0B0D12]"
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
              className={`cursor-pointer rounded-xl px-2.5 py-1 font-semibold transition-colors ${
                activePresetKey === preset.key
                  ? "bg-[#EF3124] text-white"
                  : "border border-[#E6E8EC] bg-white text-[#5C606B] hover:bg-[#F7F8FA] hover:text-[#0B0D12]"
              }`}
            >
              {preset.label}
            </button>
          ))}

          {activePresetKey === "custom" && (
            <span className="rounded-xl bg-[#EEF0FE] px-2.5 py-1 font-semibold text-[#3B49DF]">
              Свой сценарий
            </span>
          )}
        </div>
      </div>

      {/* React Flow Blueprint Canvas */}
      <div className="h-[510px] w-full bg-[#F7F8FA]">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodeClick={(_, node) => onSelectStep(node.id)}
          fitView
          fitViewOptions={{ padding: 0.16 }}
          minZoom={0.35}
          maxZoom={1.5}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="#D4D8E1" />
          <Controls position="bottom-right" orientation="horizontal" showInteractive={false} />
        </ReactFlow>
      </div>

      {/* Compact legend bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E8EC] bg-white px-4 py-2.5 text-[11px] text-[#5C606B]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-3 rounded-xs bg-[#0B0D12]" />
            Активная работа
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-3 rounded-xs bg-[#0A9E58]" />
            Ускорение в To-Be
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-3 rounded-xs bg-[#B8BEC9]" />
            Ожидание (без стоимости)
          </span>
        </div>
        <span className="tabular-nums text-[#898E9A]">
          Граф To-Be сохраняет {evaluation.steps.length} этапов и связи
        </span>
      </div>
    </div>
  );
}
