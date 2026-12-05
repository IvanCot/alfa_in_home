import type { ScenarioPreset } from "../types";

const SCENARIO_LABELS: Record<string, string> = {
  non_ai_only: "Без ИИ",
  recommended: "Гибрид",
  with_org_queues: "Гибрид + очереди",
};

export function fmtScenarioLabel(preset: ScenarioPreset): string {
  return SCENARIO_LABELS[preset.key] ?? preset.label;
}

export function fmtMin(val: number): string {
  const rounded = Math.round(val * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
}

export function fmtHours(val: number): string {
  return val.toLocaleString("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function fmtRub(val: number): string {
  return val.toLocaleString("ru-RU", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

export function fmtPct(val: number | null): string {
  if (val === null || Number.isNaN(val)) return "—";
  return `${val.toLocaleString("ru-RU", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  })}%`;
}

export function fmtSignedMin(val: number): string {
  if (Math.abs(val) < 1e-6) return "0 мин";
  const prefix = val > 0 ? "−" : "+";
  return `${prefix}${fmtMin(Math.abs(val))} мин`;
}
