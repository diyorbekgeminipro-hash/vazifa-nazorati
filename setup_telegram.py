"""
One-command script to connect @H_Wcheck_bot to your live Vercel HTTPS URL:
- Sets Telegram Webhook -> <VERCEL_URL>/api/webhook
- Sets Telegram Menu Button -> <VERCEL_URL> (opens Vazifa Nazorati Mini App)
- Sets Bot Commands -> /start

Usage:
    python setup_telegram.py https://your-project.vercel.app
"""

import os
import sys

import requests
from dotenv import load_dotenv

load_dotenv()


def call_tg(token: str, method: str, payload: dict) -> dict:
    r = requests.post(
        f"https://api.telegram.org/bot{token}/{method}",
        json=payload,
        timeout=15,
    )
    return r.json()


def main() -> None:
    token = os.getenv("BOT_TOKEN", "").strip()
    if not token:
        print("Xato: .env faylida BOT_TOKEN topilmadi.")
        sys.exit(1)

    if len(sys.argv) < 2:
        print("Foydalanish: python setup_telegram.py https://sizning-loyiha.vercel.app")
        sys.exit(1)

    base_url = sys.argv[1].strip().rstrip("/")
    if not base_url.startswith("https://"):
        print("Xato: URL https:// bilan boshlanishi kerak.")
        sys.exit(1)

    webhook_url = f"{base_url}/api/webhook"
    print(f"1) Webhook o'rnatilmoqda -> {webhook_url}")
    print("   Natija:", call_tg(token, "setWebhook", {"url": webhook_url}))

    print(f"2) Mini App Menu Button o'rnatilmoqda -> {base_url}")
    print(
        "   Natija:",
        call_tg(
            token,
            "setChatMenuButton",
            {
                "menu_button": {
                    "type": "web_app",
                    "text": "Vazifa Nazorati",
                    "web_app": {"url": base_url},
                }
            },
        ),
    )

    print("3) Bot buyruqlari o'rnatilmoqda (/start)")
    print(
        "   Natija:",
        call_tg(
            token,
            "setMyCommands",
            {
                "commands": [
                    {"command": "start", "description": "Vazifa Nazorati Mini Appni ochish"}
                ]
            },
        ),
    )
    print("\n✅ Tayyor! Endi Telegramda @H_Wcheck_bot ga kirib /start bosing.")


if __name__ == "__main__":
    main()
