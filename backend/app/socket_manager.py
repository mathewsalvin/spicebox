import os
import socketio
from .auth_utils import decode_token

CLIENT_URL = os.getenv("CLIENT_URL", "http://localhost:5173")

sio = socketio.AsyncServer(
    async_mode="asgi",
    cors_allowed_origins=[CLIENT_URL, "http://localhost:5173"],
)


@sio.event
async def connect(sid, environ, auth):
    token = None
    if isinstance(auth, dict):
        token = auth.get("token")
    if not token:
        auth_header = environ.get("HTTP_AUTHORIZATION", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]

    if token:
        payload = decode_token(token)
        if payload:
            user_id = payload.get("userId")
            role = payload.get("role")
            if user_id:
                await sio.enter_room(sid, f"user:{user_id}")
            if role == "ADMIN":
                await sio.enter_room(sid, "admin")


@sio.event
async def disconnect(sid):
    pass
