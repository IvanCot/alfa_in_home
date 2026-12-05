import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  GitMerge,
  KeyRound,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { chatApi } from "../api";
import {
  ACTION_TYPE_LABELS,
  POLICY_LABELS,
  POLICY_SHORT,
  type ChatMessage,
  type ComparisonContext,
  type EvaluationResult,
  type HealthInfo,
  type ProcessData,
  type ProcessStep,
  type ToBeScenario,
} from "../types";
import { fmtHours, fmtMin, fmtRub } from "../utils/format";
import { ChatMarkdown } from "./ChatMarkdown";
import { InfoTooltip } from "./InfoTooltip";

interface LabTabProps {
  process: ProcessData | null;
  scenario: ToBeScenario | null;
  comparisonContext: ComparisonContext;
  evaluation: EvaluationResult | null;
  health: HealthInfo | null;
  useLlm: boolean;
  customApiKey: string;
  customModel: string;
  onToggleLlm: (val: boolean, apiKeyOverride?: string) => void;
  onChangeApiKey: (val: string) => void;
  onChangeModel: (val: string) => void;
}

type LabSubTab = "restructure" | "chat";
type MergeProcMode = "percent" | "manual";
type MergeWaitMode = "sum" | "max" | "manual";

const STARTER_PROMPTS = [
  "Где главное узкое место процесса?",
  "Что можно автоматизировать без LLM?",
  "Какие этапы защищены manual_only?",
  "Оцени риски и допущения текущего To-Be",
];

const MERGE_PCT_PRESETS = ["0", "10", "20", "30", "50"];

