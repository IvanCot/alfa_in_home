"""FastAPI application for AI Process Architect (validation, KPI calculator, analyzer, LLM, importers)."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Optional

from fastapi import Body, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .analyzer import analyze_process_deterministic
from .calculator import calculate_kpis
from .config import get_settings
from .importers import parse_csv_to_process
from .llm_adapter import (
    chat_with_process,
    enrich_analysis_with_llm,
    generate_process_from_text,
)
from .models import (
    AnalysisModeInfo,
    AnalysisResult,
    ChatMessage,
    ChatResponse,
    EvaluationResult,
    KpiMetrics,
    ValidationReport,
)
from .schemas_loader import (
    list_sample_processes,
    load_sample_process,
    load_sample_scenario,
)
from .to_be_engine import evaluate_process_and_scenario
from .validator import validate_process, validate_to_be_scenario

app = FastAPI(
    title="AI Process Architect API",
    version="0.2.0",
    description="Deterministic validation, KPI calculation, explainable optimization, and optional OpenRouter hybrid LLM.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ProcessValidationResponse(BaseModel):
    validation: ValidationReport
    as_is_kpis: Optional[KpiMetrics] = None


class ScenarioValidationRequest(BaseModel):
    process: Any
    scenario: Any


class EvaluateRequest(BaseModel):
    process: Any
    scenario: Optional[Any] = None
    comparison_context: Optional[dict[str, Any]] = None


class EvaluateResponse(BaseModel):
    validation: ValidationReport
    result: Optional[EvaluationResult] = None


class AnalyzeRequest(BaseModel):
    process: Any
    use_llm: bool = True
    api_key: Optional[str] = None
    model: Optional[str] = None
    comparison_context: Optional[dict[str, Any]] = None


class AnalyzeResponse(BaseModel):
    validation: ValidationReport
    analysis: Optional[AnalysisResult] = None


class CsvImportRequest(BaseModel):
    csv_text: str
    process_id: str = "P_CSV"
    name: str = "Импортированный процесс (CSV)"
    monthly_volume: int = Field(default=100, ge=1)
    hourly_cost_rub: float = Field(default=1200.0, ge=0)


class CsvImportResponse(BaseModel):
    validation: ValidationReport
    process: Optional[dict[str, Any]] = None
    as_is_kpis: Optional[KpiMetrics] = None


class TextImportRequest(BaseModel):
    text: str = Field(min_length=1)
    monthly_volume: int = Field(default=100, ge=1)
    hourly_cost_rub: float = Field(default=1200.0, ge=0)
    use_llm: bool = True
    api_key: Optional[str] = None
    model: Optional[str] = None


class TextImportResponse(BaseModel):
    validation: ValidationReport
    process: dict[str, Any]
    as_is_kpis: Optional[KpiMetrics] = None
    mode_info: AnalysisModeInfo


class ChatRequest(BaseModel):
    process: dict[str, Any]
    scenario: Optional[dict[str, Any]] = None
    comparison_context: Optional[dict[str, Any]] = None
    messages: list[ChatMessage]
    use_llm: bool = True
    api_key: Optional[str] = None
    model: Optional[str] = None


@app.get("/api/health")
def health() -> dict[str, Any]:
    """Return service health and whether OpenRouter LLM is configured."""
    settings = get_settings()
    return {
        "status": "ok",
        "mode": "hybrid_ready" if settings.is_llm_configured else "deterministic",
        "llm_configured": settings.is_llm_configured,
        "default_model": settings.openrouter_model,
    }


@app.get("/api/samples")
def get_samples() -> list[dict[str, Any]]:
    """List built-in synthetic sample processes."""
    return list_sample_processes()


@app.get("/api/samples/{process_id}")
def get_sample_process(process_id: str) -> dict[str, Any]:
    """Return raw sample process JSON by ID."""
    process = load_sample_process(process_id)
    if process is None:
        raise HTTPException(status_code=404, detail=f"Образец процесса '{process_id}' не найден.")
    return process


@app.get("/api/samples/{process_id}/scenario")
def get_sample_scenario(process_id: str) -> dict[str, Any]:
    """Return paired sample To-Be scenario JSON by process ID."""
    scenario = load_sample_scenario(process_id)
    if scenario is None:
        raise HTTPException(
            status_code=404,
            detail=f"Демонстрационный сценарий To-Be для '{process_id}' не найден.",
        )
    return scenario


@app.post("/api/validate-process", response_model=ProcessValidationResponse)
def api_validate_process(raw_process: Any = Body(...)) -> ProcessValidationResponse:
    """Validate an As-Is process JSON and compute As-Is KPIs if valid."""
    report = validate_process(raw_process)
    kpis: Optional[KpiMetrics] = None
    if report.valid and isinstance(raw_process, dict):
        kpis = calculate_kpis(
            raw_process["steps"],
            raw_process["monthly_volume"],
            raw_process["hourly_cost_rub"],
        )
    return ProcessValidationResponse(validation=report, as_is_kpis=kpis)


@app.post("/api/validate-scenario", response_model=ValidationReport)
def api_validate_scenario(payload: ScenarioValidationRequest) -> ValidationReport:
    """Validate a To-Be scenario against an As-Is process."""
    proc_report = validate_process(payload.process)
    if not proc_report.valid:
        return proc_report
    return validate_to_be_scenario(payload.process, payload.scenario)


@app.post("/api/evaluate", response_model=EvaluateResponse)
def api_evaluate(payload: EvaluateRequest) -> JSONResponse | EvaluateResponse:
    """Validate inputs and evaluate As-Is vs. To-Be deterministically."""
    report, result = evaluate_process_and_scenario(
        payload.process,
        payload.scenario,
        payload.comparison_context,
    )
    response_body = EvaluateResponse(validation=report, result=result)
    if not report.valid:
        return JSONResponse(status_code=422, content=response_body.model_dump())
    return response_body


@app.post("/api/analyze", response_model=AnalyzeResponse)
def api_analyze(payload: AnalyzeRequest) -> JSONResponse | AnalyzeResponse:
    """Analyze process bottlenecks, select technologies, and build validated To-Be presets."""
    report, base_analysis = analyze_process_deterministic(
        payload.process,
        comparison_context=payload.comparison_context,
    )
    if not report.valid or base_analysis is None:
        return JSONResponse(
            status_code=422,
            content=AnalyzeResponse(validation=report, analysis=None).model_dump(),
        )

    final_analysis = base_analysis
    if payload.use_llm:
        final_analysis = enrich_analysis_with_llm(
            payload.process,
            base_analysis,
            comparison_context=payload.comparison_context,
            api_key=payload.api_key,
            model=payload.model,
        )
    return AnalyzeResponse(validation=report, analysis=final_analysis)


@app.post("/api/import/csv", response_model=CsvImportResponse)
def api_import_csv(payload: CsvImportRequest) -> JSONResponse | CsvImportResponse:
    """Parse CSV text into a validated As-Is process JSON."""
    proc, report = parse_csv_to_process(
        payload.csv_text,
        process_id=payload.process_id,
        name=payload.name,
        monthly_volume=payload.monthly_volume,
        hourly_cost_rub=payload.hourly_cost_rub,
    )
    kpis: Optional[KpiMetrics] = None
    if report.valid and proc is not None:
        kpis = calculate_kpis(proc["steps"], proc["monthly_volume"], proc["hourly_cost_rub"])
        return CsvImportResponse(validation=report, process=proc, as_is_kpis=kpis)
    return JSONResponse(
        status_code=422,
        content=CsvImportResponse(validation=report, process=proc, as_is_kpis=None).model_dump(),
    )


@app.post("/api/import/text", response_model=TextImportResponse)
def api_import_text(payload: TextImportRequest) -> TextImportResponse:
    """Generate a validated As-Is process JSON from free text (LLM + deterministic fallback)."""
    proc, report, mode_info = generate_process_from_text(
        payload.text,
        monthly_volume=payload.monthly_volume,
        hourly_cost_rub=payload.hourly_cost_rub,
        use_llm=payload.use_llm,
        api_key=payload.api_key,
        model=payload.model,
    )
    kpis: Optional[KpiMetrics] = None
    if report.valid:
        kpis = calculate_kpis(proc["steps"], proc["monthly_volume"], proc["hourly_cost_rub"])
    return TextImportResponse(validation=report, process=proc, as_is_kpis=kpis, mode_info=mode_info)


@app.post("/api/chat", response_model=ChatResponse)
def api_chat(payload: ChatRequest) -> JSONResponse | ChatResponse:
    """Answer user questions grounded strictly in process data and calculated KPIs."""
    report, evaluation = evaluate_process_and_scenario(
        payload.process,
        payload.scenario,
        payload.comparison_context,
    )
    if not report.valid or evaluation is None:
        return JSONResponse(
            status_code=422,
            content={"detail": "Некорректный процесс или сценарий для чата.", "validation": report.model_dump()},
        )

    context_summary: dict[str, Any] = {
        "as_is_kpis": evaluation.as_is_kpis.model_dump(),
        "to_be_kpis": evaluation.to_be_kpis.model_dump() if payload.scenario else None,
        "delta": evaluation.delta.model_dump() if payload.scenario else None,
        "context": evaluation.context.model_dump(),
    }
    return chat_with_process(
        payload.process,
        context_summary,
        payload.messages,
        use_llm=payload.use_llm,
        api_key=payload.api_key,
        model=payload.model,
    )


FRONTEND_DIST_DIR = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if (FRONTEND_DIST_DIR / "index.html").exists():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

    @app.get("/", include_in_schema=False)
    def serve_frontend_root() -> FileResponse:
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_frontend_spa(full_path: str) -> FileResponse:
        if full_path.startswith("api/") or full_path == "api":
            raise HTTPException(status_code=404, detail="Not Found")
        candidate = FRONTEND_DIST_DIR / full_path
        if candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))
