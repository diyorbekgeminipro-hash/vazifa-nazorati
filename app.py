import hashlib
import hmac
import json
import os
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Optional
from urllib.parse import parse_qsl

import requests
from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from db import (
    STATUS_LABELS,
    STATUS_POINTS,
    generate_link_code,
    get_conn,
    init_db,
)

load_dotenv()

BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
TEACHER_IDS: set[int] = {
    int(x.strip())
    for x in os.getenv("TEACHER_TELEGRAM_IDS", "").split(",")
    if x.strip().isdigit()
}

init_db()

app = FastAPI(title="Wunderkind Homework & Gamification Mini App")

STATIC_DIR = Path(__file__).parent / "static"
STATIC_DIR.mkdir(exist_ok=True)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


# ---------------------------------------------------------------------------
# Telegram WebApp initData verification & notifications
# ---------------------------------------------------------------------------
def parse_telegram_user(init_data: Optional[str]) -> Optional[dict[str, Any]]:
    if not init_data:
        return None
    try:
        parsed = dict(parse_qsl(init_data, keep_blank_values=True))
        if BOT_TOKEN and "hash" in parsed:
            received_hash = parsed.pop("hash")
            data_check_string = "\n".join(
                f"{k}={v}" for k, v in sorted(parsed.items())
            )
            secret_key = hmac.new(
                b"WebAppData", BOT_TOKEN.encode("utf-8"), hashlib.sha256
            ).digest()
            calc_hash = hmac.new(
                secret_key, data_check_string.encode("utf-8"), hashlib.sha256
            ).hexdigest()
            if not hmac.compare_digest(calc_hash, received_hash):
                return None
        user_raw = parsed.get("user")
        if user_raw:
            return json.loads(user_raw)
    except Exception:
        return None
    return None


def send_telegram_message(chat_id: int, text: str) -> None:
    if not BOT_TOKEN or not chat_id:
        return
    try:
        requests.post(
            f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage",
            json={"chat_id": chat_id, "text": text, "parse_mode": "HTML"},
            timeout=5,
        )
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Pydantic Models
# ---------------------------------------------------------------------------
class HomeworkEntryIn(BaseModel):
    student_id: int
    status: Optional[str] = None  # '+', '-', '*', 'K', 'Y', or None
    grade: Optional[int] = Field(default=None, ge=1, le=5)
    nurse_absent: bool = False
    note: str = ""


class SaveLessonPayload(BaseModel):
    records: list[HomeworkEntryIn]
    notify_parents: bool = True


class GamificationAdjustPayload(BaseModel):
    delta: int
    reason: str = "Qo'shimcha ball"
    lesson_id: Optional[int] = None


class CreateStudentPayload(BaseModel):
    group_id: int
    full_name: str
    gamification_points: int = 0


class BulkStudentsPayload(BaseModel):
    group_id: int
    names_text: str


class CreateLessonPayload(BaseModel):
    group_id: int
    lesson_date: str
    lesson_number: int = 1
    subject: str = "Chet tili"
    start_time: str = "08:30"
    end_time: str = "09:15"
    topic: str = ""


class CreateAssignmentPayload(BaseModel):
    group_id: int
    subject: str = "Chet tili"
    title: str
    description: str = ""
    due_date: str
    bonus_points: int = 10


class CreateTaskPayload(BaseModel):
    title: str
    description: str = ""
    due_date: Optional[str] = None
    reward_points: int = 15


class ToggleTaskPayload(BaseModel):
    is_done: bool


# ---------------------------------------------------------------------------
# Frontend entry (Vazifa Nazorati Mini App at root)
# ---------------------------------------------------------------------------
ROOT_DIR = Path(__file__).parent


@app.get("/")
def serve_index():
    return FileResponse(ROOT_DIR / "index.html")


@app.get("/app.js")
def serve_app_js():
    return FileResponse(ROOT_DIR / "app.js", media_type="application/javascript")


