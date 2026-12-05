"""Comprehensive verification suite covering public scenarios P01-P16, edge cases, and FastAPI API."""

from __future__ import annotations

import copy
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.app.calculator import calculate_kpis  # noqa: E402
from backend.app.main import app  # noqa: E402
from backend.app.schemas_loader import (  # noqa: E402
    load_expected_metrics,
    load_sample_process,
    load_sample_scenario,
)
from backend.app.to_be_engine import evaluate_process_and_scenario  # noqa: E402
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


@pytest.fixture
def p001_scenario() -> dict:
    data = load_sample_scenario("P001")
    assert data is not None
    return data


@pytest.fixture
def expected_metrics() -> dict:
    return load_expected_metrics()


# ---------------------------------------------------------------------------
# Public acceptance tests P01 - P16
# ---------------------------------------------------------------------------


def test_p01_import_p001_structure_and_schema(p001: dict) -> None:
    report = validate_process(p001)
    assert report.valid is True
    assert report.errors == []
    assert report.step_count == 6
    assert report.edge_count == 5


def test_p02_calculate_as_is_p001(p001: dict, expected_metrics: dict) -> None:
    exp = expected_metrics["P001_as_is"]
    kpis = calculate_kpis(p001["steps"], p001["monthly_volume"], p001["hourly_cost_rub"])
    assert kpis.active_minutes == exp["active_minutes"]
    assert kpis.waiting_minutes == exp["waiting_minutes"]
    assert kpis.cycle_minutes == exp["cycle_minutes"]
    assert kpis.monthly_labor_hours == pytest.approx(exp["monthly_labor_hours"], abs=0.01)
    assert kpis.monthly_labor_cost_rub == pytest.approx(exp["monthly_labor_cost_rub"], abs=0.01)


def test_p03_apply_scenario_p001_immutable_as_is(
    p001: dict, p001_scenario: dict, expected_metrics: dict
) -> None:
    p001_before = copy.deepcopy(p001)
    report, result = evaluate_process_and_scenario(p001, p001_scenario)

    assert report.valid is True
    assert result is not None
    # Original input is never mutated
    assert p001 == p001_before

    # Graph structure & step order preserved
    assert [s.step_id for s in result.steps] == [s["step_id"] for s in p001["steps"]]
    assert [s.next_steps for s in result.steps] == [s["next_steps"] for s in p001["steps"]]

    exp_as_is = expected_metrics["P001_as_is"]
    exp_to_be = expected_metrics["P001_to_be"]
    exp_delta = expected_metrics["P001_delta"]

    assert result.as_is_kpis.active_minutes == exp_as_is["active_minutes"]
    assert result.as_is_kpis.waiting_minutes == exp_as_is["waiting_minutes"]
    assert result.as_is_kpis.cycle_minutes == exp_as_is["cycle_minutes"]

    assert result.to_be_kpis.active_minutes == exp_to_be["active_minutes"]
    assert result.to_be_kpis.waiting_minutes == exp_to_be["waiting_minutes"]
    assert result.to_be_kpis.cycle_minutes == exp_to_be["cycle_minutes"]
    assert result.to_be_kpis.monthly_labor_hours == pytest.approx(exp_to_be["monthly_labor_hours"], abs=0.01)
    assert result.to_be_kpis.monthly_labor_cost_rub == pytest.approx(exp_to_be["monthly_labor_cost_rub"], abs=0.01)

    assert result.delta.active_saved_per_case_min == exp_delta["active_saved_per_case_min"]
    assert result.delta.cycle_saved_per_case_min == exp_delta["cycle_saved_per_case_min"]
    assert result.delta.monthly_labor_hours_saved == pytest.approx(exp_delta["monthly_labor_hours_saved"], abs=0.01)
    assert result.delta.gross_labor_saving_rub_per_month == pytest.approx(
        exp_delta["gross_labor_saving_rub_per_month"], abs=0.01
    )
    assert result.delta.active_reduction_percent == pytest.approx(exp_delta["active_reduction_percent"], abs=0.01)
    assert result.delta.cycle_reduction_percent == pytest.approx(exp_delta["cycle_reduction_percent"], abs=0.01)


