import os
import json
import requests
from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse, Response
from starlette.middleware.cors import CORSMiddleware

API_KEY = os.environ.get("SIGN_SPEAK_API_KEY", "")
API_BASE = "https://api.sign-speak.com/v1"

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

def api_headers(beta=None):
    h = {"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"}
    if beta:
        h["Sign-Speak-Beta"] = beta
    return h


@app.get("/")
async def index():
    return FileResponse("static/index.html")


@app.post("/api/realtime/secret")
async def create_realtime_secret(req: Request):
    body = await req.json()
    session_config = body.get("session", {
        "modalities": ["slr", "asr", "slg"],
        "slr": {
            "model": "iris.5.glance",
            "interim": {"model": "iris.5.glimpse"},
            "sign_activity_detection": {"enabled": True, "autotrigger": True},
            "continuous": True,
            "eagerness": "balanced"
        },
        "asr": {"model": "asr.1"},
        "slg": {"avatar": "v2-subject-1"}
    })
    beta = "slr-continuous,sign-activity-detection"
    r = requests.post(
        f"{API_BASE}/realtime/client_secrets",
        headers=api_headers(beta=beta),
        json={
            "session": session_config,
            "expires_after_seconds": 300
        }
    )
    return JSONResponse(r.json(), status_code=r.status_code)


@app.post("/api/sign/generations")
async def create_sign_generation(req: Request):
    body = await req.json()
    r = requests.post(f"{API_BASE}/sign/generations", headers=api_headers(), json=body)
    return JSONResponse(r.json(), status_code=r.status_code)


@app.get("/api/sign/generations/{gen_id}")
async def get_sign_generation(gen_id: str):
    r = requests.get(f"{API_BASE}/sign/generations/{gen_id}", headers=api_headers())
    return JSONResponse(r.json(), status_code=r.status_code)


@app.post("/api/audio/speech")
async def create_speech(req: Request):
    body = await req.json()
    r = requests.post(f"{API_BASE}/audio/speech", headers=api_headers(), json=body)
    if r.headers.get("content-type", "").startswith("audio/"):
        return Response(content=r.content, media_type=r.headers["content-type"])
    return JSONResponse(r.json(), status_code=r.status_code)


@app.get("/api/avatars")
async def list_avatars():
    r = requests.get(f"{API_BASE}/avatars", headers=api_headers())
    return JSONResponse(r.json(), status_code=r.status_code)


app.mount("/static", StaticFiles(directory="static"), name="static")
