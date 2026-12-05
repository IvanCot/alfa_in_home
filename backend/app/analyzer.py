"""Deterministic, explainable business process analyzer and technology selection matrix."""

from __future__ import annotations

import copy
from decimal import Decimal
from typing import Any, Literal, Optional

from .calculator import calculate_kpis_exact, step_monthly_cost_rub
from .models import (
    AnalysisModeInfo,
    AnalysisResult,
    ProblemSignal,
    ScenarioPreset,
    StepRecommendation,
    TechnologyAlternative,
    ValidationReport,
)
from .to_be_engine import evaluate_process_and_scenario
from .validator import validate_process

METHODOLOGY_THRESHOLDS: dict[str, Any] = {
    "high_active_share_pct": 20.0,
    "high_active_min": 15.0,
    "high_waiting_share_pct": 25.0,
    "high_waiting_min": 15.0,
    "wait_to_active_ratio": 2.0,
    "high_error_rate": 0.05,
    "moderate_error_rate": 0.025,
    "high_step_monthly_cost_rub": 100000.0,
    "service_optimal_processing_max_min": 1.5,
    "low_impact_processing_min": 2.0,
    "low_impact_monthly_cost_rub": 5000.0,
}

SERVICE_ROLES = {"сервис", "service", "система", "system", "бот", "bot", "api"}
NON_AI_TECHNOLOGIES = {"rules_api", "rpa", "template_automation"}

LEGACY_UI_HINTS = (
    "без api",
    "нет api",
    "legacy",
    "устаревш",
    "ручной интерфейс",
    "из окна",
    "gui",
    "интерфейс без интеграц",
)
SCORING_ML_HINTS = (
    "скоринг",
    "классификац",
    "прогноз",
    "фрод",
    "аномал",
    "модель",
    "вероятност",
    "ранжир",
)
UNSTRUCTURED_TEXT_HINTS = (
    "комментар",
    "текст",
    "письм",
    "скан",
    "pdf",
    "неструктур",
    "резюме",
    "договор",
)


def _is_service_role(role: str) -> bool:
    return role.strip().lower() in SERVICE_ROLES


def _contains_any(text: str, keywords: tuple[str, ...]) -> bool:
    return any(kw in text for kw in keywords)


def _alt(
    technology: str,
    verdict: Literal["selected", "rejected", "acceptable"],
    reason: str,
) -> TechnologyAlternative:
    return TechnologyAlternative(technology=technology, verdict=verdict, reason=reason)


def _default_human_control(action_type: str, role: str) -> str:
    if action_type == "document_analysis":
        return f"Роль «{role}» проверяет и подтверждает извлечённые реквизиты и статус комплекта перед передачей на следующий этап."
    if action_type == "reporting":
        return f"Роль «{role}» сверяет текстовые формулировки и числа отчёта с исходными данными перед согласованием."
    if action_type == "approval":
        return f"Роль «{role}» принимает и подписывает финальное решение по результатам автоматической предпроверки."
    return f"Роль «{role}» верифицирует предложение системы перед фиксацией результата в процессе."