@app.get("/storage.js")
def serve_storage_js():
    return FileResponse(ROOT_DIR / "storage.js", media_type="application/javascript")


@app.get("/styles.css")
def serve_styles_css():
    return FileResponse(ROOT_DIR / "styles.css", media_type="text/css")


# ---------------------------------------------------------------------------
# Bootstrap & Auth Role Detection
# ---------------------------------------------------------------------------
@app.get("/api/bootstrap")
def api_bootstrap(
    x_telegram_init_data: Optional[str] = Header(default=None),
):
    conn = get_conn()
    cur = conn.cursor()

    tg_user = parse_telegram_user(x_telegram_init_data)
    detected_role = "teacher"
    linked_student_id: Optional[int] = None
    can_switch_role = True

    if tg_user and tg_user.get("id"):
        uid = int(tg_user["id"])
        if TEACHER_IDS:
            if uid in TEACHER_IDS:
                detected_role = "teacher"
                can_switch_role = True
            else:
                row = cur.execute(
                    """
                    SELECT id FROM students
                    WHERE telegram_user_id = ? OR parent_telegram_id = ?
                    LIMIT 1
                    """,
                    (uid, uid),
                ).fetchone()
                if row:
                    detected_role = "student"
                    linked_student_id = row["id"]
                    can_switch_role = False

    groups = [
        dict(r) for r in cur.execute("SELECT * FROM groups ORDER BY id").fetchall()
    ]
    students = [
        dict(r)
        for r in cur.execute(
            "SELECT * FROM students ORDER BY full_name COLLATE NOCASE"
        ).fetchall()
    ]

    today_str = date.today().isoformat()
    today_lessons = cur.execute(
        "SELECT COUNT(*) as total, SUM(is_completed) as done FROM lessons WHERE lesson_date = ?",
        (today_str,),
    ).fetchone()

    today_hw_done = cur.execute(
        """
        SELECT COUNT(*) FROM homework_records hr
        JOIN lessons l ON l.id = hr.lesson_id
        WHERE l.lesson_date = ? AND hr.status = '+'
        """,
        (today_str,),
    ).fetchone()[0]

    conn.close()
    return {
        "today": today_str,
        "role": detected_role,
        "can_switch_role": can_switch_role,
        "linked_student_id": linked_student_id,
        "telegram_user": tg_user,
        "bot_connected": bool(BOT_TOKEN),
        "status_points": STATUS_POINTS,
        "status_labels": STATUS_LABELS,
        "groups": groups,
        "students": students,
        "summary": {
            "total_students": len(students),
            "today_lessons_total": today_lessons["total"] or 0,
            "today_lessons_done": today_lessons["done"] or 0,
            "today_hw_done": today_hw_done,
        },
    }


# ---------------------------------------------------------------------------
# Lessons & Jurnal Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/lessons")
def api_get_lessons(lesson_date: Optional[str] = Query(default=None, alias="date")):
    target_date = lesson_date or date.today().isoformat()
    conn = get_conn()
    cur = conn.cursor()
    rows = cur.execute(
        """
        SELECT l.*, g.name AS group_name,
               (SELECT COUNT(*) FROM students s WHERE s.group_id = l.group_id) AS student_count,
               (SELECT COUNT(*) FROM homework_records hr WHERE hr.lesson_id = l.id AND hr.status IS NOT NULL) AS marked_count
        FROM lessons l
        JOIN groups g ON g.id = l.group_id
        WHERE l.lesson_date = ?
        ORDER BY l.lesson_number ASC, l.start_time ASC
        """,
        (target_date,),
    ).fetchall()
    conn.close()
    return {"date": target_date, "lessons": [dict(r) for r in rows]}


@app.post("/api/lessons")
def api_create_lesson(payload: CreateLessonPayload):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO lessons (group_id, lesson_date, lesson_number, subject, start_time, end_time, topic)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            payload.group_id,
            payload.lesson_date,
            payload.lesson_number,
            payload.subject,
            payload.start_time,
            payload.end_time,
            payload.topic,
        ),
    )
    lesson_id = cur.lastrowid
    conn.commit()
    conn.close()
    return {"id": lesson_id, "ok": True}


