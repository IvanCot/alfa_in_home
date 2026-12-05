import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  Lock,
  ShieldAlert,
} from "lucide-react";
import {
  ACTION_TYPE_LABELS,
  POLICY_LABELS,
  TECHNOLOGY_LABELS,
  type StepEvaluation,
  type StepOverride,
  type StepRecommendation,
  type TechnologyType,
  type ValidationIssue,
} from "../types";
import { fmtMin, fmtRub } from "../utils/format";
import { InfoTooltip } from "./InfoTooltip";

interface StepInspectorDrawerProps {
  step: StepEvaluation | null;
  stepIndex: number;
  recommendation: StepRecommendation | null;
  currentOverride: StepOverride | null;
  onApplyStepOverride: (override: StepOverride) => Promise<ValidationIssue[]>;
  onClearStepOverride: (stepId: string) => void;
}

type TimeInputMode = "unchanged" | "direct" | "factor";

const ALL_TECHS: TechnologyType[] = [
  "manual",
  "rules_api",
  "rpa",
  "classic_ml",
  "ocr_llm_human_review",
  "llm_assistant",
  "template_automation",
  "none",
];

export function StepInspectorDrawer({
  step,
  stepIndex,
  recommendation,
  currentOverride,
  onApplyStepOverride,
  onClearStepOverride,
}: StepInspectorDrawerProps) {
  const [tech, setTech] = useState<TechnologyType>("none");
  const [procMode, setProcMode] = useState<TimeInputMode>("unchanged");
  const [procVal, setProcVal] = useState<string>("");
  const [procAssumption, setProcAssumption] = useState<string>("");

  const [waitMode, setWaitMode] = useState<TimeInputMode>("unchanged");
  const [waitVal, setWaitVal] = useState<string>("");
  const [waitAssumption, setWaitAssumption] = useState<string>("");

  const [humanControl, setHumanControl] = useState<string>("");
  const [rationale, setRationale] = useState<string>("");
  const [localErrors, setLocalErrors] = useState<ValidationIssue[]>([]);
  const [saving, setSaving] = useState(false);
  const [editorExpanded, setEditorExpanded] = useState(true);

  useEffect(() => {
    if (!step) return;
    setLocalErrors([]);

    if (currentOverride) {
      setTech(currentOverride.technology);
      if (currentOverride.processing_factor !== undefined) {
        setProcMode("factor");
        setProcVal(String(currentOverride.processing_factor));
      } else if (currentOverride.processing_min !== undefined) {
        setProcMode("direct");
        setProcVal(String(currentOverride.processing_min));
      } else {
        setProcMode("unchanged");
        setProcVal(String(step.as_is_processing_min));
      }
      setProcAssumption(currentOverride.processing_assumption || "");

      if (currentOverride.waiting_factor !== undefined) {
        setWaitMode("factor");
        setWaitVal(String(currentOverride.waiting_factor));
      } else if (currentOverride.waiting_min !== undefined) {
        setWaitMode("direct");
        setWaitVal(String(currentOverride.waiting_min));
      } else {
        setWaitMode("unchanged");
        setWaitVal(String(step.as_is_waiting_min));
      }
      setWaitAssumption(currentOverride.waiting_assumption || "");
      setHumanControl(currentOverride.human_control || "");
      setRationale(currentOverride.rationale || "");
    } else {
      const defaultTech: TechnologyType =
        step.automation_policy === "manual_only" ? "manual" : "none";
      setTech(defaultTech);
      setProcMode("unchanged");
      setProcVal(String(step.as_is_processing_min));
      setProcAssumption("");
      setWaitMode("unchanged");
      setWaitVal(String(step.as_is_waiting_min));
      setWaitAssumption("");
      setHumanControl(recommendation?.human_control || "");
      setRationale(recommendation?.rationale || "Параметры этапа оставлены без изменений.");
    }
  }, [step?.step_id, currentOverride, recommendation]);

  if (!step) {
    return (
      <aside className="editorial-card p-6">
        <div className="text-base font-bold text-[#111214]">Разбор этапа</div>
        <p className="mt-2 text-xs leading-relaxed text-[#6B7280]">
          Нажмите на любую карточку этапа слева, чтобы увидеть исходные показатели As-Is, рекомендацию технологии, ограничения и настроить параметры To-Be.
        </p>
      </aside>
    );
  }

  const isManualOnly = step.automation_policy === "manual_only";
  const isHumanReview = step.automation_policy === "human_review";

  const previewProc = (() => {
    if (procMode === "unchanged") return step.as_is_processing_min;
    const n = parseFloat(procVal);
    if (Number.isNaN(n) || n < 0) return step.as_is_processing_min;
    return procMode === "factor" ? step.as_is_processing_min * n : n;
  })();

  const previewWait = (() => {
    if (waitMode === "unchanged") return step.as_is_waiting_min;
    const n = parseFloat(waitVal);
    if (Number.isNaN(n) || n < 0) return step.as_is_waiting_min;
    return waitMode === "factor" ? step.as_is_waiting_min * n : n;
  })();

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalErrors([]);

    const override: StepOverride = {
      step_id: step.step_id,
      technology: tech,
      rationale: rationale.trim() || "Пользовательская настройка параметров To-Be.",
    };

    if (procMode === "direct") {
      const n = parseFloat(procVal);
      if (Number.isNaN(n) || n < 0) {
        setLocalErrors([
          {
            code: "CLIENT_INVALID_NUMBER",
            path: "processing_min",
            message: "Укажите неотрицательное число для активного времени.",
            severity: "error",
          },
        ]);
        return;
      }
      override.processing_min = n;
      override.processing_assumption = procAssumption.trim();
    } else if (procMode === "factor") {
      const f = parseFloat(procVal);
      if (Number.isNaN(f) || f < 0) {
        setLocalErrors([
          {
            code: "CLIENT_INVALID_FACTOR",
            path: "processing_factor",
            message: "Укажите неотрицательный множитель (например, 0.5).",
            severity: "error",
          },
        ]);
        return;
      }
      override.processing_factor = f;
      override.processing_assumption = procAssumption.trim();
    }

    if (waitMode === "direct") {
      const n = parseFloat(waitVal);
      if (Number.isNaN(n) || n < 0) {
        setLocalErrors([
          {
            code: "CLIENT_INVALID_NUMBER",
            path: "waiting_min",
            message: "Укажите неотрицательное число для времени ожидания.",
            severity: "error",
          },
        ]);
        return;
      }
      override.waiting_min = n;
      override.waiting_assumption = waitAssumption.trim();
    } else if (waitMode === "factor") {
      const f = parseFloat(waitVal);
      if (Number.isNaN(f) || f < 0) {
        setLocalErrors([
          {
            code: "CLIENT_INVALID_FACTOR",
            path: "waiting_factor",
            message: "Укажите неотрицательный множитель ожидания.",
            severity: "error",
          },
        ]);
        return;
      }
      override.waiting_factor = f;
      override.waiting_assumption = waitAssumption.trim();
    }

    if (isHumanReview && tech !== "manual" && tech !== "none") {
      override.human_control = humanControl.trim();
    }

    setSaving(true);
    try {
      const errs = await onApplyStepOverride(override);
      setLocalErrors(errs);
    } finally {
      setSaving(false);
    }
  };

  const displayTech = (step.technology ||
    recommendation?.recommended_technology ||
    "none") as TechnologyType;
  const displayRationale =
    step.rationale ||
    recommendation?.rationale ||
    "Оценка этапа доступна в разделе «Анализ и технологии».";

  return (
    <aside className="editorial-card flex flex-col gap-4 p-6">
      {/* Top Meta & Title matching mockup */}
      <div>
        <div className="text-xs font-medium text-[#6B7280]">
          Этап {String(stepIndex + 1).padStart(2, "0")} · {step.role}
        </div>
        <h3 className="mt-1 text-xl font-extrabold tracking-tight text-[#111214]">
          {step.name}
        </h3>
        <div className="mt-1.5 text-xs text-[#6B7280] tabular-nums">
          As-Is · {fmtMin(step.as_is_processing_min)} мин работы и{" "}
          {fmtMin(step.as_is_waiting_min)} мин ожидания
          {step.error_rate !== null ? ` · ошибки ${(step.error_rate * 100).toFixed(1)}%` : ""}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <InfoTooltip
            title={`Политика: ${POLICY_LABELS[step.automation_policy]}`}
            description={
              isManualOnly
                ? "Этап защищён от замены/ускорения автоматизацией: сокращать можно только время ожидания."
                : isHumanReview
                ? "При автоматизации обязательно указывать контроль человека (human_control) и проверять результат."
                : "Этап открыт для автоматизации и снижения активного времени с указанием допущения."
            }
            align="left"
            widthClass="w-64"
          >
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                isManualOnly
                  ? "bg-[#FEF5E7] text-[#B45309]"
                  : isHumanReview
                  ? "bg-[#EEF0FE] text-[#3B49DF]"
                  : "bg-[#F3F4F6] text-[#111214]"
              }`}
            >
              {isManualOnly ? (
                <Lock className="h-3 w-3" />
              ) : isHumanReview ? (
                <Eye className="h-3 w-3" />
              ) : (
                <CheckCircle2 className="h-3 w-3 text-[#10B981]" />
              )}
              {POLICY_LABELS[step.automation_policy]}
            </span>
          </InfoTooltip>
          <span className="rounded-lg bg-[#F3F4F6] px-2 py-1 text-[11px] font-medium text-[#6B7280]">
            {ACTION_TYPE_LABELS[step.action_type]}
          </span>
          <span className="tabular-nums text-[11px] font-semibold text-[#6B7280]">
            {fmtRub(step.as_is_monthly_cost_rub)} ₽/мес
          </span>
        </div>
      </div>

      {/* Blush Recommendation Callout Card matching mockup */}
      <div className="rounded-2xl border border-[#FCD6D2] bg-[#FFF4F2] p-4">
        <div className="text-xs font-bold text-[#D9261A]">
          {TECHNOLOGY_LABELS[displayTech] || displayTech}
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-[#374151]">{displayRationale}</p>
        {(step.human_control || recommendation?.human_control) && (
          <div className="mt-2 rounded-xl bg-white/80 px-2.5 py-1.5 text-[11px] text-[#3B49DF]">
            <span className="font-bold">Контроль человека: </span>
            {step.human_control || recommendation?.human_control}
          </div>
        )}
      </div>

      {/* Detected Signals (compact) */}
      {recommendation && recommendation.signals.length > 0 && (
        <div className="space-y-1.5">
          {recommendation.signals.slice(0, 2).map((sig) => (
            <div
              key={sig.code}
              className={`rounded-xl border border-[#E5E7EB] border-l-[3px] bg-[#F9FAFB] px-3 py-2 text-[11px] ${
                recommendation.action_needed && sig.severity === "high"
                  ? "border-l-[#EF3124]"
                  : "border-l-[#F59E0B]"
              }`}
            >
              <span className="font-bold text-[#111214]">{sig.title}: </span>
              <span className="text-[#6B7280]">{sig.fact}</span>
            </div>
          ))}
        </div>
      )}

      {/* Collapsible Interactive To-Be Parameter Editor */}
      <div className="border-t border-[#E5E7EB] pt-3">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setEditorExpanded((v) => !v)}
            className="flex cursor-pointer items-center gap-1.5 text-xs font-bold text-[#111214]"
          >
            {editorExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            <span>Настроить гипотезу To-Be</span>
          </button>
          {currentOverride && (
            <button
              type="button"
              onClick={() => onClearStepOverride(step.step_id)}
              className="cursor-pointer text-[11px] font-semibold text-[#6B7280] hover:text-[#EF3124]"
            >
              Сбросить шаг
            </button>
          )}
        </div>

        {editorExpanded && (
          <form onSubmit={handleApply} className="mt-3 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#111214]">
                Технология
              </label>
              <select
                value={tech}
                onChange={(e) => setTech(e.target.value as TechnologyType)}
                className="w-full rounded-xl border border-[#E5E7EB] bg-[#F6F7F8] px-3 py-2 text-xs font-medium text-[#111214] focus:border-[#111214] focus:bg-white focus:outline-none"
              >
                {ALL_TECHS.map((t) => {
                  const forbidden = isManualOnly && t !== "manual" && t !== "none";
                  return (
                    <option key={t} value={t} disabled={forbidden}>
                      {TECHNOLOGY_LABELS[t]}
                      {forbidden ? " (запрещено manual_only)" : ""}
                    </option>
                  );
                })}
              </select>
              {isManualOnly && (
                <div className="mt-1.5 flex items-start gap-1.5 text-[11px] text-[#B45309]">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    manual_only: сокращать активное время автоматизацией нельзя.
                  </span>
                </div>
              )}
            </div>

            {/* Active time */}
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F6F7F8] p-2.5">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <InfoTooltip
                  title="Режим расчёта активной работы"
                  description="«Без изм.» оставляет As-Is; «Мин» задаёт точное целевое время; «Коэфф.» умножает исходное время на долю (идемпотентно к As-Is)."
                  align="left"
                  widthClass="w-64"
                >
                  <span className="cursor-help border-b border-dashed border-[#9CA3AF] font-semibold text-[#111214]">
                    Активная работа
                  </span>
                </InfoTooltip>
                <span className="tabular-nums font-bold text-[#111214]">
                  {fmtMin(step.as_is_processing_min)} → {fmtMin(previewProc)} м
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#E5E7EB]/70 p-0.5 text-[11px]">
                {(
                  [
                    { id: "unchanged", label: "Без изм." },
                    { id: "direct", label: "Мин" },
                    { id: "factor", label: "Коэфф." },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={isManualOnly && m.id !== "unchanged"}
                    onClick={() => {
                      setProcMode(m.id);
                      if (m.id === "factor") setProcVal("0.5");
                      if (m.id === "direct") setProcVal(String(step.as_is_processing_min));
                    }}
                    className={`cursor-pointer rounded-md py-1 font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
                      procMode === m.id
                        ? "bg-white text-[#111214] shadow-xs"
                        : "text-[#6B7280]"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {procMode !== "unchanged" && (
                <div className="mt-2 space-y-1.5">
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    value={procVal}
                    onChange={(e) => setProcVal(e.target.value)}
                    className="w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 tabular-nums text-xs font-semibold"
                  />
                  <input
                    type="text"
                    value={procAssumption}
                    onChange={(e) => setProcAssumption(e.target.value)}
                    placeholder="Обязательное допущение (почему меняется работа)..."
                    className="w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              )}
            </div>

            {/* Waiting time */}
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F6F7F8] p-2.5">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <InfoTooltip
                  title="Независимая гипотеза ожидания"
                  description="Время очереди задаётся отдельно от активной работы и требует самостоятельного организационного допущения."
                  align="left"
                  widthClass="w-64"
                >
                  <span className="cursor-help border-b border-dashed border-[#9CA3AF] font-semibold text-[#111214]">
                    Ожидание
                  </span>
                </InfoTooltip>
                <span className="tabular-nums font-semibold text-[#6B7280]">
                  {fmtMin(step.as_is_waiting_min)} → {fmtMin(previewWait)} м
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#E5E7EB]/70 p-0.5 text-[11px]">
                {(
                  [
                    { id: "unchanged", label: "Без изм." },
                    { id: "direct", label: "Мин" },
                    { id: "factor", label: "Коэфф." },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setWaitMode(m.id);
                      if (m.id === "factor") setWaitVal("0.8");
                      if (m.id === "direct") setWaitVal(String(step.as_is_waiting_min));
                    }}
                    className={`cursor-pointer rounded-md py-1 font-semibold ${
                      waitMode === m.id
                        ? "bg-white text-[#111214] shadow-xs"
                        : "text-[#6B7280]"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {waitMode !== "unchanged" && (
                <div className="mt-2 space-y-1.5">
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    value={waitVal}
                    onChange={(e) => setWaitVal(e.target.value)}
                    className="w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 tabular-nums text-xs font-semibold"
                  />
                  <input
                    type="text"
                    value={waitAssumption}
                    onChange={(e) => setWaitAssumption(e.target.value)}
                    placeholder="Отдельная гипотеза сокращения очереди..."
                    className="w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              )}
            </div>

            {isHumanReview && tech !== "manual" && tech !== "none" && (
              <div>
                <InfoTooltip
                  title="Обязательный контроль человека"
                  description="Для шагов с политикой human_review сценарий обязан описывать точку проверки результата сотрудником перед переходом далее."
                  align="left"
                  widthClass="w-64"
                >
                  <label className="mb-1 inline-block cursor-help border-b border-dashed border-[#3B49DF]/50 text-xs font-semibold text-[#3B49DF]">
                    Контроль человека (human_control)
                  </label>
                </InfoTooltip>
                <input
                  type="text"
                  value={humanControl}
                  onChange={(e) => setHumanControl(e.target.value)}
                  placeholder="Кто и как проверяет результат..."
                  className="w-full rounded-xl border border-[#3B49DF]/30 bg-[#EEF0FE]/40 px-3 py-1.5 text-xs"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#111214]">
                Обоснование
              </label>
              <textarea
                rows={2}
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
                className="w-full rounded-xl border border-[#E5E7EB] bg-[#F6F7F8] px-3 py-1.5 text-xs focus:border-[#111214] focus:bg-white focus:outline-none"
              />
            </div>

            {localErrors.length > 0 && (
              <div className="space-y-1 rounded-xl border border-[#EF3124]/30 bg-[#FEECEB] p-2.5 text-xs text-[#B42318]">
                {localErrors.map((err, i) => (
                  <div key={`${err.code}-${i}`} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#EF3124]" />
                    <span>{err.message}</span>
                  </div>
                ))}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full cursor-pointer rounded-xl bg-[#EF3124] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#D9261A] disabled:opacity-50"
            >
              {saving ? "Пересчёт..." : "Применить к To-Be"}
            </button>
          </form>
        )}
      </div>
    </aside>
  );
}
