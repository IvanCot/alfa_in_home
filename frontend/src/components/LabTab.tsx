import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Cpu,
  GitMerge,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { chatApi } from "../api";
import {
  ACTION_TYPE_LABELS,
  type ChatMessage,
  type ComparisonContext,
  type EvaluationResult,
  type ProcessData,
  type ProcessStep,
  type ToBeScenario,
} from "../types";
import { fmtMin, fmtRub } from "../utils/format";
import { InfoTooltip } from "./InfoTooltip";

interface LabTabProps {
  process: ProcessData | null;
  scenario: ToBeScenario | null;
  comparisonContext: ComparisonContext;
  evaluation: EvaluationResult | null;
  useLlm: boolean;
  customApiKey: string;
  customModel: string;
}

type LabSubTab = "restructure" | "chat";

const STARTER_PROMPTS = [
  "Где главное узкое место процесса?",
  "Что можно автоматизировать без LLM?",
  "Какие этапы защищены manual_only?",
  "Оцени риски и допущения текущего To-Be",
];

export function LabTab({
  process,
  scenario,
  comparisonContext,
  evaluation,
  useLlm,
  customApiKey,
  customModel,
}: LabTabProps) {
  const [subTab, setSubTab] = useState<LabSubTab>("restructure");

  const [sandboxSteps, setSandboxSteps] = useState<ProcessStep[]>([]);
  const [newStepName, setNewStepName] = useState("");
  const [newStepProc, setNewStepProc] = useState("5");
  const [newStepWait, setNewStepWait] = useState("5");

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [lastMode, setLastMode] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  useEffect(() => {
    if (!process) return;
    setSandboxSteps(process.steps.map((s) => ({ ...s, next_steps: [...s.next_steps] })));
    setMessages([]);
    setLastMode(null);
    setChatError(null);
  }, [process?.process_id]);

  if (!process || !evaluation) return null;

  const relink = (steps: ProcessStep[]): ProcessStep[] =>
    steps.map((st, idx) => ({
      ...st,
      next_steps: idx < steps.length - 1 ? [steps[idx + 1].step_id] : [],
    }));

  const handleResetSandbox = () => {
    setSandboxSteps(process.steps.map((s) => ({ ...s, next_steps: [...s.next_steps] })));
  };

  const handleDeleteStep = (idx: number) => {
    if (sandboxSteps.length <= 1) return;
    const next = sandboxSteps.filter((_, i) => i !== idx);
    setSandboxSteps(relink(next));
  };

  const handleMove = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= sandboxSteps.length) return;
    const next = [...sandboxSteps];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    setSandboxSteps(relink(next));
  };

  const handleMergeWithNext = (idx: number) => {
    if (idx >= sandboxSteps.length - 1) return;
    const a = sandboxSteps[idx];
    const b = sandboxSteps[idx + 1];
    const mergedPolicy =
      a.automation_policy === "manual_only" || b.automation_policy === "manual_only"
        ? "manual_only"
        : a.automation_policy === "human_review" || b.automation_policy === "human_review"
        ? "human_review"
        : "allow";

    const merged: ProcessStep = {
      ...a,
      name: `${a.name} + ${b.name}`,
      processing_min: Number((a.processing_min + b.processing_min * 0.8).toFixed(2)),
      waiting_min: Math.max(a.waiting_min, b.waiting_min),
      automation_policy: mergedPolicy,
      description: `Объединение этапов ${a.step_id} и ${b.step_id} (гипотеза синергии -20% активного времени второго этапа и снятие промежуточной очереди).`,
    };
    const next = [...sandboxSteps];
    next.splice(idx, 2, merged);
    setSandboxSteps(relink(next));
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
    if (!trimmed || chatLoading) return;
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
        use_llm: useLlm,
        api_key: customApiKey,
        model: customModel,
      });
      setMessages([...nextMessages, { role: "assistant", content: resp.reply }]);
      setLastMode(
        resp.mode_info.mode === "hybrid_llm"
          ? `Гибрид LLM (${resp.mode_info.llm_model})`
          : `Локальный режим${resp.mode_info.fallback_reason ? ` — ${resp.mode_info.fallback_reason}` : ""}`
      );
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Ошибка отправки сообщения.");
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-tab switch */}
      <div className="fintech-card flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <div className="flex items-center gap-1 rounded-xl bg-[#F2F3F5] p-1 text-xs">
          <InfoTooltip
            title="Песочница перестройки графа"
            description="Экспериментально удаляйте, переставляйте, сливайте или добавляйте этапы без изменения базового снимка As-Is."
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
              <span>Перестройка графа (To-Be v2)</span>
            </button>
          </InfoTooltip>
          <InfoTooltip
            title="Диалог с процессом"
            description="Задавайте вопросы по узким местам, экономии, рискам и политикам автоматизации с опорой на фактические цифры текущего процесса."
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
              <span>Диалог с процессом</span>
            </button>
          </InfoTooltip>
        </div>

        <span className="rounded-full bg-[#FEF5E7] px-3 py-1 text-[11px] font-semibold text-[#D97706]">
          Дополнительные возможности (базовый снимок As-Is не изменяется)
        </span>
      </div>

      {subTab === "restructure" ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="fintech-card space-y-3 p-5 lg:col-span-8">
            <div className="flex items-center justify-between border-b border-[#E6E8EC] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#0B0D12]">
                  Песочница перестройки графа (удаление, слияние, перестановка)
                </h3>
                <p className="text-xs text-[#5C606B]">
                  Эксперимент вне обязательного MVP: проверяйте гипотезы изменения структуры процесса.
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
                        {st.automation_policy}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-[#5C606B]">
                      {st.role} · {ACTION_TYPE_LABELS[st.action_type]} ·{" "}
                      <span className="tabular-nums font-semibold text-[#0B0D12]">
                        раб {fmtMin(st.processing_min)}м / ож {fmtMin(st.waiting_min)}м
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      title="Переместить выше"
                      className="cursor-pointer rounded-lg border border-[#E6E8EC] bg-white p-1.5 text-[#5C606B] hover:border-[#0B0D12] hover:text-[#0B0D12] disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sandboxSteps.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      title="Переместить ниже"
                      className="cursor-pointer rounded-lg border border-[#E6E8EC] bg-white p-1.5 text-[#5C606B] hover:border-[#0B0D12] hover:text-[#0B0D12] disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx >= sandboxSteps.length - 1}
                      onClick={() => handleMergeWithNext(idx)}
                      title="Объединить со следующим этапом"
                      className="flex cursor-pointer items-center gap-1 rounded-lg bg-[#0B0D12] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#222630] disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <GitMerge className="h-3 w-3" />
                      <span>Слить</span>
                    </button>
                    <button
                      type="button"
                      disabled={sandboxSteps.length <= 1}
                      onClick={() => handleDeleteStep(idx)}
                      title="Удалить этап"
                      className="cursor-pointer rounded-lg border border-[#EF3124]/25 bg-[#FEECEB] p-1.5 text-[#D9261A] hover:bg-[#EF3124] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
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
                  Добавить этап в эксперимент
                </label>
                <input
                  type="text"
                  value={newStepName}
                  onChange={(e) => setNewStepName(e.target.value)}
                  placeholder="Название нового этапа..."
                  className="w-full rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3 py-1.5 text-xs text-[#0B0D12] placeholder-[#898E9A] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="w-24">
                <label className="mb-1 block text-[11px] font-semibold text-[#5C606B]">
                  Работа (м)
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
                  Ожид. (м)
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
              Результат перестройки графа
            </h3>
            <div className="space-y-2 tabular-nums text-xs">
              <div className="flex justify-between rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3.5 py-2.5">
                <span className="font-medium text-[#5C606B]">Этапов в цепочке</span>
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
                <span className="font-bold text-[#0A9E58]">Эксперимент. экономия</span>
                <span
                  className={`font-bold ${
                    expSaving >= 0 ? "text-[#0A9E58]" : "text-[#D9261A]"
                  }`}
                >
                  {fmtRub(expSaving)} ₽/мес
                </span>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-[#898E9A]">
              Слияние этапов моделирует снятие межоперационной очереди и -20% дублирующей работы второго шага как ориентировочную гипотезу.
            </p>
          </div>
        </div>
      ) : (
        <div className="fintech-card p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E8EC] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#0B0D12]">
                Диалог с процессом «{process.name}»
              </h3>
              <p className="text-xs text-[#5C606B]">
                Ответы опираются на фактические данные процесса, формулы KPI и ограничения automation_policy.
              </p>
            </div>
            {lastMode && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F2F3F5] px-3 py-1 text-[11px] font-semibold text-[#5C606B]">
                {lastMode.startsWith("Гибрид") ? (
                  <Sparkles className="h-3 w-3 text-[#EF3124]" />
                ) : (
                  <Cpu className="h-3 w-3 text-[#0A9E58]" />
                )}
                {lastMode}
              </span>
            )}
          </div>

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
                  className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                    m.role === "user"
                      ? "bg-[#0B0D12] text-white"
                      : "border border-[#E6E8EC] bg-white text-[#0B0D12] shadow-xs"
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))}
            {chatLoading && (
              <div className="text-xs font-medium text-[#EF3124]">Формирование ответа...</div>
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
        </div>
      )}
    </div>
  );
}
