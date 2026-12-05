import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import {
  analyzeApi,
  evaluateApi,
  fetchHealth,
  fetchSampleProcess,
  fetchSamples,
  fetchSampleScenario,
} from "./api";
import { AnalysisTab } from "./components/AnalysisTab";
import { ComparisonTab } from "./components/ComparisonTab";
import { ImportModal } from "./components/ImportModal";
import { KpiLedgerStrip } from "./components/KpiLedgerStrip";
import { LabTab } from "./components/LabTab";
import { PrintReport } from "./components/PrintReport";
import { ProcessGraphCanvas, type GraphViewMode } from "./components/ProcessGraphCanvas";
import { Sidebar, type MainTab } from "./components/Sidebar";
import { StepInspectorDrawer } from "./components/StepInspectorDrawer";
import { TopBar } from "./components/TopBar";
import type {
  AnalysisResult,
  ComparisonContext,
  EvaluationResult,
  HealthInfo,
  ProcessData,
  SampleMeta,
  StepOverride,
  ToBeScenario,
  ValidationIssue,
} from "./types";

function downloadJson(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [samples, setSamples] = useState<SampleMeta[]>([]);

  const [asIsProcess, setAsIsProcess] = useState<ProcessData | null>(null);
  const [scenario, setScenario] = useState<ToBeScenario | null>(null);
  const [defaultSampleScenario, setDefaultSampleScenario] = useState<ToBeScenario | null>(null);
  const [comparisonContext, setComparisonContext] = useState<ComparisonContext>({});

  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);

  const [activeTab, setActiveTab] = useState<MainTab>("graph");
  const [viewMode, setViewMode] = useState<GraphViewMode>("diff");
  const [heatmapOn, setHeatmapOn] = useState(true);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [activePresetKey, setActivePresetKey] = useState<string>("as_is");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [useLlm, setUseLlm] = useState(false);
  const [customApiKey, setCustomApiKey] = useState("");
  const [customModel, setCustomModel] = useState("");

  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const runEvaluation = async (
    proc: ProcessData,
    scen: ToBeScenario | null,
    ctx: ComparisonContext
  ): Promise<ValidationIssue[]> => {
    const cleanCtx =
      ctx.monthly_volume !== undefined || ctx.hourly_cost_rub !== undefined ? ctx : null;
    const res = await evaluateApi({
      process: proc,
      scenario: scen,
      comparison_context: cleanCtx,
    });
    if (!res.validation.valid || !res.result) {
      return res.validation.errors;
    }
    setEvaluation(res.result);
    return [];
  };

  const runAnalysis = async (
    proc: ProcessData,
    withLlm: boolean,
    ctx: ComparisonContext
  ) => {
    setAnalyzing(true);
    try {
      const cleanCtx =
        ctx.monthly_volume !== undefined || ctx.hourly_cost_rub !== undefined ? ctx : null;
      const res = await analyzeApi({
        process: proc,
        use_llm: withLlm,
        api_key: customApiKey,
        model: customModel,
        comparison_context: cleanCtx,
      });
      if (res.validation.valid && res.analysis) {
        setAnalysis(res.analysis);
      }
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "Ошибка анализа.");
    } finally {
      setAnalyzing(false);
    }
  };

  const loadProcessFull = async (
    proc: ProcessData,
    pairedScenario: ToBeScenario | null = null,
    presetKey = "as_is",
    llmOverride?: boolean
  ): Promise<ValidationIssue[]> => {
    setGlobalError(null);
    const errs = await runEvaluation(proc, pairedScenario, {});
    if (errs.length > 0) {
      return errs;
    }
    setAsIsProcess(proc);
    setScenario(pairedScenario);
    setDefaultSampleScenario(pairedScenario);
    setComparisonContext({});
    setActivePresetKey(presetKey);
    setSelectedStepId(proc.steps[0]?.step_id || null);
    setViewMode(pairedScenario ? "diff" : "as_is");
    await runAnalysis(proc, llmOverride ?? useLlm, {});
    return [];
  };

  const handleSelectSample = async (processId: string) => {
    setLoading(true);
    setGlobalError(null);
    try {
      const meta = samples.find((s) => s.process_id === processId);
      const [proc, sampleScen] = await Promise.all([
        fetchSampleProcess(processId),
        meta?.has_default_scenario ? fetchSampleScenario(processId) : Promise.resolve(null),
      ]);
      await loadProcessFull(proc, null, "as_is");
      setDefaultSampleScenario(sampleScen);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "Ошибка загрузки образца.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const boot = async () => {
      setLoading(true);
      try {
        const [h, sList] = await Promise.all([fetchHealth(), fetchSamples()]);
        setHealth(h);
        setSamples(sList);
        const autoLlm = Boolean(h.llm_configured);
        setUseLlm(autoLlm);
        if (h.default_model) setCustomModel(h.default_model);
        if (sList.length > 0) {
          const first = sList[0];
          const [proc, sampleScen] = await Promise.all([
            fetchSampleProcess(first.process_id),
            first.has_default_scenario
              ? fetchSampleScenario(first.process_id)
              : Promise.resolve(null),
          ]);
          await loadProcessFull(proc, null, "as_is", autoLlm);
          setDefaultSampleScenario(sampleScen);
        }
      } catch (err) {
        setGlobalError(err instanceof Error ? err.message : "Не удалось подключиться к серверу.");
      } finally {
        setLoading(false);
      }
    };
    boot();
  }, []);

  const handleApplyContext = async (newCtx: ComparisonContext) => {
    if (!asIsProcess) return;
    const errs = await runEvaluation(asIsProcess, scenario, newCtx);
    if (errs.length === 0) {
      setComparisonContext(newCtx);
      runAnalysis(asIsProcess, false, newCtx);
    } else {
      setGlobalError(errs.map((e) => e.message).join("; "));
    }
  };

  const handleResetContext = async () => {
    if (!asIsProcess) return;
    await runEvaluation(asIsProcess, scenario, {});
    setComparisonContext({});
    runAnalysis(asIsProcess, false, {});
  };

  const handleResetToBe = async () => {
    if (!asIsProcess) return;
    await runEvaluation(asIsProcess, null, comparisonContext);
    setScenario(null);
    setActivePresetKey("as_is");
    setViewMode("as_is");
  };

  const handleSelectDefaultSampleScenario = async () => {
    if (!asIsProcess || !defaultSampleScenario) return;
    const errs = await runEvaluation(asIsProcess, defaultSampleScenario, comparisonContext);
    if (errs.length === 0) {
      setScenario(defaultSampleScenario);
      setActivePresetKey("sample_default");
      setViewMode("diff");
    }
  };

  const handleSelectPreset = async (presetKey: string) => {
    if (!asIsProcess || !analysis) return;
    const preset = analysis.scenarios.find((p) => p.key === presetKey);
    if (!preset) return;
    const errs = await runEvaluation(asIsProcess, preset.scenario, comparisonContext);
    if (errs.length === 0) {
      setScenario(preset.scenario);
      setActivePresetKey(preset.key);
      setViewMode("diff");
    }
  };

  const handleApplyStepOverride = async (
    override: StepOverride
  ): Promise<ValidationIssue[]> => {
    if (!asIsProcess) return [];
    const baseScenario: ToBeScenario = scenario
      ? { ...scenario, step_overrides: [...scenario.step_overrides] }
      : {
          scenario_id: `S_${asIsProcess.process_id}_CUSTOM`,
          process_id: asIsProcess.process_id,
          name: "Пользовательский сценарий To-Be",
          note: "Гипотетические параметры этапов, заданные пользователем.",
          step_overrides: [],
        };

    const existingIdx = baseScenario.step_overrides.findIndex(
      (o) => o.step_id === override.step_id
    );
    if (existingIdx >= 0) {
      baseScenario.step_overrides[existingIdx] = override;
    } else {
      baseScenario.step_overrides.push(override);
    }

    const errs = await runEvaluation(asIsProcess, baseScenario, comparisonContext);
    if (errs.length === 0) {
      setScenario(baseScenario);
      setActivePresetKey("custom");
      if (viewMode === "as_is") setViewMode("diff");
    }
    return errs;
  };

  const handleClearStepOverride = async (stepId: string) => {
    if (!asIsProcess || !scenario) return;
    const filtered = scenario.step_overrides.filter((o) => o.step_id !== stepId);
    const nextScen = filtered.length > 0 ? { ...scenario, step_overrides: filtered } : null;
    await runEvaluation(asIsProcess, nextScen, comparisonContext);
    setScenario(nextScen);
    setActivePresetKey(nextScen ? "custom" : "as_is");
  };

  const handleLoadScenarioFromModal = async (
    newScen: ToBeScenario
  ): Promise<ValidationIssue[]> => {
    if (!asIsProcess) return [];
    const errs = await runEvaluation(asIsProcess, newScen, comparisonContext);
    if (errs.length === 0) {
      setScenario(newScen);
      setActivePresetKey("custom");
      setViewMode("diff");
    }
    return errs;
  };

  const handleExportToBe = () => {
    if (!asIsProcess) return;
    const exportPayload: ToBeScenario = scenario ?? {
      scenario_id: `S_${asIsProcess.process_id}_AS_IS`,
      process_id: asIsProcess.process_id,
      name: "Сценарий без изменений",
      step_overrides: [],
    };
    if (
      comparisonContext.monthly_volume !== undefined ||
      comparisonContext.hourly_cost_rub !== undefined
    ) {
      exportPayload.comparison_context = { ...comparisonContext };
    }
    downloadJson(`to_be_${asIsProcess.process_id}.json`, exportPayload);
  };

  const handleExportAsIs = () => {
    if (!asIsProcess) return;
    downloadJson(`${asIsProcess.process_id}.json`, asIsProcess);
  };

  const selectedStepEval =
    evaluation?.steps.find((s) => s.step_id === selectedStepId) || null;
  const selectedStepRec =
    analysis?.step_recommendations.find((r) => r.step_id === selectedStepId) || null;
  const selectedOverride =
    scenario?.step_overrides.find((o) => o.step_id === selectedStepId) || null;

  return (
    <div className="flex min-h-screen bg-[#F2F3F5] text-[#0B0D12]">
      <Sidebar
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        samples={samples}
        activeProcess={asIsProcess}
        evaluation={evaluation}
        analysis={analysis}
        health={health}
        analysisMode={analysis?.mode_info || null}
        useLlm={useLlm}
        onToggleLlm={(val) => {
          setUseLlm(val);
          if (asIsProcess) runAnalysis(asIsProcess, val, comparisonContext);
        }}
        customApiKey={customApiKey}
        onChangeApiKey={setCustomApiKey}
        customModel={customModel}
        onChangeModel={setCustomModel}
        onSelectSample={handleSelectSample}
        onOpenImport={() => setImportOpen(true)}
        comparisonContext={comparisonContext}
        onApplyContext={handleApplyContext}
        onResetContext={handleResetContext}
        onResetToBe={handleResetToBe}
        hasActiveScenario={Boolean(scenario)}
        loading={loading}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeProcess={asIsProcess}
          evaluation={evaluation}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onExportToBe={handleExportToBe}
          onExportAsIs={handleExportAsIs}
          onPrintPdf={() => window.print()}
        />

        <main className="no-print flex-1 space-y-4 p-4 sm:p-6">
          {globalError && (
            <div className="flex items-center justify-between rounded-2xl border border-[#EF3124]/30 bg-[#FEECEB] px-4 py-3 text-xs font-medium text-[#B42318]">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-[#EF3124]" />
                <span>{globalError}</span>
              </div>
              <button
                type="button"
                onClick={() => setGlobalError(null)}
                className="cursor-pointer font-semibold text-[#0B0D12] underline"
              >
                Скрыть
              </button>
            </div>
          )}

          <KpiLedgerStrip evaluation={evaluation} />

          <div key={activeTab} className="view-enter">
            {loading && !evaluation ? (
              <div className="fintech-card p-12 text-center text-sm text-[#5C606B]">
                Загрузка и расчёт модели процесса...
              </div>
            ) : activeTab === "graph" ? (
              <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
                <div className="xl:col-span-8">
                  <ProcessGraphCanvas
                    evaluation={evaluation}
                    analysis={analysis}
                    viewMode={viewMode}
                    onChangeViewMode={setViewMode}
                    selectedStepId={selectedStepId}
                    onSelectStep={setSelectedStepId}
                    heatmapOn={heatmapOn}
                    onToggleHeatmap={() => setHeatmapOn((v) => !v)}
                    activePresetKey={activePresetKey}
                    hasDefaultSampleScenario={Boolean(defaultSampleScenario)}
                    onSelectAsIsOnly={handleResetToBe}
                    onSelectDefaultSampleScenario={handleSelectDefaultSampleScenario}
                    onSelectPreset={handleSelectPreset}
                  />
                </div>
                <div className="xl:col-span-4">
                  <StepInspectorDrawer
                    step={selectedStepEval}
                    recommendation={selectedStepRec}
                    currentOverride={selectedOverride}
                    onApplyStepOverride={handleApplyStepOverride}
                    onClearStepOverride={handleClearStepOverride}
                  />
                </div>
              </div>
            ) : activeTab === "analysis" ? (
              <AnalysisTab
                analysis={analysis}
                analyzing={analyzing}
                useLlm={useLlm}
                onRunAnalysis={(withLlm) => {
                  setUseLlm(withLlm);
                  if (asIsProcess) runAnalysis(asIsProcess, withLlm, comparisonContext);
                }}
                onApplyRecommendedPreset={(presetKey) => {
                  handleSelectPreset(presetKey);
                  setActiveTab("graph");
                }}
                onFocusStep={(stepId) => {
                  setSelectedStepId(stepId);
                  setActiveTab("graph");
                }}
              />
            ) : activeTab === "comparison" ? (
              <ComparisonTab
                evaluation={evaluation}
                analysis={analysis}
                activePresetKey={activePresetKey}
                onSelectPreset={handleSelectPreset}
                onSelectAsIs={handleResetToBe}
              />
            ) : (
              <LabTab
                process={asIsProcess}
                scenario={scenario}
                comparisonContext={comparisonContext}
                evaluation={evaluation}
                useLlm={useLlm}
                customApiKey={customApiKey}
                customModel={customModel}
              />
            )}
          </div>

          {evaluation && (
            <footer className="border-t border-[#E6E8EC] pt-3 text-[11px] text-[#898E9A]">
              {evaluation.delta.disclaimer}
            </footer>
          )}
        </main>
      </div>

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        activeProcess={asIsProcess}
        useLlm={useLlm}
        customApiKey={customApiKey}
        customModel={customModel}
        onLoadProcess={(proc) => loadProcessFull(proc, null, "as_is")}
        onLoadScenario={handleLoadScenarioFromModal}
      />

      <PrintReport evaluation={evaluation} analysis={analysis} />
    </div>
  );
}
