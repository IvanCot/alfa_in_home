import { useState } from "react";
import { AlertTriangle, FileUp, Sparkles, X } from "lucide-react";
import {
  fetchSampleProcess,
  fetchSampleScenario,
  importCsvApi,
  importTextApi,
} from "../api";
import type { ProcessData, ToBeScenario, ValidationIssue } from "../types";

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  activeProcess: ProcessData | null;
  useLlm: boolean;
  customApiKey: string;
  customModel: string;
  onLoadProcess: (process: ProcessData) => Promise<ValidationIssue[]>;
  onLoadScenario: (scenario: ToBeScenario) => Promise<ValidationIssue[]>;
}

type ImportTab = "process_json" | "scenario_json" | "csv" | "text";

const INVALID_PROCESS_EXAMPLE = JSON.stringify(
  {
    process_id: "P_INVALID_TEST",
    name: "Тест проверки ошибок валидации (P06 + P07)",
    monthly_volume: 100,
    hourly_cost_rub: 1200,
    steps: [
      {
        step_id: "s1",
        name: "Некорректное время и битая ссылка",
        role: "Оператор",
        action_type: "data_entry",
        processing_min: -5,
        waiting_min: 10,
        automation_policy: "allow",
        next_steps: ["s999"],
      },
    ],
  },
  null,
  2
);

const SAMPLE_CSV = `step_id;name;role;action_type;processing_min;waiting_min;error_rate;automation_policy;description
s1;Приём обращения;Оператор;data_entry;7;10;0.03;allow;Ввод данных из формы
s2;Проверка документов;Специалист;document_analysis;16;35;0.07;human_review;Сверка комплекта с проверкой сотрудника
s3;Согласование лимита;Руководитель;approval;10;90;0.01;manual_only;Ответственное решение руководителя
s4;Отправка ответа;Оператор;notification;4;5;0.01;allow;Шаблонное уведомление`;

const SAMPLE_FREE_TEXT = `1. Регистрация клиентской заявки оператором (8 мин)
2. Проверка комплекта документов специалистом (18 мин)
3. Сверка реквизитов по правилам (10 мин)
4. Согласование решения руководителем (12 мин)
5. Отправка уведомления клиенту (4 мин)`;

