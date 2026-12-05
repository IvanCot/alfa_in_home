import { useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Download,
  FileText,
  Printer,
  Settings2,
  Sparkles,
  Upload,
} from "lucide-react";
import type { AnalysisModeInfo, AnalysisResult, HealthInfo } from "../types";
import { InfoTooltip } from "./InfoTooltip";

export type MainTab = "graph" | "analysis" | "comparison" | "lab";

const NAV_TOOLTIPS: Record<MainTab, { title: string; desc: string }> = {
  graph: {
    title: "Граф процесса и узлы",
    desc: "Интерактивная схема этапов As-Is и To-Be с переключением сценариев, сигналами узких мест и редактором шага.",
  },
  analysis: {
    title: "Анализ и выбор технологий",
    desc: "Объяснимый разбор проблемных этапов: факты, пороги, рекомендуемая технология и отклонённые альтернативы.",
  },
  comparison: {
    title: "Сравнение вариантов и TCO",
    desc: "Сводная матрица сценариев As-Is / Non-AI / Гибрид, графики структуры цикла и опциональный калькулятор TCO/ROI.",
  },
  lab: {
    title: "Лаборатория и диалог с процессом",
    desc: "Песочница перестройки графа (слияние/удаление/перестановка шагов) и Q&A чат по цифрам текущего процесса.",
  },
};

interface TopBarProps {
  activeTab: MainTab;
  onChangeTab: (tab: MainTab) => void;
  analysis: AnalysisResult | null;
  health: HealthInfo | null;
  analysisMode: AnalysisModeInfo | null;
  useLlm: boolean;
  onToggleLlm: (val: boolean) => void;
  customApiKey: string;
  onChangeApiKey: (val: string) => void;
  customModel: string;
  onChangeModel: (val: string) => void;
  onOpenImport: () => void;
  onExportToBe: () => void;
  onExportAsIs: () => void;
  onPrintPdf: () => void;
}

