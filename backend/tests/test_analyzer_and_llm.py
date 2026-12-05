"""Stage 2 tests: deterministic analyzer, technology matrix, adversarial LLM guardrails, importers, and API."""

from __future__ import annotations

import copy
import json
import sys
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.app.analyzer import analyze_process_deterministic  # noqa: E402
from backend.app.importers import parse_csv_to_process  # noqa: E402
from backend.app.llm_adapter import (  # noqa: E402
    chat_with_process,
    enrich_analysis_with_llm,
    generate_process_from_text,
)
from backend.app.main import app  # noqa: E402
from backend.app.models import ChatMessage  # noqa: E402
from backend.app.schemas_loader import load_sample_process  # noqa: E402
from backend.app.validator import validate_process, validate_to_be_scenario  # noqa: E402


@pytest.fixture
def p001() -> dict:
    data = load_sample_process("P001")
    assert data is not None
    return data


@pytest.fixture
def p002() -> dict:
    data = load_sample_process("P002")
    assert data is not None
    return data


@pytest.fixture
def p003() -> dict:
    data = load_sample_process("P003")
    assert data is not None
    return data


# ---------------------------------------------------------------------------
# Deterministic analyzer tests (P001, P002, P003 + unseen synthetic)
# ---------------------------------------------------------------------------


def test_deterministic_analysis_p001(p001: dict) -> None:
    report, analysis = analyze_process_deterministic(p001)
    assert report.valid is True
    assert analysis is not None
    assert analysis.overall_verdict == "optimization_recommended"
    assert analysis.optimization_recommended is True
    assert analysis.mode_info.mode == "deterministic"

    rec_by_id = {r.step_id: r for r in analysis.step_recommendations}
    assert rec_by_id["s1"].recommended_technology == "rules_api"
    assert rec_by_id["s2"].recommended_technology == "ocr_llm_human_review"
    assert rec_by_id["s2"].human_control
    assert rec_by_id["s3"].recommended_technology == "rules_api"
    assert rec_by_id["s4"].recommended_technology == "manual"
    assert rec_by_id["s5"].recommended_technology == "manual"
    assert rec_by_id["s6"].recommended_technology == "template_automation"

    preset_keys = {p.key for p in analysis.scenarios}
    assert preset_keys == {"non_ai_only", "recommended", "with_org_queues"}
    for preset in analysis.scenarios:
        assert validate_to_be_scenario(p001, preset.scenario).valid is True

    # In 'recommended', waiting time is NOT auto-reduced; only in 'with_org_queues'
    rec_p = next(p for p in analysis.scenarios if p.key == "recommended")
    org_p = next(p for p in analysis.scenarios if p.key == "with_org_queues")
    assert rec_p.evaluation.to_be_kpis.waiting_minutes == rec_p.evaluation.as_is_kpis.waiting_minutes
    assert org_p.evaluation.to_be_kpis.waiting_minutes < org_p.evaluation.as_is_kpis.waiting_minutes


def test_deterministic_analysis_p002(p002: dict) -> None:
    report, analysis = analyze_process_deterministic(p002)
    assert report.valid is True
    assert analysis is not None
    assert analysis.overall_verdict == "optimization_recommended"

    rec_by_id = {r.step_id: r for r in analysis.step_recommendations}
    assert rec_by_id["s1"].recommended_technology == "rules_api"
    assert rec_by_id["s2"].recommended_technology == "rules_api"
    assert rec_by_id["s3"].recommended_technology == "llm_assistant"
    assert rec_by_id["s3"].human_control
    assert rec_by_id["s4"].recommended_technology == "manual"
    assert any(sig.code == "HIGH_WAITING_QUEUE" for sig in rec_by_id["s4"].signals)
    assert rec_by_id["s5"].recommended_technology == "template_automation"


def test_deterministic_analysis_p003_already_optimal(p003: dict) -> None:
    report, analysis = analyze_process_deterministic(p003)
    assert report.valid is True
    assert analysis is not None
    assert analysis.overall_verdict == "no_changes_needed"
    assert analysis.optimization_recommended is False
    assert len(analysis.scenarios) == 1
    assert analysis.scenarios[0].key == "no_changes"
    assert analysis.scenarios[0].evaluation.delta.gross_labor_saving_rub_per_month == 0.0
    assert analysis.scenarios[0].evaluation.delta.active_saved_per_case_min == 0.0


