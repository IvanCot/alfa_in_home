"""Hybrid OpenRouter LLM adapter with strict post-guardrails and deterministic fallback."""

from __future__ import annotations

import copy
import json
import re
from typing import Any, Optional

import httpx

from .analyzer import (
    _default_human_control,
    build_scenarios_from_recommendations,
)
from .config import get_settings
from .models import (
    AnalysisModeInfo,
    AnalysisResult,
    ChatMessage,
    ChatResponse,
    TechnologyAlternative,
    ValidationReport,
)
from .validator import validate_process, validate_to_be_scenario

VALID_TECHNOLOGIES = {
    "manual",
    "rules_api",
    "rpa",
    "classic_ml",
    "ocr_llm_human_review",
    "llm_assistant",
    "template_automation",
    "none",
}

VALID_ACTION_TYPES = {
    "data_entry",
    "document_analysis",
    "rule_check",
    "data_lookup",
    "expert_judgment",
    "approval",
    "notification",
    "reporting",
    "other",
}

VALID_POLICIES = {"allow", "human_review", "manual_only"}


def _extract_json_object(raw_text: str) -> dict[str, Any]:
    """Extract a JSON object from raw text, stripping markdown code fences if present."""
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end > start:
        parsed = json.loads(cleaned[start : end + 1])
        if isinstance(parsed, dict):
            return parsed
    raise ValueError("Ответ LLM не содержит корректный JSON-объект.")


def _call_openrouter(
    messages: list[dict[str, str]],
    api_key: str,
    model: str,
    base_url: str,
    timeout_sec: float,
    json_mode: bool = True,
) -> tuple[Optional[str], Optional[str]]:
    """Call OpenRouter chat completions safely and return (content, error_reason)."""
    if not api_key.strip():
        return None, "API-ключ OpenRouter не задан — использован детерминированный режим."

    url = f"{base_url.rstrip('/')}/chat/completions"
    headers = {
        "Authorization": f"Bearer {api_key.strip()}",
        "Content-Type": "application/json",
        "HTTP-Referer": "http://localhost:8000",
        "X-Title": "AI Process Architect",
    }
    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": 0.2,
    }
    if json_mode:
        payload["response_format"] = {"type": "json_object"}

    try:
        with httpx.Client(timeout=timeout_sec) as client:
            resp = client.post(url, headers=headers, json=payload)
            if resp.status_code == 400 and json_mode:
                # Retry once without response_format in case selected model rejects json_object
                payload.pop("response_format", None)
                resp = client.post(url, headers=headers, json=payload)

            if resp.status_code >= 400:
                detail = ""
                try:
                    err_json = resp.json()
                    detail = err_json.get("error", {}).get("message") or resp.text[:200]
                except Exception:
                    detail = resp.text[:200]
                return None, f"Ошибка OpenRouter HTTP {resp.status_code}: {detail}"

            data = resp.json()
            choices = data.get("choices") or []
            if not choices:
                return None, "OpenRouter вернул пустой список choices."
            content = choices[0].get("message", {}).get("content")
            if not isinstance(content, str) or not content.strip():
                return None, "OpenRouter вернул пустой текст ответа."
            return content.strip(), None
    except httpx.TimeoutException:
        return None, f"Таймаут обращения к OpenRouter ({timeout_sec:g} сек)."
    except httpx.HTTPError as exc:
        return None, f"Сетевая ошибка при обращении к OpenRouter: {exc}"
    except Exception as exc:
        return None, f"Непредвиденная ошибка LLM-адаптера: {exc}"


