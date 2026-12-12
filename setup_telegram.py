"""
One-command script to connect @H_Wcheck_bot to your live HTTPS URL:
- Sets Telegram Menu Button -> <URL> (opens Vazifa Nazorati Mini App)
- Sets Bot Description & Commands (/start)
- Optionally sets Telegram Webhook -> <URL>/api/webhook (unless --menu-only is passed)

Usage:
    python setup_telegram.py https://diyorbekgeminipro-hash.github.io/vazifa-nazorati/ --menu-only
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

    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    menu_only = "--menu-only" in sys.argv[1:]

    base_url = (args[0] if args else os.getenv("WEBAPP_URL", "")).strip().rstrip("/")
    if not base_url.startswith("https://"):
        print("Xato: URL https:// bilan boshlanishi kerak.")
        sys.exit(1)

    if not menu_only:
        webhook_url = f"{base_url}/api/webhook"
        print(f"1) Webhook o'rnatilmoqda -> {webhook_url}")
        print("   Natija:", call_tg(token, "setWebhook", {"url": webhook_url}))
    else:
        print("1) Webhook o'chirilmoqda (static GitHub Pages / polling rejimi)")
        print("   Natija:", call_tg(token, "deleteWebhook", {}))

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
                    "web_app": {"url": f"{base_url}/"},
                }
            },
        ),
    )

    print("3) Bot tavsifi va buyruqlari o'rnatilmoqda")
    print(
        "   Description:",
        call_tg(
            token,
            "setMyDescription",
            {
                "description": "Vazifa Nazorati Mini App — uy vazifalarini tekshirish, statistika va Telegram hisobotlari. Pastdagi 'Vazifa Nazorati' tugmasini bosing!"
            },
        ),
    )
    print(
        "   Commands:",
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

    try:
        resp = requests.get(f"{base_url}/", timeout=15)
        print(f"4) Live URL tekshiruvi ({base_url}/): HTTP {resp.status_code}")
    except Exception as exc:
        print(f"4) Live URL tekshiruvi xato: {exc}")

    print("\nTayyor! Endi Telegramda @H_Wcheck_bot ga kirib pastdagi 'Vazifa Nazorati' tugmasini bosing.")


if __name__ == "__main__":
    main()