def _detect_signals(
    step: dict[str, Any],
    total_active: float,
    total_waiting: float,
    step_cost_rub: float,
    is_service: bool,
) -> tuple[list[ProblemSignal], list[str]]:
    proc = float(step["processing_min"])
    wait = float(step["waiting_min"])
    err = step.get("error_rate")
    policy = step["automation_policy"]
    action_type = step["action_type"]

    active_share = (proc / total_active * 100.0) if total_active > 0 else 0.0
    wait_share = (wait / total_waiting * 100.0) if total_waiting > 0 else 0.0
    wait_ratio = (wait / proc) if proc > 0 else (99.0 if wait > 0 else 0.0)

    facts = [
        f"Роль: {step['role']}, тип: {action_type}, политика: {policy}.",
        f"Активное время: {proc:g} мин ({active_share:.1f}% от активного времени процесса).",
        f"Ожидание: {wait:g} мин ({wait_share:.1f}% от ожидания процесса; wait/active = {wait_ratio:.2f}).",
        f"Условная месячная стоимость активной работы этапа: {step_cost_rub:,.2f} ₽/мес.".replace(",", " "),
    ]
    if err is not None:
        facts.append(f"Диагностическая частота ошибок (error_rate): {err * 100:.2f}%.")

    signals: list[ProblemSignal] = []

    if not is_service and proc >= 5.0 and (
        active_share >= METHODOLOGY_THRESHOLDS["high_active_share_pct"]
        or proc >= METHODOLOGY_THRESHOLDS["high_active_min"]
    ):
        signals.append(
            ProblemSignal(
                code="HIGH_ACTIVE_TIME_SHARE",
                severity="high",
                category="active_time",
                title="Высокая доля активных трудозатрат",
                fact=f"{proc:g} мин на заявку ({active_share:.1f}% всего активного времени).",
                threshold_rule=(
                    f"Не-сервисный шаг: processing_min >= 5 и (доля >= {METHODOLOGY_THRESHOLDS['high_active_share_pct']}% "
                    f"или время >= {METHODOLOGY_THRESHOLDS['high_active_min']} мин)."
                ),
            )
        )

    if wait >= METHODOLOGY_THRESHOLDS["high_waiting_min"] and (
        wait_share >= METHODOLOGY_THRESHOLDS["high_waiting_share_pct"]
        or wait_ratio >= METHODOLOGY_THRESHOLDS["wait_to_active_ratio"]
    ):
        signals.append(
            ProblemSignal(
                code="HIGH_WAITING_QUEUE",
                severity="high" if wait_share >= 35.0 or wait >= 60.0 else "medium",
                category="waiting_queue",
                title="Длительная очередь ожидания",
                fact=f"Ожидание {wait:g} мин ({wait_share:.1f}% всего ожидания; в {wait_ratio:.1f}x больше активной работы).",
                threshold_rule=(
                    f"waiting_min >= {METHODOLOGY_THRESHOLDS['high_waiting_min']} и (доля ожидания >= "
                    f"{METHODOLOGY_THRESHOLDS['high_waiting_share_pct']}% или wait/active >= {METHODOLOGY_THRESHOLDS['wait_to_active_ratio']})."
                ),
            )
        )

    if err is not None and err >= METHODOLOGY_THRESHOLDS["high_error_rate"]:
        signals.append(
            ProblemSignal(
                code="HIGH_ERROR_RATE",
                severity="high",
                category="error_rate",
                title="Повышенная частота ошибок",
                fact=f"error_rate = {err * 100:.2f}%.",
                threshold_rule=f"error_rate >= {METHODOLOGY_THRESHOLDS['high_error_rate'] * 100:.1f}%.",
            )
        )
    elif (
        err is not None
        and not is_service
        and proc >= 5.0
        and METHODOLOGY_THRESHOLDS["moderate_error_rate"] <= err < METHODOLOGY_THRESHOLDS["high_error_rate"]
    ):
        signals.append(
            ProblemSignal(
                code="MODERATE_ERROR_RATE",
                severity="medium",
                category="error_rate",
                title="Заметный риск ручных ошибок",
                fact=f"error_rate = {err * 100:.2f}% при {proc:g} мин ручной работы.",
                threshold_rule=(
                    f"{METHODOLOGY_THRESHOLDS['moderate_error_rate'] * 100:.1f}% <= error_rate < "
                    f"{METHODOLOGY_THRESHOLDS['high_error_rate'] * 100:.1f}%."
                ),
            )
        )

    if not is_service and proc >= 3.0 and step_cost_rub >= METHODOLOGY_THRESHOLDS["high_step_monthly_cost_rub"]:
        signals.append(
            ProblemSignal(
                code="HIGH_MONTHLY_COST",
                severity="high",
                category="cost",
                title="Высокая месячная стоимость этапа",
                fact=f"{step_cost_rub:,.2f} ₽/мес условных трудозатрат.".replace(",", " "),
                threshold_rule=f"Не-сервисный шаг с затратами >= {METHODOLOGY_THRESHOLDS['high_step_monthly_cost_rub']:,.0f} ₽/мес.".replace(",", " "),
            )
        )

    if (
        not is_service
        and policy == "allow"
        and action_type in {"data_entry", "rule_check", "data_lookup", "notification"}
        and proc >= 3.0
    ):
        signals.append(
            ProblemSignal(
                code="REPETITIVE_MANUAL_WORK",
                severity="medium",
                category="routine_manual",
                title="Рутинная операция с открытой автоматизацией",
                fact=f"Тип `{action_type}`, политика `allow`, {proc:g} мин/операцию.",
                threshold_rule="Ручная операция с политикой `allow`, шаблонным типом действия и временем >= 3 мин.",
            )
        )

    return signals, facts