def test_p04_comparison_context_volume_doubles_both(p001: dict, p001_scenario: dict) -> None:
    _, base = evaluate_process_and_scenario(p001, p001_scenario)
    _, doubled = evaluate_process_and_scenario(
        p001, p001_scenario, comparison_context={"monthly_volume": 2000}
    )
    assert base is not None and doubled is not None
    assert doubled.context.is_overridden is True
    assert doubled.context.effective_monthly_volume == 2000

    # Per-case times unchanged
    assert doubled.as_is_kpis.active_minutes == base.as_is_kpis.active_minutes
    assert doubled.as_is_kpis.cycle_minutes == base.as_is_kpis.cycle_minutes
    assert doubled.to_be_kpis.active_minutes == base.to_be_kpis.active_minutes
    assert doubled.to_be_kpis.cycle_minutes == base.to_be_kpis.cycle_minutes

    # Hours and cost doubled for both states
    assert doubled.as_is_kpis.monthly_labor_hours == pytest.approx(base.as_is_kpis.monthly_labor_hours * 2, abs=0.01)
    assert doubled.as_is_kpis.monthly_labor_cost_rub == pytest.approx(
        base.as_is_kpis.monthly_labor_cost_rub * 2, abs=0.01
    )
    assert doubled.to_be_kpis.monthly_labor_hours == pytest.approx(base.to_be_kpis.monthly_labor_hours * 2, abs=0.01)
    assert doubled.to_be_kpis.monthly_labor_cost_rub == pytest.approx(
        base.to_be_kpis.monthly_labor_cost_rub * 2, abs=0.01
    )

    # Original context can be restored
    _, restored = evaluate_process_and_scenario(p001, p001_scenario)
    assert restored is not None
    assert restored.context.is_overridden is False
    assert restored.as_is_kpis.monthly_labor_cost_rub == pytest.approx(base.as_is_kpis.monthly_labor_cost_rub, abs=0.01)


def test_p05_comparison_context_rate_scales_cost_25_percent(p001: dict, p001_scenario: dict) -> None:
    _, base = evaluate_process_and_scenario(p001, p001_scenario)
    _, scaled = evaluate_process_and_scenario(
        p001, p001_scenario, comparison_context={"hourly_cost_rub": 1500}
    )
    assert base is not None and scaled is not None
    assert scaled.context.is_overridden is True
    assert scaled.as_is_kpis.active_minutes == base.as_is_kpis.active_minutes
    assert scaled.to_be_kpis.cycle_minutes == base.to_be_kpis.cycle_minutes
    assert scaled.as_is_kpis.monthly_labor_hours == pytest.approx(base.as_is_kpis.monthly_labor_hours, abs=0.01)
    assert scaled.to_be_kpis.monthly_labor_hours == pytest.approx(base.to_be_kpis.monthly_labor_hours, abs=0.01)
    assert scaled.as_is_kpis.monthly_labor_cost_rub == pytest.approx(
        base.as_is_kpis.monthly_labor_cost_rub * 1.25, abs=0.01
    )
    assert scaled.to_be_kpis.monthly_labor_cost_rub == pytest.approx(
        base.to_be_kpis.monthly_labor_cost_rub * 1.25, abs=0.01
    )


def test_p06_negative_processing_min_rejected_with_clear_error(p001: dict) -> None:
    bad = copy.deepcopy(p001)
    bad["steps"][0]["processing_min"] = -1
    report = validate_process(bad)
    assert report.valid is False
    assert any("steps[0].processing_min" in err.path and err.code == "SCHEMA_MINIMUM" for err in report.errors)


