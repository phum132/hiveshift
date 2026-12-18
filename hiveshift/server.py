"""One isolated simulation per WebSocket. The browser controls playback speed."""

import asyncio
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from .engine import Simulation

app = FastAPI(title="HiveShift", docs_url=None, redoc_url=None)
ROOT = Path(__file__).resolve().parent.parent


class Command(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    op: Literal["reset", "next"]
    count: int = Field(default=100, ge=1, le=160)
    seed: int = Field(default=42, ge=0, le=999999)
    policy: Literal["nearest", "fifo"] = "nearest"
    warmup: int = Field(default=0, ge=0, le=120)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.websocket("/ws")
async def run(socket: WebSocket):
    origin = socket.headers.get("origin")
    if origin and origin not in {f"{s}://{socket.headers.get('host')}" for s in ("http", "https")}:
        await socket.close(1008)
        return
    await socket.accept()
    sim = None
    try:
        while True:
            raw = await socket.receive_text()
            try:
                cmd = Command.model_validate_json(raw)
            except ValidationError:
                await socket.send_json({"error": "Invalid command or unsupported range"})
                continue
            reset = cmd.op == "reset" or sim is None
            if reset:
                sim = Simulation(cmd.count, cmd.seed, cmd.policy)
                await asyncio.to_thread(sim.advance, cmd.warmup)
            else:
                sim.step()
            payload = sim.snapshot()
            if reset:
                payload["floor"] = sim.floor.public()
                payload["visits"] = sim.visits.tolist()
            await socket.send_json(payload)
    except WebSocketDisconnect:
        return


app.mount("/", StaticFiles(directory=ROOT / "web", html=True), name="web")