def enrich_analysis_with_llm(
    raw_process: dict[str, Any],
    base_analysis: AnalysisResult,
    comparison_context: Optional[dict[str, Any]] = None,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
) -> AnalysisResult:
    """Enrich deterministic analysis via OpenRouter while enforcing strict policy guardrails."""
    settings = get_settings()
    eff_key = (api_key if api_key is not None else settings.openrouter_api_key).strip()
    eff_model = (model if model is not None else settings.openrouter_model).strip() or settings.openrouter_model
    result = base_analysis.model_copy(deep=True)

    if not eff_key:
        result.mode_info = AnalysisModeInfo(
            mode="deterministic",
            llm_requested=True,
            llm_model=eff_model,
            fallback_reason="API-ключ OpenRouter не задан — работает локальный детерминированный режим.",
        )
        return result

    compact_steps = [
        {
            "step_id": s["step_id"],
            "name": s["name"],
            "role": s["role"],
            "action_type": s["action_type"],
            "processing_min": s["processing_min"],
            "waiting_min": s["waiting_min"],
            "error_rate": s.get("error_rate"),
            "automation_policy": s["automation_policy"],
            "description": s.get("description"),
            "deterministic_tech": next(
                (r.recommended_technology for r in base_analysis.step_recommendations if r.step_id == s["step_id"]),
                "none",
            ),
            "signals": [
                sig.title
                for r in base_analysis.step_recommendations
                if r.step_id == s["step_id"]
                for sig in r.signals
            ],
        }
        for s in raw_process["steps"]
    ]

    system_prompt = (
        "Ты — ИИ-архитектор бизнес-процессов. Тебе переданы ФАКТЫ процесса и детерминированные сигналы.\n"
        "Правила:\n"
        "1. Строго соблюдай `automation_policy`: `manual_only` допускает ТОЛЬКО `manual` или `none`; "
        "`human_review` при автоматизации требует непустого `human_control`.\n"
        "2. Если вердикт `no_changes_needed`, нельзя выдумывать проблемы и менять технологии на автоматизацию.\n"
        "3. Не предлагай LLM там, где достаточно `rules_api`, `template_automation` или `rpa`.\n"
        "4. Допустимые technology: manual, rules_api, rpa, classic_ml, ocr_llm_human_review, llm_assistant, template_automation, none.\n"
        "Верни строго JSON формата:\n"
        "{\n"
        '  "executive_summary": "краткое честное резюме на русском (2-3 предложения, без выдуманного ROI)",\n'
        '  "steps": [\n'
        "    {\n"
        '      "step_id": "s1",\n'
        '      "technology": "...",\n'
        '      "rationale": "аргументированное обоснование с привязкой к фактам и описанию этапа",\n'
        '      "risks": ["риск 1"],\n'
        '      "constraints": ["ограничение 1"],\n'
        '      "human_control": "строка для human_review или null",\n'
        '      "processing_assumption": "гипотеза сокращения активного времени или null"\n'
        "    }\n"
        "  ]\n"
        "}"
    )

    user_prompt = json.dumps(
        {
            "process_id": raw_process["process_id"],
            "process_name": raw_process["name"],
            "overall_verdict": base_analysis.overall_verdict,
            "steps": compact_steps,
        },
        ensure_ascii=False,
    )

    raw_reply, err_reason = _call_openrouter(
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        api_key=eff_key,
        model=eff_model,
        base_url=settings.openrouter_base_url,
        timeout_sec=settings.llm_timeout_sec,
        json_mode=True,
    )

    if err_reason or raw_reply is None:
        result.mode_info = AnalysisModeInfo(
            mode="deterministic",
            llm_requested=True,
            llm_model=eff_model,
            fallback_reason=err_reason or "Ошибка вызова LLM — использован детерминированный режим.",
        )
        return result

    try:
        parsed = _extract_json_object(raw_reply)
    except Exception as exc:
        result.mode_info = AnalysisModeInfo(
            mode="deterministic",
            llm_requested=True,
            llm_model=eff_model,
            fallback_reason=f"Не удалось разобрать JSON-ответ LLM ({exc}) — использован детерминированный режим.",
        )
        return result

    guardrails_triggered: list[str] = []

    if isinstance(parsed.get("executive_summary"), str) and parsed["executive_summary"].strip():
        result.executive_summary = parsed["executive_summary"].strip()

    llm_steps = parsed.get("steps")
    llm_by_id: dict[str, dict[str, Any]] = {}
    if isinstance(llm_steps, list):
        for item in llm_steps:
            if isinstance(item, dict) and isinstance(item.get("step_id"), str):
                llm_by_id[item["step_id"]] = item

    for rec in result.step_recommendations:
        llm_item = llm_by_id.get(rec.step_id)
        if llm_item is None:
            continue

        proposed_tech = llm_item.get("technology")
        final_tech = rec.recommended_technology

        if isinstance(proposed_tech, str) and proposed_tech in VALID_TECHNOLOGIES:
            if base_analysis.overall_verdict == "no_changes_needed" and proposed_tech not in {"none", "manual"}:
                guardrails_triggered.append(
                    f"Шаг '{rec.step_id}': заблокирована попытка LLM автоматизировать уже оптимальный процесс ({proposed_tech} -> {rec.recommended_technology})."
                )
            elif rec.automation_policy == "manual_only" and proposed_tech not in {"manual", "none"}:
                guardrails_triggered.append(
                    f"Шаг '{rec.step_id}': заблокирована попытка LLM нарушить `manual_only` ({proposed_tech} -> {rec.recommended_technology})."
                )
            else:
                final_tech = proposed_tech
        elif proposed_tech is not None:
            guardrails_triggered.append(
                f"Шаг '{rec.step_id}': неизвестная технология от LLM `{proposed_tech}` отклонена."
            )

        tech_changed = final_tech != rec.recommended_technology
        rec.recommended_technology = final_tech

        if tech_changed:
            if final_tech in {"manual", "none"}:
                rec.action_needed = False
                rec.suggested_processing_factor = None
                rec.processing_assumption = None
            else:
                rec.action_needed = True
                if rec.suggested_processing_factor is None:
                    rec.suggested_processing_factor = 0.50
                if not rec.processing_assumption:
                    rec.processing_assumption = (
                        "Стартовая гипотеза для моделирования при выбранной технологии (подлежит проверке)."
                    )
            # Keep alternatives aligned with final chosen technology
            updated_alts: list[TechnologyAlternative] = []
            seen_final = False
            for alt in rec.alternatives:
                if alt.technology == final_tech:
                    updated_alts.append(
                        TechnologyAlternative(technology=final_tech, verdict="selected", reason="Выбрано в гибридном анализе с учётом контекста шага.")
                    )
                    seen_final = True
                elif alt.verdict == "selected":
                    updated_alts.append(
                        TechnologyAlternative(technology=alt.technology, verdict="acceptable", reason=alt.reason)
                    )
                else:
                    updated_alts.append(alt)
            if not seen_final:
                updated_alts.insert(
                    0,
                    TechnologyAlternative(technology=final_tech, verdict="selected", reason="Выбрано в гибридном анализе с учётом контекста шага."),
                )
            rec.alternatives = updated_alts

        if isinstance(llm_item.get("rationale"), str) and llm_item["rationale"].strip():
            # Do not replace rationale if LLM tried to justify forbidden automation that we blocked
            if not (rec.automation_policy == "manual_only" and isinstance(proposed_tech, str) and proposed_tech not in {"manual", "none"}):
                rec.rationale = llm_item["rationale"].strip()

        if isinstance(llm_item.get("risks"), list):
            clean_risks = [str(r).strip() for r in llm_item["risks"] if isinstance(r, str) and str(r).strip()]
            if clean_risks:
                rec.risks = clean_risks

        if isinstance(llm_item.get("constraints"), list):
            clean_constraints = [str(c).strip() for c in llm_item["constraints"] if isinstance(c, str) and str(c).strip()]
            if clean_constraints:
                rec.constraints = clean_constraints

        if rec.automation_policy == "human_review" and final_tech not in {"manual", "none"}:
            llm_ctrl = llm_item.get("human_control")
            if isinstance(llm_ctrl, str) and llm_ctrl.strip():
                rec.human_control = llm_ctrl.strip()
            else:
                if not rec.human_control:
                    rec.human_control = _default_human_control(rec.action_type, rec.role)
                guardrails_triggered.append(
                    f"Шаг '{rec.step_id}': LLM не указала `human_control` для `human_review` — применён обязательный контроль по умолчанию."
                )

        if rec.action_needed and isinstance(llm_item.get("processing_assumption"), str) and llm_item["processing_assumption"].strip():
            rec.processing_assumption = llm_item["processing_assumption"].strip()

    rebuilt_scenarios = build_scenarios_from_recommendations(
        raw_process,
        result.step_recommendations,
        result.overall_verdict,
        comparison_context,
    )
    all_valid = bool(rebuilt_scenarios) and all(
        validate_to_be_scenario(raw_process, sc.scenario).valid for sc in rebuilt_scenarios
    )
    if all_valid:
        result.scenarios = rebuilt_scenarios
    else:
        result.scenarios = base_analysis.scenarios
        guardrails_triggered.append("Пересборка сценариев после ответа LLM не прошла валидацию — сохранены детерминированные сценарии.")

    result.mode_info = AnalysisModeInfo(
        mode="hybrid_llm",
        llm_requested=True,
        llm_model=eff_model,
        fallback_reason=None,
        guardrails_triggered=guardrails_triggered,
    )
    return result