def test_p07_unknown_next_step_rejected(p001: dict) -> None:
    bad = copy.deepcopy(p001)
    bad["steps"][0]["next_steps"] = ["s999"]
    report = validate_process(bad)
    assert report.valid is False
    assert any(err.code == "UNKNOWN_NEXT_STEP" for err in report.errors)


def test_p08_process_p002_universal_import_and_metrics(p002: dict, expected_metrics: dict) -> None:
    report, result = evaluate_process_and_scenario(p002)
    assert report.valid is True
    assert result is not None
    exp = expected_metrics["P002_as_is"]
    assert result.as_is_kpis.active_minutes == exp["active_minutes"]
    assert result.as_is_kpis.waiting_minutes == exp["waiting_minutes"]
    assert result.as_is_kpis.cycle_minutes == exp["cycle_minutes"]
    assert result.as_is_kpis.monthly_labor_hours == pytest.approx(exp["monthly_labor_hours"], abs=0.01)
    assert result.as_is_kpis.monthly_labor_cost_rub == pytest.approx(exp["monthly_labor_cost_rub"], abs=0.01)


def test_p09_process_p003_already_optimal_no_changes_allowed(p003: dict, expected_metrics: dict) -> None:
    no_change_scenario = {
        "scenario_id": "S_P003_NONE",
        "process_id": "P003",
        "name": "Без изменений — процесс уже оптимизирован",
        "step_overrides": [
            {
                "step_id": s["step_id"],
                "technology": "none" if s["automation_policy"] == "allow" else "manual",
                "rationale": "Процесс уже эффективен, дополнительная автоматизация не требуется.",
            }
            for s in p003["steps"]
        ],
    }
    report, result = evaluate_process_and_scenario(p003, no_change_scenario)
    assert report.valid is True
    assert result is not None
    exp = expected_metrics["P003_as_is"]
    assert result.as_is_kpis.active_minutes == exp["active_minutes"]
    assert result.as_is_kpis.waiting_minutes == exp["waiting_minutes"]
    assert result.as_is_kpis.cycle_minutes == exp["cycle_minutes"]
    assert result.as_is_kpis.monthly_labor_hours == pytest.approx(exp["monthly_labor_hours"], abs=0.01)
    assert result.as_is_kpis.monthly_labor_cost_rub == pytest.approx(exp["monthly_labor_cost_rub"], abs=0.01)
    assert result.delta.gross_labor_saving_rub_per_month == 0.0
    assert any(w.code == "SERVICE_ROLE_TIMING_NOTE" for w in report.warnings)


def test_p10_manual_only_blocks_automation_and_processing_reduction(p001: dict) -> None:
    # 1. Automating manual_only step s4 must fail
    bad_tech = {
        "scenario_id": "S_BAD_TECH",
        "process_id": "P001",
        "name": "Нарушение manual_only технологии",
        "step_overrides": [
            {
                "step_id": "s4",
                "technology": "llm_assistant",
                "rationale": "Попытка автоматизировать ручной этап.",
            }
        ],
    }
    r1 = validate_to_be_scenario(p001, bad_tech)
    assert r1.valid is False
    assert any(e.code == "MANUAL_ONLY_TECH_FORBIDDEN" for e in r1.errors)

    # 2. Reducing processing_min on manual_only step s4 must fail
    bad_time = {
        "scenario_id": "S_BAD_TIME",
        "process_id": "P001",
        "name": "Сокращение активного времени manual_only",
        "step_overrides": [
            {
                "step_id": "s4",
                "technology": "manual",
                "processing_min": 10,
                "processing_assumption": "Попытка сократить активное время.",
                "rationale": "Ручной этап.",
            }
        ],
    }
    r2 = validate_to_be_scenario(p001, bad_time)
    assert r2.valid is False
    assert any(e.code == "MANUAL_ONLY_PROCESSING_REDUCTION" for e in r2.errors)

    # 3. Reducing waiting_min on manual_only with explicit organizational assumption IS allowed
    ok_wait = {
        "scenario_id": "S_OK_WAIT",
        "process_id": "P001",
        "name": "Организационное сокращение очереди на manual_only",
        "step_overrides": [
            {
                "step_id": "s5",
                "technology": "manual",
                "waiting_min": 90,
                "waiting_assumption": "Выделенные слоты согласования уменьшают очередь.",
                "rationale": "Согласование остаётся полностью ручным.",
            }
        ],
    }
    r3 = validate_to_be_scenario(p001, ok_wait)
    assert r3.valid is True