export function LabTab({
  process,
  scenario,
  comparisonContext,
  evaluation,
  health,
  useLlm,
  customApiKey,
  customModel,
  onToggleLlm,
  onChangeApiKey,
  onChangeModel,
}: LabTabProps) {
  const [subTab, setSubTab] = useState<LabSubTab>("restructure");

  const [sandboxSteps, setSandboxSteps] = useState<ProcessStep[]>([]);
  const [newStepName, setNewStepName] = useState("");
  const [newStepProc, setNewStepProc] = useState("5");
  const [newStepWait, setNewStepWait] = useState("5");

  // Merge modal state
  const [mergeIdx, setMergeIdx] = useState<number | null>(null);
  const [mergeName, setMergeName] = useState("");
  const [mergeProcMode, setMergeProcMode] = useState<MergeProcMode>("percent");
  const [mergeFirstReductionPct, setMergeFirstReductionPct] = useState("0");
  const [mergeSecondReductionPct, setMergeSecondReductionPct] = useState("0");
  const [mergeManualProc, setMergeManualProc] = useState("0");
  const [mergeWaitMode, setMergeWaitMode] = useState<MergeWaitMode>("sum");
  const [mergeManualWait, setMergeManualWait] = useState("0");

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [lastMode, setLastMode] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [draftKey, setDraftKey] = useState("");

  useEffect(() => {
    if (!process) return;
    setSandboxSteps(process.steps.map((s) => ({ ...s, next_steps: [...s.next_steps] })));
    setMergeIdx(null);
    setMessages([]);
    setLastMode(null);
    setChatError(null);
  }, [process?.process_id]);

  useEffect(() => {
    if (mergeIdx === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMergeIdx(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mergeIdx]);

  if (!process || !evaluation) return null;

  const hasLlmKey = Boolean(health?.llm_configured || customApiKey.trim());
  const canUseLlmChat = hasLlmKey && useLlm;

  const relink = (steps: ProcessStep[]): ProcessStep[] =>
    steps.map((st, idx) => ({
      ...st,
      next_steps: idx < steps.length - 1 ? [steps[idx + 1].step_id] : [],
    }));

  const handleResetSandbox = () => {
    setSandboxSteps(process.steps.map((s) => ({ ...s, next_steps: [...s.next_steps] })));
    setMergeIdx(null);
  };

  const handleDeleteStep = (idx: number) => {
    if (sandboxSteps.length <= 1) return;
    const next = sandboxSteps.filter((_, i) => i !== idx);
    setSandboxSteps(relink(next));
    setMergeIdx(null);
  };

  const handleMove = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= sandboxSteps.length) return;
    const next = [...sandboxSteps];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    setSandboxSteps(relink(next));
  };

  const openMergeModal = (idx: number) => {
    if (idx < 0 || idx >= sandboxSteps.length - 1) return;
    const a = sandboxSteps[idx];
    const b = sandboxSteps[idx + 1];
    setMergeIdx(idx);
    setMergeName(`${a.name} + ${b.name}`);
    setMergeProcMode("percent");
    setMergeFirstReductionPct("0");
    setMergeSecondReductionPct("0");
    setMergeManualProc(String(Number((a.processing_min + b.processing_min).toFixed(2))));
    setMergeWaitMode("sum");
    setMergeManualWait(String(Number((a.waiting_min + b.waiting_min).toFixed(2))));
  };

  const mergeStepA =
    mergeIdx !== null && mergeIdx >= 0 && mergeIdx < sandboxSteps.length - 1
      ? sandboxSteps[mergeIdx]
      : null;
  const mergeStepB =
    mergeIdx !== null && mergeIdx >= 0 && mergeIdx < sandboxSteps.length - 1
      ? sandboxSteps[mergeIdx + 1]
      : null;

  const clampPct = (val: string) => {
    const raw = parseFloat(val);
    if (Number.isNaN(raw)) return 0;
    return Math.min(100, Math.max(0, raw));
  };

  const parsedFirstPct = clampPct(mergeFirstReductionPct);
  const parsedSecondPct = clampPct(mergeSecondReductionPct);

  const computedProcA = mergeStepA
    ? Math.max(0, Number((mergeStepA.processing_min * (1 - parsedFirstPct / 100)).toFixed(2)))
    : 0;
  const computedProcB = mergeStepB
    ? Math.max(0, Number((mergeStepB.processing_min * (1 - parsedSecondPct / 100)).toFixed(2)))
    : 0;

  const computedProc = (() => {
    if (!mergeStepA || !mergeStepB) return 0;
    if (mergeProcMode === "percent") {
      return Number((computedProcA + computedProcB).toFixed(2));
    }
    const raw = parseFloat(mergeManualProc);
    return Number.isNaN(raw) || raw < 0 ? 0 : Number(raw.toFixed(2));
  })();

  const computedWait = (() => {
    if (!mergeStepA || !mergeStepB) return 0;
    if (mergeWaitMode === "sum") {
      return Number((mergeStepA.waiting_min + mergeStepB.waiting_min).toFixed(2));
    }
    if (mergeWaitMode === "max") {
      return Number(Math.max(mergeStepA.waiting_min, mergeStepB.waiting_min).toFixed(2));
    }
    const raw = parseFloat(mergeManualWait);
    return Number.isNaN(raw) || raw < 0 ? 0 : Number(raw.toFixed(2));
  })();

  const mergedPolicy = (() => {
    if (!mergeStepA || !mergeStepB) return "allow" as const;
    if (
      mergeStepA.automation_policy === "manual_only" ||
      mergeStepB.automation_policy === "manual_only"
    ) {
      return "manual_only" as const;
    }
    if (
      mergeStepA.automation_policy === "human_review" ||
      mergeStepB.automation_policy === "human_review"
    ) {
      return "human_review" as const;
    }
    return "allow" as const;
  })();

  const handleConfirmMerge = (e: React.FormEvent) => {
    e.preventDefault();
    if (mergeIdx === null || !mergeStepA || !mergeStepB) return;

    const procDesc =
      mergeProcMode === "percent"
        ? parsedFirstPct > 0 && parsedSecondPct > 0
          ? `сокращение активной работы: 1-й этап −${parsedFirstPct}%, 2-й этап −${parsedSecondPct}%`
          : parsedFirstPct > 0
          ? `сокращение активной работы 1-го этапа на ${parsedFirstPct}%`
          : parsedSecondPct > 0
          ? `сокращение активной работы 2-го этапа на ${parsedSecondPct}%`
          : "без сокращения активной работы (0%)"
        : `ручная оценка активного времени (${fmtMin(computedProc)} мин)`;

    const waitDesc =
      mergeWaitMode === "sum"
        ? "суммирование очередей (A + B)"
        : mergeWaitMode === "max"
        ? "снятие межоперационной очереди (max)"
        : `ручная оценка ожидания (${fmtMin(computedWait)} мин)`;

    const merged: ProcessStep = {
      ...mergeStepA,
      name: mergeName.trim() || `${mergeStepA.name} + ${mergeStepB.name}`,
      processing_min: computedProc,
      waiting_min: computedWait,
      automation_policy: mergedPolicy,
      description: `Объединение этапов ${mergeStepA.step_id} и ${mergeStepB.step_id}: ${procDesc}; ${waitDesc}.`,
    };
    const next = [...sandboxSteps];
    next.splice(mergeIdx, 2, merged);
    setSandboxSteps(relink(next));
    setMergeIdx(null);
  };

  const handleAddStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStepName.trim()) return;
    const pMin = Math.max(parseFloat(newStepProc) || 0, 0);
    const wMin = Math.max(parseFloat(newStepWait) || 0, 0);
    const newStep: ProcessStep = {
      step_id: `x${Date.now().toString().slice(-4)}`,
      name: newStepName.trim(),
      role: "Специалист",
      action_type: "other",
      processing_min: pMin,
      waiting_min: wMin,
      automation_policy: "allow",
      next_steps: [],
      description: "Добавлен в экспериментальной перестройке графа.",
    };
    setSandboxSteps(relink([...sandboxSteps, newStep]));
    setNewStepName("");
  };

  const expActive = sandboxSteps.reduce((acc, s) => acc + s.processing_min, 0);
  const expWait = sandboxSteps.reduce((acc, s) => acc + s.waiting_min, 0);
  const expCycle = expActive + expWait;
  const effVol = evaluation.context.effective_monthly_volume;
  const effRate = evaluation.context.effective_hourly_cost_rub;
  const expHours = (effVol * expActive) / 60;
  const expCost = expHours * effRate;
  const expSaving = evaluation.as_is_kpis.monthly_labor_cost_rub - expCost;

  const sendChat = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || chatLoading || !canUseLlmChat) return;
    const nextMessages: ChatMessage[] = [...messages, { role: "user", content: trimmed }];
    setMessages(nextMessages);
    setChatInput("");
    setChatLoading(true);
    setChatError(null);
    try {
      const resp = await chatApi({
        process,
        scenario,
        comparison_context: comparisonContext,
        messages: nextMessages,
        use_llm: true,
        api_key: customApiKey,
        model: customModel,
      });
      if (resp.mode_info.mode !== "hybrid_llm") {
        setChatError(resp.mode_info.fallback_reason || "Модель не ответила. Повторите запрос.");
        return;
      }
      setMessages([...nextMessages, { role: "assistant", content: resp.reply }]);
      setLastMode(`Гибрид LLM (${resp.mode_info.llm_model})`);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Ошибка отправки сообщения.");
    } finally {
      setChatLoading(false);
    }
  };

  const handleConnectKeyAndOpenChat = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftKey.trim();
    if (!cleaned) return;
    onChangeApiKey(cleaned);
    onToggleLlm(true, cleaned);
    setDraftKey("");
    setChatError(null);
  };

  const manualOnlyStepsCount = process.steps.filter(
    (s) => s.automation_policy === "manual_only"
  ).length;
  const humanReviewStepsCount = process.steps.filter(
    (s) => s.automation_policy === "human_review"
  ).length;

  return (
    <div className="space-y-4">
      {/* Sub-tab switch */}
      <div className="fintech-card flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <div className="flex items-center gap-1 rounded-xl bg-[#F2F3F5] p-1 text-xs">
          <InfoTooltip
            title="Перестройка графа"
            description="Меняйте этапы в экспериментальной копии As-Is."
            align="left"
            widthClass="w-72"
          >
            <button
              type="button"
              onClick={() => setSubTab("restructure")}
              className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-all ${
                subTab === "restructure"
                  ? "bg-white text-[#0B0D12] shadow-xs"
                  : "text-[#5C606B] hover:text-[#0B0D12]"
              }`}
            >
              <GitMerge className="h-3.5 w-3.5 text-[#EF3124]" />
              <span>Перестройка графа</span>
            </button>
          </InfoTooltip>
          <InfoTooltip
            title="Чат по процессу"
            description="Вопросы к LLM по показателям, рискам и ограничениям процесса."
            align="left"
            widthClass="w-72"
          >
            <button
              type="button"
              onClick={() => setSubTab("chat")}
              className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-all ${
                subTab === "chat"
                  ? "bg-white text-[#0B0D12] shadow-xs"
                  : "text-[#5C606B] hover:text-[#0B0D12]"
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5 text-[#EF3124]" />
              <span>Чат</span>
            </button>
          </InfoTooltip>
        </div>

      </div>

      {subTab === "restructure" ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="fintech-card space-y-3 p-5 lg:col-span-8">
            <div className="flex items-center justify-between border-b border-[#E6E8EC] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#0B0D12]">
                  Экспериментальный граф
                </h3>
                <p className="text-xs text-[#5C606B]">
                  Изменения применяются только к эксперименту.
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetSandbox}
                className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E6E8EC] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B0D12] hover:bg-[#F7F8FA]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Сбросить к As-Is</span>
              </button>
            </div>

            <div className="space-y-2">
              {sandboxSteps.map((st, idx) => (
                <div
                  key={`${st.step_id}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-code text-xs font-semibold text-[#898E9A]">
                        0{idx + 1} · {st.step_id}
                      </span>
                      <span className="truncate text-xs font-bold text-[#0B0D12]">
                        {st.name}
                      </span>
                      <span className="rounded-full border border-[#E6E8EC] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#5C606B]">
                        {POLICY_SHORT[st.automation_policy]}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-[#5C606B]">
                      {st.role} · {ACTION_TYPE_LABELS[st.action_type]} ·{" "}
                      <span className="tabular-nums font-semibold text-[#0B0D12]">
                        работа {fmtMin(st.processing_min)} мин · ожидание {fmtMin(st.waiting_min)} мин
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <InfoTooltip
                      title="Переместить выше"
                      description="На одну позицию раньше."
                      align="right"
                      widthClass="w-56"
                      disabled={idx === 0}
                    >
                      <button
                        type="button"
                        aria-label="Переместить выше"
                        disabled={idx === 0}
                        onClick={() => handleMove(idx, -1)}
                        className="cursor-pointer rounded-lg border border-[#E6E8EC] bg-white p-1.5 text-[#5C606B] hover:border-[#0B0D12] hover:text-[#0B0D12] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                    </InfoTooltip>

                    <InfoTooltip
                      title="Переместить ниже"
                      description="На одну позицию позже."
                      align="right"
                      widthClass="w-56"
                      disabled={idx === sandboxSteps.length - 1}
                    >
                      <button
                        type="button"
                        aria-label="Переместить ниже"
                        disabled={idx === sandboxSteps.length - 1}
                        onClick={() => handleMove(idx, 1)}
                        className="cursor-pointer rounded-lg border border-[#E6E8EC] bg-white p-1.5 text-[#5C606B] hover:border-[#0B0D12] hover:text-[#0B0D12] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </InfoTooltip>

                    <InfoTooltip
                      title="Объединить со следующим этапом"
                      description="Задайте название, время работы и правило ожидания."
                      align="right"
                      widthClass="w-64"
                      disabled={idx >= sandboxSteps.length - 1}
                    >
                      <button
                        type="button"
                        disabled={idx >= sandboxSteps.length - 1}
                        onClick={() => openMergeModal(idx)}
                        className="flex cursor-pointer items-center gap-1 rounded-lg bg-[#0B0D12] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#222630] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <GitMerge className="h-3 w-3" />
                        <span>Объединить</span>
                      </button>
                    </InfoTooltip>

                    <InfoTooltip
                      title="Удалить этап"
                      description="В графе должен остаться хотя бы один этап."
                      align="right"
                      widthClass="w-56"
                      disabled={sandboxSteps.length <= 1}
                    >
                      <button
                        type="button"
                        aria-label="Удалить этап"
                        disabled={sandboxSteps.length <= 1}
                        onClick={() => handleDeleteStep(idx)}
                        className="cursor-pointer rounded-lg border border-[#EF3124]/25 bg-[#FEECEB] p-1.5 text-[#D9261A] hover:bg-[#EF3124] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </InfoTooltip>
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleAddStep}
              className="flex flex-wrap items-end gap-2 border-t border-[#E6E8EC] pt-3"
            >
              <div className="min-w-[200px] flex-1">
                <label className="mb-1 block text-[11px] font-semibold text-[#5C606B]">
                  Новый этап
                </label>
                <input
                  type="text"
                  value={newStepName}
                  onChange={(e) => setNewStepName(e.target.value)}
                  placeholder="Название"
                  className="w-full rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3 py-1.5 text-xs text-[#0B0D12] placeholder-[#898E9A] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="w-24">
                <label className="mb-1 block text-[11px] font-semibold text-[#5C606B]">
                  Работа (мин)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={newStepProc}
                  onChange={(e) => setNewStepProc(e.target.value)}
                  className="w-full rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-2.5 py-1.5 tabular-nums text-xs font-semibold text-[#0B0D12] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="w-24">
                <label className="mb-1 block text-[11px] font-semibold text-[#5C606B]">
                  Ожидание (мин)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={newStepWait}
                  onChange={(e) => setNewStepWait(e.target.value)}
                  className="w-full rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-2.5 py-1.5 tabular-nums text-xs font-semibold text-[#0B0D12] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="flex cursor-pointer items-center gap-1 rounded-xl bg-[#EF3124] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#D9261A]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Добавить</span>
              </button>
            </form>
          </div>

          <div className="fintech-card space-y-3 p-5 lg:col-span-4">
            <h3 className="text-sm font-bold text-[#0B0D12]">
              Результат эксперимента
            </h3>
            <div className="space-y-2 tabular-nums text-xs">
              <div className="flex justify-between rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3.5 py-2.5">
                <span className="font-medium text-[#5C606B]">Этапов</span>
                <span className="font-bold text-[#0B0D12]">
                  {process.steps.length} → {sandboxSteps.length}
                </span>
              </div>
              <div className="flex justify-between rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3.5 py-2.5">
                <span className="font-medium text-[#5C606B]">Активное время</span>
                <span className="font-bold text-[#0B0D12]">
                  {fmtMin(evaluation.as_is_kpis.active_minutes)} → {fmtMin(expActive)} мин
                </span>
              </div>
              <div className="flex justify-between rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3.5 py-2.5">
                <span className="font-medium text-[#5C606B]">Ожидание</span>
                <span className="font-bold text-[#0B0D12]">
                  {fmtMin(evaluation.as_is_kpis.waiting_minutes)} → {fmtMin(expWait)} мин
                </span>
              </div>
              <div className="flex justify-between rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3.5 py-2.5">
                <span className="font-medium text-[#5C606B]">Полный цикл</span>
                <span className="font-bold text-[#0B0D12]">
                  {fmtMin(evaluation.as_is_kpis.cycle_minutes)} → {fmtMin(expCycle)} мин
                </span>
              </div>
              <div className="flex justify-between rounded-xl border border-[#0A9E58]/30 bg-[#E7F7EF] px-3.5 py-2.5">
                <span className="font-bold text-[#0A9E58]">Условная экономия</span>
                <span
                  className={`font-bold ${
                    expSaving >= 0 ? "text-[#0A9E58]" : "text-[#D9261A]"
                  }`}
                >
                  {fmtRub(expSaving)} ₽/мес
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="fintech-card p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E8EC] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#0B0D12]">
                Чат по процессу «{process.name}»
              </h3>
            </div>
            {canUseLlmChat && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEECEB] px-3 py-1 text-[11px] font-semibold text-[#D9261A]">
                <Sparkles className="h-3 w-3 text-[#EF3124]" />
                {lastMode || `Гибрид LLM (${customModel || health?.default_model || "OpenRouter"})`}
              </span>
            )}
          </div>

          {!canUseLlmChat ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Gate Banner: No LLM Key vs LLM Disabled */}
              <div className="rounded-2xl border border-[#E6E8EC] bg-[#F7F8FA] p-5 lg:col-span-7">
                {!hasLlmKey ? (
                  <>
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FEECEB] text-[#EF3124]">
                        <KeyRound className="h-5 w-5" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-[#0B0D12]">
                          Нужен API-ключ OpenRouter
                        </h4>
                        <p className="mt-1 text-xs leading-relaxed text-[#5C606B]">
                          Введите ключ здесь или в настройках режима.
                        </p>
                      </div>
                    </div>

                    <form
                      onSubmit={handleConnectKeyAndOpenChat}
                      className="mt-4 space-y-2.5 rounded-xl border border-[#E6E8EC] bg-white p-3.5"
                    >
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#5C606B]">
                            API-ключ OpenRouter
                          </label>
                          <input
                            type="password"
                            value={draftKey}
                            onChange={(e) => setDraftKey(e.target.value)}
                            placeholder="sk-or-v1-..."
                            className="w-full rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3 py-1.5 font-code text-xs text-[#0B0D12] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#5C606B]">
                            Модель (опционально)
                          </label>
                          <input
                            type="text"
                            value={customModel}
                            onChange={(e) => onChangeModel(e.target.value)}
                            placeholder={health?.default_model || "openai/gpt-4o-mini"}
                            className="w-full rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3 py-1.5 font-code text-xs text-[#0B0D12] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={!draftKey.trim()}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#EF3124] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#D9261A] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>Подключить и открыть чат</span>
                      </button>
                    </form>
                  </>
                ) : (
                  <div className="flex flex-col justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF0FE] text-[#3B49DF]">
                        <Sparkles className="h-5 w-5" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-[#0B0D12]">
                          Режим LLM отключён
                        </h4>
                        <p className="mt-1 text-xs leading-relaxed text-[#5C606B]">
                          Ключ уже задан. Включите гибридный режим для чата.
                        </p>
                      </div>
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          onToggleLlm(true);
                          setChatError(null);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0B0D12] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#222630]"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[#EF3124]" />
                        <span>Включить и открыть чат</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Compact Grounded Process Info Card */}
              <div className="rounded-2xl border border-[#E6E8EC] bg-white p-5 lg:col-span-5">
                <div className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#898E9A]">
                  Сводка процесса
                </div>
                <div className="space-y-2 tabular-nums text-xs">
                  <div className="flex justify-between gap-2 border-b border-[#F2F3F5] pb-1.5">
                    <span className="text-[#5C606B]">Процесс</span>
                    <span className="text-right font-bold text-[#0B0D12]">
                      {process.name}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-[#F2F3F5] pb-1.5">
                    <span className="text-[#5C606B]">Этапы и ограничения</span>
                    <span className="font-semibold text-[#0B0D12]">
                      {process.steps.length} эт. · вручную: {manualOnlyStepsCount} · контроль:{" "}
                      {humanReviewStepsCount}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-[#F2F3F5] pb-1.5">
                    <span className="text-[#5C606B]">Цикл As-Is</span>
                    <span className="font-semibold text-[#0B0D12]">
                      {fmtMin(evaluation.as_is_kpis.cycle_minutes)} мин (
                      {fmtMin(evaluation.as_is_kpis.active_minutes)} +{" "}
                      {fmtMin(evaluation.as_is_kpis.waiting_minutes)})
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-[#F2F3F5] pb-1.5">
                    <span className="text-[#5C606B]">Трудозатраты As-Is</span>
                    <span className="font-semibold text-[#0B0D12]">
                      {fmtHours(evaluation.as_is_kpis.monthly_labor_hours)} ч/мес ·{" "}
                      {fmtRub(evaluation.as_is_kpis.monthly_labor_cost_rub)} ₽/мес
                    </span>
                  </div>
                  {scenario && (
                    <div className="flex justify-between gap-2 pt-0.5">
                      <span className="text-[#5C606B]">Активный To-Be</span>
                      <span className="font-bold text-[#0A9E58]">
                        {fmtMin(evaluation.to_be_kpis.cycle_minutes)} мин · экономия{" "}
                        {fmtRub(evaluation.delta.gross_labor_saving_rub_per_month)} ₽/мес
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {STARTER_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={chatLoading}
                    onClick={() => sendChat(q)}
                    className="cursor-pointer rounded-full border border-[#E6E8EC] bg-[#F7F8FA] px-3 py-1.5 text-xs font-medium text-[#0B0D12] transition-colors hover:border-[#0B0D12] hover:bg-white"
                  >
                    {q}
                  </button>
                ))}
              </div>

              <div className="mb-3 max-h-[360px] min-h-[190px] space-y-2.5 overflow-y-auto rounded-2xl border border-[#E6E8EC] bg-[#F7F8FA] p-4">
                {messages.length === 0 && (
                  <div className="py-10 text-center text-xs text-[#898E9A]">
                    Задайте вопрос по узким местам, технологиям, рискам или ограничениям этого процесса.
                  </div>
                )}
                {messages.map((m, i) => (
                  <div
                    key={i}
                    className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                        m.role === "user"
                          ? "whitespace-pre-wrap bg-[#0B0D12] text-white"
                          : "border border-[#E6E8EC] bg-white text-[#0B0D12] shadow-xs"
                      }`}
                    >
                      {m.role === "assistant" ? (
                        <ChatMarkdown content={m.content} />
                      ) : (
                        m.content
                      )}
                    </div>
                  </div>
                ))}
                {chatLoading && (
                  <div className="text-xs font-medium text-[#EF3124]">Готовим ответ…</div>
                )}
              </div>

              {chatError && (
                <div className="mb-2 rounded-xl border border-[#EF3124]/30 bg-[#FEECEB] px-3 py-2 text-xs text-[#B42318]">
                  {chatError}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendChat(chatInput);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Например: почему для s3 выбраны правила, а не LLM?"
                  className="flex-1 rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3.5 py-2 text-xs text-[#0B0D12] placeholder-[#898E9A] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={chatLoading || !chatInput.trim()}
                  className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#EF3124] px-4 py-2 text-xs font-bold text-white hover:bg-[#D9261A] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Отправить</span>
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* Configurable Step Merge Modal */}
      {mergeIdx !== null && mergeStepA && mergeStepB && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0D12]/60 p-4 backdrop-blur-[2px]"
          onClick={() => setMergeIdx(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="merge-modal-title"
            className="modal-pop w-full max-w-lg rounded-2xl border border-[#E6E8EC] bg-white p-5 text-[#0B0D12] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E6E8EC] pb-3">
              <div>
                <h3 id="merge-modal-title" className="text-base font-extrabold text-[#0B0D12]">
                  Объединение этапов
                </h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded-lg bg-[#F2F3F5] px-2 py-0.5 font-semibold text-[#0B0D12]">
                    {mergeStepA.name} ({fmtMin(mergeStepA.processing_min)} +{" "}
                    {fmtMin(mergeStepA.waiting_min)} м)
                  </span>
                  <span className="text-[#898E9A]">+</span>
                  <span className="rounded-lg bg-[#F2F3F5] px-2 py-0.5 font-semibold text-[#0B0D12]">
                    {mergeStepB.name} ({fmtMin(mergeStepB.processing_min)} +{" "}
                    {fmtMin(mergeStepB.waiting_min)} м)
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMergeIdx(null)}
                className="cursor-pointer rounded-lg p-1 text-[#5C606B] hover:bg-[#F2F3F5] hover:text-[#0B0D12]"
                aria-label="Закрыть окно"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmMerge} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[#0B0D12]">
                  Название объединённого этапа
                </label>
                <input
                  type="text"
                  value={mergeName}
                  onChange={(e) => setMergeName(e.target.value)}
                  className="w-full rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3 py-2 text-xs font-medium text-[#0B0D12] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
                />
              </div>

              {/* Active Work Hypothesis */}
              <div className="rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] p-3">
                <div className="mb-2 font-semibold text-[#0B0D12]">
                  Активное время
                </div>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#E6E8EC]/80 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setMergeProcMode("percent")}
                    className={`cursor-pointer rounded-md py-1 font-semibold ${
                      mergeProcMode === "percent"
                        ? "bg-white text-[#0B0D12] shadow-xs"
                        : "text-[#5C606B]"
                    }`}
                  >
                    % снижения по этапам
                  </button>
                  <button
                    type="button"
                    onClick={() => setMergeProcMode("manual")}
                    className={`cursor-pointer rounded-md py-1 font-semibold ${
                      mergeProcMode === "manual"
                        ? "bg-white text-[#0B0D12] shadow-xs"
                        : "text-[#5C606B]"
                    }`}
                  >
                    Вручную (мин)
                  </button>
                </div>

                {mergeProcMode === "percent" ? (
                  <div className="mt-2.5 space-y-2.5">
                    {(
                      [
                        {
                          key: "first",
                          title: `1-й этап: ${mergeStepA.name}`,
                          baseMin: mergeStepA.processing_min,
                          resultMin: computedProcA,
                          value: mergeFirstReductionPct,
                          onChange: setMergeFirstReductionPct,
                        },
                        {
                          key: "second",
                          title: `2-й этап: ${mergeStepB.name}`,
                          baseMin: mergeStepB.processing_min,
                          resultMin: computedProcB,
                          value: mergeSecondReductionPct,
                          onChange: setMergeSecondReductionPct,
                        },
                      ] as const
                    ).map((item) => (
                      <div
                        key={item.key}
                        className="rounded-lg border border-[#E6E8EC] bg-white p-2.5"
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate font-semibold text-[#0B0D12]">
                            {item.title}
                          </span>
                          <span className="shrink-0 tabular-nums font-bold text-[#0B0D12]">
                            {fmtMin(item.baseMin)} → {fmtMin(item.resultMin)} мин
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="1"
                              value={item.value}
                              onChange={(e) => item.onChange(e.target.value)}
                              className="w-16 rounded-lg border border-[#E6E8EC] bg-[#F7F8FA] px-2 py-1 tabular-nums text-xs font-bold text-[#0B0D12] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
                            />
                            <span className="text-[11px] font-semibold text-[#5C606B]">%</span>
                          </div>
                          {MERGE_PCT_PRESETS.map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => item.onChange(pct)}
                              className={`cursor-pointer rounded-lg border px-2 py-1 tabular-nums text-[11px] font-semibold transition-colors ${
                                item.value === pct
                                  ? "border-[#0B0D12] bg-[#0B0D12] text-white"
                                  : "border-[#E6E8EC] bg-[#F7F8FA] text-[#0B0D12] hover:border-[#0B0D12] hover:bg-white"
                              }`}
                            >
                              {pct === "0" ? "0%" : `−${pct}%`}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-2.5 flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      value={mergeManualProc}
                      onChange={(e) => setMergeManualProc(e.target.value)}
                      className="w-28 rounded-lg border border-[#E6E8EC] bg-white px-2.5 py-1 tabular-nums text-xs font-bold text-[#0B0D12]"
                    />
                    <span className="text-[11px] text-[#5C606B]">
                      мин работы нового этапа
                    </span>
                  </div>
                )}
              </div>

              {/* Waiting Queue Hypothesis */}
              <div className="rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] p-3">
                <div className="mb-2 font-semibold text-[#0B0D12]">
                  Как считать ожидание
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#E6E8EC]/80 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setMergeWaitMode("sum")}
                    className={`cursor-pointer rounded-md px-1 py-1 font-semibold ${
                      mergeWaitMode === "sum"
                        ? "bg-white text-[#0B0D12] shadow-xs"
                        : "text-[#5C606B]"
                    }`}
                  >
                    Суммировать (A + B)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMergeWaitMode("max")}
                    className={`cursor-pointer rounded-md px-1 py-1 font-semibold ${
                      mergeWaitMode === "max"
                        ? "bg-white text-[#0B0D12] shadow-xs"
                        : "text-[#5C606B]"
                    }`}
                  >
                    Взять большее время
                  </button>
                  <button
                    type="button"
                    onClick={() => setMergeWaitMode("manual")}
                    className={`cursor-pointer rounded-md px-1 py-1 font-semibold ${
                      mergeWaitMode === "manual"
                        ? "bg-white text-[#0B0D12] shadow-xs"
                        : "text-[#5C606B]"
                    }`}
                  >
                    Вручную (мин)
                  </button>
                </div>

                {mergeWaitMode === "manual" && (
                  <div className="mt-2.5 flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      value={mergeManualWait}
                      onChange={(e) => setMergeManualWait(e.target.value)}
                      className="w-28 rounded-lg border border-[#E6E8EC] bg-white px-2.5 py-1 tabular-nums text-xs font-bold text-[#0B0D12]"
                    />
                    <span className="text-[11px] text-[#5C606B]">
                      мин ожидания после слияния
                    </span>
                  </div>
                )}
              </div>

              {/* Live Preview Box */}
              <div className="space-y-1.5 rounded-xl border border-[#0A9E58]/30 bg-[#ECFDF5] p-3 tabular-nums text-xs">
                <div className="flex justify-between">
                  <span className="text-[#047857]">Активная работа:</span>
                  <span className="font-bold text-[#0B0D12]">
                    {fmtMin(mergeStepA.processing_min + mergeStepB.processing_min)} →{" "}
                    {fmtMin(computedProc)} мин
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#047857]">Ожидание:</span>
                  <span className="font-bold text-[#0B0D12]">
                    {fmtMin(mergeStepA.waiting_min + mergeStepB.waiting_min)} →{" "}
                    {fmtMin(computedWait)} мин
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#047857]">Политика автоматизации:</span>
                  <span className="font-semibold text-[#0B0D12]">
                    {POLICY_LABELS[mergedPolicy]}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setMergeIdx(null)}
                  className="cursor-pointer rounded-xl border border-[#E6E8EC] bg-white px-4 py-2 text-xs font-semibold text-[#0B0D12] hover:bg-[#F7F8FA]"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#EF3124] px-4 py-2 text-xs font-bold text-white hover:bg-[#D9261A]"
                >
                  <GitMerge className="h-3.5 w-3.5" />
                  <span>Объединить этапы</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