def _infer_step_from_line(idx: int, raw_line: str, total_steps: int) -> dict[str, Any]:
    """Infer a valid step dict deterministically from a free-text line."""
    line = re.sub(r"^\s*\d+[\.\)]\s*", "", raw_line).strip()
    lower = line.lower()

    # Extract explicit minutes if user wrote e.g. "(15 мин)" or "15m"
    mins = re.findall(r"(\d+(?:[.,]\d+)?)\s*(?:мин|min|м\b)", lower)
    proc_min = float(mins[0].replace(",", ".")) if mins else 10.0
    wait_min = float(mins[1].replace(",", ".")) if len(mins) > 1 else 15.0

    # Strip trailing time parenthesis for clean step name
    clean_name = re.sub(r"\([^)]*\d+[^)]*\)", "", line).strip(" -–—:;,.") or f"Этап {idx + 1}"
    clean_name = clean_name[:80]

    action_type = "other"
    role = "Специалист"
    policy = "allow"

    if any(k in lower for k in ("соглас", "утвержд", "одобр", "подпис", "руковод")):
        action_type = "approval"
        role = "Руководитель"
        policy = "manual_only"
    elif any(k in lower for k in ("риск", "эксперт", "андеррайт", "оценк")):
        action_type = "expert_judgment"
        role = "Эксперт"
        policy = "manual_only"
    elif any(k in lower for k in ("документ", "скан", "договор", "паспорт", "пдф", "pdf")):
        action_type = "document_analysis"
        policy = "human_review"
    elif any(k in lower for k in ("отчет", "отчёт", "комментар", "аналитик", "сводк")):
        action_type = "reporting"
        role = "Аналитик"
        policy = "human_review"
    elif any(k in lower for k in ("сверк", "правил", "реквизит", "проверк", "валидац")):
        action_type = "rule_check"
    elif any(k in lower for k in ("уведом", "рассыл", "письм", "отправ", "смс", "email")):
        action_type = "notification"
        role = "Оператор"
    elif any(k in lower for k in ("выгруз", "поиск", "запрос", "сбор данных", "баз")):
        action_type = "data_lookup"
        role = "Аналитик"
    elif any(k in lower for k in ("регистр", "ввод", "заявк", "анкет", "заполн")):
        action_type = "data_entry"
        role = "Оператор"

    if any(k in lower for k in ("сервис", "api", "автомат", "бот")):
        role = "Сервис"

    sid = f"s{idx + 1}"
    next_steps = [f"s{idx + 2}"] if idx < total_steps - 1 else []
    return {
        "step_id": sid,
        "name": clean_name,
        "role": role,
        "action_type": action_type,
        "processing_min": max(proc_min, 0.0),
        "waiting_min": max(wait_min, 0.0),
        "automation_policy": policy,
        "next_steps": next_steps,
        "description": line,
    }