export function ImportModal({
  open,
  onClose,
  activeProcess,
  useLlm,
  customApiKey,
  customModel,
  onLoadProcess,
  onLoadScenario,
}: ImportModalProps) {
  const [tab, setTab] = useState<ImportTab>("process_json");
  const [processJsonText, setProcessJsonText] = useState("");
  const [scenarioJsonText, setScenarioJsonText] = useState("");
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [freeText, setFreeText] = useState(SAMPLE_FREE_TEXT);
  const [freeVol, setFreeVol] = useState("500");
  const [freeRate, setFreeRate] = useState("1200");
  const [errors, setErrors] = useState<ValidationIssue[]>([]);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setter(reader.result);
        setErrors([]);
      }
    };
    reader.readAsText(file, "utf-8");
  };

  const handleLoadProcessJson = async () => {
    setErrors([]);
    let parsed: unknown;
    try {
      parsed = JSON.parse(processJsonText);
    } catch (err) {
      setErrors([
        {
          code: "JSON_SYNTAX_ERROR",
          path: "$",
          message: `Синтаксическая ошибка JSON: ${err instanceof Error ? err.message : "проверьте скобки и кавычки"}`,
          severity: "error",
        },
      ]);
      return;
    }
    setBusy(true);
    try {
      const errs = await onLoadProcess(parsed as ProcessData);
      if (errs.length > 0) {
        setErrors(errs);
      } else {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLoadScenarioJson = async () => {
    setErrors([]);
    let parsed: unknown;
    try {
      parsed = JSON.parse(scenarioJsonText);
    } catch (err) {
      setErrors([
        {
          code: "JSON_SYNTAX_ERROR",
          path: "$",
          message: `Синтаксическая ошибка JSON сценария: ${err instanceof Error ? err.message : ""}`,
          severity: "error",
        },
      ]);
      return;
    }
    setBusy(true);
    try {
      const errs = await onLoadScenario(parsed as ToBeScenario);
      if (errs.length > 0) {
        setErrors(errs);
      } else {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleImportCsv = async () => {
    setErrors([]);
    setBusy(true);
    try {
      const res = await importCsvApi({ csv_text: csvText });
      if (!res.validation.valid || !res.process) {
        setErrors(res.validation.errors);
        return;
      }
      const errs = await onLoadProcess(res.process);
      if (errs.length > 0) setErrors(errs);
      else onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleImportText = async () => {
    setErrors([]);
    setBusy(true);
    try {
      const res = await importTextApi({
        text: freeText,
        monthly_volume: Math.max(parseInt(freeVol, 10) || 100, 1),
        hourly_cost_rub: Math.max(parseFloat(freeRate) || 1200, 0),
        use_llm: useLlm,
        api_key: customApiKey,
        model: customModel,
      });
      if (!res.validation.valid) {
        setErrors(res.validation.errors);
        return;
      }
      const errs = await onLoadProcess(res.process);
      if (errs.length > 0) setErrors(errs);
      else onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0B0D12]/45 p-4 backdrop-blur-xs"
    >
      <div className="modal-pop flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E6E8EC] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E6E8EC] px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-[#0B0D12]">
              Загрузка процесса или сценария To-Be
            </h2>
            <p className="text-xs text-[#5C606B]">
              Строгая проверка по JSON Schema Draft 2020-12 и логическим правилам.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно"
            className="cursor-pointer rounded-xl p-1.5 text-[#898E9A] hover:bg-[#F2F3F5] hover:text-[#0B0D12]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-[#E6E8EC] bg-[#F7F8FA] px-6 py-2.5 text-xs">
          {(
            [
              { id: "process_json", label: "JSON процесса (As-Is)" },
              { id: "scenario_json", label: "Сценарий To-Be JSON" },
              { id: "csv", label: "CSV таблица" },
              { id: "text", label: "Свободный текст" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setErrors([]);
              }}
              className={`cursor-pointer rounded-xl px-3.5 py-1.5 font-semibold transition-all ${
                tab === t.id
                  ? "bg-[#0B0D12] text-white shadow-xs"
                  : "text-[#5C606B] hover:bg-white hover:text-[#0B0D12]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto p-6">
          {tab === "process_json" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-[#5C606B]">Подставить:</span>
                  {["P001", "P002", "P003"].map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={async () => {
                        const data = await fetchSampleProcess(pid);
                        setProcessJsonText(JSON.stringify(data, null, 2));
                        setErrors([]);
                      }}
                      className="cursor-pointer rounded-lg border border-[#E6E8EC] bg-[#F7F8FA] px-2.5 py-1 font-code font-semibold text-[#0B0D12] hover:border-[#0B0D12]"
                    >
                      {pid}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setProcessJsonText(INVALID_PROCESS_EXAMPLE);
                      setErrors([]);
                    }}
                    className="cursor-pointer rounded-lg border border-[#EF3124]/30 bg-[#FEECEB] px-2.5 py-1 font-semibold text-[#D9261A] hover:bg-[#EF3124] hover:text-white"
                  >
                    Тест ошибки валидации
                  </button>
                </div>

                <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E6E8EC] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B0D12] hover:bg-[#F7F8FA]">
                  <FileUp className="h-3.5 w-3.5 text-[#EF3124]" />
                  <span>Выбрать .json файл</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e, setProcessJsonText)}
                  />
                </label>
              </div>

              <textarea
                rows={12}
                value={processJsonText}
                onChange={(e) => setProcessJsonText(e.target.value)}
                placeholder="Вставьте JSON процесса по схеме process.schema.json..."
                className="w-full rounded-2xl border border-[#E6E8EC] bg-[#F7F8FA] p-3.5 font-code text-xs text-[#0B0D12] placeholder-[#898E9A] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
              />
            </div>
          )}

          {tab === "scenario_json" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#5C606B]">
                    Активный процесс:{" "}
                    <strong className="font-code text-[#0B0D12]">
                      {activeProcess?.process_id}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const scen = await fetchSampleScenario("P001");
                      if (scen) setScenarioJsonText(JSON.stringify(scen, null, 2));
                      setErrors([]);
                    }}
                    className="cursor-pointer rounded-lg border border-[#E6E8EC] bg-[#F7F8FA] px-2.5 py-1 font-code text-xs font-semibold text-[#0B0D12] hover:border-[#0B0D12]"
                  >
                    scenario_P001_to_be.json
                  </button>
                </div>
                <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E6E8EC] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B0D12] hover:bg-[#F7F8FA]">
                  <FileUp className="h-3.5 w-3.5 text-[#EF3124]" />
                  <span>Выбрать .json файл</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e, setScenarioJsonText)}
                  />
                </label>
              </div>

              <textarea
                rows={12}
                value={scenarioJsonText}
                onChange={(e) => setScenarioJsonText(e.target.value)}
                placeholder="Вставьте JSON сценария по схеме to_be.schema.json..."
                className="w-full rounded-2xl border border-[#E6E8EC] bg-[#F7F8FA] p-3.5 font-code text-xs text-[#0B0D12] placeholder-[#898E9A] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
              />
            </div>
          )}

          {tab === "csv" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[#5C606B]">
                  Разделители `,` или `;`. Колонки: name, role, action_type, processing_min, waiting_min, automation_policy.
                </span>
                <label className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[#E6E8EC] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B0D12] hover:bg-[#F7F8FA]">
                  <FileUp className="h-3.5 w-3.5 text-[#EF3124]" />
                  <span>Файл .csv</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e, setCsvText)}
                  />
                </label>
              </div>
              <textarea
                rows={10}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full rounded-2xl border border-[#E6E8EC] bg-[#F7F8FA] p-3.5 font-code text-xs text-[#0B0D12] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
              />
            </div>
          )}

          {tab === "text" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div className="flex items-center gap-1.5">
                  <label className="font-medium text-[#5C606B]">Объём / мес:</label>
                  <input
                    type="number"
                    min="1"
                    value={freeVol}
                    onChange={(e) => setFreeVol(e.target.value)}
                    className="w-24 rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-2.5 py-1 tabular-nums font-semibold text-[#0B0D12]"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="font-medium text-[#5C606B]">Ставка ₽/ч:</label>
                  <input
                    type="number"
                    min="0"
                    value={freeRate}
                    onChange={(e) => setFreeRate(e.target.value)}
                    className="w-24 rounded-xl border border-[#E6E8EC] bg-[#F7F8FA] px-2.5 py-1 tabular-nums font-semibold text-[#0B0D12]"
                  />
                </div>
                <span className="inline-flex items-center gap-1 font-semibold text-[#EF3124]">
                  <Sparkles className="h-3.5 w-3.5" />
                  {useLlm ? "LLM + авто-валидация (с локальным fallback)" : "Локальный парсер"}
                </span>
              </div>
              <textarea
                rows={9}
                value={freeText}
                onChange={(e) => setFreeText(e.target.value)}
                placeholder="Опишите этапы процесса списком или через стрелку ->"
                className="w-full rounded-2xl border border-[#E6E8EC] bg-[#F7F8FA] p-3.5 text-xs text-[#0B0D12] placeholder-[#898E9A] focus:border-[#0B0D12] focus:bg-white focus:outline-none"
              />
            </div>
          )}

          {/* Structured validation errors */}
          {errors.length > 0 && (
            <div className="space-y-1.5 rounded-2xl border border-[#EF3124]/30 bg-[#FEECEB] p-3.5 text-xs text-[#B42318]">
              <div className="font-bold text-[#D9261A]">
                Обнаружены ошибки валидации ({errors.length}):
              </div>
              {errors.map((err, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#EF3124]" />
                  <div>
                    <span className="font-code font-bold text-[#D9261A]">[{err.code}]</span>{" "}
                    <span className="font-code text-[#0B0D12]">{err.path}:</span>{" "}
                    <span>{err.message}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-[#E6E8EC] bg-[#F7F8FA] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-[#E6E8EC] bg-white px-4 py-2 text-xs font-semibold text-[#5C606B] hover:text-[#0B0D12]"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={
              tab === "process_json"
                ? handleLoadProcessJson
                : tab === "scenario_json"
                ? handleLoadScenarioJson
                : tab === "csv"
                ? handleImportCsv
                : handleImportText
            }
            className="cursor-pointer rounded-xl bg-[#EF3124] px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#D9261A] disabled:opacity-50"
          >
            {busy ? "Проверка..." : "Проверить и загрузить"}
          </button>
        </div>
      </div>
    </div>
  );
}
