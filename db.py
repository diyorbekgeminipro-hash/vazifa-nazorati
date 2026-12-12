import os
import secrets
import sqlite3
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

DB_PATH = Path(__file__).parent / "homework_app.db"

# Default gamification points awarded/deducted per homework status
STATUS_POINTS = {
    "+": 10,   # bajardi
    "-": 3,    # chala
    "*": -5,   # umuman yo'q
    "K": -2,   # kech qoldi
    "Y": 0,    # kelmadi
}

STATUS_LABELS = {
    "+": "Bajardi",
    "-": "Chala",
    "*": "Umuman yo'q",
    "K": "Kech qoldi",
    "Y": "Kelmadi",
}


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def generate_link_code() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(6))


def init_db() -> None:
    conn = get_conn()
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS groups (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            subject TEXT NOT NULL DEFAULT 'Chet tili',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
            full_name TEXT NOT NULL,
            gamification_points INTEGER NOT NULL DEFAULT 0,
            streak INTEGER NOT NULL DEFAULT 0,
            link_code TEXT UNIQUE NOT NULL,
            telegram_user_id INTEGER,
            parent_telegram_id INTEGER,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS lessons (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
            lesson_date TEXT NOT NULL,
            lesson_number INTEGER NOT NULL,
            subject TEXT NOT NULL,
            start_time TEXT NOT NULL,
            end_time TEXT NOT NULL,
            is_completed INTEGER NOT NULL DEFAULT 0,
            topic TEXT DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS homework_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
            status TEXT CHECK(status IN ('+', '-', '*', 'K', 'Y') OR status IS NULL),
            grade INTEGER CHECK(grade BETWEEN 1 AND 5 OR grade IS NULL),
            nurse_absent INTEGER NOT NULL DEFAULT 0,
            points_awarded INTEGER NOT NULL DEFAULT 0,
            note TEXT DEFAULT '',
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(lesson_id, student_id)
        );

        CREATE TABLE IF NOT EXISTS gamification_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
            lesson_id INTEGER REFERENCES lessons(id) ON DELETE SET NULL,
            delta INTEGER NOT NULL,
            reason TEXT NOT NULL,
            log_date TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS assignments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
            subject TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT DEFAULT '',
            due_date TEXT NOT NULL,
            bonus_points INTEGER NOT NULL DEFAULT 10,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            description TEXT DEFAULT '',
            due_date TEXT,
            reward_points INTEGER NOT NULL DEFAULT 15,
            is_done INTEGER NOT NULL DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_lessons_date ON lessons(lesson_date);
        CREATE INDEX IF NOT EXISTS idx_hw_lesson ON homework_records(lesson_id);
        CREATE INDEX IF NOT EXISTS idx_hw_student ON homework_records(student_id);
        CREATE INDEX IF NOT EXISTS idx_gami_student ON gamification_logs(student_id);
        """
    )
    conn.commit()

    # Seed realistic initial data if database is empty
    group_count = cur.execute("SELECT COUNT(*) FROM groups").fetchone()[0]
    if group_count == 0:
        seed_demo_data(conn)

    conn.close()


def seed_demo_data(conn: sqlite3.Connection) -> None:
    cur = conn.cursor()
    today = date.today()
    yesterday = today - timedelta(days=1)
    tomorrow = today + timedelta(days=1)

    # 1. Main group matching the screenshot
    cur.execute(
        "INSERT INTO groups (name, subject) VALUES (?, ?)",
        ("Guruh: Chet tili, Kichik (Iqtisodiyot 1+Iqtisodiyot 2)", "Chet tili"),
    )
    group_id = cur.lastrowid

    # 2. 11 students (top 6 directly inspired by the screenshot + 5 more to match '11 ta jami')
    students_seed = [
        ("Abdufattoyev Fathullo Xasan o'g'li", 146, 4),
        ("Ahmadaliyev Zinnur Sherzod o'g'li", 209, 7),
        ("Ahmadjonova Shahrizoda Dilshod qizi", 167, 5),
        ("Aliyeva Ma'sumaxon Asqar qizi", 119, 2),
        ("Eraliyev Akbarshoh Azizbek o'g'li", 177, 6),
        ("Fazliddinova Shahrizoda Ilhom qizi", 187, 6),
        ("G'aniyev Sardorbek Ulug'bek o'g'li", 154, 3),
        ("Karimova Madinabonu Rustam qizi", 195, 8),
        ("Mirzayev Javohirbek Baxtiyor o'g'li", 132, 2),
        ("Rahmonova Mohinur Jamshid qizi", 163, 5),
        ("Tursunov Azizbek Olimjon o'g'li", 141, 3),
    ]

    student_ids: list[int] = []
    for full_name, pts, streak in students_seed:
        code = generate_link_code()
        cur.execute(
            """
            INSERT INTO students (group_id, full_name, gamification_points, streak, link_code)
            VALUES (?, ?, ?, ?, ?)
            """,
            (group_id, full_name, pts, streak, code),
        )
        student_ids.append(cur.lastrowid)

    # 3. 5 lessons for today, yesterday, and tomorrow matching the screenshot schedule
    slots = [
        (1, "08:30", "09:15", "Present Perfect & Vocabulary"),
        (2, "09:25", "10:10", "Reading Comprehension — Unit 4"),
        (3, "10:40", "11:25", "Listening & Speaking Practice"),
        (4, "11:35", "12:20", "Grammar Exercises & Quiz"),
        (5, "12:30", "13:20", "Writing Workshop & Review"),
    ]

    today_lesson_ids: list[int] = []
    yesterday_lesson_ids: list[int] = []

    for d_obj, completed_flag in [(yesterday, 1), (today, 1), (tomorrow, 0)]:
        d_str = d_obj.isoformat()
        for num, start_t, end_t, topic in slots:
            cur.execute(
                """
                INSERT INTO lessons (group_id, lesson_date, lesson_number, subject, start_time, end_time, is_completed, topic)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (group_id, d_str, num, "Chet tili", start_t, end_t, completed_flag, topic),
            )
            if d_obj == today:
                today_lesson_ids.append(cur.lastrowid)
            elif d_obj == yesterday:
                yesterday_lesson_ids.append(cur.lastrowid)

    # 4. Seed yesterday's homework records so Student/Parent history looks rich right away
    yesterday_statuses = ["+", "+", "+", "-", "+", "+", "+", "+", "*", "+", "K"]
    for idx, sid in enumerate(student_ids):
        st = yesterday_statuses[idx]
        pts = STATUS_POINTS[st]
        cur.execute(
            """
            INSERT INTO homework_records (lesson_id, student_id, status, grade, points_awarded)
            VALUES (?, ?, ?, ?, ?)
            """,
            (yesterday_lesson_ids[0], sid, st, 5 if st == "+" else (4 if st == "-" else None), pts),
        )
        cur.execute(
            """
            INSERT INTO gamification_logs (student_id, lesson_id, delta, reason, log_date)
            VALUES (?, ?, ?, ?, ?)
            """,
            (sid, yesterday_lesson_ids[0], pts, f"Uy vazifasi: {STATUS_LABELS[st]}", yesterday.isoformat()),
        )

    # Give student #2 (Ahmadaliyev Zinnur) a +15 gamification bonus today matching the screenshot!
    cur.execute(
        """
        INSERT INTO gamification_logs (student_id, lesson_id, delta, reason, log_date)
        VALUES (?, ?, ?, ?, ?)
        """,
        (student_ids[1], today_lesson_ids[0], 15, "Darsda faol qatnashdi", today.isoformat()),
    )

    # 5. Seed homework assignments (Vazifalar tab)
    assignments_seed = [
        (
            "Workbook 42-43 betlar",
            "Present Perfect mashqlarini bajarish va 15 ta yangi so'zni yodlash.",
            tomorrow.isoformat(),
            10,
        ),
        (
            "Mini-essay: My Future Profession",
            "100-120 so'zdan iborat insho yozib kelish.",
            (today + timedelta(days=2)).isoformat(),
            15,
        ),
        (
            "Listening Unit 4 Audio",
            "Audio matnni tinglab, 10 ta savolga javob yozish.",
            (today + timedelta(days=3)).isoformat(),
            10,
        ),
    ]
    for title, desc, due, bonus in assignments_seed:
        cur.execute(
            """
            INSERT INTO assignments (group_id, subject, title, description, due_date, bonus_points)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (group_id, "Chet tili", title, desc, due, bonus),
        )

    # 6. Seed tasks / gamification quests (Topshiriqlar tab)
    tasks_seed = [
        ("Haftalik eng faol o'quvchini aniqlash", "Reyting bo'yicha top-3 o'quvchiga +20 bonus berish", today.isoformat(), 20, 0),
        ("Ota-onalarga haftalik hisobot yuborish", "Bot orqali uy vazifasi natijalarini ulashish", tomorrow.isoformat(), 10, 0),
        ("Yangi so'zlar diktanti tayyorlash", "Unit 4 lug'atidan 20 ta so'z tanlash", today.isoformat(), 15, 1),
    ]
    for title, desc, due, reward, done in tasks_seed:
        cur.execute(
            """
            INSERT INTO tasks (title, description, due_date, reward_points, is_done)
            VALUES (?, ?, ?, ?, ?)
            """,
            (title, desc, due, reward, done),
        )

    conn.commit()
