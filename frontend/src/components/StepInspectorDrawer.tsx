import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Eye, Lock, ShieldAlert } from "lucide-react";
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

interface StepInspectorDrawerProps {
  step: StepEvaluation | null;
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
      <aside className="fintech-card p-5">
        <div className="text-sm font-bold text-[#0B0D12]">Инспектор этапа</div>
        <p className="mt-2 text-xs leading-relaxed text-[#5C606B]">
          Нажмите на любой узел графа слева, чтобы посмотреть факты As-Is, выявленные сигналы, ограничения политики автоматизации и настроить параметры To-Be.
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

  return (
    <aside className="fintech-card flex flex-col gap-3.5 p-5">
      {/* Header */}
      <div className="border-b border-[#E6E8EC] pb-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-code text-xs font-semibold text-[#5C606B]">
            Этап {step.step_id}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              isManualOnly
                ? "bg-[#FEF5E7] text-[#D97706]"
                : isHumanReview
                ? "bg-[#EEF0FE] text-[#3B49DF]"
                : "bg-[#E7F7EF] text-[#0A9E58]"
            }`}
          >
            {isManualOnly ? (
              <Lock className="h-3 w-3" />
            ) : isHumanReview ? (
              <Eye className="h-3 w-3" />
            ) : (
              <CheckCircle2 className="h-3 w-3" />
            )}
            {POLICY_LABELS[step.automation_policy]}
          </span>
        </div>
        <h3 className="mt-1.5 text-base font-bold text-[#0B0D12]">{step.name}</h3>
        <div className="mt-0.5 text-xs text-[#5C606B]">
          {step.role} · {ACTION_TYPE_LABELS[step.action_type]}
        </div>
        {step.description && (
          <p className="mt-2.5 rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3 py-2 text-xs text-[#5C606B]">
            {step.description}
          </p>
        )}
      </div>

      {/* Факт (As-Is) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-[#F2F3F5] px-2.5 py-0.5 text-[10px] font-bold text-[#0B0D12]">
            Факт As-Is
          </span>
          <span className="tabular-nums text-[11px] font-semibold text-[#5C606B]">
            {fmtRub(step.as_is_monthly_cost_rub)} ₽/мес
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 tabular-nums text-xs">
          <div className="rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] p-2.5">
            <div className="text-[10px] font-medium text-[#898E9A]">Работа</div>
            <div className="mt-0.5 font-bold text-[#0B0D12]">
              {fmtMin(step.as_is_processing_min)} м
            </div>
          </div>
          <div className="rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] p-2.5">
            <div className="text-[10px] font-medium text-[#898E9A]">Ожидание</div>
            <div className="mt-0.5 font-bold text-[#0B0D12]">
              {fmtMin(step.as_is_waiting_min)} м
            </div>
          </div>
          <div className="rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] p-2.5">
            <div className="text-[10px] font-medium text-[#898E9A]">Ошибки</div>
            <div className="mt-0.5 font-bold text-[#0B0D12]">
              {step.error_rate !== null ? `${(step.error_rate * 100).toFixed(1)}%` : "—"}
            </div>
          </div>
        </div>
      </div>

      {/* Сигналы */}
      {recommendation && recommendation.signals.length > 0 && (
        <div className="space-y-1.5">
          <span className="inline-block rounded-full bg-[#FEF5E7] px-2.5 py-0.5 text-[10px] font-bold text-[#D97706]">
            Сигналы ({recommendation.signals.length})
          </span>
          <div className="space-y-1.5">
            {recommendation.signals.map((sig) => (
              <div
                key={sig.code}
                className={`rounded-xl border border-[#E6E8EC] border-l-[3px] bg-[#F7F8FA] px-3 py-2 text-xs ${
                  sig.severity === "high" ? "border-l-[#EF3124]" : "border-l-[#D97706]"
                }`}
              >
                <div className="font-semibold text-[#0B0D12]">{sig.title}</div>
                <div className="mt-0.5 text-[11px] text-[#5C606B]">{sig.fact}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Гипотеза To-Be */}
      <form onSubmit={handleApply} className="space-y-3 border-t border-[#E6E8EC] pt-3.5">
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-[#E7F7EF] px-2.5 py-0.5 text-[10px] font-bold text-[#0A9E58]">
            Гипотеза To-Be
          </span>
          {currentOverride && (
            <button
              type="button"
              onClick={() => onClearStepOverride(step.step_id)}
              className="cursor-pointer text-[11px] font-semibold text-[#5C606B] hover:text-[#EF3124]"
            >
              Сбросить шаг
            </button>
          )}
        </div>

        {/* Technology */}
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#0B0D12]">
            Технология To-Be
          </label>
          <select
            value={tech}
            onChange={(e) => setTech(e.target.value as TechnologyType)}
            className="w-full rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3 py-2 text-xs font-medium text-[#0B0D12] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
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
            <div className="mt-1.5 flex items-start gap-1.5 text-[11px] text-[#D97706]">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Политика manual_only: допустимы только manual или none; сокращать активное время автоматизацией нельзя.
              </span>
            </div>
          )}
        </div>

        {/* Active Processing Time */}
        <div className="rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#0B0D12]">Активное время</span>
            <span className="tabular-nums text-[11px] font-bold text-[#0B0D12]">
              {fmtMin(step.as_is_processing_min)} → {fmtMin(previewProc)} мин
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#E6E8EC]/70 p-0.5 text-[11px]">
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
                className={`cursor-pointer rounded-lg py-1 font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
                  procMode === m.id
                    ? "bg-white text-[#0B0D12] shadow-xs"
                    : "text-[#5C606B] hover:text-[#0B0D12]"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {procMode !== "unchanged" && (
            <div className="mt-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={procVal}
                  onChange={(e) => setProcVal(e.target.value)}
                  className="w-24 rounded-xl border border-[#E6E8EC] bg-white px-2.5 py-1.5 tabular-nums text-xs font-semibold text-[#0B0D12] focus:border-[#0B0D12] focus:outline-none"
                />
                <span className="text-[11px] text-[#5C606B]">
                  {procMode === "factor"
                    ? `от исходного As-Is (${fmtMin(step.as_is_processing_min)} м)`
                    : "минут в To-Be"}
                </span>
              </div>
              <input
                type="text"
                value={procAssumption}
                onChange={(e) => setProcAssumption(e.target.value)}
                placeholder="Обязательное допущение (почему меняется работа)..."
                className="w-full rounded-xl border border-[#E6E8EC] bg-white px-3 py-1.5 text-xs text-[#0B0D12] placeholder-[#898E9A] focus:border-[#0B0D12] focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* Waiting Time */}
        <div className="rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#0B0D12]">Время ожидания</span>
            <span className="tabular-nums text-[11px] font-semibold text-[#5C606B]">
              {fmtMin(step.as_is_waiting_min)} → {fmtMin(previewWait)} мин
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#E6E8EC]/70 p-0.5 text-[11px]">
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
                className={`cursor-pointer rounded-lg py-1 font-semibold transition-all ${
                  waitMode === m.id
                    ? "bg-white text-[#0B0D12] shadow-xs"
                    : "text-[#5C606B] hover:text-[#0B0D12]"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {waitMode !== "unchanged" && (
            <div className="mt-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={waitVal}
                  onChange={(e) => setWaitVal(e.target.value)}
                  className="w-24 rounded-xl border border-[#E6E8EC] bg-white px-2.5 py-1.5 tabular-nums text-xs font-semibold text-[#0B0D12] focus:border-[#0B0D12] focus:outline-none"
                />
                <span className="text-[11px] text-[#5C606B]">
                  {waitMode === "factor"
                    ? `от исходного ожидания (${fmtMin(step.as_is_waiting_min)} м)`
                    : "минут ожидания"}
                </span>
              </div>
              <input
                type="text"
                value={waitAssumption}
                onChange={(e) => setWaitAssumption(e.target.value)}
                placeholder="Отдельная гипотеза сокращения очереди..."
                className="w-full rounded-xl border border-[#E6E8EC] bg-white px-3 py-1.5 text-xs text-[#0B0D12] placeholder-[#898E9A] focus:border-[#0B0D12] focus:outline-none"
              />
            </div>
          )}
          <div className="mt-1.5 text-[10px] text-[#898E9A]">
            Ожидание не снижается автоматически от ускорения активной работы.
          </div>
        </div>

        {/* Human Control */}
        {isHumanReview && tech !== "manual" && tech !== "none" && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#3B49DF]">
              Обязательный контроль человека (human_control)
            </label>
            <textarea
              rows={2}
              value={humanControl}
              onChange={(e) => setHumanControl(e.target.value)}
              placeholder="Кто и как проверяет результат автоматизации..."
              className="w-full rounded-xl border border-[#3B49DF]/30 bg-[#EEF0FE]/40 px-3 py-2 text-xs text-[#0B0D12] focus:border-[#3B49DF] focus:bg-white focus:outline-none"
            />
          </div>
        )}

        {/* Rationale */}
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#0B0D12]">
            Обоснование выбора технологии
          </label>
          <textarea
            rows={2}
            value={rationale}
            onChange={(e) => setRationale(e.target.value)}
            className="w-full rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3 py-2 text-xs text-[#0B0D12] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
          />
        </div>

        {/* Inline Validation Errors */}
        {localErrors.length > 0 && (
          <div className="space-y-1 rounded-xl border border-[#EF3124]/30 bg-[#FEECEB] p-3 text-xs text-[#B42318]">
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
          {saving ? "Пересчёт..." : "Применить к To-Be и пересчитать KPI"}
        </button>
      </form>
    </aside>
  );
}