def _parse_text_deterministic(
    text: str,
    monthly_volume: int,
    hourly_cost_rub: float,
) -> dict[str, Any]:
    """Deterministic fallback parser converting free text into a valid linear process JSON."""
    if "->" in text or "→" in text:
        parts = [p.strip() for p in re.split(r"->|→|\n", text) if p.strip()]
    else:
        parts = [p.strip() for p in re.split(r"[\n;]+", text) if p.strip()]
    if not parts:
        parts = ["Приём и первичная обработка запроса", "Проверка и исполнение", "Завершение и уведомление"]
    parts = parts[:30]

    steps = [_infer_step_from_line(i, part, len(parts)) for i, part in enumerate(parts)]
    return {
        "process_id": "P_TEXT",
        "name": "Процесс из текстового описания",
        "description": "Сгенерировано из свободного текста (проверьте и уточните времена и политики этапов).",
        "monthly_volume": max(int(monthly_volume), 1),
        "hourly_cost_rub": max(float(hourly_cost_rub), 0.0),
        "steps": steps,
    }


def _normalize_generated_process(
    raw: dict[str, Any],
    monthly_volume: int,
    hourly_cost_rub: float,
) -> dict[str, Any]:
    """Coerce minor LLM formatting quirks into strict process.schema.json shape without inventing logic."""
    proc = copy.deepcopy(raw)
    proc["process_id"] = str(proc.get("process_id") or "P_TEXT").strip() or "P_TEXT"
    proc["name"] = str(proc.get("name") or "Процесс из текста").strip() or "Процесс из текста"
    proc["monthly_volume"] = int(proc.get("monthly_volume") or monthly_volume or 100)
    proc["hourly_cost_rub"] = float(proc.get("hourly_cost_rub") if proc.get("hourly_cost_rub") is not None else hourly_cost_rub)

    raw_steps = proc.get("steps")
    if not isinstance(raw_steps, list) or not raw_steps:
        return _parse_text_deterministic(str(proc.get("description") or proc["name"]), monthly_volume, hourly_cost_rub)

    raw_steps = raw_steps[:30]
    cleaned_steps: list[dict[str, Any]] = []
    for idx, st in enumerate(raw_steps):
        if not isinstance(st, dict):
            continue
        sid = str(st.get("step_id") or f"s{idx + 1}").strip() or f"s{idx + 1}"
        action = st.get("action_type", "other")
        if action not in VALID_ACTION_TYPES:
            action = "other"
        policy = st.get("automation_policy", "allow")
        if policy not in VALID_POLICIES:
            policy = "allow"
        step_obj: dict[str, Any] = {
            "step_id": sid,
            "name": str(st.get("name") or f"Этап {idx + 1}").strip() or f"Этап {idx + 1}",
            "role": str(st.get("role") or "Специалист").strip() or "Специалист",
            "action_type": action,
            "processing_min": max(float(st.get("processing_min") if st.get("processing_min") is not None else 10.0), 0.0),
            "waiting_min": max(float(st.get("waiting_min") if st.get("waiting_min") is not None else 10.0), 0.0),
            "automation_policy": policy,
            "next_steps": [],
        }
        if st.get("error_rate") is not None:
            try:
                err = float(st["error_rate"])
                if 0.0 <= err <= 1.0:
                    step_obj["error_rate"] = err
            except (TypeError, ValueError):
                pass
        if isinstance(st.get("description"), str) and st["description"].strip():
            step_obj["description"] = st["description"].strip()
        cleaned_steps.append(step_obj)

    # Ensure unique step_ids and strict linear chain
    seen: set[str] = set()
    for idx, st in enumerate(cleaned_steps):
        if st["step_id"] in seen:
            st["step_id"] = f"s{idx + 1}"
        seen.add(st["step_id"])
    for idx, st in enumerate(cleaned_steps):
        st["next_steps"] = [cleaned_steps[idx + 1]["step_id"]] if idx < len(cleaned_steps) - 1 else []

    proc["steps"] = cleaned_steps
    allowed_root = {"process_id", "name", "description", "monthly_volume", "hourly_cost_rub", "steps"}
    return {k: v for k, v in proc.items() if k in allowed_root}


