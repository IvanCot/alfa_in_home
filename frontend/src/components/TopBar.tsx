import { useState } from "react";
import { Download, FileText, Info, Menu, Printer } from "lucide-react";
import type { EvaluationResult, ProcessData } from "../types";

interface TopBarProps {
  activeProcess: ProcessData | null;
  evaluation: EvaluationResult | null;
  onOpenMobileMenu: () => void;
  onExportToBe: () => void;
  onExportAsIs: () => void;
  onPrintPdf: () => void;
}

export function TopBar({
  activeProcess,
  evaluation,
  onOpenMobileMenu,
  onExportToBe,
  onExportAsIs,
  onPrintPdf,
}: TopBarProps) {
  const [showWarnings, setShowWarnings] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);

  const warnings = evaluation?.warnings ?? [];

  return (
    <header className="no-print sticky top-0 z-30 border-b border-[#E6E8EC] bg-[#F2F3F5]/85 backdrop-blur-md">
      <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Открыть навигацию"
            className="cursor-pointer rounded-xl border border-[#E6E8EC] bg-white p-2 text-[#5C606B] hover:text-[#0B0D12] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          {activeProcess ? (
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="shrink-0 rounded-lg bg-[#0B0D12] px-2 py-0.5 font-code text-xs font-semibold text-white">
                {activeProcess.process_id}
              </span>
              <h1 className="truncate text-base font-bold tracking-tight text-[#0B0D12] sm:text-lg">
                {activeProcess.name}
              </h1>
              {evaluation?.scenario_name && (
                <span className="hidden shrink-0 rounded-full bg-[#E7F7EF] px-2.5 py-0.5 text-[11px] font-semibold text-[#0A9E58] md:inline-flex">
                  {evaluation.scenario_name}
                </span>
              )}
            </div>
          ) : (
            <h1 className="text-base font-bold text-[#0B0D12]">AI Process Architect</h1>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {warnings.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowWarnings((v) => !v);
                  setShowExportMenu(false);
                }}
                className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E6E8EC] bg-white px-3 py-1.5 text-xs font-semibold text-[#5C606B] transition-colors hover:border-[#D0D5DD] hover:text-[#0B0D12]"
              >
                <Info className="h-3.5 w-3.5 text-[#EF3124]" />
                <span className="hidden sm:inline">Примечания ({warnings.length})</span>
              </button>

              {showWarnings && (
                <div className="modal-pop absolute right-0 top-full z-40 mt-2 w-96 rounded-2xl border border-[#E6E8EC] bg-white p-4 shadow-xl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0B0D12]">
                      Примечания методики расчёта
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowWarnings(false)}
                      className="cursor-pointer text-[11px] font-medium text-[#5C606B] hover:text-[#0B0D12]"
                    >
                      Закрыть
                    </button>
                  </div>
                  <div className="space-y-1.5 text-xs text-[#5C606B]">
                    {warnings.map((w, i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-3 py-2"
                      >
                        {w.message}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onPrintPdf}
            className="hidden cursor-pointer items-center gap-1.5 rounded-xl border border-[#E6E8EC] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B0D12] transition-colors hover:border-[#D0D5DD] hover:bg-[#F7F8FA] sm:flex"
          >
            <Printer className="h-3.5 w-3.5 text-[#EF3124]" />
            <span>PDF-отчёт</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowExportMenu((v) => !v);
                setShowWarnings(false);
              }}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0B0D12] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#222630]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Экспорт JSON</span>
            </button>

            {showExportMenu && (
              <div className="modal-pop absolute right-0 top-full z-40 mt-2 w-64 rounded-2xl border border-[#E6E8EC] bg-white p-1.5 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    onExportToBe();
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#0B0D12] hover:bg-[#F7F8FA]"
                >
                  <FileText className="h-3.5 w-3.5 text-[#EF3124]" />
                  <span>Скачать сценарий to_be.json</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    onExportAsIs();
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#0B0D12] hover:bg-[#F7F8FA]"
                >
                  <FileText className="h-3.5 w-3.5 text-[#5C606B]" />
                  <span>Скачать исходный As-Is JSON</span>
                </button>
                <div className="my-1 border-t border-[#E6E8EC] sm:hidden" />
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    onPrintPdf();
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#0B0D12] hover:bg-[#F7F8FA] sm:hidden"
                >
                  <Printer className="h-3.5 w-3.5 text-[#EF3124]" />
                  <span>Печать / PDF-отчёт</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
