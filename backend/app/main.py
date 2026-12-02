import os
from datetime import datetime, timezone
import socketio
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from dotenv import load_dotenv

from .database import Base, engine
from .socket_manager import sio
from .routes import auth, wallet, menu, orders, admin

load_dotenv()

Base.metadata.create_all(bind=engine)

CLIENT_URL = os.getenv("CLIENT_URL", "http://localhost:5173")

fastapi_app = FastAPI(title="SpiceBox Food Retail API")

fastapi_app.add_middleware(
    CORSMiddleware,
    allow_origins=[CLIENT_URL, "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@fastapi_app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException):
    return JSONResponse(status_code=exc.status_code, content={"error": exc.detail})


@fastapi_app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError):
    first_err = exc.errors()[0] if exc.errors() else {"msg": "Validation error"}
    loc = ".".join(str(x) for x in first_err.get("loc", []) if x != "body")
    msg = f"{loc}: {first_err.get('msg')}" if loc else first_err.get("msg", "Validation error")
    return JSONResponse(status_code=400, content={"error": msg})


@fastapi_app.get("/api/health")
def health():
    return {"status": "ok", "timestamp": datetime.now(timezone.utc).isoformat()}


fastapi_app.include_router(auth.router)
fastapi_app.include_router(wallet.router)
fastapi_app.include_router(menu.router)
fastapi_app.include_router(orders.router)
fastapi_app.include_router(admin.router)

app = socketio.ASGIApp(sio, other_asgi_app=fastapi_app)