def generate_process_from_text(
    text: str,
    monthly_volume: int = 100,
    hourly_cost_rub: float = 1200.0,
    use_llm: bool = True,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
) -> tuple[dict[str, Any], ValidationReport, AnalysisModeInfo]:
    """Convert free-text process description into a validated As-Is process JSON."""
    settings = get_settings()
    eff_key = (api_key if api_key is not None else settings.openrouter_api_key).strip()
    eff_model = (model if model is not None else settings.openrouter_model).strip() or settings.openrouter_model

    if use_llm and eff_key:
        system_prompt = (
            "Преобразуй текстовое описание бизнес-процесса в строгий JSON линейного процесса (1..15 шагов).\n"
            "Обязательные поля корня: process_id, name, description, monthly_volume, hourly_cost_rub, steps.\n"
            "Обязательные поля каждого шага: step_id ('s1', 's2'...), name, role, action_type "
            "(одно из: data_entry, document_analysis, rule_check, data_lookup, expert_judgment, approval, notification, reporting, other), "
            "processing_min (>=0), waiting_min (>=0), error_rate (0..1, опционально), "
            "automation_policy (allow | human_review | manual_only), next_steps (['s2'], у последнего []), description.\n"
            "Верни только JSON-объект."
        )
        raw_reply, err_reason = _call_openrouter(
            messages=[
                {"role": "system", "content": system_prompt},
                {
                    "role": "user",
                    "content": (
                        f"Месячный объём: {monthly_volume}, ставка: {hourly_cost_rub} ₽/ч.\n"
                        f"Описание процесса:\n{text}"
                    ),
                },
            ],
            api_key=eff_key,
            model=eff_model,
            base_url=settings.openrouter_base_url,
            timeout_sec=settings.llm_timeout_sec,
            json_mode=True,
        )
        if raw_reply and not err_reason:
            try:
                parsed = _extract_json_object(raw_reply)
                normalized = _normalize_generated_process(parsed, monthly_volume, hourly_cost_rub)
                report = validate_process(normalized)
                if report.valid:
                    return (
                        normalized,
                        report,
                        AnalysisModeInfo(mode="hybrid_llm", llm_requested=True, llm_model=eff_model),
                    )
                fallback_reason = "JSON от LLM не прошёл строгую валидацию — применён локальный парсер."
            except Exception as exc:
                fallback_reason = f"Ошибка разбора JSON от LLM ({exc}) — применён локальный парсер."
        else:
            fallback_reason = err_reason or "Ошибка LLM — применён локальный парсер."
    else:
        fallback_reason = (
            "Локальный парсер текста (режим без LLM)."
            if not use_llm
            else "API-ключ OpenRouter не задан — применён локальный парсер текста."
        )

    det_process = _parse_text_deterministic(text, monthly_volume, hourly_cost_rub)
    report = validate_process(det_process)
    return (
        det_process,
        report,
        AnalysisModeInfo(
            mode="deterministic",
            llm_requested=use_llm,
            llm_model=eff_model if use_llm else None,
            fallback_reason=fallback_reason,
        ),
    )


