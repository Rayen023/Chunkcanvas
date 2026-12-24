from __future__ import annotations

import asyncio
import json
import logging
import tempfile
from collections.abc import AsyncIterator
from functools import lru_cache
from pathlib import Path

from docling.datamodel.base_models import ConversionStatus, InputFormat
from docling.datamodel.pipeline_options import (
    PdfPipelineOptions,
    VlmConvertOptions,
    VlmPipelineOptions,
)
from docling.datamodel.vlm_engine_options import ApiVlmEngineOptions, VlmEngineType
from docling.document_converter import DocumentConverter, PdfFormatOption
from docling.pipeline.vlm_pipeline import VlmPipeline
from docling_core.types.doc import DoclingDocument
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("docling-server")

app = FastAPI(title="ChunkCanvas Docling Server", version="0.4.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@lru_cache(maxsize=1)
def _local_converter() -> DocumentConverter:
    """Docling's own layout, table, and OCR models, run inside this process."""
    return DocumentConverter(
        format_options={
            InputFormat.PDF: PdfFormatOption(pipeline_options=PdfPipelineOptions())
        }
    )


def _vllm_converter(vllm_url: str, timeout: int) -> DocumentConverter:
    """The Granite Docling model, served by a separate vLLM server."""
    options = VlmPipelineOptions(
        vlm_options=VlmConvertOptions.from_preset(
            "granite_docling",
            engine_options=ApiVlmEngineOptions(
                runtime_type=VlmEngineType.API,
                url=vllm_url,
                params={"skip_special_tokens": False},
                timeout=timeout,
                concurrency=1,
            ),
        ),
        enable_remote_services=True,
    )
    return DocumentConverter(
        format_options={
            InputFormat.PDF: PdfFormatOption(
                pipeline_cls=VlmPipeline, pipeline_options=options
            )
        }
    )


def _convert(content: bytes, vllm_url: str, timeout: int) -> DoclingDocument:
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "document.pdf"
        path.write_bytes(content)
        converter = (
            _vllm_converter(vllm_url, timeout) if vllm_url else _local_converter()
        )
        result = converter.convert(path)
    if result.status != ConversionStatus.SUCCESS:
        raise RuntimeError(f"Conversion ended with status {result.status.value}")
    return result.document


async def _read_pdf(file: UploadFile) -> bytes:
    if not (file.filename or "").lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported")
    return await file.read()


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


class ParseResponse(BaseModel):
    filename: str
    markdown: str
    num_pages: int


@app.post("/docling/parse")
async def parse_document(
    file: UploadFile = File(...),
    vllm_url: str = Form("", description="Leave empty to run Docling in this server"),
    timeout: int = Form(120),
) -> ParseResponse:
    content = await _read_pdf(file)
    try:
        document = await asyncio.to_thread(_convert, content, vllm_url, timeout)
    except Exception as exc:
        logger.exception("Docling parse error")
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    return ParseResponse(
        filename=file.filename or "document.pdf",
        markdown=document.export_to_markdown(),
        num_pages=document.num_pages(),
    )


def _event(name: str, data: dict[str, object]) -> str:
    return f"event: {name}\ndata: {json.dumps(data)}\n\n"


@app.post("/docling/parse/stream")
async def parse_document_stream(
    file: UploadFile = File(...),
    vllm_url: str = Form("", description="Leave empty to run Docling in this server"),
    timeout: int = Form(120),
) -> StreamingResponse:
    content = await _read_pdf(file)

    async def events() -> AsyncIterator[str]:
        try:
            document = await asyncio.to_thread(_convert, content, vllm_url, timeout)
            total = document.num_pages()
            yield _event("progress", {"total_pages": total})
            for page in range(1, total + 1):
                markdown = document.export_to_markdown(page_no=page)
                yield _event("page_result", {"page": page, "markdown": markdown})
            yield _event(
                "complete",
                {"markdown": document.export_to_markdown(), "num_pages": total},
            )
        except Exception as exc:
            logger.exception("Docling stream parse error")
            yield _event("error", {"message": str(exc)})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