def _recommend_for_step(
    step: dict[str, Any],
    total_active: float,
    total_waiting: float,
    step_cost_rub: float,
) -> StepRecommendation:
    sid = step["step_id"]
    name = step["name"]
    role = step["role"]
    action_type = step["action_type"]
    policy = step["automation_policy"]
    proc = float(step["processing_min"])
    wait = float(step["waiting_min"])
    err = step.get("error_rate")
    desc = step.get("description") or ""
    text_blob = f"{name} {desc}".lower()
    is_service = _is_service_role(role)

    signals, facts = _detect_signals(step, total_active, total_waiting, step_cost_rub, is_service)
    has_wait_signal = any(s.code == "HIGH_WAITING_QUEUE" for s in signals)

    suggested_wait_factor: Optional[float] = None
    waiting_assumption: Optional[str] = None
    if has_wait_signal:
        suggested_wait_factor = 0.75 if wait >= 60.0 else 0.80
        waiting_assumption = (
            "Отдельная организационная гипотеза: сокращение межоперационной очереди (SLA, слоты или маршрутизация); "
            "не следует автоматически из сокращения активного времени."
        )

    # Rule A: manual_only
    if policy == "manual_only":
        constraints = [
            "Политика `manual_only`: выполнение этапа полностью остаётся за человеком.",
            "Запрещено автоматизировать выполнение и сокращать активное время за счёт технологий.",
        ]
        if has_wait_signal:
            constraints.append("Допустимо моделировать только организационное сокращение ожидания (очереди), отдельно от автоматизации.")
        return StepRecommendation(
            step_id=sid,
            step_name=name,
            role=role,
            action_type=action_type,
            automation_policy=policy,
            facts=facts,
            signals=signals,
            recommended_technology="manual",
            rationale=(
                f"Этап «{name}» защищён ограничением `manual_only` — ответственное решение/действие остаётся за ролью «{role}»."
                + (
                    f" Основной резерв ускорения цикла — организационная работа с очередью ожидания ({wait:g} мин)."
                    if has_wait_signal
                    else ""
                )
            ),
            alternatives=[
                TechnologyAlternative(
                    technology="manual",
                    verdict="selected",
                    reason="Единственно допустимый режим исполнения при `automation_policy = manual_only`.",
                ),
                TechnologyAlternative(
                    technology="llm_assistant",
                    verdict="rejected",
                    reason="Отклонено: политика `manual_only` запрещает передачу выполнения этапа или сокращение его активного времени за счёт автоматизации.",
                ),
                TechnologyAlternative(
                    technology="rules_api",
                    verdict="rejected",
                    reason="Отклонено: политика `manual_only` требует ручного выполнения этапа.",
                ),
            ],
            constraints=constraints,
            risks=[
                "Риск узкого места по срокам (SLA) при сохранении высокой очереди ожидания."
                if has_wait_signal
                else "Риск зависимости качества и пропускной способности от доступности профильного сотрудника."
            ],
            suggested_waiting_factor=suggested_wait_factor,
            waiting_assumption=waiting_assumption,
            is_already_automated=False,
            action_needed=False,
        )

    # Rule B: Already automated Service step
    if (
        is_service
        and proc <= METHODOLOGY_THRESHOLDS["service_optimal_processing_max_min"]
        and wait <= 2.0
        and (err is None or err <= 0.015)
    ):
        return StepRecommendation(
            step_id=sid,
            step_name=name,
            role=role,
            action_type=action_type,
            automation_policy=policy,
            facts=facts,
            signals=signals,
            recommended_technology="none",
            rationale=(
                f"Этап уже выполняется сервисом за {proc:g} мин (ожидание {wait:g} мин"
                + (f", ошибки {err * 100:.2f}%" if err is not None else "")
                + "). Дополнительная автоматизация не даст значимого эффекта."
            ),
            alternatives=[
                TechnologyAlternative(
                    technology="none",
                    verdict="selected",
                    reason="Операция уже стабильно автоматизирована; изменения не требуются.",
                ),
                TechnologyAlternative(
                    technology="llm_assistant",
                    verdict="rejected",
                    reason="Отклонено: внедрение LLM поверх быстрого детерминированного сервиса увеличит задержку и стоимость без выигрыша в точности.",
                ),
                TechnologyAlternative(
                    technology="rpa",
                    verdict="rejected",
                    reason="Отклонено: этап уже работает как сервис/API, UI-роботизация избыточна.",
                ),
            ],
            constraints=["Сохранять текущий мониторинг SLA сервиса и автотесты интеграции."],
            risks=["Излишнее усложнение архитектуры при навязывании новых инструментов поверх рабочего сервиса."],
            is_already_automated=True,
            action_needed=False,
        )

    # Rule C: Low economic impact
    if (
        not is_service
        and proc < METHODOLOGY_THRESHOLDS["low_impact_processing_min"]
        and step_cost_rub < METHODOLOGY_THRESHOLDS["low_impact_monthly_cost_rub"]
        and (err is None or err < 0.03)
        and not has_wait_signal
    ):
        return StepRecommendation(
            step_id=sid,
            step_name=name,
            role=role,
            action_type=action_type,
            automation_policy=policy,
            facts=facts,
            signals=signals,
            recommended_technology="none",
            rationale=(
                f"Этап занимает {proc:g} мин и стоит {step_cost_rub:,.2f} ₽/мес — разработка и поддержка автоматизации не окупятся."
                .replace(",", " ")
            ),
            alternatives=[
                TechnologyAlternative(
                    technology="none",
                    verdict="selected",
                    reason="Низкий объём трудозатрат и ошибок: автоматизация нецелесообразна экономически.",
                ),
                TechnologyAlternative(
                    technology="rules_api",
                    verdict="rejected",
                    reason="Отклонено: потенциальная валовая экономия ниже порога целесообразности внедрения.",
                ),
            ],
            constraints=["Пересмотреть целесообразность только при кратном росте месячного объёма."],
            risks=["Затраты на разработку и сопровождение превысят эффект от экономии."],
            is_already_automated=False,
            action_needed=False,
        )

    # Rule D: Action Type x Description Hints x Policy Matrix
    is_legacy = _contains_any(text_blob, LEGACY_UI_HINTS)
    is_scoring = _contains_any(text_blob, SCORING_ML_HINTS)
    is_unstructured = _contains_any(text_blob, UNSTRUCTURED_TEXT_HINTS)

    tech: str
    factor: float
    rationale: str
    proc_assumption: str
    alternatives: list[TechnologyAlternative]
    risks: list[str]

    if action_type in {"data_entry", "data_lookup"}:
        if is_legacy:
            tech = "rpa"
            factor = 0.50 if policy == "allow" else 0.60
            rationale = (
                f"Этап «{name}» связан с ручной работой в интерфейсе без упоминания открытого API — "
                "целесообразна UI-роботизация (RPA) вместо дорогих доработок устаревшей системы."
            )
            proc_assumption = (
                f"Стартовая гипотеза для моделирования: RPA сокращает ручной перенос данных (коэфф. {factor}), "
                "параметр открыт для корректировки аналитиком."
            )
            alternatives = [
                _alt("rpa", "selected", "Оптимально при работе через legacy-интерфейс без API."),
                _alt("rules_api", "acceptable", "Предпочтительнее при наличии/появлении API-интеграции."),
                _alt("llm_assistant", "rejected", "Избыточно для структурированного переноса полей."),
            ]
            risks = ["Хрупкость UI-селекторов при обновлении интерфейса целевой системы."]
        else:
            tech = "rules_api"
            factor = 0.40 if policy == "allow" else 0.55
            rationale = (
                f"Структурированный ввод/поиск данных (`{action_type}`) лучше всего решается через API-интеграцию "
                "и детерминированные правила валидации без привлечения LLM."
            )
            proc_assumption = (
                f"Стартовая гипотеза для моделирования: автозаполнение и получение данных по API (коэфф. {factor}), "
                "требует проверки на пилоте."
            )
            alternatives = [
                _alt("rules_api", "selected", "Детерминированно, быстро, дёшево и предсказуемо для структурированных данных."),
                _alt("rpa", "rejected", "Менее надёжно, чем прямая API-интеграция, если доступен API."),
                _alt("llm_assistant", "rejected", "LLM не нужна для переноса и поиска структурированных полей."),
            ]
            risks = ["Зависимость от доступности и стабильности контрактов внешних/внутренних API."]

    elif action_type == "rule_check":
        tech = "rules_api"
        factor = 0.35 if policy == "allow" else 0.50
        rationale = (
            "Проверка выполняется по чётким формальным правилам: детерминированный rule-engine/API даёт "
            "100% воспроизводимость и кратно дешевле любых ML/LLM-подходов."
        )
        proc_assumption = (
            f"Стартовая гипотеза для моделирования: автоматическая проверка правил через сервис (коэфф. {factor})."
        )
        alternatives = [
            _alt("rules_api", "selected", "Идеальное совпадение для формализованных правил и сверок."),
            _alt("llm_assistant", "rejected", "Отклонено: для чётких правил LLM вносит вероятностные ошибки и лишние расходы."),
            _alt("classic_ml", "rejected", "Не требуется обучение модели там, где логика задана явными правилами."),
        ]
        risks = ["Необходимость поддерживать актуальность таблицы правил при изменении регламентов."]

    elif action_type == "notification":
        tech = "template_automation"
        factor = 0.35 if policy == "allow" else 0.55
        rationale = (
            "Стандартизированное уведомление/рассылка полностью покрывается шаблонной автоматизацией по событиям."
        )
        proc_assumption = (
            f"Стартовая гипотеза для моделирования: генерация и отправка по триггеру шаблона (коэфф. {factor})."
        )
        alternatives = [
            _alt("template_automation", "selected", "Минимальная стоимость внедрения и нулевой риск галлюцинаций."),
            _alt("llm_assistant", "rejected", "Отклонено: генерация текста через LLM для типовых уведомлений избыточна и опасна отклонениями от шаблона."),
        ]
        risks = ["Ошибки в триггерах отправки или устаревание текстов шаблонов."]

    elif action_type == "document_analysis":
        tech = "ocr_llm_human_review"
        factor = 0.50 if policy == "human_review" else 0.45
        rationale = (
            f"Неструктурированный анализ документов ({proc:g} мин"
            + (f", ошибки {err * 100:.1f}%" if err is not None else "")
            + ") оправдывает связку OCR + LLM-извлечение с обязательной валидацией человеком."
        )
        proc_assumption = (
            f"Стартовая гипотеза для моделирования: автоизвлечение полей и чек-лист для специалиста (коэфф. {factor})."
        )
        alternatives = [
            _alt("ocr_llm_human_review", "selected", "Снимает рутинный разбор сканов/документов при сохранении контроля человека."),
            _alt("rules_api", "rejected", "Чистые правила плохо работают со слабо структурированными документами."),
            _alt("manual", "acceptable", "Допустимо сохранить вручную при низком качестве сканов."),
        ]
        risks = [
            "Ошибки OCR/LLM на нестандартных или плохо отсканированных документах.",
            "Риск автоматизационной слепоты проверяющего сотрудника (необходим явный чек-лист).",
        ]

    elif action_type == "reporting":
        if is_unstructured or policy == "human_review":
            tech = "llm_assistant"
            factor = 0.55
            rationale = (
                f"Подготовка текстовых пояснений и отчёта ({proc:g} мин) ускоряется LLM-ассистентом "
                "для формирования черновика комментариев на основе подтверждённых цифр с последующей проверкой аналитиком."
            )
            proc_assumption = (
                f"Стартовая гипотеза для моделирования: LLM готовит черновик текста по цифрам, аналитик вычитывает (коэфф. {factor})."
            )
            alternatives = [
                _alt("llm_assistant", "selected", "Эффективно ускоряет подготовку текстовых комментариев по отклонениям."),
                _alt("template_automation", "acceptable", "Подходит для жёстко фиксированных табличных блоков без свободного текста."),
            ]
            risks = ["Риск неточности формулировок или искажения чисел при генерации черновика — обязательна сверка с источником."]
        else:
            tech = "template_automation"
            factor = 0.40
            rationale = "Регулярная отчётность без свободного текста эффективно автоматизируется шаблонной сборкой."
            proc_assumption = f"Стартовая гипотеза для моделирования: автосборка регулярного отчёта (коэфф. {factor})."
            alternatives = [
                _alt("template_automation", "selected", "Надёжная генерация табличной и шаблонной отчётности."),
                _alt("llm_assistant", "rejected", "Генеративный ИИ не нужен для фиксированного формата отчёта."),
            ]
            risks = ["Изменение структуры витрин данных требует обновления шаблона."]

    elif action_type == "expert_judgment":
        if is_scoring:
            tech = "classic_ml"
            factor = 0.65
            rationale = (
                "Задача оценки/скоринга на табличных признаках решается классическим ML в режиме подсказки эксперту."
            )
            proc_assumption = f"Стартовая гипотеза для моделирования: скоринговая подсказка ускоряет разбор кейса (коэфф. {factor})."
            alternatives = [
                _alt("classic_ml", "selected", "Калибруемая, интерпретируемая модель для табличных рисков/скоринга."),
                _alt("llm_assistant", "rejected", "Табличный скоринг точнее и дешевле на классическом ML."),
            ]
            risks = ["Дрейф данных и необходимость регулярной валидации качества ML-модели."]
        else:
            tech = "llm_assistant"
            factor = 0.70
            rationale = (
                "Для экспертной оценки без запрета `manual_only` LLM-ассистент помогает суммировать материалы дела для специалиста."
            )
            proc_assumption = f"Стартовая гипотеза для моделирования: подготовка краткой сводки для эксперта (коэфф. {factor})."
            alternatives = [
                _alt("llm_assistant", "selected", "Ускоряет ознакомление с контекстом при сохранении решения за человеком."),
                _alt("classic_ml", "acceptable", "Применимо при наличии размеченной истории решений."),
            ]
            risks = ["Неполнота контекста или упуск нюансов регламента при опоре только на сводку."]

    elif action_type == "approval":
        tech = "rules_api"
        factor = 0.75 if policy == "human_review" else 0.50
        rationale = (
            "Автоматическая предпроверка критериев и автомаршрутизация ускоряют подготовку согласования."
        )
        proc_assumption = f"Стартовая гипотеза для моделирования: предзаполнение карточки согласования и автопроверка лимитов (коэфф. {factor})."
        alternatives = [
            _alt("rules_api", "selected", "Быстрая проверка лимитов и полноты данных до согласования."),
            _alt("llm_assistant", "rejected", "Решения о согласовании не должны опираться на нечёткие правила."),
        ]
        risks = ["Некорректная настройка порогов маршрутизации."]

    else:  # action_type == "other"
        if is_legacy:
            tech, factor = "rpa", 0.60
        elif is_scoring:
            tech, factor = "classic_ml", 0.65
        elif is_unstructured:
            tech, factor = "llm_assistant", 0.65
        elif proc >= 3.0 or (err is not None and err >= 0.03):
            tech, factor = "rules_api", 0.60
        else:
            return StepRecommendation(
                step_id=sid,
                step_name=name,
                role=role,
                action_type=action_type,
                automation_policy=policy,
                facts=facts,
                signals=signals,
                recommended_technology="none",
                rationale="Нет явных признаков того, что автоматизация данного этапа принесёт значимый эффект.",
                alternatives=[_alt("none", "selected", "Улучшение не требуется.")],
                constraints=["Отслеживать метрики при росте нагрузки."],
                risks=["Минимальные."],
                is_already_automated=False,
                action_needed=False,
            )
        proc_assumption = f"Стартовая гипотеза для моделирования: оптимизация операции (коэфф. {factor})."
        rationale = f"На основании описания и показателей этапа предложена технология `{tech}`."
        alternatives = [_alt(tech, "selected", "Наиболее уместный вариант по контексту этапа.")]
        risks = ["Требуется уточнение деталей операции перед внедрением."]

    constraints: list[str] = []
    human_control: Optional[str] = None
    if policy == "human_review":
        human_control = _default_human_control(action_type, role)
        constraints.append(
            "Политика `human_review`: любое автоматизированное предложение или извлечение обязательно проверяется человеком."
        )
    else:
        constraints.append("Политика `allow`: автоматизация допустима без обязательного ручного подтверждения каждого кейса.")
    constraints.append("Предполагаемое сокращение времени является стартовой гипотезой и подлежит проверке на пилоте.")

    return StepRecommendation(
        step_id=sid,
        step_name=name,
        role=role,
        action_type=action_type,
        automation_policy=policy,
        facts=facts,
        signals=signals,
        recommended_technology=tech,
        rationale=rationale,
        alternatives=alternatives,
        constraints=constraints,
        risks=risks,
        human_control=human_control,
        suggested_processing_factor=factor,
        processing_assumption=proc_assumption,
        suggested_waiting_factor=suggested_wait_factor,
        waiting_assumption=waiting_assumption,
        is_already_automated=False,
        action_needed=True,
    )