def _build_deterministic_chat_reply(
    raw_process: dict[str, Any],
    context_summary: dict[str, Any],
    question: str,
) -> str:
    """Grounded deterministic Q&A answer based strictly on process facts and computed KPIs."""
    steps = raw_process.get("steps", [])
    as_is = context_summary.get("as_is_kpis", {})
    to_be = context_summary.get("to_be_kpis")
    delta = context_summary.get("delta")

    max_proc_step = max(steps, key=lambda s: s["processing_min"], default=None)
    max_wait_step = max(steps, key=lambda s: s["waiting_min"], default=None)
    manual_steps = [s["name"] for s in steps if s.get("automation_policy") == "manual_only"]
    hr_steps = [s["name"] for s in steps if s.get("automation_policy") == "human_review"]

    lines = [
        f"**Процесс «{raw_process.get('name')}» ({len(steps)} этапов):**",
        f"- As-Is: активное время **{as_is.get('active_minutes')} мин**, ожидание **{as_is.get('waiting_minutes')} мин**, "
        f"цикл **{as_is.get('cycle_minutes')} мин**, затраты **{as_is.get('monthly_labor_cost_rub', 0):,.2f} ₽/мес**.".replace(",", " "),
    ]
    if to_be and delta:
        lines.append(
            f"- Активный сценарий To-Be: цикл **{to_be.get('cycle_minutes')} мин**, "
            f"условная валовая экономия трудозатрат **{delta.get('gross_labor_saving_rub_per_month', 0):,.2f} ₽/мес** (гипотеза, не чистый ROI).".replace(",", " ")
        )
    if max_proc_step:
        lines.append(
            f"- Самый трудоёмкий этап: «{max_proc_step['name']}» ({max_proc_step['processing_min']} мин, политика `{max_proc_step['automation_policy']}`)."
        )
    if max_wait_step:
        lines.append(
            f"- Наибольшее ожидание: «{max_wait_step['name']}» ({max_wait_step['waiting_min']} мин)."
        )
    if manual_steps:
        lines.append(f"- Запрещены к автоматизации (`manual_only`): {', '.join(manual_steps)}.")
    if hr_steps:
        lines.append(f"- Требуют обязательной проверки человеком (`human_review`): {', '.join(hr_steps)}.")

    lines.append(
        "\n*(Ответ сформирован локально по фактическим данным процесса. Для свободного диалога включите гибридный режим с OpenRouter API-ключом.)*"
    )
    return "\n".join(lines)


