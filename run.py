import os
import threading

import uvicorn
from dotenv import load_dotenv

from bot import run_bot_polling
from db import init_db

load_dotenv()


def main() -> None:
    init_db()

    # Start Telegram bot polling in background if BOT_TOKEN is configured
    if os.getenv("BOT_TOKEN", "").strip():
        bot_thread = threading.Thread(target=run_bot_polling, daemon=True)
        bot_thread.start()
    else:
        print("[info] BOT_TOKEN topilmadi — Mini App lokal brauzer rejimida ishga tushmoqda.")

    host = os.getenv("HOST", "127.0.0.1")
    port = int(os.getenv("PORT", "8000"))
    print(f"[info] Mini App manzili: http://{host}:{port}")
    uvicorn.run("app:app", host=host, port=port, reload=False)


if __name__ == "__main__":
    main()