@app.get("/api/lessons/{lesson_id}")
def api_get_lesson_detail(lesson_id: int):
    conn = get_conn()
    cur = conn.cursor()

    lesson = cur.execute(
        """
        SELECT l.*, g.name AS group_name
        FROM lessons l
        JOIN groups g ON g.id = l.group_id
        WHERE l.id = ?
        """,
        (lesson_id,),
    ).fetchone()
    if not lesson:
        conn.close()
        raise HTTPException(status_code=404, detail="Dars topilmadi")

    students = cur.execute(
        """
        SELECT s.*,
               hr.status,
               hr.grade,
               COALESCE(hr.nurse_absent, 0) AS nurse_absent,
               COALESCE(hr.points_awarded, 0) AS hw_points_awarded,
               COALESCE(hr.note, '') AS note,
               COALESCE((
                   SELECT SUM(gl.delta)
                   FROM gamification_logs gl
                   WHERE gl.student_id = s.id AND gl.log_date = ?
               ), 0) AS today_delta
        FROM students s
        LEFT JOIN homework_records hr
               ON hr.student_id = s.id AND hr.lesson_id = ?
        WHERE s.group_id = ?
        ORDER BY s.full_name COLLATE NOCASE
        """,
        (lesson["lesson_date"], lesson_id, lesson["group_id"]),
    ).fetchall()

    conn.close()
    student_list = [dict(r) for r in students]
    stats = {
        "nurse_absent_count": sum(1 for s in student_list if s["nurse_absent"]),
        "total_students": len(student_list),
        "graded_count": sum(1 for s in student_list if s["grade"] is not None),
        "homework_marked_count": sum(1 for s in student_list if s["status"] is not None),
    }

    return {"lesson": dict(lesson), "students": student_list, "stats": stats}