def build_scenarios_from_recommendations(
    raw_process: dict[str, Any],
    recommendations: list[StepRecommendation],
    overall_verdict: str,
    comparison_context: Optional[dict[str, Any]] = None,
) -> list[ScenarioPreset]:
    """Construct schema-valid ScenarioPresets and evaluate each deterministically."""
    pid = raw_process["process_id"]
    presets: list[ScenarioPreset] = []

    def _compile_preset(key: str, label: str, description: str, scenario_dict: dict[str, Any]) -> None:
        rep, ev = evaluate_process_and_scenario(raw_process, scenario_dict, comparison_context)
        if rep.valid and ev is not None:
            presets.append(
                ScenarioPreset(
                    key=key,
                    label=label,
                    description=description,
                    scenario=scenario_dict,
                    evaluation=ev,
                )
            )

    if overall_verdict == "no_changes_needed":
        overrides = []
        for rec in recommendations:
            tech = "manual" if rec.automation_policy == "manual_only" else "none"
            overrides.append(
                {
                    "step_id": rec.step_id,
                    "technology": tech,
                    "rationale": rec.rationale,
                }
            )
        scen = {
            "scenario_id": f"S_{pid}_NO_CHANGES",
            "process_id": pid,
            "name": "Без изменений — процесс уже оптимален",
            "note": "Обоснованный вывод об отсутствии необходимости автоматизации; показатели равны As-Is.",
            "step_overrides": overrides,
        }
        _compile_preset(
            "no_changes",
            "Без изменений (Оптимально)",
            "Процесс уже работает эффективно или защищён ограничениями — вмешательство не требуется.",
            scen,
        )
        return presets

    # 1. Non-AI only
    non_ai_overrides = []
    for rec in recommendations:
        if rec.automation_policy == "manual_only":
            non_ai_overrides.append(
                {"step_id": rec.step_id, "technology": "manual", "rationale": rec.rationale}
            )
        elif rec.action_needed and rec.recommended_technology in NON_AI_TECHNOLOGIES and rec.suggested_processing_factor is not None:
            ov: dict[str, Any] = {
                "step_id": rec.step_id,
                "technology": rec.recommended_technology,
                "processing_factor": rec.suggested_processing_factor,
                "processing_assumption": rec.processing_assumption
                or "Гипотеза сокращения времени за счёт детерминированной автоматизации.",
                "rationale": rec.rationale,
            }
            if rec.automation_policy == "human_review":
                ov["human_control"] = rec.human_control or _default_human_control(rec.action_type, rec.role)
            non_ai_overrides.append(ov)
        else:
            non_ai_overrides.append(
                {
                    "step_id": rec.step_id,
                    "technology": "none",
                    "rationale": "В Non-AI сценарии этап оставлен без GenAI/ML-вмешательства.",
                }
            )

    _compile_preset(
        "non_ai_only",
        "Только Non-AI (Правила / API / RPA / Шаблоны)",
        "Показывает долю эффекта от простых детерминированных инструментов без внедрения AI/LLM.",
        {
            "scenario_id": f"S_{pid}_NON_AI",
            "process_id": pid,
            "name": "Только Non-AI автоматизация",
            "note": "Гипотетический сценарий без GenAI/ML; время ожидания не меняется.",
            "step_overrides": non_ai_overrides,
        },
    )

    # 2. Recommended hybrid (active time hypotheses only, waiting untouched)
    rec_overrides = []
    for rec in recommendations:
        if rec.automation_policy == "manual_only":
            rec_overrides.append(
                {"step_id": rec.step_id, "technology": "manual", "rationale": rec.rationale}
            )
        elif rec.action_needed and rec.suggested_processing_factor is not None:
            ov = {
                "step_id": rec.step_id,
                "technology": rec.recommended_technology,
                "processing_factor": rec.suggested_processing_factor,
                "processing_assumption": rec.processing_assumption
                or "Стартовая гипотеза сокращения активного времени.",
                "rationale": rec.rationale,
            }
            if rec.automation_policy == "human_review":
                ov["human_control"] = rec.human_control or _default_human_control(rec.action_type, rec.role)
            rec_overrides.append(ov)
        else:
            rec_overrides.append(
                {"step_id": rec.step_id, "technology": rec.recommended_technology, "rationale": rec.rationale}
            )

    _compile_preset(
        "recommended",
        "Рекомендуемый гибрид",
        "Сочетание детерминированных правил/API и точечного AI/OCR там, где это оправдано, при сохранении контроля человека.",
        {
            "scenario_id": f"S_{pid}_HYBRID",
            "process_id": pid,
            "name": "Рекомендуемый гибридный сценарий",
            "note": "Стартовые гипотезы по активному времени; ожидание оставлено равным As-Is.",
            "step_overrides": rec_overrides,
        },
    )

    # 3. Hybrid + organizational queue hypotheses
    org_overrides = copy.deepcopy(rec_overrides)
    rec_by_id = {r.step_id: r for r in recommendations}
    for ov in org_overrides:
        rec = rec_by_id[ov["step_id"]]
        if rec.suggested_waiting_factor is not None and rec.waiting_assumption:
            ov["waiting_factor"] = rec.suggested_waiting_factor
            ov["waiting_assumption"] = rec.waiting_assumption

    _compile_preset(
        "with_org_queues",
        "Гибрид + орг. гипотезы по очередям",
        "Дополнительно учитывает отдельные организационные гипотезы по снижению длительных очередей ожидания.",
        {
            "scenario_id": f"S_{pid}_HYBRID_ORG",
            "process_id": pid,
            "name": "Гибрид + организационное сокращение очередей",
            "note": "Сокращение времени ожидания задано как отдельная организационная гипотеза и не выводится автоматически из ускорения активной работы.",
            "step_overrides": org_overrides,
        },
    )

    return presets