def chat_with_process(
    raw_process: dict[str, Any],
    context_summary: dict[str, Any],
    messages: list[ChatMessage],
    use_llm: bool = True,
    api_key: Optional[str] = None,
    model: Optional[str] = None,
) -> ChatResponse:
    """Answer user questions grounded strictly in process data, KPIs, and policy constraints."""
    settings = get_settings()
    eff_key = (api_key if api_key is not None else settings.openrouter_api_key).strip()
    eff_model = (model if model is not None else settings.openrouter_model).strip() or settings.openrouter_model
    last_user_q = next((m.content for m in reversed(messages) if m.role == "user"), "")

    if not use_llm or not eff_key:
        reason = (
            "Выбран детерминированный режим ответа без LLM."
            if not use_llm
            else "API-ключ OpenRouter не задан — использован детерминированный ответ по фактам."
        )
        return ChatResponse(
            reply=_build_deterministic_chat_reply(raw_process, context_summary, last_user_q),
            mode_info=AnalysisModeInfo(
                mode="deterministic",
                llm_requested=use_llm,
                llm_model=eff_model if use_llm else None,
                fallback_reason=reason,
            ),
        )

    system_prompt = (
        "Ты — ИИ-архитектор бизнес-процессов. Отвечай на вопросы пользователя строго по переданному контексту процесса.\n"
        "Обязательные правила:\n"
        "- Чётко разделяй ФАКТЫ из JSON/KPI и ГИПОТЕЗЫ.\n"
        "- Не выдумывай несуществующие этапы, не искажай формулы и никогда не называй валовую экономию подтверждённым ROI.\n"
        "- Не предлагай автоматизировать этапы с `manual_only` и напоминай про `human_control` для `human_review`.\n\n"
        f"Контекст процесса и KPI:\n{json.dumps({'process': raw_process, 'metrics': context_summary}, ensure_ascii=False)}"
    )

    llm_messages = [{"role": "system", "content": system_prompt}] + [
        {"role": m.role, "content": m.content} for m in messages[-10:]
    ]

    reply, err_reason = _call_openrouter(
        messages=llm_messages,
        api_key=eff_key,
        model=eff_model,
        base_url=settings.openrouter_base_url,
        timeout_sec=settings.llm_timeout_sec,
        json_mode=False,
    )
    if reply and not err_reason:
        return ChatResponse(
            reply=reply,
            mode_info=AnalysisModeInfo(mode="hybrid_llm", llm_requested=True, llm_model=eff_model),
        )

    return ChatResponse(
        reply=_build_deterministic_chat_reply(raw_process, context_summary, last_user_q),
        mode_info=AnalysisModeInfo(
            mode="deterministic",
            llm_requested=True,
            llm_model=eff_model,
            fallback_reason=err_reason or "Ошибка LLM — использован локальный ответ.",
        ),
    )