def test_unseen_synthetic_processes_hints_and_all_manual_only() -> None:
    unseen_proc = {
        "process_id": "P_UNSEEN",
        "name": "Синтетический процесс с legacy и скорингом",
        "monthly_volume": 500,
        "hourly_cost_rub": 1500,
        "steps": [
            {
                "step_id": "u1",
                "name": "Перенос данных в учётную систему",
                "role": "Оператор",
                "action_type": "data_entry",
                "processing_min": 12,
                "waiting_min": 5,
                "error_rate": 0.04,
                "automation_policy": "allow",
                "next_steps": ["u2"],
                "description": "Устаревшая legacy система без API, ввод только через GUI.",
            },
            {
                "step_id": "u2",
                "name": "Скоринг кредитной вероятности",
                "role": "Аналитик",
                "action_type": "expert_judgment",
                "processing_min": 16,
                "waiting_min": 10,
                "error_rate": 0.03,
                "automation_policy": "human_review",
                "next_steps": [],
                "description": "Вероятностный скоринг по табличным параметрам.",
            },
        ],
    }
    rep, analysis = analyze_process_deterministic(unseen_proc)
    assert rep.valid is True
    assert analysis is not None
    recs = {r.step_id: r for r in analysis.step_recommendations}
    assert recs["u1"].recommended_technology == "rpa"
    assert recs["u2"].recommended_technology == "classic_ml"
    assert recs["u2"].human_control

    all_manual = copy.deepcopy(unseen_proc)
    all_manual["process_id"] = "P_ALL_MANUAL"
    for s in all_manual["steps"]:
        s["automation_policy"] = "manual_only"
        s["waiting_min"] = 90
    rep2, analysis2 = analyze_process_deterministic(all_manual)
    assert rep2.valid is True
    assert analysis2 is not None
    assert analysis2.overall_verdict == "organizational_only"
    assert analysis2.optimization_recommended is False
    assert all(r.recommended_technology == "manual" for r in analysis2.step_recommendations)


# ---------------------------------------------------------------------------
# Adversarial mocked LLM guardrail tests & fallback tests
# ---------------------------------------------------------------------------


def test_llm_guardrails_block_manual_only_and_restore_human_control(p001: dict) -> None:
    _, base = analyze_process_deterministic(p001)
    assert base is not None

    malicious_llm_json = json.dumps(
        {
            "executive_summary": "Тестовое резюме от LLM.",
            "steps": [
                {
                    "step_id": "s2",
                    "technology": "ocr_llm_human_review",
                    "rationale": "OCR ускорит разбор документов.",
                    "human_control": "",  # Omitted intentionally!
                    "risks": ["Ошибки OCR"],
                },
                {
                    "step_id": "s4",
                    "technology": "llm_assistant",  # Forbidden by manual_only!
                    "rationale": "Заменим риск-менеджера на LLM.",
                    "risks": ["Галлюцинации"],
                },
            ],
        },
        ensure_ascii=False,
    )

    with patch("backend.app.llm_adapter._call_openrouter", return_value=(malicious_llm_json, None)):
        enriched = enrich_analysis_with_llm(p001, base, api_key="fake-key", model="test-model")

    assert enriched.mode_info.mode == "hybrid_llm"
    recs = {r.step_id: r for r in enriched.step_recommendations}
    assert recs["s4"].recommended_technology == "manual"
    assert recs["s2"].human_control  # Restored by guardrail
    assert any("s4" in g and "manual_only" in g for g in enriched.mode_info.guardrails_triggered)
    assert any("s2" in g and "human_control" in g for g in enriched.mode_info.guardrails_triggered)
    for preset in enriched.scenarios:
        assert validate_to_be_scenario(p001, preset.scenario).valid is True


def test_llm_guardrail_blocks_automation_on_optimal_p003(p003: dict) -> None:
    _, base = analyze_process_deterministic(p003)
    assert base is not None

    over_eager_json = json.dumps(
        {
            "executive_summary": "Попробуем добавить LLM везде.",
            "steps": [
                {
                    "step_id": "s1",
                    "technology": "llm_assistant",
                    "rationale": "Подключим LLM.",
                }
            ],
        },
        ensure_ascii=False,
    )
    with patch("backend.app.llm_adapter._call_openrouter", return_value=(over_eager_json, None)):
        enriched = enrich_analysis_with_llm(p003, base, api_key="fake-key", model="test-model")

    recs = {r.step_id: r for r in enriched.step_recommendations}
    assert recs["s1"].recommended_technology == "none"
    assert any("оптимальный процесс" in g for g in enriched.mode_info.guardrails_triggered)


