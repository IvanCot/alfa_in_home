"""Stress tests and unseen synthetic process boundary verification."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.app.analyzer import analyze_process_deterministic  # noqa: E402
from backend.app.importers import parse_csv_to_process  # noqa: E402
from backend.app.llm_adapter import generate_process_from_text  # noqa: E402
from backend.app.schemas_loader import get_to_be_validator  # noqa: E402
from backend.app.to_be_engine import evaluate_process_and_scenario  # noqa: E402
from backend.app.validator import validate_process, validate_to_be_scenario  # noqa: E402


def test_stress_minimal_1_step_process() -> None:
    proc = {
        "process_id": "P_MIN_1",
        "name": "Одношаговый процесс",
        "monthly_volume": 200,
        "hourly_cost_rub": 1500,
        "steps": [
            {
                "step_id": "only_step",
                "name": "Сверка заявки по правилам",
                "role": "Специалист",
                "action_type": "rule_check",
                "processing_min": 10,
                "waiting_min": 5,
                "error_rate": 0.02,
                "automation_policy": "allow",
                "next_steps": [],
            }
        ],
    }
    rep = validate_process(proc)
    assert rep.valid is True
    assert rep.step_count == 1
    assert rep.edge_count == 0

    rep_a, analysis = analyze_process_deterministic(proc)
    assert rep_a.valid is True
    assert analysis is not None
    assert analysis.step_recommendations[0].recommended_technology == "rules_api"
    for preset in analysis.scenarios:
        assert validate_to_be_scenario(proc, preset.scenario).valid is True


def test_stress_maximum_30_step_process() -> None:
    steps = []
    for i in range(30):
        sid = f"s{i + 1}"
        nxt = [f"s{i + 2}"] if i < 29 else []
        steps.append(
            {
                "step_id": sid,
                "name": f"Этап цепочки {i + 1}",
                "role": "Оператор" if i % 3 != 0 else "Сервис",
                "action_type": "rule_check" if i % 2 == 0 else "data_entry",
                "processing_min": 2.5 if i % 3 != 0 else 0.5,
                "waiting_min": 4.0,
                "error_rate": 0.01,
                "automation_policy": "manual_only" if i == 29 else "allow",
                "next_steps": nxt,
            }
        )

    proc = {
        "process_id": "P_MAX_30",
        "name": "Максимальная цепочка из 30 этапов",
        "monthly_volume": 1000,
        "hourly_cost_rub": 1200,
        "steps": steps,
    }
    rep = validate_process(proc)
    assert rep.valid is True
    assert rep.step_count == 30
    assert rep.edge_count == 29

    rep_a, analysis = analyze_process_deterministic(proc)
    assert rep_a.valid is True
    assert analysis is not None
    assert len(analysis.step_recommendations) == 30
    assert analysis.step_recommendations[-1].recommended_technology == "manual"
    for preset in analysis.scenarios:
        assert validate_to_be_scenario(proc, preset.scenario).valid is True


def test_stress_zero_minute_already_optimal() -> None:
    proc = {
        "process_id": "P_ZERO_OPT",
        "name": "Мгновенный API-пайплайн",
        "monthly_volume": 5000,
        "hourly_cost_rub": 1000,
        "steps": [
            {
                "step_id": "z1",
                "name": "Приём события",
                "role": "Сервис",
                "action_type": "data_entry",
                "processing_min": 0,
                "waiting_min": 0,
                "error_rate": 0,
                "automation_policy": "allow",
                "next_steps": ["z2"],
            },
            {
                "step_id": "z2",
                "name": "Мгновенная проверка",
                "role": "Сервис",
                "action_type": "rule_check",
                "processing_min": 0,
                "waiting_min": 0,
                "error_rate": 0,
                "automation_policy": "allow",
                "next_steps": [],
            },
        ],
    }
    rep, analysis = analyze_process_deterministic(proc)
    assert rep.valid is True
    assert analysis is not None
    assert analysis.overall_verdict == "no_changes_needed"
    assert analysis.optimization_recommended is False
    assert analysis.scenarios[0].evaluation.delta.active_reduction_percent is None
    assert analysis.scenarios[0].evaluation.delta.cycle_reduction_percent is None


def test_stress_high_volume_mixed_enterprise_process() -> None:
    proc = {
        "process_id": "P_ENT_100K",
        "name": "Высоконагруженный конвейер заявок",
        "monthly_volume": 100000,
        "hourly_cost_rub": 1800,
        "steps": [
            {
                "step_id": "e1",
                "name": "Ввод данных в старую учётную форму",
                "role": "Оператор",
                "action_type": "data_entry",
                "processing_min": 6,
                "waiting_min": 4,
                "error_rate": 0.04,
                "automation_policy": "allow",
                "next_steps": ["e2"],
                "description": "Устаревшая legacy система без API, работа через GUI.",
            },
            {
                "step_id": "e2",
                "name": "Скоринг клиентского профиля",
                "role": "Риск-аналитик",
                "action_type": "expert_judgment",
                "processing_min": 9,
                "waiting_min": 25,
                "error_rate": 0.03,
                "automation_policy": "human_review",
                "next_steps": ["e3"],
                "description": "Табличный скоринг вероятности дефолта.",
            },
            {
                "step_id": "e3",
                "name": "Сверка стоп-листов",
                "role": "Специалист",
                "action_type": "rule_check",
                "processing_min": 5,
                "waiting_min": 3,
                "error_rate": 0.01,
                "automation_policy": "allow",
                "next_steps": ["e4"],
            },
            {
                "step_id": "e4",
                "name": "Финальное одобрение комитета",
                "role": "Руководитель",
                "action_type": "approval",
                "processing_min": 4,
                "waiting_min": 90,
                "error_rate": 0.005,
                "automation_policy": "manual_only",
                "next_steps": ["e5"],
            },
            {
                "step_id": "e5",
                "name": "Формирование пояснительной записки",
                "role": "Аналитик",
                "action_type": "reporting",
                "processing_min": 7,
                "waiting_min": 2,
                "error_rate": 0.06,
                "automation_policy": "human_review",
                "next_steps": ["e6"],
                "description": "Подготовка текстовых комментариев по отклонениям.",
            },
            {
                "step_id": "e6",
                "name": "Рассылка статуса заявителю",
                "role": "Оператор",
                "action_type": "notification",
                "processing_min": 3,
                "waiting_min": 1,
                "error_rate": 0.01,
                "automation_policy": "allow",
                "next_steps": [],
            },
        ],
    }

    rep, analysis = analyze_process_deterministic(proc)
    assert rep.valid is True
    assert analysis is not None
    recs = {r.step_id: r for r in analysis.step_recommendations}
    assert recs["e1"].recommended_technology == "rpa"
    assert recs["e2"].recommended_technology == "classic_ml"
    assert recs["e2"].human_control
    assert recs["e3"].recommended_technology == "rules_api"
    assert recs["e4"].recommended_technology == "manual"
    assert recs["e5"].recommended_technology == "llm_assistant"
    assert recs["e5"].human_control
    assert recs["e6"].recommended_technology == "template_automation"


def test_reproducibility_and_scenario_roundtrip() -> None:
    proc = {
        "process_id": "P_REPRO",
        "name": "Проверка воспроизводимости",
        "monthly_volume": 450,
        "hourly_cost_rub": 1350,
        "steps": [
            {
                "step_id": "r1",
                "name": "Поиск в реестре",
                "role": "Аналитик",
                "action_type": "data_lookup",
                "processing_min": 14,
                "waiting_min": 20,
                "automation_policy": "allow",
                "next_steps": ["r2"],
            },
            {
                "step_id": "r2",
                "name": "Разбор договора",
                "role": "Юрист",
                "action_type": "document_analysis",
                "processing_min": 22,
                "waiting_min": 50,
                "error_rate": 0.07,
                "automation_policy": "human_review",
                "next_steps": [],
            },
        ],
    }
    _, a1 = analyze_process_deterministic(proc)
    _, a2 = analyze_process_deterministic(proc)
    assert a1 is not None and a2 is not None
    assert a1.model_dump() == a2.model_dump()

    schema_validator = get_to_be_validator()
    for preset in a1.scenarios:
        schema_errors = list(schema_validator.iter_errors(preset.scenario))
        assert schema_errors == []
        rep, ev_recheck = evaluate_process_and_scenario(proc, preset.scenario)
        assert rep.valid is True
        assert ev_recheck is not None
        assert ev_recheck.to_be_kpis.monthly_labor_cost_rub == pytest.approx(
            preset.evaluation.to_be_kpis.monthly_labor_cost_rub, abs=0.001
        )


def test_csv_and_text_edge_errors() -> None:
    _, rep_empty = parse_csv_to_process("   ")
    assert rep_empty.valid is False
    assert rep_empty.errors[0].code == "CSV_EMPTY"

    bad_num_csv = (
        "name,role,action_type,processing_min,waiting_min,automation_policy\n"
        "Шаг,Оператор,data_entry,abc,5,allow\n"
    )
    _, rep_bad_num = parse_csv_to_process(bad_num_csv)
    assert rep_bad_num.valid is False
    assert any(e.code == "CSV_INVALID_NUMBER" for e in rep_bad_num.errors)

    proc, rep_text, _ = generate_process_from_text(
        "Приём обращения -> Проверка по правилам -> Согласование руководителем -> Уведомление",
        use_llm=False,
    )
    assert rep_text.valid is True
    assert len(proc["steps"]) == 4