export function TopBar({
  activeTab,
  onChangeTab,
  analysis,
  health,
  analysisMode,
  useLlm,
  onToggleLlm,
  customApiKey,
  onChangeApiKey,
  customModel,
  onChangeModel,
  onOpenImport,
  onExportToBe,
  onExportAsIs,
  onPrintPdf,
}: TopBarProps) {
  const [showLlmPopover, setShowLlmPopover] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);

  const isHybridActive = analysisMode?.mode === "hybrid_llm";
  const llmAvailable = Boolean(health?.llm_configured || customApiKey.trim());
  const actionableCount = analysis
    ? analysis.step_recommendations.filter((r) => r.action_needed).length
    : 0;
  const isNoChanges = analysis?.overall_verdict === "no_changes_needed";

  const navItems: Array<{ id: MainTab; label: string; badge?: string }> = [
    { id: "graph", label: "Граф процесса" },
    {
      id: "analysis",
      label: "Анализ и технологии",
      badge: analysis ? (isNoChanges ? "Оптимально" : String(actionableCount)) : undefined,
    },
    { id: "comparison", label: "Сравнение и TCO" },
    { id: "lab", label: "Лаборатория и чат" },
  ];

  return (
    <header className="no-print sticky top-0 z-40 bg-[#111214] text-white">
      <div className="mx-auto flex h-[60px] max-w-[1320px] items-center justify-between gap-2 px-4 sm:px-6 lg:gap-3">
        {/* Left: Crimson Emblem + Product Name */}
        <div className="flex shrink-0 items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EF3124] text-white shadow-[0_2px_10px_rgba(239,49,36,0.35)]">
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
            >
              <path d="M12 3l8 9-8 9-8-9 8-9z" />
              <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
            </svg>
          </div>
          <span className="whitespace-nowrap text-[15px] font-bold tracking-tight text-white">
            AI Process Architect
          </span>
        </div>

        {/* Center: Clean Editorial Nav Links */}
        <nav
          className="hidden items-center gap-0.5 md:flex lg:gap-1"
          aria-label="Основная навигация"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            const tooltipDesc =
              item.id === "analysis" && analysis
                ? isNoChanges
                  ? "Процесс уже оптимизирован — автоматизация этапов не требуется."
                  : `Рекомендована автоматизация для ${actionableCount} из ${analysis.step_recommendations.length} этапов: факты, пороги и отклонённые альтернативы.`
                : NAV_TOOLTIPS[item.id].desc;
            return (
              <InfoTooltip
                key={item.id}
                title={NAV_TOOLTIPS[item.id].title}
                description={tooltipDesc}
                align="center"
                widthClass="w-64"
              >
                <button
                  type="button"
                  onClick={() => onChangeTab(item.id)}
                  className={`relative flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium transition-colors lg:px-3 lg:text-[13px] ${
                    active ? "text-white" : "text-[#9CA3AF] hover:text-white"
                  }`}
                >
                  <span>{item.label}</span>
                  {item.badge && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                        isNoChanges
                          ? "bg-[#10B981]/20 text-[#34D399]"
                          : "bg-[#EF3124]/25 text-[#FF8A80]"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                  {active && (
                    <span className="absolute bottom-0 left-2.5 right-2.5 h-[2px] rounded-full bg-[#EF3124]" />
                  )}
                </button>
              </InfoTooltip>
            );
          })}
        </nav>

        {/* Right: Mode + Export + Primary Crimson Upload CTA */}
        <div className="flex shrink-0 items-center gap-1.5 lg:gap-2">
          {/* LLM Mode Toggle Popover */}
          <div className="relative">
            <InfoTooltip
              title={isHybridActive ? "Режим: Гибрид LLM" : "Режим: Локальное ядро"}
              badge={llmAvailable ? "Ключ готов" : "Офлайн"}
              badgeTone={llmAvailable ? "green" : "neutral"}
              description="Расчёты KPI и ограничения политики автоматизации всегда детерминированы. LLM дополнительно усиливает формулировки, риски и чат."
              align="right"
              widthClass="w-72"
              disabled={showLlmPopover}
            >
              <button
                type="button"
                onClick={() => {
                  setShowLlmPopover((v) => !v);
                  setShowExportMenu(false);
                }}
                className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl bg-white/[0.08] px-2.5 py-1.5 text-xs font-medium text-white/90 transition-colors hover:bg-white/[0.14]"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    isHybridActive ? "bg-[#EF3124]" : "bg-[#10B981]"
                  }`}
                />
                <span className="hidden lg:inline">
                  {isHybridActive ? "Гибрид LLM" : "Локально"}
                </span>
                <Settings2 className="h-3.5 w-3.5 text-[#9CA3AF]" />
              </button>
            </InfoTooltip>

            {showLlmPopover && (
              <div className="modal-pop absolute right-0 top-full z-50 mt-2 w-80 rounded-2xl border border-[#E5E7EB] bg-white p-4 text-[#111214] shadow-2xl">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold">Режим движка анализа</span>
                  <button
                    type="button"
                    onClick={() => setShowLlmPopover(false)}
                    className="cursor-pointer text-[11px] font-medium text-[#6B7280] hover:text-[#111214]"
                  >
                    Закрыть
                  </button>
                </div>

                <label className="mb-3 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E5E7EB] bg-[#F6F7F8] p-2.5">
                  <input
                    type="checkbox"
                    checked={useLlm}
                    onChange={(e) => onToggleLlm(e.target.checked)}
                    className="mt-0.5 accent-[#EF3124]"
                  />
                  <div className="text-xs">
                    <div className="flex items-center gap-1 font-semibold">
                      <Sparkles className="h-3.5 w-3.5 text-[#EF3124]" />
                      <span>Гибрид с OpenRouter LLM</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#6B7280]">
                      Расчёты и ограничения всегда детерминированы; LLM усиливает аргументы, риски и чат.
                    </div>
                  </div>
                </label>

                <div className="space-y-2 text-xs">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                      Модель OpenRouter
                    </label>
                    <input
                      type="text"
                      value={customModel}
                      onChange={(e) => onChangeModel(e.target.value)}
                      placeholder={health?.default_model || "openai/gpt-4o-mini"}
                      className="w-full rounded-xl border border-[#E5E7EB] bg-[#F6F7F8] px-2.5 py-1.5 font-code text-[11px] text-[#111214]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                      Свой API-ключ (опционально)
                    </label>
                    <input
                      type="password"
                      value={customApiKey}
                      onChange={(e) => onChangeApiKey(e.target.value)}
                      placeholder={health?.llm_configured ? "Настроен в .env" : "sk-or-v1-..."}
                      className="w-full rounded-xl border border-[#E5E7EB] bg-[#F6F7F8] px-2.5 py-1.5 font-code text-[11px] text-[#111214]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 pt-1 text-[11px] text-[#6B7280]">
                    {llmAvailable ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                    ) : (
                      <Cpu className="h-3.5 w-3.5 text-[#6B7280]" />
                    )}
                    <span>
                      {llmAvailable
                        ? `Готово (${analysisMode?.llm_model || health?.default_model})`
                        : "Ключ не задан — работает локальное ядро"}
                    </span>
                  </div>
                  {analysisMode?.fallback_reason && (
                    <div className="rounded-lg bg-[#FEF5E7] px-2.5 py-1.5 text-[11px] text-[#B45309]">
                      Fallback: {analysisMode.fallback_reason}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Export Dropdown */}
          <div className="relative">
            <InfoTooltip
              title="Экспорт отчёта и JSON"
              description="Скачивайте воспроизводимый сценарий to_be.json, исходный As-Is JSON или распечатайте отчёт в PDF."
              align="right"
              widthClass="w-64"
              disabled={showExportMenu}
            >
              <button
                type="button"
                onClick={() => {
                  setShowExportMenu((v) => !v);
                  setShowLlmPopover(false);
                }}
                className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl bg-white/[0.08] px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/[0.14] lg:px-3"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Экспорт</span>
              </button>
            </InfoTooltip>

            {showExportMenu && (
              <div className="modal-pop absolute right-0 top-full z-50 mt-2 w-60 rounded-2xl border border-[#E5E7EB] bg-white p-1.5 text-[#111214] shadow-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    onExportToBe();
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-[#F6F7F8]"
                >
                  <FileText className="h-3.5 w-3.5 text-[#EF3124]" />
                  <span>Скачать to_be.json</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    onExportAsIs();
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-[#F6F7F8]"
                >
                  <FileText className="h-3.5 w-3.5 text-[#6B7280]" />
                  <span>Скачать исходный As-Is JSON</span>
                </button>
                <div className="my-1 border-t border-[#E5E7EB]" />
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    onPrintPdf();
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-[#F6F7F8]"
                >
                  <Printer className="h-3.5 w-3.5 text-[#10B981]" />
                  <span>Печать / Сохранить PDF</span>
                </button>
              </div>
            )}
          </div>

          {/* Primary Crimson Upload CTA */}
          <InfoTooltip
            title="Загрузка процесса и сценария"
            description="Выберите контрольный пример P001–P003, загрузите JSON/CSV или опишите бизнес-процесс обычным текстом."
            align="right"
            widthClass="w-64"
          >
            <button
              type="button"
              onClick={onOpenImport}
              className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#EF3124] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#D9261A] lg:px-3.5"
            >
              <span>Загрузить JSON</span>
              <Upload className="h-3.5 w-3.5" />
            </button>
          </InfoTooltip>
        </div>
      </div>

      {/* Mobile Nav Bar */}
      <div className="flex gap-1 overflow-x-auto border-t border-white/10 px-4 py-1.5 md:hidden">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onChangeTab(item.id)}
            className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium ${
              activeTab === item.id ? "bg-white/15 text-white" : "text-[#9CA3AF]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
    </header>
  );
}
