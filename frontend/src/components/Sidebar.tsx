import { useEffect, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  Cpu,
  FlaskConical,
  FolderOpen,
  Network,
  RotateCcw,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import type {
  AnalysisModeInfo,
  AnalysisResult,
  ComparisonContext,
  EvaluationResult,
  HealthInfo,
  ProcessData,
  SampleMeta,
} from "../types";

export type MainTab = "graph" | "analysis" | "comparison" | "lab";

interface SidebarProps {
  activeTab: MainTab;
  onChangeTab: (tab: MainTab) => void;
  samples: SampleMeta[];
  activeProcess: ProcessData | null;
  evaluation: EvaluationResult | null;
  analysis: AnalysisResult | null;
  health: HealthInfo | null;
  analysisMode: AnalysisModeInfo | null;
  useLlm: boolean;
  onToggleLlm: (val: boolean) => void;
  customApiKey: string;
  onChangeApiKey: (val: string) => void;
  customModel: string;
  onChangeModel: (val: string) => void;
  onSelectSample: (processId: string) => void;
  onOpenImport: () => void;
  comparisonContext: ComparisonContext;
  onApplyContext: (ctx: ComparisonContext) => void;
  onResetContext: () => void;
  onResetToBe: () => void;
  hasActiveScenario: boolean;
  loading: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function pluralSteps(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} этап`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} этапа`;
  return `${n} этапов`;
}

export function Sidebar({
  activeTab,
  onChangeTab,
  samples,
  activeProcess,
  evaluation,
  analysis,
  health,
  analysisMode,
  useLlm,
  onToggleLlm,
  customApiKey,
  onChangeApiKey,
  customModel,
  onChangeModel,
  onSelectSample,
  onOpenImport,
  onApplyContext,
  onResetContext,
  onResetToBe,
  hasActiveScenario,
  loading,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [volInput, setVolInput] = useState("");
  const [rateInput, setRateInput] = useState("");
  const [showLlmConfig, setShowLlmConfig] = useState(false);

  useEffect(() => {
    if (!evaluation) return;
    setVolInput(String(evaluation.context.effective_monthly_volume));
    setRateInput(String(evaluation.context.effective_hourly_cost_rub));
  }, [
    evaluation?.context.effective_monthly_volume,
    evaluation?.context.effective_hourly_cost_rub,
    evaluation?.process_id,
  ]);

  const handleContextSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const parsedVol = parseInt(volInput, 10);
    const parsedRate = parseFloat(rateInput);
    if (Number.isNaN(parsedVol) || parsedVol < 1) return;
    if (Number.isNaN(parsedRate) || parsedRate < 0) return;
    onApplyContext({ monthly_volume: parsedVol, hourly_cost_rub: parsedRate });
  };

  const actionableCount = analysis
    ? analysis.step_recommendations.filter((r) => r.action_needed).length
    : 0;
  const isNoChanges = analysis?.overall_verdict === "no_changes_needed";
  const isHybridActive = analysisMode?.mode === "hybrid_llm";
  const llmAvailable = Boolean(health?.llm_configured || customApiKey.trim());
  const isCtxOverridden = Boolean(evaluation?.context.is_overridden);

  const navItems: Array<{
    id: MainTab;
    label: string;
    icon: typeof Network;
    badge?: string;
    badgeTone?: "green" | "red";
  }> = [
    { id: "graph", label: "Граф и редактор To-Be", icon: Network },
    {
      id: "analysis",
      label: "Анализ и технологии",
      icon: Sparkles,
      badge: analysis ? (isNoChanges ? "Оптимально" : `${actionableCount}`) : undefined,
      badgeTone: isNoChanges ? "green" : "red",
    },
    { id: "comparison", label: "Сравнение и TCO", icon: BarChart3 },
    { id: "lab", label: "Перестройка и чат", icon: FlaskConical },
  ];

  const railContent = (
    <div className="flex h-full flex-col justify-between bg-white text-[#0B0D12]">
      <div className="space-y-5 overflow-y-auto p-4">
        {/* Brand Header (original process-flow emblem in signature crimson) */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EF3124] text-white shadow-[0_4px_14px_rgba(239,49,36,0.28)]">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <rect x="3" y="4" width="6" height="6" rx="1.5" />
                <rect x="15" y="4" width="6" height="6" rx="1.5" />
                <rect x="9" y="14" width="6" height="6" rx="1.5" />
                <path d="M9 7h6M12 10v4" />
              </svg>
            </div>
            <div>
              <div className="text-[15px] font-bold tracking-tight text-[#0B0D12]">
                AI Process Architect
              </div>
              <div className="text-[11px] font-medium text-[#898E9A]">
                Моделирование процессов
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Закрыть меню"
            className="cursor-pointer rounded-lg p-1.5 text-[#5C606B] hover:bg-[#F2F3F5] hover:text-[#0B0D12] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Primary Navigation */}
        <nav className="space-y-1" aria-label="Разделы студии">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onChangeTab(item.id);
                  onCloseMobile();
                }}
                className={`group flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-[13px] font-semibold transition-all duration-200 ${
                  active
                    ? "bg-[#0B0D12] text-white shadow-sm"
                    : "text-[#5C606B] hover:bg-[#F2F3F5] hover:text-[#0B0D12]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-colors ${
                      active ? "text-[#EF3124]" : "text-[#898E9A] group-hover:text-[#0B0D12]"
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                {item.badge && (
                  <span
                    className={`rounded-full px-2 py-0.5 tabular-nums text-[10px] font-bold ${
                      active
                        ? "bg-white/15 text-white"
                        : item.badgeTone === "green"
                        ? "bg-[#E7F7EF] text-[#0A9E58]"
                        : "bg-[#FEECEB] text-[#D9261A]"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sample Processes & Import */}
        <div className="space-y-2.5 border-t border-[#E6E8EC] pt-4">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold text-[#0B0D12]">Процессы</span>
            <button
              type="button"
              onClick={() => {
                onOpenImport();
                onCloseMobile();
              }}
              className="flex cursor-pointer items-center gap-1 rounded-lg bg-[#EF3124] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#D9261A]"
            >
              <FolderOpen className="h-3 w-3" />
              <span>Загрузить</span>
            </button>
          </div>

          <div className="space-y-1.5">
            {samples.map((s) => {
              const active = activeProcess?.process_id === s.process_id;
              return (
                <button
                  key={s.process_id}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    onSelectSample(s.process_id);
                    onCloseMobile();
                  }}
                  className={`relative flex w-full cursor-pointer items-start gap-2.5 overflow-hidden rounded-xl border px-3 py-2 text-left transition-all duration-150 ${
                    active
                      ? "border-[#0B0D12]/15 bg-[#F7F8FA] shadow-xs"
                      : "border-transparent hover:bg-[#F7F8FA]"
                  }`}
                >
                  {active && (
                    <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r bg-[#EF3124]" />
                  )}
                  <span
                    className={`mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 font-code text-[10px] font-semibold ${
                      active
                        ? "bg-[#0B0D12] text-white"
                        : "bg-[#F2F3F5] text-[#5C606B]"
                    }`}
                  >
                    {s.process_id}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-[#0B0D12]">{s.name}</div>
                    <div className="mt-0.5 tabular-nums text-[10px] text-[#898E9A]">
                      {pluralSteps(s.step_count)} · {s.monthly_volume}/мес
                    </div>
                  </div>
                </button>
              );
            })}

            {activeProcess && !samples.some((s) => s.process_id === activeProcess.process_id) && (
              <div className="relative flex items-start gap-2.5 overflow-hidden rounded-xl border border-[#0B0D12]/15 bg-[#F7F8FA] px-3 py-2">
                <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r bg-[#EF3124]" />
                <span className="mt-0.5 shrink-0 rounded-md bg-[#0B0D12] px-1.5 py-0.5 font-code text-[10px] font-semibold text-white">
                  {activeProcess.process_id}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-[#0B0D12]">
                    {activeProcess.name}
                  </div>
                  <div className="mt-0.5 tabular-nums text-[10px] text-[#898E9A]">
                    {pluralSteps(activeProcess.steps.length)} · загружен
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Comparison Context (N & Rate) */}
        {evaluation && (
          <form
            onSubmit={handleContextSubmit}
            className="space-y-2.5 rounded-2xl border border-[#E6E8EC] bg-[#F7F8FA] p-3.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#0B0D12]">Условия сравнения</span>
              {isCtxOverridden && (
                <span className="rounded-full bg-[#FEF5E7] px-2 py-0.5 text-[10px] font-semibold text-[#D97706]">
                  изменено
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5C606B]">
                  Объём / мес
                </label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={volInput}
                  onChange={(e) => setVolInput(e.target.value)}
                  onBlur={() => handleContextSubmit()}
                  className="w-full rounded-xl border border-[#E6E8EC] bg-white px-2.5 py-1.5 tabular-nums text-xs font-semibold text-[#0B0D12] focus:border-[#0B0D12] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5C606B]">
                  Ставка ₽/ч
                </label>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  onBlur={() => handleContextSubmit()}
                  className="w-full rounded-xl border border-[#E6E8EC] bg-white px-2.5 py-1.5 tabular-nums text-xs font-semibold text-[#0B0D12] focus:border-[#0B0D12] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="submit"
                className="flex-1 cursor-pointer rounded-xl bg-[#0B0D12] py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#222630]"
              >
                Пересчитать
              </button>
              {isCtxOverridden && (
                <button
                  type="button"
                  onClick={onResetContext}
                  title="Вернуть исходные объём и ставку"
                  className="flex cursor-pointer items-center gap-1 rounded-xl border border-[#D97706]/30 bg-[#FEF5E7] px-2.5 py-1.5 text-[11px] font-semibold text-[#D97706] hover:bg-[#FDE68A]/50"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
            </div>

            {hasActiveScenario && (
              <button
                type="button"
                onClick={onResetToBe}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#E6E8EC] bg-white py-1.5 text-[11px] font-semibold text-[#5C606B] transition-colors hover:border-[#EF3124]/40 hover:text-[#EF3124]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Сбросить To-Be к As-Is</span>
              </button>
            )}
          </form>
        )}
      </div>

      {/* Bottom Engine Card */}
      <div className="border-t border-[#E6E8EC] p-3.5">
        <button
          type="button"
          onClick={() => setShowLlmConfig((v) => !v)}
          className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3 py-2 text-left transition-colors hover:border-[#D0D5DD]"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {isHybridActive ? (
              <Sparkles className="h-4 w-4 shrink-0 text-[#EF3124]" />
            ) : (
              <Cpu className="h-4 w-4 shrink-0 text-[#0A9E58]" />
            )}
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-[#0B0D12]">
                {isHybridActive ? "Гибрид + LLM" : "Локальное ядро"}
              </div>
              <div className="truncate font-code text-[10px] text-[#898E9A]">
                {isHybridActive
                  ? analysisMode?.llm_model || health?.default_model
                  : "100% детерминировано"}
              </div>
            </div>
          </div>
          <Settings2 className="h-3.5 w-3.5 shrink-0 text-[#898E9A]" />
        </button>

        {showLlmConfig && (
          <div className="modal-pop mt-2 space-y-2.5 rounded-2xl border border-[#E6E8EC] bg-white p-3 text-xs shadow-lg">
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="checkbox"
                checked={useLlm}
                onChange={(e) => onToggleLlm(e.target.checked)}
                className="mt-0.5 accent-[#EF3124]"
              />
              <div>
                <div className="font-semibold text-[#0B0D12]">Включить OpenRouter LLM</div>
                <div className="text-[11px] text-[#5C606B]">
                  Усиливает текстовые аргументы под контролем guardrails.
                </div>
              </div>
            </label>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#5C606B]">Модель</label>
              <input
                type="text"
                value={customModel}
                onChange={(e) => onChangeModel(e.target.value)}
                placeholder={health?.default_model || "openai/gpt-4o-mini"}
                className="w-full rounded-lg border border-[#E6E8EC] bg-[#F7F8FA] px-2.5 py-1.5 font-code text-[11px] text-[#0B0D12]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#5C606B]">
                API-ключ (опционально)
              </label>
              <input
                type="password"
                value={customApiKey}
                onChange={(e) => onChangeApiKey(e.target.value)}
                placeholder={health?.llm_configured ? "Настроен в .env" : "sk-or-v1-..."}
                className="w-full rounded-lg border border-[#E6E8EC] bg-[#F7F8FA] px-2.5 py-1.5 font-code text-[11px] text-[#0B0D12]"
              />
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-[#5C606B]">
              <CheckCircle2
                className={`h-3.5 w-3.5 shrink-0 ${
                  llmAvailable ? "text-[#0A9E58]" : "text-[#898E9A]"
                }`}
              />
              <span>{llmAvailable ? "Ключ готов" : "Автономный fallback"}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="no-print hidden w-[268px] shrink-0 border-r border-[#E6E8EC] bg-white lg:block">
        <div className="sticky top-0 h-screen">{railContent}</div>
      </aside>

      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0B0D12]/40 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full w-[276px] border-r border-[#E6E8EC] shadow-2xl">
            {railContent}
          </div>
        </div>
      )}
    </>
  );
}
