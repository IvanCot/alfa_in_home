import { useRef, useState } from "react";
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
    title: "Граф процесса",
    desc: "Этапы As-Is и To-Be, узкие места и настройки сценария.",
  },
  analysis: {
    title: "Анализ этапов",
    desc: "Почему выбрана технология и какие альтернативы отклонены.",
  },
  comparison: {
    title: "Сравнение сценариев",
    desc: "KPI сценариев, структура цикла, TCO и окупаемость.",
  },
  lab: {
    title: "Лаборатория",
    desc: "Перестройка графа и чат по данным процесса.",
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
  const modeButton = useRef<HTMLButtonElement>(null);
  const exportButton = useRef<HTMLButtonElement>(null);

  const isHybridActive = analysisMode?.mode === "hybrid_llm";
  const llmAvailable = Boolean(health?.llm_configured || customApiKey.trim());
  const actionableCount = analysis
    ? analysis.step_recommendations.filter((r) => r.action_needed).length
    : 0;
  const isNoChanges = analysis?.overall_verdict === "no_changes_needed";

  const navItems: Array<{ id: MainTab; label: string; badge?: string }> = [
    { id: "graph", label: "Граф" },
    {
      id: "analysis",
      label: "Анализ",
      badge: analysis ? (isNoChanges ? "Оптимально" : String(actionableCount)) : undefined,
    },
    { id: "comparison", label: "Сравнение" },
    { id: "lab", label: "Лаборатория" },
  ];

  return (
    <header
      className="no-print sticky top-0 z-40 bg-[#111214] text-white"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        if (showLlmPopover) {
          setShowLlmPopover(false);
          modeButton.current?.focus();
        }
        if (showExportMenu) {
          setShowExportMenu(false);
          exportButton.current?.focus();
        }
      }}
    >
      <div className="mx-auto grid max-w-[1320px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-3 sm:px-6 lg:flex lg:justify-between lg:gap-3">
        {/* Left: Crimson Emblem + Product Name */}
        <div className="flex h-[60px] min-w-0 items-center gap-2.5 lg:shrink-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EF3124] text-white shadow-[0_2px_10px_rgba(239,49,36,0.35)]">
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
          <span className="truncate text-[13px] font-bold tracking-tight text-white min-[360px]:text-[15px]">
            AI Process Architect
          </span>
        </div>

        {/* Center: Clean Editorial Nav Links */}
        <nav
          className="order-last col-span-2 -mx-3 flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5 border-t border-white/10 px-3 py-1.5 sm:-mx-6 sm:px-6 lg:order-none lg:mx-0 lg:flex-nowrap lg:justify-start lg:border-0 lg:p-0"
          aria-label="Основная навигация"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            const tooltipDesc =
              item.id === "analysis" && analysis
                ? isNoChanges
                  ? "Автоматизация не требуется."
                  : `Рекомендована автоматизация для ${actionableCount} из ${analysis.step_recommendations.length} этапов.`
                : NAV_TOOLTIPS[item.id].desc;
            return (
              <InfoTooltip
                key={item.id}
                title={NAV_TOOLTIPS[item.id].title}
                description={tooltipDesc}
                align="center"
                widthClass="hidden lg:block lg:w-64"
              >
                <button
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => onChangeTab(item.id)}
                  className={`relative flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-medium transition-colors lg:px-3 lg:text-[13px] ${
                    active ? "bg-white/15 text-white lg:bg-transparent" : "text-[#9CA3AF] hover:text-white"
                  }`}
                >
                  <span>{item.label}</span>
                  {item.badge && (
                    <span
                      className={`hidden rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums lg:inline ${
                        isNoChanges
                          ? "bg-[#10B981]/20 text-[#34D399]"
                          : "bg-[#EF3124]/25 text-[#FF8A80]"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                  {active && (
                    <span className="absolute bottom-0 left-2.5 right-2.5 hidden h-[2px] rounded-full bg-[#EF3124] lg:block" />
                  )}
                </button>
              </InfoTooltip>
            );
          })}
        </nav>

        {/* Right: Mode + Export + Primary Crimson Upload CTA */}
        <div className="flex shrink-0 items-center justify-self-end gap-1.5 lg:gap-2">
          {/* LLM Mode Toggle Popover */}
          <div className="relative">
            <InfoTooltip
              title={isHybridActive ? "Гибрид LLM" : "Локальный анализ"}
              badge={llmAvailable ? "Ключ задан" : "Офлайн"}
              badgeTone={llmAvailable ? "green" : "neutral"}
              description="Выбор режима и настройки OpenRouter."
              align="right"
              widthClass="hidden sm:block sm:w-72"
              disabled={showLlmPopover}
            >
              <button
                ref={modeButton}
                type="button"
                aria-label="Режим анализа"
                aria-expanded={showLlmPopover}
                onClick={() => {
                  setShowLlmPopover((v) => !v);
                  setShowExportMenu(false);
                }}
                className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl bg-white/[0.08] px-2.5 py-1.5 text-xs font-medium text-white/90 transition-colors hover:bg-white/[0.14]"
              >
                <span
                  className={`hidden h-2 w-2 rounded-full min-[360px]:block ${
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
              <div className="modal-pop fixed inset-x-3 top-14 z-50 mt-2 rounded-2xl border border-[#E5E7EB] bg-white p-4 text-[#111214] shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:w-80">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold">Режим анализа</span>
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
                      <span>Гибрид с OpenRouter</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#6B7280]">
                      KPI и ограничения проверяются локально. LLM дополняет анализ и отвечает в чате.
                    </div>
                  </div>
                </label>

                <div className="space-y-2 text-xs">
                  <div>
                    <label htmlFor="openrouter-model" className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                      Модель OpenRouter
                    </label>
                    <input
                      id="openrouter-model"
                      type="text"
                      value={customModel}
                      onChange={(e) => onChangeModel(e.target.value)}
                      placeholder={health?.default_model || "openai/gpt-4o-mini"}
                      className="w-full rounded-xl border border-[#E5E7EB] bg-[#F6F7F8] px-2.5 py-1.5 font-code text-[11px] text-[#111214]"
                    />
                  </div>
                  <div>
                    <label htmlFor="openrouter-key" className="mb-1 block text-[11px] font-semibold text-[#6B7280]">
                      Свой API-ключ (необязательно)
                    </label>
                    <input
                      id="openrouter-key"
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
                        : "Без ключа доступен локальный анализ."}
                    </span>
                  </div>
                  {analysisMode?.fallback_reason && (
                    <div className="rounded-lg bg-[#FEF5E7] px-2.5 py-1.5 text-[11px] text-[#B45309]">
                      {analysisMode.fallback_reason}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Export Dropdown */}
          <div className="relative">
            <InfoTooltip
              title="Экспорт"
              description="Сценарий и процесс в JSON, отчёт в PDF."
              align="right"
              widthClass="hidden sm:block sm:w-64"
              disabled={showExportMenu}
            >
              <button
                ref={exportButton}
                type="button"
                aria-label="Экспорт"
                aria-expanded={showExportMenu}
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
                  <span>Сценарий To-Be (JSON)</span>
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
                  <span>Процесс As-Is (JSON)</span>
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
                  <span>Печать и PDF</span>
                </button>
              </div>
            )}
          </div>

          {/* Primary Crimson Upload CTA */}
          <InfoTooltip
            title="Импорт"
            description="Примеры P001–P003, JSON, CSV или текст."
            align="right"
            widthClass="hidden sm:block sm:w-64"
          >
            <button
              type="button"
              aria-label="Импорт"
              onClick={onOpenImport}
              className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#EF3124] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#D9261A] lg:px-3.5"
            >
              <span className="hidden min-[360px]:inline">Импорт</span>
              <Upload className="h-3.5 w-3.5 min-[360px]:hidden sm:block" />
            </button>
          </InfoTooltip>
        </div>
      </div>

    </header>
  );
}
