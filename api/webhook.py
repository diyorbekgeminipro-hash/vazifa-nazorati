"""
Vercel Serverless Function: Telegram Bot Webhook for Vazifa Nazorati (@H_Wcheck_bot)
Uses Python stdlib only for instant cold-starts and zero dependency issues on Vercel.
"""

import json
import os
import urllib.request
from http.server import BaseHTTPRequestHandler


def get_webapp_url(headers) -> str:
    explicit = os.environ.get("WEBAPP_URL", "").strip().rstrip("/")
    if explicit.startswith("https://"):
        return explicit
    prod_host = os.environ.get("VERCEL_PROJECT_PRODUCTION_URL", "").strip()
    if prod_host:
        return f"https://{prod_host}"
    vercel_url = os.environ.get("VERCEL_URL", "").strip()
    if vercel_url:
        return f"https://{vercel_url}"
    host = headers.get("x-forwarded-host") or headers.get("host") or ""
    if host:
        return f"https://{host}"
    return ""


def tg_request(bot_token: str, method: str, payload: dict) -> dict:
    url = f"https://api.telegram.org/bot{bot_token}/{method}"
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.end_headers()
        info = {
            "ok": True,
            "app": "Vazifa Nazorati Telegram Webhook",
            "webapp_url": get_webapp_url(self.headers),
            "bot_token_configured": bool(os.environ.get("BOT_TOKEN", "").strip()),
        }
        self.wfile.write(json.dumps(info).encode("utf-8"))

    def do_POST(self):
        bot_token = os.environ.get("BOT_TOKEN", "").strip()
        content_length = int(self.headers.get("Content-Length", "0"))
        raw_body = self.rfile.read(content_length) if content_length > 0 else b"{}"

        try:
            update = json.loads(raw_body.decode("utf-8"))
        except Exception:
            update = {}

        if bot_token:
            message = update.get("message") or update.get("edited_message")
            if message and message.get("chat"):
                chat_id = message["chat"]["id"]
                user = message.get("from", {})
                first_name = user.get("first_name", "O'qituvchi")
                webapp_url = get_webapp_url(self.headers)

                text = (
                    f"👋 Assalomu alaykum, <b>{first_name}</b>!\n\n"
                    f"📚 <b>Vazifa Nazorati</b> — o'quvchilarning uy vazifalarini tekshirish, "
                    f"statistika yuritish va Telegram hisobot tayyorlash ilovasiga xush kelibsiz.\n\n"
                    f"👇 Quyidagi tugmani bosib Mini Appni oching:"
                )

                payload = {
                    "chat_id": chat_id,
                    "text": text,
                    "parse_mode": "HTML",
                }
                if webapp_url.startswith("https://"):
                    payload["reply_markup"] = {
                        "inline_keyboard": [
                            [
                                {
                                    "text": "📱 Vazifa Nazorati ni ochish",
                                    "web_app": {"url": webapp_url},
                                }
                            ]
                        ]
                    }

                try:
                    tg_request(bot_token, "sendMessage", payload)
                except Exception:
                    pass

        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(b'{"ok":true}')
