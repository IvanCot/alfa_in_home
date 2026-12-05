import type {
  AnalysisModeInfo,
  AnalysisResult,
  ChatMessage,
  ChatResponse,
  ComparisonContext,
  EvaluationResult,
  HealthInfo,
  KpiMetrics,
  ProcessData,
  SampleMeta,
  ToBeScenario,
  ValidationReport,
} from "./types";

async function parseJsonSafe<T>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Ошибка ответа сервера (HTTP ${res.status}): ${text.slice(0, 160)}`);
  }
}

export async function fetchHealth(): Promise<HealthInfo> {
  const res = await fetch("/api/health");
  if (!res.ok) throw new Error(`Ошибка /api/health (${res.status})`);
  return parseJsonSafe<HealthInfo>(res);
}

export async function fetchSamples(): Promise<SampleMeta[]> {
  const res = await fetch("/api/samples");
  if (!res.ok) throw new Error(`Ошибка /api/samples (${res.status})`);
  return parseJsonSafe<SampleMeta[]>(res);
}

export async function fetchSampleProcess(processId: string): Promise<ProcessData> {
  const res = await fetch(`/api/samples/${encodeURIComponent(processId)}`);
  if (!res.ok) throw new Error(`Процесс ${processId} не найден (${res.status})`);
  return parseJsonSafe<ProcessData>(res);
}

export async function fetchSampleScenario(processId: string): Promise<ToBeScenario | null> {
  const res = await fetch(`/api/samples/${encodeURIComponent(processId)}/scenario`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Ошибка загрузки сценария (${res.status})`);
  return parseJsonSafe<ToBeScenario>(res);
}

export async function validateProcessApi(
  rawProcess: unknown
): Promise<{ validation: ValidationReport; as_is_kpis: KpiMetrics | null }> {
  const res = await fetch("/api/validate-process", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(rawProcess),
  });
  return parseJsonSafe(res);
}

export async function validateScenarioApi(
  process: unknown,
  scenario: unknown
): Promise<ValidationReport> {
  const res = await fetch("/api/validate-scenario", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ process, scenario }),
  });
  return parseJsonSafe(res);
}

export async function evaluateApi(params: {
  process: unknown;
  scenario?: unknown | null;
  comparison_context?: ComparisonContext | null;
}): Promise<{ validation: ValidationReport; result: EvaluationResult | null }> {
  const res = await fetch("/api/evaluate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      process: params.process,
      scenario: params.scenario ?? null,
      comparison_context: params.comparison_context ?? null,
    }),
  });
  // Both 200 and 422 return { validation, result }
  return parseJsonSafe(res);
}

export async function analyzeApi(params: {
  process: unknown;
  use_llm: boolean;
  api_key?: string;
  model?: string;
  comparison_context?: ComparisonContext | null;
}): Promise<{ validation: ValidationReport; analysis: AnalysisResult | null }> {
  const res = await fetch("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      process: params.process,
      use_llm: params.use_llm,
      api_key: params.api_key || undefined,
      model: params.model || undefined,
      comparison_context: params.comparison_context ?? null,
    }),
  });
  return parseJsonSafe(res);
}

export async function importCsvApi(params: {
  csv_text: string;
  process_id?: string;
  name?: string;
  monthly_volume?: number;
  hourly_cost_rub?: number;
}): Promise<{ validation: ValidationReport; process: ProcessData | null; as_is_kpis: KpiMetrics | null }> {
  const res = await fetch("/api/import/csv", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  return parseJsonSafe(res);
}

export async function importTextApi(params: {
  text: string;
  monthly_volume?: number;
  hourly_cost_rub?: number;
  use_llm: boolean;
  api_key?: string;
  model?: string;
}): Promise<{
  validation: ValidationReport;
  process: ProcessData;
  as_is_kpis: KpiMetrics | null;
  mode_info: AnalysisModeInfo;
}> {
  const res = await fetch("/api/import/text", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: params.text,
      monthly_volume: params.monthly_volume ?? 100,
      hourly_cost_rub: params.hourly_cost_rub ?? 1200,
      use_llm: params.use_llm,
      api_key: params.api_key || undefined,
      model: params.model || undefined,
    }),
  });
  return parseJsonSafe(res);
}

export async function chatApi(params: {
  process: ProcessData;
  scenario?: ToBeScenario | null;
  comparison_context?: ComparisonContext | null;
  messages: ChatMessage[];
  use_llm: boolean;
  api_key?: string;
  model?: string;
}): Promise<ChatResponse> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      process: params.process,
      scenario: params.scenario ?? null,
      comparison_context: params.comparison_context ?? null,
      messages: params.messages,
      use_llm: params.use_llm,
      api_key: params.api_key || undefined,
      model: params.model || undefined,
    }),
  });
  if (!res.ok) {
    const errBody = await parseJsonSafe<{ detail?: string }>(res);
    throw new Error(errBody.detail || `Ошибка чата (${res.status})`);
  }
  return parseJsonSafe<ChatResponse>(res);
}