def test_p11_reject_both_processing_min_and_factor(p001: dict) -> None:
    bad = {
        "scenario_id": "S_CONFLICT",
        "process_id": "P001",
        "name": "Конфликт способов задания времени",
        "step_overrides": [
            {
                "step_id": "s1",
                "technology": "rules_api",
                "processing_min": 4,
                "processing_factor": 0.5,
                "processing_assumption": "Интеграция.",
                "rationale": "API",
            }
        ],
    }
    report = validate_to_be_scenario(p001, bad)
    assert report.valid is False
    assert any(e.code == "CONFLICTING_PROCESSING_OVERRIDE" for e in report.errors)


def test_p12_factor_applied_idempotently_to_as_is_not_compounded(p001: dict) -> None:
    # s2 in P001 has original processing_min = 18
    scenario = {
        "scenario_id": "S_FACTOR",
        "process_id": "P001",
        "name": "Проверка идемпотентности множителя",
        "step_overrides": [
            {
                "step_id": "s2",
                "technology": "ocr_llm_human_review",
                "processing_factor": 0.5,
                "processing_assumption": "OCR ускоряет первичный разбор вдвое.",
                "human_control": "Специалист проверяет поля перед передачей далее.",
                "rationale": "Полуавтоматическое извлечение с контролем человека.",
            }
        ],
    }
    r1, res1 = evaluate_process_and_scenario(p001, scenario)
    r2, res2 = evaluate_process_and_scenario(p001, scenario)
    assert r1.valid and r2.valid
    assert res1 is not None and res2 is not None

    s2_1 = next(s for s in res1.steps if s.step_id == "s2")
    s2_2 = next(s for s in res2.steps if s.step_id == "s2")
    assert s2_1.as_is_processing_min == 18.0
    assert s2_1.to_be_processing_min == 9.0
    assert s2_2.to_be_processing_min == 9.0


def test_p13_unknown_duplicate_step_and_process_id_mismatch(p001: dict) -> None:
    bad = {
        "scenario_id": "S_P13",
        "process_id": "P999",
        "name": "Ошибки привязки к процессу и шагам",
        "step_overrides": [
            {"step_id": "s1", "technology": "rules_api", "rationale": "Первый."},
            {"step_id": "s1", "technology": "rpa", "rationale": "Дубль."},
            {"step_id": "s_unknown", "technology": "rules_api", "rationale": "Несуществующий шаг."},
        ],
    }
    report = validate_to_be_scenario(p001, bad)
    assert report.valid is False
    codes = {e.code for e in report.errors}
    assert "PROCESS_ID_MISMATCH" in codes
    assert "DUPLICATE_STEP_OVERRIDE" in codes
    assert "UNKNOWN_STEP_ID" in codes