@app.post("/api/lessons/{lesson_id}/save")
def api_save_lesson(lesson_id: int, payload: SaveLessonPayload):
    conn = get_conn()
    cur = conn.cursor()

    lesson = cur.execute("SELECT * FROM lessons WHERE id = ?", (lesson_id,)).fetchone()
    if not lesson:
        conn.close()
        raise HTTPException(status_code=404, detail="Dars topilmadi")

    notifications: list[tuple[int, str]] = []

    for rec in payload.records:
        if rec.status is not None and rec.status not in STATUS_POINTS:
            continue

        prev = cur.execute(
            "SELECT * FROM homework_records WHERE lesson_id = ? AND student_id = ?",
            (lesson_id, rec.student_id),
        ).fetchone()

        prev_points = prev["points_awarded"] if prev else 0
        new_points = STATUS_POINTS.get(rec.status, 0) if rec.status else 0
        delta = new_points - prev_points

        cur.execute(
            """
            INSERT INTO homework_records (lesson_id, student_id, status, grade, nurse_absent, points_awarded, note, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(lesson_id, student_id) DO UPDATE SET
                status = excluded.status,
                grade = excluded.grade,
                nurse_absent = excluded.nurse_absent,
                points_awarded = excluded.points_awarded,
                note = excluded.note,
                updated_at = CURRENT_TIMESTAMP
            """,
            (
                lesson_id,
                rec.student_id,
                rec.status,
                rec.grade,
                1 if rec.nurse_absent else 0,
                new_points,
                rec.note,
            ),
        )

        if delta != 0:
            cur.execute(
                """
                UPDATE students
                SET gamification_points = MAX(0, gamification_points + ?)
                WHERE id = ?
                """,
                (delta, rec.student_id),
            )
            reason = (
                f"Uy vazifasi ({lesson['lesson_number']}-dars): {STATUS_LABELS[rec.status]}"
                if rec.status
                else f"Uy vazifasi bekor qilindi ({lesson['lesson_number']}-dars)"
            )
            cur.execute(
                """
                INSERT INTO gamification_logs (student_id, lesson_id, delta, reason, log_date)
                VALUES (?, ?, ?, ?, ?)
                """,
                (rec.student_id, lesson_id, delta, reason, lesson["lesson_date"]),
            )

        # Update streak if newly marked '+'
        if rec.status == "+" and (not prev or prev["status"] != "+"):
            cur.execute(
                "UPDATE students SET streak = streak + 1 WHERE id = ?",
                (rec.student_id,),
            )
        elif rec.status in ("*", "Y") and (not prev or prev["status"] != rec.status):
            cur.execute(
                "UPDATE students SET streak = 0 WHERE id = ?",
                (rec.student_id,),
            )

        # Prepare Telegram notification if linked
        if payload.notify_parents and rec.status and (not prev or prev["status"] != rec.status):
            st_row = cur.execute(
                "SELECT full_name, gamification_points, telegram_user_id, parent_telegram_id FROM students WHERE id = ?",
                (rec.student_id,),
            ).fetchone()
            if st_row:
                sign = "+" if new_points > 0 else ""
                msg = (
                    f"📚 <b>{lesson['subject']} ({lesson['lesson_number']}-dars)</b>\n"
                    f"👤 O'quvchi: {st_row['full_name']}\n"
                    f"✅ Uy vazifasi: <b>{STATUS_LABELS[rec.status]}</b> ({rec.status})\n"
                    f"🛡 Gamifikatsiya: <b>{st_row['gamification_points']}</b> ({sign}{new_points} ball)"
                )
                for target_chat in {st_row["telegram_user_id"], st_row["parent_telegram_id"]}:
                    if target_chat:
                        notifications.append((target_chat, msg))

    # Automatically mark lesson as "O'tildi" on save (matches screenshot note)
    cur.execute("UPDATE lessons SET is_completed = 1 WHERE id = ?", (lesson_id,))
    conn.commit()
    conn.close()

    for chat_id, text in notifications:
        send_telegram_message(chat_id, text)

    return {"ok": True, "lesson_id": lesson_id, "is_completed": 1}


# ---------------------------------------------------------------------------
# Gamification & Students Endpoints
# ---------------------------------------------------------------------------
@app.post("/api/students/{student_id}/gamification")
def api_adjust_gamification(student_id: int, payload: GamificationAdjustPayload):
    if payload.delta == 0:
        raise HTTPException(status_code=400, detail="Ball 0 bo'lmasligi kerak")

    conn = get_conn()
    cur = conn.cursor()
    st = cur.execute("SELECT * FROM students WHERE id = ?", (student_id,)).fetchone()
    if not st:
        conn.close()
        raise HTTPException(status_code=404, detail="O'quvchi topilmadi")

    new_total = max(0, st["gamification_points"] + payload.delta)
    today_str = date.today().isoformat()

    cur.execute(
        "UPDATE students SET gamification_points = ? WHERE id = ?",
        (new_total, student_id),
    )
    cur.execute(
        """
        INSERT INTO gamification_logs (student_id, lesson_id, delta, reason, log_date)
        VALUES (?, ?, ?, ?, ?)
        """,
        (student_id, payload.lesson_id, payload.delta, payload.reason, today_str),
    )
    conn.commit()
    conn.close()

    # Notify linked student/parent via Telegram if connected
    sign = "+" if payload.delta > 0 else ""
    msg = (
        f"🛡 <b>Gamifikatsiya yangilandi!</b>\n"
        f"👤 {st['full_name']}\n"
        f"⭐ O'zgarish: <b>{sign}{payload.delta} ball</b> ({payload.reason})\n"
        f"🏆 Jami ball: <b>{new_total}</b>"
    )
    for target_chat in {st["telegram_user_id"], st["parent_telegram_id"]}:
        if target_chat:
            send_telegram_message(target_chat, msg)

    return {
        "ok": True,
        "student_id": student_id,
        "gamification_points": new_total,
        "delta": payload.delta,
    }