def test_llm_network_failure_falls_back_to_deterministic(p001: dict) -> None:
    _, base = analyze_process_deterministic(p001)
    assert base is not None

    with patch(
        "backend.app.llm_adapter._call_openrouter",
        return_value=(None, "Таймаут обращения к OpenRouter (20 сек)."),
    ):
        res = enrich_analysis_with_llm(p001, base, api_key="fake-key", model="test-model")

    assert res.mode_info.mode == "deterministic"
    assert res.mode_info.llm_requested is True
    assert res.mode_info.fallback_reason is not None and "Таймаут" in res.mode_info.fallback_reason


# ---------------------------------------------------------------------------
# CSV & Text importers + FastAPI routes (offline-safe use_llm=False)
# ---------------------------------------------------------------------------


def test_csv_importer_semicolon_and_comma() -> None:
    csv_semicolon = (
        "step_id;name;role;action_type;processing_min;waiting_min;error_rate;automation_policy;description\n"
        "s1;Регистрация заявки;Оператор;data_entry;8;10;0,03;allow;Ввод данных\n"
        "s2;Проверка правил;Специалист;rule_check;12;5;0,02;allow;Сверка\n"
        "s3;Утверждение;Руководитель;approval;10;60;0,01;manual_only;Финальная подпись\n"
    )
    proc, report = parse_csv_to_process(csv_semicolon, process_id="P_CSV_TEST")
    assert report.valid is True
    assert proc is not None
    assert len(proc["steps"]) == 3
    assert proc["steps"][0]["next_steps"] == ["s2"]
    assert proc["steps"][2]["next_steps"] == []


def test_text_importer_deterministic_produces_valid_linear_process() -> None:
    text = (
        "1. Регистрация обращения клиента (5 мин)\n"
        "2. Проверка комплекта документов (15 мин)\n"
        "3. Согласование руководителем (10 мин)\n"
        "4. Отправка уведомления заявителю (3 мин)"
    )
    proc, report, mode_info = generate_process_from_text(text, use_llm=False)
    assert report.valid is True
    assert validate_process(proc).valid is True
    assert mode_info.mode == "deterministic"
    assert len(proc["steps"]) == 4
    assert proc["steps"][2]["automation_policy"] == "manual_only"


def test_stage2_api_endpoints_offline(p001: dict) -> None:
    client = TestClient(app)

    r_health = client.get("/api/health")
    assert r_health.status_code == 200
    assert "llm_configured" in r_health.json()

    r_analyze = client.post("/api/analyze", json={"process": p001, "use_llm": False})
    assert r_analyze.status_code == 200
    body = r_analyze.json()
    assert body["validation"]["valid"] is True
    assert body["analysis"]["overall_verdict"] == "optimization_recommended"
    assert body["analysis"]["mode_info"]["mode"] == "deterministic"

    csv_text = (
        "name,role,action_type,processing_min,waiting_min,automation_policy\n"
        "Ввод,Оператор,data_entry,6,4,allow\n"
        "Уведомление,Оператор,notification,3,2,allow\n"
    )
    r_csv = client.post("/api/import/csv", json={"csv_text": csv_text})
    assert r_csv.status_code == 200
    assert r_csv.json()["validation"]["valid"] is True
    assert r_csv.json()["as_is_kpis"]["active_minutes"] == 9.0

    r_text = client.post(
        "/api/import/text",
        json={"text": "Приём заявки -> Проверка -> Уведомление", "use_llm": False},
    )
    assert r_text.status_code == 200
    assert r_text.json()["validation"]["valid"] is True

    r_chat = client.post(
        "/api/chat",
        json={
            "process": p001,
            "messages": [{"role": "user", "content": "Какой этап самый долгий?"}],
            "use_llm": False,
        },
    )
    assert r_chat.status_code == 200
    chat_body = r_chat.json()
    assert "68" in chat_body["reply"]
    assert chat_body["mode_info"]["mode"] == "deterministic"


def test_chat_deterministic_helper(p001: dict) -> None:
    resp = chat_with_process(
        p001,
        {"as_is_kpis": {"active_minutes": 68, "waiting_minutes": 245, "cycle_minutes": 313, "monthly_labor_cost_rub": 1360000}},
        [ChatMessage(role="user", content="Какие ограничения?")],
        use_llm=False,
    )
    assert resp.mode_info.mode == "deterministic"
    assert "manual_only" in resp.reply