def test_p14_human_review_requires_human_control_when_automated(p001: dict) -> None:
    # s2 has automation_policy == "human_review"
    bad = {
        "scenario_id": "S_NO_CTRL",
        "process_id": "P001",
        "name": "Отсутствует human_control",
        "step_overrides": [
            {
                "step_id": "s2",
                "technology": "ocr_llm_human_review",
                "rationale": "Автоматизация извлечения документов.",
            }
        ],
    }
    r_bad = validate_to_be_scenario(p001, bad)
    assert r_bad.valid is False
    assert any(e.code == "HUMAN_REVIEW_MISSING_CONTROL" for e in r_bad.errors)

    # Leaving human_review step as manual/none does NOT require human_control
    ok_manual = {
        "scenario_id": "S_MANUAL_CTRL",
        "process_id": "P001",
        "name": "Оставлено вручную",
        "step_overrides": [
            {"step_id": "s2", "technology": "none", "rationale": "Улучшение не требуется."}
        ],
    }
    assert validate_to_be_scenario(p001, ok_manual).valid is True


def test_p15_waiting_min_independent_and_requires_assumption(p001: dict) -> None:
    # Changing processing_min alone must NOT reduce waiting_min
    proc_only = {
        "scenario_id": "S_PROC_ONLY",
        "process_id": "P001",
        "name": "Только активное время",
        "step_overrides": [
            {
                "step_id": "s1",
                "technology": "rules_api",
                "processing_min": 3,
                "processing_assumption": "Автозаполнение формы.",
                "rationale": "API",
            }
        ],
    }
    rep, res = evaluate_process_and_scenario(p001, proc_only)
    assert rep.valid is True
    assert res is not None
    s1 = next(s for s in res.steps if s.step_id == "s1")
    assert s1.to_be_processing_min == 3.0
    assert s1.to_be_waiting_min == 12.0  # Unchanged!

    # Changing waiting_min without waiting_assumption must fail
    missing_wait_assump = {
        "scenario_id": "S_NO_WAIT_ASSUMP",
        "process_id": "P001",
        "name": "Нет гипотезы ожидания",
        "step_overrides": [
            {
                "step_id": "s1",
                "technology": "rules_api",
                "waiting_min": 5,
                "rationale": "API",
            }
        ],
    }
    rep_bad = validate_to_be_scenario(p001, missing_wait_assump)
    assert rep_bad.valid is False
    assert any(e.code == "MISSING_WAITING_ASSUMPTION" for e in rep_bad.errors)


def test_p16_reset_scenario_restores_exact_as_is(p001: dict, p001_scenario: dict) -> None:
    _, with_scen = evaluate_process_and_scenario(p001, p001_scenario)
    _, after_reset = evaluate_process_and_scenario(p001, None)
    assert with_scen is not None and after_reset is not None
    assert after_reset.to_be_kpis.active_minutes == after_reset.as_is_kpis.active_minutes
    assert after_reset.to_be_kpis.waiting_minutes == after_reset.as_is_kpis.waiting_minutes
    assert after_reset.delta.gross_labor_saving_rub_per_month == 0.0
    assert with_scen.as_is_kpis.active_minutes == after_reset.as_is_kpis.active_minutes


# ---------------------------------------------------------------------------
# Additional edge cases (math, schema, non-linear graphs)
# ---------------------------------------------------------------------------


def test_edge_zero_times_no_division_by_zero(p001: dict) -> None:
    zero_proc = copy.deepcopy(p001)
    for s in zero_proc["steps"]:
        s["processing_min"] = 0
        s["waiting_min"] = 0
    report, res = evaluate_process_and_scenario(zero_proc)
    assert report.valid is True
    assert res is not None
    assert res.as_is_kpis.active_minutes == 0.0
    assert res.as_is_kpis.cycle_minutes == 0.0
    assert res.delta.active_reduction_percent is None
    assert res.delta.cycle_reduction_percent is None


def test_edge_negative_delta_degradation(p001: dict) -> None:
    worse_scenario = {
        "scenario_id": "S_WORSE",
        "process_id": "P001",
        "name": "Сценарий ухудшения",
        "step_overrides": [
            {
                "step_id": "s1",
                "technology": "rpa",
                "processing_min": 14,
                "processing_assumption": "Дополнительные проверки увеличили время.",
                "rationale": "Тест отрицательной дельты.",
            }
        ],
    }
    rep, res = evaluate_process_and_scenario(p001, worse_scenario)
    assert rep.valid is True
    assert res is not None
    assert res.delta.active_saved_per_case_min == -6.0
    assert res.delta.gross_labor_saving_rub_per_month < 0
    assert res.delta.active_reduction_percent is not None
    assert res.delta.active_reduction_percent < 0