@app.post("/api/students")
def api_create_student(payload: CreateStudentPayload):
    name = payload.full_name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Ism bo'sh bo'lmasligi kerak")
    conn = get_conn()
    cur = conn.cursor()
    code = generate_link_code()
    cur.execute(
        """
        INSERT INTO students (group_id, full_name, gamification_points, link_code)
        VALUES (?, ?, ?, ?)
        """,
        (payload.group_id, name, max(0, payload.gamification_points), code),
    )
    sid = cur.lastrowid
    conn.commit()
    conn.close()
    return {"ok": True, "id": sid, "link_code": code}


@app.post("/api/students/bulk")
def api_bulk_create_students(payload: BulkStudentsPayload):
    lines = [line.strip() for line in payload.names_text.splitlines() if line.strip()]
    if not lines:
        raise HTTPException(status_code=400, detail="Kamida bitta ism kiriting")
    conn = get_conn()
    cur = conn.cursor()
    created = []
    for name in lines:
        code = generate_link_code()
        cur.execute(
            """
            INSERT INTO students (group_id, full_name, gamification_points, link_code)
            VALUES (?, ?, 0, ?)
            """,
            (payload.group_id, name, code),
        )
        created.append({"id": cur.lastrowid, "full_name": name, "link_code": code})
    conn.commit()
    conn.close()
    return {"ok": True, "count": len(created), "students": created}


@app.delete("/api/students/{student_id}")
def api_delete_student(student_id: int):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("DELETE FROM students WHERE id = ?", (student_id,))
    conn.commit()
    conn.close()
    return {"ok": True}


# ---------------------------------------------------------------------------
# Leaderboard, Assignments (Vazifalar) & Tasks (Topshiriqlar)
# ---------------------------------------------------------------------------
@app.get("/api/leaderboard")
def api_leaderboard(group_id: Optional[int] = None):
    conn = get_conn()
    cur = conn.cursor()
    today_str = date.today().isoformat()
    if group_id:
        rows = cur.execute(
            """
            SELECT s.*, g.name AS group_name,
                   COALESCE((SELECT SUM(delta) FROM gamification_logs gl WHERE gl.student_id = s.id AND gl.log_date = ?), 0) AS today_delta
            FROM students s
            JOIN groups g ON g.id = s.group_id
            WHERE s.group_id = ?
            ORDER BY s.gamification_points DESC, s.streak DESC, s.full_name ASC
            """,
            (today_str, group_id),
        ).fetchall()
    else:
        rows = cur.execute(
            """
            SELECT s.*, g.name AS group_name,
                   COALESCE((SELECT SUM(delta) FROM gamification_logs gl WHERE gl.student_id = s.id AND gl.log_date = ?), 0) AS today_delta
            FROM students s
            JOIN groups g ON g.id = s.group_id
            ORDER BY s.gamification_points DESC, s.streak DESC, s.full_name ASC
            """,
            (today_str,),
        ).fetchall()
    conn.close()
    return {"leaderboard": [dict(r) for r in rows]}


@app.get("/api/assignments")
def api_get_assignments():
    conn = get_conn()
    cur = conn.cursor()
    rows = cur.execute(
        """
        SELECT a.*, g.name AS group_name
        FROM assignments a
        JOIN groups g ON g.id = a.group_id
        ORDER BY a.due_date ASC, a.id DESC
        """
    ).fetchall()
    conn.close()
    return {"assignments": [dict(r) for r in rows]}


@app.post("/api/assignments")
def api_create_assignment(payload: CreateAssignmentPayload):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO assignments (group_id, subject, title, description, due_date, bonus_points)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            payload.group_id,
            payload.subject,
            payload.title.strip(),
            payload.description.strip(),
            payload.due_date,
            payload.bonus_points,
        ),
    )
    aid = cur.lastrowid
    conn.commit()
    conn.close()
    return {"ok": True, "id": aid}


