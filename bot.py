import os
import time
from datetime import date
from typing import Any

import requests
from dotenv import load_dotenv

from db import STATUS_LABELS, get_conn, init_db

load_dotenv()

BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
WEBAPP_URL = os.getenv("WEBAPP_URL", "http://127.0.0.1:8000").strip()
TEACHER_IDS = {
    int(x.strip())
    for x in os.getenv("TEACHER_TELEGRAM_IDS", "").split(",")
    if x.strip().isdigit()
}


def tg_call(method: str, payload: dict[str, Any]) -> dict[str, Any]:
    url = f"https://api.telegram.org/bot{BOT_TOKEN}/{method}"
    res = requests.post(url, json=payload, timeout=35)
    return res.json()


def setup_menu_button() -> None:
    if not WEBAPP_URL.startswith("https://"):
        return
    tg_call(
        "setChatMenuButton",
        {
            "menu_button": {
                "type": "web_app",
                "text": "Vazifa Nazorati",
                "web_app": {"url": WEBAPP_URL},
            }
        },
    )


def build_webapp_keyboard() -> dict[str, Any]:
    if WEBAPP_URL.startswith("https://"):
        return {
            "inline_keyboard": [
                [
                    {
                        "text": "📱 Vazifa Nazorati Mini Appni ochish",
                        "web_app": {"url": WEBAPP_URL},
                    }
                ]
            ]
        }
    return {
        "inline_keyboard": [
            [{"text": f"🌐 Vazifa Nazorati ({WEBAPP_URL})", "url": WEBAPP_URL}]
        ]
    }


def handle_start(chat_id: int, user: dict[str, Any]) -> None:
    uid = user.get("id")
    first_name = user.get("first_name", "Foydalanuvchi")

    conn = get_conn()
    student = conn.execute(
        "SELECT full_name, gamification_points FROM students WHERE telegram_user_id = ? OR parent_telegram_id = ?",
        (uid, uid),
    ).fetchone()
    conn.close()

    if uid in TEACHER_IDS:
        role_note = "Siz <b>O'qituvchi</b> sifatida kirdingiz. Darslar, uy vazifalari va gamifikatsiyani boshqarishingiz mumkin."
    elif student:
        role_note = (
            f"Siz <b>{student['full_name']}</b> profiliga ulangansiz.\n"
            f"🛡 Hozirgi gamifikatsiya balli: <b>{student['gamification_points']}</b>"
        )
    else:
        role_note = (
            "O'quvchi yoki ota-ona sifatida ulanish uchun o'qituvchidan olgan kodni yuboring:\n"
            "<code>/link KOD123</code>"
        )

    text = (
        f"👋 Assalomu alaykum, <b>{first_name}</b>!\n\n"
        f"<b>Wunderkind Super App — Baho va vazifa</b> botiga xush kelibsiz.\n"
        f"{role_note}\n\n"
        f"📌 Buyruqlar:\n"
        f"• /reyting — Gamifikatsiya Top-10\n"
        f"• /vazifa — Yaqin uy vazifalari\n"
        f"• /link KOD — O'quvchi profiliga ulanish"
    )
    tg_call(
        "sendMessage",
        {
            "chat_id": chat_id,
            "text": text,
            "parse_mode": "HTML",
            "reply_markup": build_webapp_keyboard(),
        },
    )