def analyze_process_deterministic(
    raw_process: dict[str, Any],
    comparison_context: Optional[dict[str, Any]] = None,
) -> tuple[ValidationReport, Optional[AnalysisResult]]:
    """Run fully deterministic, explainable bottleneck detection and technology selection."""
    process_snapshot = copy.deepcopy(raw_process)
    report = validate_process(process_snapshot)
    if not report.valid:
        return report, None

    eff_vol = (
        comparison_context["monthly_volume"]
        if isinstance(comparison_context, dict) and comparison_context.get("monthly_volume") is not None
        else process_snapshot["monthly_volume"]
    )
    eff_rate = (
        comparison_context["hourly_cost_rub"]
        if isinstance(comparison_context, dict) and comparison_context.get("hourly_cost_rub") is not None
        else process_snapshot["hourly_cost_rub"]
    )

    as_is_bundle = calculate_kpis_exact(process_snapshot["steps"], eff_vol, Decimal(str(eff_rate)))
    total_active = float(as_is_bundle.active_minutes)
    total_waiting = float(as_is_bundle.waiting_minutes)

    recommendations: list[StepRecommendation] = []
    for step in process_snapshot["steps"]:
        step_cost = step_monthly_cost_rub(step["processing_min"], eff_vol, eff_rate)
        recommendations.append(_recommend_for_step(step, total_active, total_waiting, step_cost))

    has_tech_action = any(r.action_needed for r in recommendations)
    has_org_queue = any(any(s.code == "HIGH_WAITING_QUEUE" for s in r.signals) for r in recommendations)

    if has_tech_action:
        overall_verdict = "optimization_recommended"
        optimization_recommended = True
    elif has_org_queue:
        overall_verdict = "organizational_only"
        optimization_recommended = False
    else:
        overall_verdict = "no_changes_needed"
        optimization_recommended = False

    scenarios = build_scenarios_from_recommendations(
        process_snapshot, recommendations, overall_verdict, comparison_context
    )

    if overall_verdict == "no_changes_needed":
        summary = (
            f"Процесс «{process_snapshot['name']}» уже хорошо оптимизирован: активное время составляет "
            f"{total_active:g} мин, цикл — {float(as_is_bundle.cycle_minutes):g} мин. "
            "Автоматизация или внедрение LLM нецелесообразны — рекомендуем оставить процесс без изменений."
        )
    elif overall_verdict == "organizational_only":
        summary = (
            f"Технологическая автоматизация этапов процесса «{process_snapshot['name']}» ограничена политиками `manual_only`. "
            "Основной потенциал сокращения цикла связан с организационной оптимизацией очередей ожидания."
        )
    else:
        rec_scen = next((s for s in scenarios if s.key == "recommended"), None)
        saving_str = (
            f"Потенциальная условная валовая экономия по стартовым гипотезам — "
            f"{rec_scen.evaluation.delta.gross_labor_saving_rub_per_month:,.0f} ₽/мес "
            f"(-{rec_scen.evaluation.delta.active_reduction_percent or 0:.1f}% активного времени).".replace(",", " ")
            if rec_scen is not None
            else ""
        )
        actionable_count = sum(1 for r in recommendations if r.action_needed)
        summary = (
            f"Выявлено этапов для технологической оптимизации: {actionable_count} из {len(recommendations)}. "
            f"{saving_str} Все числовые оценки являются стартовыми гипотезами и не равны чистому ROI."
        ).strip()

    analysis = AnalysisResult(
        process_id=process_snapshot["process_id"],
        process_name=process_snapshot["name"],
        overall_verdict=overall_verdict,
        optimization_recommended=optimization_recommended,
        executive_summary=summary,
        methodology_thresholds=copy.deepcopy(METHODOLOGY_THRESHOLDS),
        step_recommendations=recommendations,
        scenarios=scenarios,
        mode_info=AnalysisModeInfo(mode="deterministic", llm_requested=False),
    )
    return report, analysis