def test_edge_error_rate_optional_and_does_not_affect_cost(p001: dict) -> None:
    no_err = copy.deepcopy(p001)
    high_err = copy.deepcopy(p001)
    for s in no_err["steps"]:
        s.pop("error_rate", None)
    for s in high_err["steps"]:
        s["error_rate"] = 0.99

    r1, res1 = evaluate_process_and_scenario(no_err)
    r2, res2 = evaluate_process_and_scenario(high_err)
    assert r1.valid and r2.valid
    assert res1 is not None and res2 is not None
    assert res1.as_is_kpis.monthly_labor_hours == res2.as_is_kpis.monthly_labor_hours
    assert res1.as_is_kpis.monthly_labor_cost_rub == res2.as_is_kpis.monthly_labor_cost_rub


def test_edge_nonlinear_graphs_rejected(p001: dict) -> None:
    # Branching
    branch = copy.deepcopy(p001)
    branch["steps"][0]["next_steps"] = ["s2", "s3"]
    assert validate_process(branch).valid is False

    # Cycle back to s1
    cycle = copy.deepcopy(p001)
    cycle["steps"][-1]["next_steps"] = ["s1"]
    assert validate_process(cycle).valid is False

    # Out-of-order jump
    skip = copy.deepcopy(p001)
    skip["steps"][0]["next_steps"] = ["s3"]
    assert validate_process(skip).valid is False

    # Duplicate step_id
    dup = copy.deepcopy(p001)
    dup["steps"][1]["step_id"] = "s1"
    r_dup = validate_process(dup)
    assert r_dup.valid is False
    assert any(e.code == "DUPLICATE_STEP_ID" for e in r_dup.errors)


# ---------------------------------------------------------------------------
# FastAPI endpoint integration tests
# ---------------------------------------------------------------------------


def test_api_endpoints_integration(p001: dict, p001_scenario: dict, expected_metrics: dict) -> None:
    client = TestClient(app)

    r_health = client.get("/api/health")
    assert r_health.status_code == 200
    assert r_health.json()["status"] == "ok"

    r_samples = client.get("/api/samples")
    assert r_samples.status_code == 200
    ids = {item["process_id"] for item in r_samples.json()}
    assert {"P001", "P002", "P003"}.issubset(ids)

    r_p1 = client.get("/api/samples/P001")
    assert r_p1.status_code == 200
    assert r_p1.json()["process_id"] == "P001"

    r_val = client.post("/api/validate-process", json=p001)
    assert r_val.status_code == 200
    val_body = r_val.json()
    assert val_body["validation"]["valid"] is True
    assert val_body["as_is_kpis"]["cycle_minutes"] == expected_metrics["P001_as_is"]["cycle_minutes"]

    r_eval = client.post(
        "/api/evaluate",
        json={"process": p001, "scenario": p001_scenario},
    )
    assert r_eval.status_code == 200
    eval_body = r_eval.json()
    assert eval_body["validation"]["valid"] is True
    assert eval_body["result"]["delta"]["gross_labor_saving_rub_per_month"] == pytest.approx(
        expected_metrics["P001_delta"]["gross_labor_saving_rub_per_month"], abs=0.01
    )

    # Invalid scenario returns 422 with structured validation
    bad_scen = copy.deepcopy(p001_scenario)
    bad_scen["process_id"] = "WRONG"
    r_bad = client.post("/api/evaluate", json={"process": p001, "scenario": bad_scen})
    assert r_bad.status_code == 422
    assert r_bad.json()["validation"]["valid"] is False