def handle_link(chat_id: int, user: dict[str, Any], args: str) -> None:
    code = args.strip().upper()
    if not code:
        tg_call(
            "sendMessage",
            {
                "chat_id": chat_id,
                "text": "Iltimos, ulanish kodini kiriting. Masalan:\n<code>/link ABC123</code>",
                "parse_mode": "HTML",
            },
        )
        return

    conn = get_conn()
    cur = conn.cursor()
    st = cur.execute("SELECT * FROM students WHERE link_code = ?", (code,)).fetchone()
    if not st:
        conn.close()
        tg_call(
            "sendMessage",
            {"chat_id": chat_id, "text": "❌ Bunday kod topilmadi. O'qituvchingizdan kodni tekshirib oling."},
        )
        return

    uid = user.get("id")
    if not st["telegram_user_id"]:
        cur.execute("UPDATE students SET telegram_user_id = ? WHERE id = ?", (uid, st["id"]))
    else:
        cur.execute("UPDATE students SET parent_telegram_id = ? WHERE id = ?", (uid, st["id"]))
    conn.commit()
    conn.close()

    tg_call(
        "sendMessage",
        {
            "chat_id": chat_id,
            "text": (
                f"✅ Muvaffaqiyatli ulandi!\n"
                f"👤 O'quvchi: <b>{st['full_name']}</b>\n"
                f"🛡 Gamifikatsiya balli: <b>{st['gamification_points']}</b>\n\n"
                f"Endi uy vazifasi va ballar haqida xabarnomalarni shu yerda olasiz."
            ),
            "parse_mode": "HTML",
            "reply_markup": build_webapp_keyboard(),
        },
    )


def handle_leaderboard(chat_id: int) -> None:
    conn = get_conn()
    rows = conn.execute(
        "SELECT full_name, gamification_points, streak FROM students ORDER BY gamification_points DESC, streak DESC LIMIT 10"
    ).fetchall()
    conn.close()

    medals = ["🥇", "🥈", "🥉"]
    lines = ["🏆 <b>Gamifikatsiya Top-10 reytingi:</b>\n"]
    for idx, r in enumerate(rows):
        prefix = medals[idx] if idx < 3 else f"{idx + 1}."
        lines.append(f"{prefix} {r['full_name']} — <b>{r['gamification_points']}</b> ball (🔥{r['streak']})")

    tg_call("sendMessage", {"chat_id": chat_id, "text": "\n".join(lines), "parse_mode": "HTML"})


def handle_assignments(chat_id: int) -> None:
    conn = get_conn()
    rows = conn.execute(
        "SELECT title, description, due_date, bonus_points FROM assignments ORDER BY due_date ASC LIMIT 5"
    ).fetchall()
    conn.close()

    if not rows:
        tg_call("sendMessage", {"chat_id": chat_id, "text": "📚 Hozircha faol uy vazifalari yo'q."})
        return

    lines = ["📚 <b>Yaqin uy vazifalari:</b>\n"]
    for r in rows:
        lines.append(f"• <b>{r['title']}</b> (+{r['bonus_points']} ball)\n  📅 Muddat: {r['due_date']}")
        if r["description"]:
            lines.append(f"  📝 {r['description']}")

    tg_call("sendMessage", {"chat_id": chat_id, "text": "\n".join(lines), "parse_mode": "HTML"})


def run_bot_polling() -> None:
    if not BOT_TOKEN:
        print("[bot] BOT_TOKEN is not set in .env — running Mini App web server only.")
        return

    init_db()
    setup_menu_button()
    print("[bot] Telegram bot polling started...")
    offset = 0
    while True:
        try:
            data = tg_call("getUpdates", {"offset": offset, "timeout": 25})
            for upd in data.get("result", []):
                offset = upd["update_id"] + 1
                msg = upd.get("message")
                if not msg or not msg.get("text"):
                    continue
                chat_id = msg["chat"]["id"]
                user = msg.get("from", {})
                text = msg["text"].strip()

                if text.startswith("/start"):
                    handle_start(chat_id, user)
                elif text.startswith("/link"):
                    handle_link(chat_id, user, text[5:])
                elif text.startswith("/reyting"):
                    handle_leaderboard(chat_id)
                elif text.startswith("/vazifa"):
                    handle_assignments(chat_id)
                else:
                    handle_start(chat_id, user)
        except Exception as exc:
            print(f"[bot] Polling error: {exc}")
            time.sleep(3)


if __name__ == "__main__":
    run_bot_polling()
