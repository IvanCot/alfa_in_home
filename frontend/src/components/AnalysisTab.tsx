import { useId, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Cpu,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  ACTION_TYPE_LABELS,
  POLICY_SHORT,
  TECHNOLOGY_LABELS,
  type AnalysisResult,
  type StepRecommendation,
  type TechnologyType,
} from "../types";
import { InfoTooltip } from "./InfoTooltip";

interface AnalysisTabProps {
  analysis: AnalysisResult | null;
  analyzing: boolean;
  useLlm: boolean;
  selectedStepId: string | null;
  onSelectStep: (stepId: string) => void;
  onRunAnalysis: (withLlm: boolean) => void;
  onApplyRecommendedPreset: (presetKey: string) => void;
  onFocusStep: (stepId: string) => void;
}

function InlineCodeText({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`)/g);
  return (
    <>
      {parts.map((part, idx) =>
        part.startsWith("`") && part.endsWith("`") ? (
          <code
            key={idx}
            className="rounded-md bg-[#F2F3F5] px-1.5 py-0.5 font-code text-[11px] font-medium text-[#0B0D12]"
          >
            {part.slice(1, -1)}
          </code>
        ) : (
          <span key={idx}>{part}</span>
        )
      )}
    </>
  );
}

const THRESHOLD_LABELS: Record<string, string> = {
  high_active_share_pct: "Высокая доля активного времени (%)",
  high_active_min: "Порог длительной активной операции (мин)",
  high_waiting_share_pct: "Высокая доля ожидания (%)",
  high_waiting_min: "Порог длительного ожидания (мин)",
  wait_to_active_ratio: "Коэффициент wait / active",
  high_error_rate: "Высокий уровень ошибок (доля)",
  moderate_error_rate: "Умеренный уровень ошибок (доля)",
  high_step_monthly_cost_rub: "Порог высокой стоимости этапа (₽/мес)",
  service_optimal_processing_max_min: "Макс. время оптимального сервиса (мин)",
  low_impact_processing_min: "Порог малого времени этапа (мин)",
  low_impact_monthly_cost_rub: "Порог низкой месячной стоимости (₽/мес)",
};

export function AnalysisTab({
  analysis,
  analyzing,
  useLlm,
  selectedStepId,
  onSelectStep,
  onRunAnalysis,
  onApplyRecommendedPreset,
  onFocusStep,
}: AnalysisTabProps) {
  const [showThresholds, setShowThresholds] = useState(false);
  const stepsHeadingId = useId();
  const desktopDetailId = useId();
  const mobileDetailId = useId();

  if (!analysis) {
    return (
      <div className="fintech-card p-8 text-center text-sm text-[#5C606B]">
        Загрузите процесс для анализа.
      </div>
    );
  }

  const isNoChanges = analysis.overall_verdict === "no_changes_needed";
  const isOrgOnly = analysis.overall_verdict === "organizational_only";
  const isHybrid = analysis.mode_info.mode === "hybrid_llm";

  const recommendations = analysis.step_recommendations;
  const selected = recommendations.find((rec) => rec.step_id === selectedStepId) ?? recommendations[0];
  const actionableCount = recommendations.filter((r) => r.action_needed).length;
  const constrainedCount = recommendations.filter(
    (r) => !r.action_needed && r.signals.length > 0
  ).length;
  const normalCount = Math.max(
    0,
    recommendations.length - actionableCount - constrainedCount
  );

  const primaryPreset =
    analysis.scenarios.find((s) => s.key === "recommended") || analysis.scenarios[0];

  return (
    <div className="space-y-4">
      {/* Executive Verdict Banner */}
      <div
        className={`fintech-card p-5 ${
          isNoChanges
            ? "!border-[#0A9E58]/35 !bg-[#E7F7EF]/60"
            : isOrgOnly
            ? "!border-[#D97706]/35 !bg-[#FEF5E7]/60"
            : "border-l-4 border-l-[#EF3124]"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4 xl:grid xl:grid-cols-[minmax(0,1fr)_auto]">
          <div className="max-w-3xl space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                  isNoChanges
                    ? "bg-[#0A9E58] text-white"
                    : isOrgOnly
                    ? "bg-[#D97706] text-white"
                    : "bg-[#0B0D12] text-white"
                }`}
              >
                {isNoChanges ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5 text-[#EF3124]" />
                )}
                {isNoChanges
                  ? "Изменения не нужны"
                  : isOrgOnly
                  ? "Можно сократить только очереди"
                  : "Есть варианты улучшения"}
              </span>

              <InfoTooltip
                title={isHybrid ? "Режим: Гибрид с LLM" : "Режим: Локальный анализ"}
                description="KPI и ограничения проверяются локально. LLM дополняет обоснования, риски и альтернативы."
                align="left"
                widthClass="w-72"
              >
                <span
                  className={`inline-flex cursor-help items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    isHybrid
                      ? "bg-[#FEECEB] text-[#D9261A]"
                      : "bg-[#F2F3F5] text-[#5C606B]"
                  }`}
                >
                  {isHybrid ? (
                    <Sparkles className="h-3 w-3" />
                  ) : (
                    <Cpu className="h-3 w-3 text-[#0A9E58]" />
                  )}
                  {isHybrid
                    ? `Гибрид LLM (${analysis.mode_info.llm_model})`
                    : "Локальный анализ"}
                </span>
              </InfoTooltip>
            </div>

            <p className="text-sm leading-relaxed text-[#0B0D12]">
              {analysis.executive_summary}
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FCD6D2] bg-[#FFF4F2] px-2.5 py-0.5 tabular-nums text-[#B42318]">
                <span className="h-2 w-2 rounded-full bg-[#EF3124]" />
                К автоматизации · {actionableCount}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-[#FEF5E7] px-2.5 py-0.5 tabular-nums text-[#92400E]">
                <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
                Ручные / очереди · {constrainedCount}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2.5 py-0.5 tabular-nums text-[#047857]">
                <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                Норма · {normalCount}
              </span>
            </div>

            {analysis.mode_info.fallback_reason && (
              <div className="rounded-xl border border-[#D97706]/30 bg-[#FEF5E7] px-3 py-2 text-xs text-[#92400E]">
                Резервный режим: {analysis.mode_info.fallback_reason}
              </div>
            )}

            {analysis.mode_info.guardrails_triggered.length > 0 && (
              <div className="rounded-xl border border-[#3B49DF]/25 bg-[#EEF0FE] px-3 py-2 text-xs text-[#1E293B]">
                <div className="font-bold text-[#3B49DF]">
                  Ограничения автоматизации
                </div>
                <ul className="mt-1 list-disc pl-4">
                  {analysis.mode_info.guardrails_triggered.map((g, i) => (
                    <li key={i}>{g}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <InfoTooltip
              title="Локальный анализ"
              description="Анализ по порогам и правилам выбора технологий, без LLM."
              align="center"
              widthClass="w-64"
            >
              <button
                type="button"
                disabled={analyzing}
                onClick={() => onRunAnalysis(false)}
                className="cursor-pointer rounded-xl border border-[#E6E8EC] bg-white px-3.5 py-2 text-xs font-semibold text-[#0B0D12] transition-colors hover:bg-[#F7F8FA] disabled:opacity-50"
              >
                {analyzing && !useLlm ? "Анализ..." : "Локальный анализ"}
              </button>
            </InfoTooltip>
            <InfoTooltip
              title="Анализ с LLM"
              description="Отправляет данные As-Is в OpenRouter для уточнения обоснований и рисков. Ограничения проверяются локально."
              align="right"
              widthClass="w-72"
            >
              <button
                type="button"
                disabled={analyzing}
                onClick={() => onRunAnalysis(true)}
                className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0B0D12] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#222630] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#EF3124]" />
                <span>{analyzing ? "Запрос к LLM..." : "Уточнить с LLM"}</span>
              </button>
            </InfoTooltip>
            {primaryPreset && (
              <button
                type="button"
                onClick={() => onApplyRecommendedPreset(primaryPreset.key)}
                className="cursor-pointer rounded-xl bg-[#EF3124] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#D9261A]"
              >
                Применить «{primaryPreset.label}»
              </button>
            )}
          </div>
        </div>

        {/* Expandable methodology thresholds */}
        <div className="mt-4 border-t border-[#E6E8EC] pt-3">
          <button
            type="button"
            aria-expanded={showThresholds}
            onClick={() => setShowThresholds((v) => !v)}
            className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#5C606B] hover:text-[#0B0D12]"
          >
            {showThresholds ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            <span>Пороги анализа</span>
          </button>

          {showThresholds && (
            <div className="mt-3 grid grid-cols-1 gap-2 rounded-2xl border border-[#E6E8EC] bg-[#F7F8FA] p-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(analysis.methodology_thresholds).map(([key, val]) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#E6E8EC] bg-white px-3 py-2"
                >
                  <span className="text-[#5C606B]">{THRESHOLD_LABELS[key] || key}</span>
                  <span className="tabular-nums font-bold text-[#0B0D12]">{val}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {selected && (
        <div className="@container/analysis">
          <div className="grid items-start gap-4 @min-[54rem]/analysis:grid-cols-[minmax(15rem,0.7fr)_minmax(0,1.8fr)]">
            <section aria-labelledby={stepsHeadingId} className="fintech-card min-w-0">
              <h2 id={stepsHeadingId} className="border-b border-[#E6E8EC] px-4 py-3 text-sm font-bold text-[#111214]">
                Этапы процесса
              </h2>
              <ol className="divide-y divide-[#E6E8EC] px-2 py-1">
                {recommendations.map((rec, index) => {
                  const active = rec.step_id === selected.step_id;
                  const status = getStepStatus(rec);
                  const indexLabel = String(index + 1).padStart(2, "0");

                  return (
                    <li key={rec.step_id} className="py-1">
                      <button
                        type="button"
                        aria-current={active ? "true" : undefined}
                        aria-controls={`${desktopDetailId} ${mobileDetailId}`}
                        onClick={() => onSelectStep(rec.step_id)}
                        className={`grid min-h-11 w-full cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors ${
                          active ? "bg-[#FFF1EF] ring-1 ring-inset ring-[#FCD6D2]" : "hover:bg-[#F6F7F8]"
                        }`}
                      >
                        <span className={`mt-0.5 font-code text-xs font-semibold ${active ? "text-[#B42318]" : "text-[#5C606B]"}`}>
                          {indexLabel}
                        </span>
                        <span className="min-w-0 space-y-0.5">
                          <span className="block wrap-anywhere text-sm font-bold leading-snug text-[#111214]">
                            {rec.step_name}
                          </span>
                          <span className="block wrap-anywhere text-xs leading-snug text-[#5C606B]">
                            {getTechnologyLabel(rec)}
                          </span>
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                            <span className={`font-semibold ${status.className}`}>{status.label}</span>
                            <span className="text-[#5C606B]">Сигналы · {rec.signals.length}</span>
                          </span>
                        </span>
                        <ChevronRight
                          aria-hidden="true"
                          className={`mt-0.5 h-4 w-4 ${active ? "rotate-90 text-[#B42318] @min-[54rem]/analysis:rotate-0" : "text-[#5C606B]"}`}
                        />
                      </button>
                      {active && (
                        <StepAnalysisDetails
                          id={mobileDetailId}
                          recommendation={rec}
                          onFocusStep={onFocusStep}
                          className="px-2.5 pb-3 pt-4 @min-[54rem]/analysis:hidden"
                        />
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
            <StepAnalysisDetails
              id={desktopDetailId}
              recommendation={selected}
              onFocusStep={onFocusStep}
              className="fintech-card hidden min-w-0 p-5 @min-[54rem]/analysis:block"
            />
          </div>
        </div>
      )}
    </div>
  );
}

function getStepStatus(rec: StepRecommendation) {
  if (rec.action_needed) return { label: "К автоматизации", className: "text-[#B42318]" };
  if (rec.signals.length > 0) return { label: "Ручные / очереди", className: "text-[#92400E]" };
  return { label: "Норма", className: "text-[#047857]" };
}

function getTechnologyLabel(rec: StepRecommendation) {
  return TECHNOLOGY_LABELS[rec.recommended_technology as TechnologyType] || rec.recommended_technology;
}

function StepAnalysisDetails({
  id,
  recommendation: rec,
  onFocusStep,
  className,
}: {
  id: string;
  recommendation: StepRecommendation;
  onFocusStep: (stepId: string) => void;
  className: string;
}) {
  const titleId = `${id}-title`;
  return (
    <section id={id} aria-labelledby={titleId} className={className}>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6E8EC] pb-3">
        <div className="min-w-0 space-y-1">
          <h2 id={titleId} className="sr-only wrap-anywhere text-lg font-bold leading-snug text-[#111214] @min-[54rem]/analysis:not-sr-only">
            {rec.step_name}
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C606B]">
            <span className="font-code wrap-anywhere">{rec.step_id}</span>
            <span>{rec.role}</span>
            <span>{ACTION_TYPE_LABELS[rec.action_type]}</span>
            <span className="rounded-md bg-[#F2F3F5] px-1.5 py-0.5 font-semibold">{POLICY_SHORT[rec.automation_policy]}</span>
          </div>
          <p className="hidden wrap-anywhere text-sm font-semibold text-[#111214] @min-[54rem]/analysis:block">
            {getTechnologyLabel(rec)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onFocusStep(rec.step_id)}
          className="min-h-11 cursor-pointer rounded-xl border border-[#E6E8EC] bg-white px-3 py-1.5 text-xs font-semibold text-[#111214] hover:bg-[#F7F8FA] @min-[54rem]/analysis:min-h-8"
        >
          Настроить To-Be
        </button>
      </header>
      <div className="mt-4 grid grid-cols-1 gap-5 [overflow-wrap:anywhere] @min-[66rem]/analysis:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* Left: Facts & Signals */}
        <div className="min-w-0 space-y-3">
          <div>
            <div className="mb-1.5 text-xs font-bold text-[#0B0D12]">Факты этапа</div>
            <ul className="space-y-1 text-xs text-[#5C606B]">
              {rec.facts.map((f, i) => (
                <li key={i} className="leading-snug">
                  • <InlineCodeText text={f} />
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className="mb-1.5 text-xs font-bold text-[#D97706]">
              Сигналы ({rec.signals.length})
            </div>
            {rec.signals.length === 0 ? (
              <div className="text-xs text-[#898E9A]">
                Пороговых отклонений нет.
              </div>
            ) : (
              <div className="space-y-1.5">
                {rec.signals.map((sig) => (
                  <div
                    key={sig.code}
                    className={`rounded-xl border border-[#E6E8EC] border-l-[3px] bg-[#F7F8FA] p-2.5 text-xs ${
                      rec.action_needed && sig.severity === "high"
                        ? "border-l-[#EF3124]"
                        : "border-l-[#D97706]"
                    }`}
                  >
                    <div className="font-bold text-[#0B0D12]">{sig.title}</div>
                    <div className="mt-0.5 text-[#5C606B]">
                      <InlineCodeText text={sig.fact} />
                    </div>
                    <div className="mt-1 text-[11px] text-[#898E9A]">
                      Правило: <InlineCodeText text={sig.threshold_rule} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Rationale, Alternatives, Constraints, Risks */}
        <div className="min-w-0 space-y-3">
          <div>
            <div className="mb-1 text-xs font-bold text-[#0B0D12]">
              Почему эта технология
            </div>
            <p className="text-xs leading-relaxed text-[#0B0D12]">
              <InlineCodeText text={rec.rationale} />
            </p>
          </div>

          {rec.human_control && (
            <div className="rounded-xl border border-[#3B49DF]/25 bg-[#EEF0FE]/60 p-3 text-xs text-[#0B0D12]">
              <span className="font-bold text-[#3B49DF]">Контроль человека: </span>
              {rec.human_control}
            </div>
          )}

          {rec.alternatives.length > 0 && (
            <div>
              <div className="mb-1.5 text-xs font-bold text-[#0B0D12]">
                Альтернативы
              </div>
              <div className="divide-y divide-[#E6E8EC] overflow-hidden rounded-xl border border-[#E6E8EC] bg-[#F7F8FA]">
                {rec.alternatives.map((alt, i) => (
                  <div
                    key={`${alt.technology}-${i}`}
                    className="flex flex-col gap-1 px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          alt.verdict === "selected"
                            ? "bg-[#E7F7EF] text-[#0A9E58]"
                            : alt.verdict === "acceptable"
                            ? "bg-[#EEF0FE] text-[#3B49DF]"
                            : "bg-[#FEECEB] text-[#D9261A]"
                        }`}
                      >
                        {alt.verdict === "selected"
                          ? "Выбрано"
                          : alt.verdict === "acceptable"
                          ? "Допустимо"
                          : "Отклонено"}
                      </span>
                      <span className="font-semibold text-[#0B0D12]">
                        {TECHNOLOGY_LABELS[alt.technology] || alt.technology}
                      </span>
                    </div>
                    <span className="text-[#5C606B]">
                      <InlineCodeText text={alt.reason} />
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] p-3 text-xs">
              <div className="mb-1 font-bold text-[#0B0D12]">Ограничения и допущения</div>
              <ul className="space-y-1 text-[#5C606B]">
                {rec.constraints.map((c, i) => (
                  <li key={i}>
                    • <InlineCodeText text={c} />
                  </li>
                ))}
                {rec.processing_assumption && (
                  <li className="font-medium text-[#0A9E58]">
                    • Гипотеза: {rec.processing_assumption}
                  </li>
                )}
              </ul>
            </div>
            <div className="rounded-xl border border-[#EF3124]/20 bg-[#FEECEB]/40 p-3 text-xs">
              <div className="mb-1 flex items-center gap-1 font-bold text-[#D9261A]">
                <AlertTriangle className="h-3.5 w-3.5" />
                Риски
              </div>
              <ul className="space-y-1 text-[#5C606B]">
                {rec.risks.map((r, i) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