@app.get("/api/tasks")
def api_get_tasks():
    conn = get_conn()
    cur = conn.cursor()
    rows = cur.execute("SELECT * FROM tasks ORDER BY is_done ASC, id DESC").fetchall()
    conn.close()
    return {"tasks": [dict(r) for r in rows]}


@app.post("/api/tasks")
def api_create_task(payload: CreateTaskPayload):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO tasks (title, description, due_date, reward_points)
        VALUES (?, ?, ?, ?)
        """,
        (payload.title.strip(), payload.description.strip(), payload.due_date, payload.reward_points),
    )
    tid = cur.lastrowid
    conn.commit()
    conn.close()
    return {"ok": True, "id": tid}


@app.patch("/api/tasks/{task_id}")
def api_toggle_task(task_id: int, payload: ToggleTaskPayload):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        "UPDATE tasks SET is_done = ? WHERE id = ?",
        (1 if payload.is_done else 0, task_id),
    )
    conn.commit()
    conn.close()
    return {"ok": True}


# ---------------------------------------------------------------------------
# Student / Parent Portal Endpoint
# ---------------------------------------------------------------------------
@app.get("/api/student-portal/{student_id}")
def api_student_portal(student_id: int):
    conn = get_conn()
    cur = conn.cursor()

    student = cur.execute(
        """
        SELECT s.*, g.name AS group_name
        FROM students s
        JOIN groups g ON g.id = s.group_id
        WHERE s.id = ?
        """,
        (student_id,),
    ).fetchone()
    if not student:
        conn.close()
        raise HTTPException(status_code=404, detail="O'quvchi topilmadi")

    # Rank within group
    rank_rows = cur.execute(
        """
        SELECT id FROM students
        WHERE group_id = ?
        ORDER BY gamification_points DESC, streak DESC, full_name ASC
        """,
        (student["group_id"],),
    ).fetchall()
    rank = next((i + 1 for i, r in enumerate(rank_rows) if r["id"] == student_id), 1)

    # Recent homework records
    hw_history = cur.execute(
        """
        SELECT hr.*, l.lesson_date, l.lesson_number, l.subject, l.start_time, l.end_time, l.topic
        FROM homework_records hr
        JOIN lessons l ON l.id = hr.lesson_id
        WHERE hr.student_id = ?
        ORDER BY l.lesson_date DESC, l.lesson_number DESC
        LIMIT 25
        """,
        (student_id,),
    ).fetchall()

    # Gamification logs
    gami_logs = cur.execute(
        """
        SELECT * FROM gamification_logs
        WHERE student_id = ?
        ORDER BY id DESC
        LIMIT 30
        """,
        (student_id,),
    ).fetchall()

    # Active assignments for student's group
    assignments = cur.execute(
        """
        SELECT * FROM assignments
        WHERE group_id = ?
        ORDER BY due_date ASC
        """,
        (student["group_id"],),
    ).fetchall()

    done_count = sum(1 for r in hw_history if r["status"] == "+")
    total_marked = sum(1 for r in hw_history if r["status"] is not None)
    completion_pct = round((done_count / total_marked) * 100) if total_marked else 100

    today_str = date.today().isoformat()
    today_delta = cur.execute(
        "SELECT COALESCE(SUM(delta), 0) FROM gamification_logs WHERE student_id = ? AND log_date = ?",
        (student_id, today_str),
    ).fetchone()[0]

    conn.close()
    return {
        "student": dict(student),
        "rank": rank,
        "group_size": len(rank_rows),
        "today_delta": today_delta,
        "completion_pct": completion_pct,
        "done_count": done_count,
        "total_marked": total_marked,
        "homework_history": [dict(r) for r in hw_history],
        "gamification_logs": [dict(r) for r in gami_logs],
        "assignments": [dict(r) for r in assignments],
    }
