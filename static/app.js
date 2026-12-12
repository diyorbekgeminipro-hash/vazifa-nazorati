// Wunderkind Super App — Telegram Mini App Frontend (Uzbek UI)
const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
if (tg) {
  tg.ready();
  tg.expand();
  if (tg.setHeaderColor) tg.setHeaderColor("#ffd400");
}

const UZ_MONTHS = [
  "yanvar", "fevral", "mart", "aprel", "may", "iyun",
  "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"
];

const STATUS_META = {
  "+": { label: "Bajardi", cls: "pos" },
  "-": { label: "Chala", cls: "warn" },
  "*": { label: "Umuman yo'q", cls: "neg" },
  "K": { label: "Kech qoldi", cls: "late" },
  "Y": { label: "Kelmadi", cls: "absent" },
};

const state = {
  bootstrap: null,
  role: "teacher", // 'teacher' | 'student'
  teacherTab: "jurnal", // 'bugun' | 'jurnal' | 'jadval' | 'vazifalar' | 'topshiriqlar'
  studentTab: "profil", // 'profil' | 'vazifalar' | 'reyting' | 'tarix'
  selectedDate: null,
  activeLessonId: null,
  activeLessonData: null,
  draftRecords: {}, // student_id -> { status, grade, nurse_absent, note }
  selectedStudentId: null,
  portalData: null,
};

// DOM refs
const appHeader = document.getElementById("appHeader");
const headerLeftBtn = document.getElementById("headerLeftBtn");
const roleToggleBtn = document.getElementById("roleToggleBtn");
const headerHero = document.getElementById("headerHero");
const heroTitle = document.getElementById("heroTitle");
const heroDate = document.getElementById("heroDate");
const dateSwitcher = document.getElementById("dateSwitcher");
const prevDateBtn = document.getElementById("prevDateBtn");
const nextDateBtn = document.getElementById("nextDateBtn");
const dateLabelBtn = document.getElementById("dateLabelBtn");
const mainContent = document.getElementById("mainContent");
const stickySaveBar = document.getElementById("stickySaveBar");
const saveLessonBtn = document.getElementById("saveLessonBtn");
const bottomNav = document.getElementById("bottomNav");
const modalBackdrop = document.getElementById("modalBackdrop");
const modalTitle = document.getElementById("modalTitle");
const modalBody = document.getElementById("modalBody");
const modalCloseBtn = document.getElementById("modalCloseBtn");
const toastEl = document.getElementById("toast");

// Helpers
async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (tg && tg.initData) {
    headers["X-Telegram-Init-Data"] = tg.initData;
  }
  const res = await fetch(path, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Xatolik yuz berdi" }));
    throw new Error(err.detail || "Xatolik");
  }
  return res.json();
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    toastEl.hidden = true;
  }, 2400);
}

function formatUzDateFull(isoDate) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return `${d} ${UZ_MONTHS[m - 1]} ${y}`;
}

function formatUzDateShort(isoDate) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return `${d} ${UZ_MONTHS[m - 1]}`;
}

function formatDateSwitcherLabel(isoDate) {
  const today = state.bootstrap?.today;
  const short = formatUzDateShort(isoDate);
  if (isoDate === today) return `Bugun · ${short}`;
  const tDate = new Date(today + "T00:00:00");
  const cDate = new Date(isoDate + "T00:00:00");
  const diffDays = Math.round((cDate - tDate) / 86400000);
  if (diffDays === -1) return `Kecha · ${short}`;
  if (diffDays === 1) return `Ertaga · ${short}`;
  return short;
}

function shiftIsoDate(isoDate, deltaDays) {
  const dt = new Date(isoDate + "T00:00:00");
  dt.setDate(dt.getDate() + deltaDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function shieldIconSvg() {
  return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>`;
}

// Modal helpers
function openModal(title, html) {
  modalTitle.textContent = title;
  modalBody.innerHTML = html;
  modalBackdrop.hidden = false;
}

function closeModal() {
  modalBackdrop.hidden = true;
}

modalCloseBtn.addEventListener("click", closeModal);
modalBackdrop.addEventListener("click", (e) => {
  if (e.target === modalBackdrop) closeModal();
});

// Init
async function init() {
  try {
    state.bootstrap = await api("/api/bootstrap");
    state.selectedDate = state.bootstrap.today;
    state.role = state.bootstrap.role || "teacher";
    if (state.bootstrap.linked_student_id) {
      state.selectedStudentId = state.bootstrap.linked_student_id;
    } else if (state.bootstrap.students.length > 0) {
      state.selectedStudentId = state.bootstrap.students[0].id;
    }

    if (!state.bootstrap.can_switch_role) {
      roleToggleBtn.hidden = true;
    }

    renderAll();
  } catch (err) {
    mainContent.innerHTML = `<div class="empty-state">Server bilan bog'lanib bo'lmadi: ${escapeHtml(err.message)}</div>`;
  }
}

// Header & Bottom Nav Rendering
function updateHeader() {
  const inLessonDetail = state.role === "teacher" && state.teacherTab === "jurnal" && state.activeLessonId !== null;

  appHeader.classList.toggle("compact", inLessonDetail);
  headerHero.hidden = inLessonDetail;
  headerLeftBtn.hidden = !inLessonDetail;
  stickySaveBar.hidden = !inLessonDetail;
  mainContent.classList.toggle("with-save-bar", inLessonDetail);

  roleToggleBtn.textContent = state.role === "teacher" ? "O'qituvchi" : "O'quvchi";
  roleToggleBtn.classList.toggle("student-mode", state.role === "student");

  if (!inLessonDetail) {
    heroDate.textContent = formatUzDateFull(state.selectedDate || state.bootstrap.today);
    if (state.role === "teacher") {
      const titles = {
        bugun: "Bugungi holat",
        jurnal: "Baho va vazifa",
        jadval: "Jadval va o'quvchilar",
        vazifalar: "Uy vazifalari",
        topshiriqlar: "Topshiriqlar",
      };
      heroTitle.textContent = titles[state.teacherTab] || "Baho va vazifa";
      dateSwitcher.hidden = state.teacherTab !== "jurnal";
      dateLabelBtn.textContent = formatDateSwitcherLabel(state.selectedDate);
    } else {
      const titles = {
        profil: "O'quvchi kabineti",
        vazifalar: "Uy vazifalari",
        reyting: "Gamifikatsiya reytingi",
        tarix: "Ballar tarixi",
      };
      heroTitle.textContent = titles[state.studentTab] || "O'quvchi kabineti";
      dateSwitcher.hidden = true;
    }
  }
}

function renderBottomNav() {
  const teacherTabs = [
    { id: "bugun", label: "Bugun", icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/></svg>` },
    { id: "jurnal", label: "Jurnal", icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 2h6v4H9z"/><polyline points="9 13 11 15 15 11"/></svg>` },
    { id: "jadval", label: "Jadval", icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="8" y1="3" x2="8" y2="7"/><line x1="16" y1="3" x2="16" y2="7"/></svg>` },
    { id: "vazifalar", label: "Vazifalar", icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>` },
    { id: "topshiriqlar", label: "Topshiriqlar", icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="9" y1="6" x2="20" y2="6"/><line x1="9" y1="12" x2="20" y2="12"/><line x1="9" y1="18" x2="20" y2="18"/><polyline points="4 6 5 7 7 5"/><polyline points="4 12 5 13 7 11"/><polyline points="4 18 5 19 7 17"/></svg>` },
  ];

  const studentTabs = [
    { id: "profil", label: "Profil", icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 14.5-4 16 0"/></svg>` },
    { id: "vazifalar", label: "Vazifalar", icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>` },
    { id: "reyting", label: "Reyting", icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M6 4h12v6a6 6 0 0 1-12 0V4z"/><line x1="12" y1="16" x2="12" y2="21"/><line x1="8" y1="21" x2="16" y2="21"/></svg>` },
    { id: "tarix", label: "Tarix", icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg>` },
  ];

  const tabs = state.role === "teacher" ? teacherTabs : studentTabs;
  const activeId = state.role === "teacher" ? state.teacherTab : state.studentTab;

  bottomNav.innerHTML = tabs
    .map(
      (t) => `
      <button class="nav-item ${t.id === activeId ? "active" : ""}" data-tab="${t.id}">
        <span class="nav-icon-pill">${t.icon}</span>
        <span>${t.label}</span>
      </button>
    `
    )
    .join("");

  bottomNav.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.tab;
      if (state.role === "teacher") {
        state.teacherTab = tab;
        state.activeLessonId = null;
      } else {
        state.studentTab = tab;
      }
      renderAll();
    });
  });
}

async function renderAll() {
  updateHeader();
  renderBottomNav();
  if (state.role === "teacher") {
    if (state.teacherTab === "jurnal") {
      if (state.activeLessonId !== null) {
        await renderLessonDetail(state.activeLessonId);
      } else {
        await renderJurnalLessons();
      }
    } else if (state.teacherTab === "bugun") {
      await renderTeacherToday();
    } else if (state.teacherTab === "jadval") {
      await renderJadvalAndStudents();
    } else if (state.teacherTab === "vazifalar") {
      await renderAssignmentsTab(true);
    } else if (state.teacherTab === "topshiriqlar") {
      await renderTasksTab();
    }
  } else {
    await renderStudentView();
  }
}

// =========================================================================
// TEACHER: JURNAL (Screen 1: Qaysi dars?)
// =========================================================================
async function renderJurnalLessons() {
  mainContent.innerHTML = `<div class="loading-state">Darslar yuklanmoqda...</div>`;
  const data = await api(`/api/lessons?date=${encodeURIComponent(state.selectedDate)}`);
  const lessons = data.lessons || [];

  const listHtml =
    lessons.length === 0
      ? `<div class="empty-state">Bu kunda darslar yo'q.<br/><br/><button class="btn-yellow-sm" id="quickAddLessonBtn">+ Dars qo'shish</button></div>`
      : lessons
          .map(
            (l) => `
        <div class="lesson-item" data-lesson-id="${l.id}">
          <div class="lesson-num-badge">
            <span class="num">${l.lesson_number}</span>
            <span class="lbl">dars</span>
          </div>
          <div class="lesson-info">
            <div class="lesson-group-name">${escapeHtml(l.group_name)}</div>
            <div class="lesson-meta">${escapeHtml(l.subject)} · ${escapeHtml(l.start_time)}–${escapeHtml(l.end_time)}</div>
          </div>
          <span class="status-pill ${l.is_completed ? "done" : "pending"}">
            ${l.is_completed ? "O'tildi" : "Rejada"}
          </span>
        </div>
      `
          )
          .join("");

  mainContent.innerHTML = `
    <div class="card">
      <div class="card-header-row">
        <h2 class="card-title">Qaysi dars?</h2>
        <span class="count-pill">${lessons.length} dars</span>
      </div>
      <div class="lesson-list">${listHtml}</div>
    </div>
    <p class="helper-note">
      Saqlanganda dars avtomatik "o'tildi" deb belgilanadi. Davomatni hamshira oladi — uning belgisi ro'yxatda ko'rinadi.
    </p>
  `;

  mainContent.querySelectorAll(".lesson-item").forEach((el) => {
    el.addEventListener("click", () => {
      state.activeLessonId = Number(el.dataset.lessonId);
      renderAll();
    });
  });

  const addBtn = document.getElementById("quickAddLessonBtn");
  if (addBtn) addBtn.addEventListener("click", openAddLessonModal);
}

// =========================================================================
// TEACHER: JURNAL DETAIL (Screen 2: O'quvchilar + Homework + Gamifikatsiya)
// =========================================================================
async function renderLessonDetail(lessonId) {
  mainContent.innerHTML = `<div class="loading-state">O'quvchilar yuklanmoqda...</div>`;
  const data = await api(`/api/lessons/${lessonId}`);
  state.activeLessonData = data;
  state.draftRecords = {};
  data.students.forEach((s) => {
    state.draftRecords[s.id] = {
      student_id: s.id,
      status: s.status || null,
      grade: s.grade || null,
      nurse_absent: Boolean(s.nurse_absent),
      note: s.note || "",
    };
  });
  paintLessonDetail();
}

function paintLessonDetail() {
  const { lesson, students } = state.activeLessonData;
  const nurseAbsentCount = students.filter((s) => state.draftRecords[s.id]?.nurse_absent).length;
  const gradedCount = students.filter((s) => state.draftRecords[s.id]?.grade != null).length;
  const hwMarkedCount = students.filter((s) => state.draftRecords[s.id]?.status != null).length;

  const rowsHtml = students
    .map((s, idx) => {
      const draft = state.draftRecords[s.id];
      const deltaHtml =
        s.today_delta > 0
          ? `<span class="delta-badge pos">+${s.today_delta}</span>`
          : s.today_delta < 0
          ? `<span class="delta-badge neg">${s.today_delta}</span>`
          : "";

      const buttons = ["+", "-", "*", "K", "Y"]
        .map(
          (st) => `
          <button type="button" class="hw-btn ${draft.status === st ? "active" : ""}" data-student-id="${s.id}" data-status="${st}">
            ${st}
          </button>
        `
        )
        .join("");

      return `
        <div class="student-row">
          <div class="student-top">
            <div class="student-name-wrap">
              <span class="student-index">${idx + 1}</span>
              <span class="student-name" title="${escapeHtml(s.full_name)}">${escapeHtml(s.full_name)}</span>
            </div>
            <button type="button" class="gami-pill" data-gami-student="${s.id}" title="Gamifikatsiya ballini o'zgartirish">
              ${shieldIconSvg()}
              <span>Gamifikatsiya</span>
              <span class="pts">${s.gamification_points}</span>
              ${deltaHtml}
            </button>
          </div>
          <div class="vazifa-controls">
            <span class="vazifa-label">Vazifa</span>
            <div class="status-btn-group">${buttons}</div>
          </div>
        </div>
      `;
    })
    .join("");

  mainContent.innerHTML = `
    <div class="card">
      <div class="card-header-row" style="margin-bottom:2px;">
        <h2 class="card-title">O'quvchilar</h2>
        <span class="count-pill">${lesson.lesson_number}-dars · ${escapeHtml(lesson.start_time)}</span>
      </div>
      <div class="students-stats-line">
        ${nurseAbsentCount} yo'q (hamshira) · ${students.length} ta jami · ${gradedCount} ta baho · ${hwMarkedCount} ta vazifa
      </div>
      <div class="legend-row">
        <div class="legend-text">
          Uy vazifasi: <span class="legend-plus">+</span> bajardi · <span class="legend-minus">-</span> chala · <span class="legend-star">*</span> umuman yo'q · <span class="legend-k">K</span> kech qoldi · <span class="legend-y">Y</span> kelmadi
        </div>
        <button type="button" class="bulk-done-btn" id="markAllDoneBtn">Hammasi bajardi</button>
      </div>
      <div>${rowsHtml}</div>
    </div>
  `;

  // Wire homework status buttons
  mainContent.querySelectorAll(".hw-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sid = Number(btn.dataset.studentId);
      const st = btn.dataset.status;
      const rec = state.draftRecords[sid];
      rec.status = rec.status === st ? null : st;
      paintLessonDetail();
    });
  });

  // Wire "Hammasi bajardi"
  document.getElementById("markAllDoneBtn").addEventListener("click", () => {
    Object.values(state.draftRecords).forEach((rec) => {
      rec.status = "+";
    });
    paintLessonDetail();
    showToast("Barcha o'quvchilar '+' deb belgilandi");
  });

  // Wire Gamifikatsiya pills
  mainContent.querySelectorAll("[data-gami-student]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sid = Number(btn.dataset.gamiStudent);
      const stObj = students.find((x) => x.id === sid);
      openGamificationModal(stObj);
    });
  });
}

function openGamificationModal(student) {
  let selectedDelta = 15;
  const html = `
    <div style="margin-bottom:12px;">
      <div style="font-weight:800;font-size:15px;">${escapeHtml(student.full_name)}</div>
      <div style="font-size:13px;color:var(--text-muted);margin-top:2px;">Hozirgi ball: <b>${student.gamification_points}</b></div>
    </div>
    <div class="quick-pts-grid" id="quickPtsGrid">
      <button type="button" class="quick-pt-btn pos" data-delta="5">+5</button>
      <button type="button" class="quick-pt-btn pos" data-delta="10">+10</button>
      <button type="button" class="quick-pt-btn pos selected" data-delta="15">+15</button>
      <button type="button" class="quick-pt-btn pos" data-delta="20">+20</button>
      <button type="button" class="quick-pt-btn neg" data-delta="-5">-5</button>
      <button type="button" class="quick-pt-btn neg" data-delta="-10">-10</button>
    </div>
    <div class="form-group">
      <label>Sabab (izoh)</label>
      <input class="form-input" id="gamiReasonInput" value="Darsda faol qatnashdi" placeholder="Masalan: Qo'shimcha vazifa bajardi" />
    </div>
    <button class="primary-save-btn" id="submitGamiBtn">Ball qo'shish (+15)</button>
  `;
  openModal("Gamifikatsiya balli", html);

  const submitBtn = document.getElementById("submitGamiBtn");
  document.querySelectorAll("#quickPtsGrid .quick-pt-btn").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelectorAll("#quickPtsGrid .quick-pt-btn").forEach((x) => x.classList.remove("selected"));
      b.classList.add("selected");
      selectedDelta = Number(b.dataset.delta);
      const sign = selectedDelta > 0 ? "+" : "";
      submitBtn.textContent = selectedDelta > 0 ? `Ball qo'shish (${sign}${selectedDelta})` : `Ball ayirish (${selectedDelta})`;
    });
  });

  submitBtn.addEventListener("click", async () => {
    const reason = document.getElementById("gamiReasonInput").value.trim() || "Qo'shimcha ball";
    submitBtn.disabled = true;
    try {
      await api(`/api/students/${student.id}/gamification`, {
        method: "POST",
        body: JSON.stringify({
          delta: selectedDelta,
          reason,
          lesson_id: state.activeLessonId,
        }),
      });
      closeModal();
      showToast(`${selectedDelta > 0 ? "+" : ""}${selectedDelta} ball saqlandi!`);
      if (state.activeLessonId !== null) {
        await renderLessonDetail(state.activeLessonId);
      } else {
        await renderAll();
      }
    } catch (err) {
      showToast(err.message);
      submitBtn.disabled = false;
    }
  });
}

// =========================================================================
// TEACHER: BUGUN (Dashboard)
// =========================================================================
async function renderTeacherToday() {
  mainContent.innerHTML = `<div class="loading-state">Yuklanmoqda...</div>`;
  const [boot, lb] = await Promise.all([api("/api/bootstrap"), api("/api/leaderboard")]);
  state.bootstrap = boot;
  const s = boot.summary;
  const top5 = lb.leaderboard.slice(0, 5);

  mainContent.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-value">${s.today_lessons_done} / ${s.today_lessons_total}</div>
        <div class="kpi-label">Bugungi o'tilgan darslar</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-value">${s.total_students}</div>
        <div class="kpi-label">Jami o'quvchilar</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header-row">
        <h2 class="card-title">Gamifikatsiya Top-5</h2>
        <span class="count-pill">Reyting</span>
      </div>
      <div>
        ${top5
          .map(
            (st, i) => `
          <div class="leader-row">
            <div class="rank-badge r${i + 1}">${i + 1}</div>
            <div style="flex:1;min-width:0;">
              <div style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(st.full_name)}</div>
              <div style="font-size:12px;color:var(--text-muted);">🔥 ${st.streak} kun ketma-ket</div>
            </div>
            <div class="gami-pill">
              ${shieldIconSvg()} <b>${st.gamification_points}</b>
            </div>
          </div>
        `
          )
          .join("")}
      </div>
    </div>

    <div class="card">
      <div class="card-header-row">
        <h2 class="card-title">Tezkor amallar</h2>
      </div>
      <div class="action-row">
        <button class="btn-yellow-sm" id="goJurnalBtn">Jurnalni ochish</button>
        <button class="btn-secondary" id="goBulkStudentsBtn">+ O'quvchilar qo'shish</button>
        <button class="btn-secondary" id="goAddHwBtn">+ Uy vazifasi berish</button>
      </div>
    </div>
  `;

  document.getElementById("goJurnalBtn").addEventListener("click", () => {
    state.teacherTab = "jurnal";
    renderAll();
  });
  document.getElementById("goBulkStudentsBtn").addEventListener("click", openBulkStudentsModal);
  document.getElementById("goAddHwBtn").addEventListener("click", openAddAssignmentModal);
}

// =========================================================================
// TEACHER: JADVAL & STUDENTS MANAGEMENT
// =========================================================================
async function renderJadvalAndStudents() {
  mainContent.innerHTML = `<div class="loading-state">Yuklanmoqda...</div>`;
  const [boot, lessonsRes] = await Promise.all([
    api("/api/bootstrap"),
    api(`/api/lessons?date=${encodeURIComponent(state.selectedDate)}`),
  ]);
  state.bootstrap = boot;

  mainContent.innerHTML = `
    <div class="card">
      <div class="card-header-row">
        <h2 class="card-title">Dars jadvali</h2>
        <button class="btn-yellow-sm" id="addLessonBtn">+ Dars</button>
      </div>
      <div class="lesson-list">
        ${
          lessonsRes.lessons.length === 0
            ? `<div class="empty-state">Tanlangan kunda dars yo'q</div>`
            : lessonsRes.lessons
                .map(
                  (l) => `
              <div class="lesson-item" data-open-lesson="${l.id}">
                <div class="lesson-num-badge">
                  <span class="num">${l.lesson_number}</span>
                  <span class="lbl">dars</span>
                </div>
                <div class="lesson-info">
                  <div class="lesson-group-name">${escapeHtml(l.subject)}</div>
                  <div class="lesson-meta">${escapeHtml(l.start_time)}–${escapeHtml(l.end_time)} · ${escapeHtml(l.topic || "Mavzu kiritilmagan")}</div>
                </div>
                <span class="status-pill ${l.is_completed ? "done" : "pending"}">${l.is_completed ? "O'tildi" : "Rejada"}</span>
              </div>
            `
                )
                .join("")
        }
      </div>
    </div>

    <div class="card">
      <div class="card-header-row">
        <h2 class="card-title">O'quvchilar (${boot.students.length})</h2>
        <div class="action-row">
          <button class="btn-yellow-sm" id="bulkAddBtn">+ Ro'yxat qo'shish</button>
        </div>
      </div>
      <p style="font-size:12px;color:var(--text-muted);margin:0 0 10px;">
        Ota-ona yoki o'quvchi Telegram botda <code>/link KOD</code> yuborib o'z profiliga ulanishi mumkin.
      </p>
      <div>
        ${boot.students
          .map(
            (st, idx) => `
          <div class="leader-row">
            <span class="student-index">${idx + 1}</span>
            <div style="flex:1;min-width:0;">
              <div style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(st.full_name)}</div>
              <div style="font-size:12px;color:var(--text-muted);">Ball: ${st.gamification_points} · 🔥 ${st.streak}</div>
            </div>
            <button type="button" class="code-chip" data-copy-code="/link ${st.link_code}" title="Nusxalash">/link ${st.link_code}</button>
          </div>
        `
          )
          .join("")}
      </div>
    </div>
  `;

  document.getElementById("addLessonBtn").addEventListener("click", openAddLessonModal);
  document.getElementById("bulkAddBtn").addEventListener("click", openBulkStudentsModal);
  mainContent.querySelectorAll("[data-open-lesson]").forEach((el) => {
    el.addEventListener("click", () => {
      state.teacherTab = "jurnal";
      state.activeLessonId = Number(el.dataset.openLesson);
      renderAll();
    });
  });
  mainContent.querySelectorAll("[data-copy-code]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const txt = btn.dataset.copyCode;
      if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
      showToast(`Nusxalandi: ${txt}`);
    });
  });
}

function openBulkStudentsModal() {
  const groupId = state.bootstrap.groups[0]?.id || 1;
  openModal(
    "O'quvchilarni qo'shish",
    `
    <div class="form-group">
      <label>Har bir qatorga bitta o'quvchi ismini yozing (yoki Exceldan nusxalab tashlang)</label>
      <textarea class="form-textarea" id="bulkNamesInput" rows="6" placeholder="Karimov Sardor&#10;Aliyeva Madina&#10;Tursunov Jasur"></textarea>
    </div>
    <button class="primary-save-btn" id="submitBulkStudentsBtn">Qo'shish</button>
    `
  );
  document.getElementById("submitBulkStudentsBtn").addEventListener("click", async () => {
    const names_text = document.getElementById("bulkNamesInput").value;
    if (!names_text.trim()) return showToast("Ismlarni kiriting");
    const res = await api("/api/students/bulk", {
      method: "POST",
      body: JSON.stringify({ group_id: groupId, names_text }),
    });
    closeModal();
    showToast(`${res.count} ta o'quvchi qo'shildi!`);
    state.bootstrap = await api("/api/bootstrap");
    renderAll();
  });
}

function openAddLessonModal() {
  const groupId = state.bootstrap.groups[0]?.id || 1;
  openModal(
    "Yangi dars qo'shish",
    `
    <div class="form-group">
      <label>Sana</label>
      <input type="date" class="form-input" id="lessonDateIn" value="${state.selectedDate}" />
    </div>
    <div class="form-group">
      <label>Dars raqami</label>
      <input type="number" class="form-input" id="lessonNumIn" value="6" min="1" max="10" />
    </div>
    <div class="form-group">
      <label>Fan</label>
      <input class="form-input" id="lessonSubjectIn" value="Chet tili" />
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="form-group">
        <label>Boshlanish</label>
        <input class="form-input" id="lessonStartIn" value="13:30" />
      </div>
      <div class="form-group">
        <label>Tugash</label>
        <input class="form-input" id="lessonEndIn" value="14:15" />
      </div>
    </div>
    <div class="form-group">
      <label>Mavzu</label>
      <input class="form-input" id="lessonTopicIn" placeholder="Unit 5 Grammar" />
    </div>
    <button class="primary-save-btn" id="submitLessonBtn">Darsni saqlash</button>
    `
  );
  document.getElementById("submitLessonBtn").addEventListener("click", async () => {
    await api("/api/lessons", {
      method: "POST",
      body: JSON.stringify({
        group_id: groupId,
        lesson_date: document.getElementById("lessonDateIn").value,
        lesson_number: Number(document.getElementById("lessonNumIn").value) || 1,
        subject: document.getElementById("lessonSubjectIn").value.trim() || "Chet tili",
        start_time: document.getElementById("lessonStartIn").value.trim() || "08:30",
        end_time: document.getElementById("lessonEndIn").value.trim() || "09:15",
        topic: document.getElementById("lessonTopicIn").value.trim(),
      }),
    });
    closeModal();
    showToast("Yangi dars qo'shildi!");
    renderAll();
  });
}

// =========================================================================
// ASSIGNMENTS (Vazifalar) & TASKS (Topshiriqlar)
// =========================================================================
async function renderAssignmentsTab(canCreate) {
  mainContent.innerHTML = `<div class="loading-state">Yuklanmoqda...</div>`;
  const data = await api("/api/assignments");
  const list = data.assignments || [];

  mainContent.innerHTML = `
    ${
      canCreate
        ? `<div style="display:flex;justify-content:flex-end;margin-bottom:10px;">
             <button class="btn-yellow-sm" id="addAssignBtn">+ Yangi vazifa</button>
           </div>`
        : ""
    }
    ${
      list.length === 0
        ? `<div class="card"><div class="empty-state">Hozircha uy vazifalari yo'q</div></div>`
        : list
            .map(
              (a) => `
          <div class="item-card">
            <div class="item-top">
              <h3 class="item-title">${escapeHtml(a.title)}</h3>
              <span class="delta-badge pos">+${a.bonus_points} ball</span>
            </div>
            ${a.description ? `<p class="item-desc">${escapeHtml(a.description)}</p>` : ""}
            <div class="item-footer">
              <span>📚 ${escapeHtml(a.subject)}</span>
              <span>📅 Muddat: <b>${formatUzDateShort(a.due_date)}</b></span>
            </div>
          </div>
        `
            )
            .join("")
    }
  `;

  const btn = document.getElementById("addAssignBtn");
  if (btn) btn.addEventListener("click", openAddAssignmentModal);
}

function openAddAssignmentModal() {
  const groupId = state.bootstrap.groups[0]?.id || 1;
  const tomorrow = shiftIsoDate(state.bootstrap.today, 1);
  openModal(
    "Yangi uy vazifasi",
    `
    <div class="form-group">
      <label>Vazifa nomi</label>
      <input class="form-input" id="assignTitleIn" placeholder="Workbook 45-bet" />
    </div>
    <div class="form-group">
      <label>Izoh</label>
      <textarea class="form-textarea" id="assignDescIn" rows="3" placeholder="Mashqlarni daftarga yozib kelish"></textarea>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="form-group">
        <label>Muddat</label>
        <input type="date" class="form-input" id="assignDueIn" value="${tomorrow}" />
      </div>
      <div class="form-group">
        <label>Bonus ball</label>
        <input type="number" class="form-input" id="assignBonusIn" value="10" />
      </div>
    </div>
    <button class="primary-save-btn" id="submitAssignBtn">Saqlash</button>
    `
  );
  document.getElementById("submitAssignBtn").addEventListener("click", async () => {
    const title = document.getElementById("assignTitleIn").value.trim();
    if (!title) return showToast("Vazifa nomini kiriting");
    await api("/api/assignments", {
      method: "POST",
      body: JSON.stringify({
        group_id: groupId,
        subject: "Chet tili",
        title,
        description: document.getElementById("assignDescIn").value.trim(),
        due_date: document.getElementById("assignDueIn").value,
        bonus_points: Number(document.getElementById("assignBonusIn").value) || 10,
      }),
    });
    closeModal();
    showToast("Uy vazifasi qo'shildi!");
    renderAll();
  });
}

async function renderTasksTab() {
  mainContent.innerHTML = `<div class="loading-state">Yuklanmoqda...</div>`;
  const data = await api("/api/tasks");
  const tasks = data.tasks || [];

  mainContent.innerHTML = `
    <div style="display:flex;justify-content:flex-end;margin-bottom:10px;">
      <button class="btn-yellow-sm" id="addTaskBtn">+ Yangi topshiriq</button>
    </div>
    ${
      tasks.length === 0
        ? `<div class="card"><div class="empty-state">Topshiriqlar yo'q</div></div>`
        : tasks
            .map(
              (t) => `
          <div class="item-card">
            <div class="task-check-row" data-toggle-task="${t.id}" data-done="${t.is_done ? 1 : 0}">
              <div class="task-checkbox ${t.is_done ? "checked" : ""}">${t.is_done ? "✓" : ""}</div>
              <div style="flex:1;">
                <div class="item-title task-title ${t.is_done ? "done" : ""}">${escapeHtml(t.title)}</div>
                ${t.description ? `<p class="item-desc">${escapeHtml(t.description)}</p>` : ""}
                <div class="item-footer">
                  <span>🎯 +${t.reward_points} ball</span>
                  ${t.due_date ? `<span>📅 ${formatUzDateShort(t.due_date)}</span>` : ""}
                </div>
              </div>
            </div>
          </div>
        `
            )
            .join("")
    }
  `;

  document.getElementById("addTaskBtn").addEventListener("click", () => {
    openModal(
      "Yangi topshiriq",
      `
      <div class="form-group">
        <label>Topshiriq nomi</label>
        <input class="form-input" id="taskTitleIn" placeholder="Masalan: Haftalik viktorina" />
      </div>
      <div class="form-group">
        <label>Tavsif</label>
        <textarea class="form-textarea" id="taskDescIn" rows="3"></textarea>
      </div>
      <div class="form-group">
        <label>Mukofot balli</label>
        <input type="number" class="form-input" id="taskRewardIn" value="15" />
      </div>
      <button class="primary-save-btn" id="submitTaskBtn">Qo'shish</button>
      `
    );
    document.getElementById("submitTaskBtn").addEventListener("click", async () => {
      const title = document.getElementById("taskTitleIn").value.trim();
      if (!title) return showToast("Topshiriq nomini kiriting");
      await api("/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title,
          description: document.getElementById("taskDescIn").value.trim(),
          due_date: state.bootstrap.today,
          reward_points: Number(document.getElementById("taskRewardIn").value) || 15,
        }),
      });
      closeModal();
      showToast("Topshiriq qo'shildi!");
      renderTasksTab();
    });
  });

  mainContent.querySelectorAll("[data-toggle-task]").forEach((row) => {
    row.addEventListener("click", async () => {
      const id = Number(row.dataset.toggleTask);
      const nextDone = row.dataset.done !== "1";
      await api(`/api/tasks/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_done: nextDone }),
      });
      renderTasksTab();
    });
  });
}

// =========================================================================
// STUDENT / PARENT VIEW
// =========================================================================
async function renderStudentView() {
  if (!state.selectedStudentId && state.bootstrap.students.length > 0) {
    state.selectedStudentId = state.bootstrap.students[0].id;
  }
  if (!state.selectedStudentId) {
    mainContent.innerHTML = `<div class="card"><div class="empty-state">O'quvchilar topilmadi</div></div>`;
    return;
  }

  mainContent.innerHTML = `<div class="loading-state">Yuklanmoqda...</div>`;
  const [portal, lb] = await Promise.all([
    api(`/api/student-portal/${state.selectedStudentId}`),
    api("/api/leaderboard"),
  ]);
  state.portalData = portal;

  const selectorHtml = state.bootstrap.can_switch_role
    ? `
      <select class="student-select-bar" id="studentPickerSelect">
        ${state.bootstrap.students
          .map(
            (st) =>
              `<option value="${st.id}" ${st.id === state.selectedStudentId ? "selected" : ""}>👤 ${escapeHtml(st.full_name)}</option>`
          )
          .join("")}
      </select>
    `
    : "";

  let bodyHtml = "";
  if (state.studentTab === "profil") {
    const st = portal.student;
    const recentHw = portal.homework_history.slice(0, 8);
    bodyHtml = `
      <div class="student-hero-card">
        <div class="student-hero-top">
          <div>
            <div class="student-hero-name">${escapeHtml(st.full_name)}</div>
            <div class="student-hero-group">${escapeHtml(st.group_name)}</div>
          </div>
          ${portal.today_delta !== 0 ? `<span class="delta-badge ${portal.today_delta > 0 ? "pos" : "neg"}">${portal.today_delta > 0 ? "+" : ""}${portal.today_delta} bugun</span>` : ""}
        </div>
        <div class="student-hero-stats">
          <div class="hero-stat-box">
            <div class="hero-stat-val">${st.gamification_points}</div>
            <div class="hero-stat-lbl">Gamifikatsiya</div>
          </div>
          <div class="hero-stat-box">
            <div class="hero-stat-val">#${portal.rank}</div>
            <div class="hero-stat-lbl">${portal.group_size} tadan o'rin</div>
          </div>
          <div class="hero-stat-box">
            <div class="hero-stat-val">${portal.completion_pct}%</div>
            <div class="hero-stat-lbl">Vazifa bajarish</div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header-row">
          <h2 class="card-title">So'nggi uy vazifalari</h2>
          <span class="count-pill">🔥 ${st.streak} ketma-ket</span>
        </div>
        ${
          recentHw.length === 0
            ? `<div class="empty-state">Hali uy vazifalari belgilanmagan</div>`
            : recentHw
                .map((h) => {
                  const meta = STATUS_META[h.status] || { label: "Belgilanmagan" };
                  return `
                  <div class="leader-row">
                    <div class="hw-btn active" data-status="${escapeHtml(h.status || "")}" style="width:36px;flex-shrink:0;">
                      ${escapeHtml(h.status || "–")}
                    </div>
                    <div style="flex:1;min-width:0;">
                      <div style="font-weight:700;font-size:14px;">${escapeHtml(h.subject)} · ${h.lesson_number}-dars</div>
                      <div style="font-size:12px;color:var(--text-muted);">${formatUzDateShort(h.lesson_date)} · ${meta.label}</div>
                    </div>
                    <span class="delta-badge ${h.points_awarded >= 0 ? "pos" : "neg"}">
                      ${h.points_awarded > 0 ? "+" : ""}${h.points_awarded}
                    </span>
                  </div>
                `;
                })
                .join("")
        }
      </div>
    `;
  } else if (state.studentTab === "vazifalar") {
    const list = portal.assignments || [];
    bodyHtml =
      list.length === 0
        ? `<div class="card"><div class="empty-state">Hozircha yangi vazifalar yo'q</div></div>`
        : list
            .map(
              (a) => `
          <div class="item-card">
            <div class="item-top">
              <h3 class="item-title">${escapeHtml(a.title)}</h3>
              <span class="delta-badge pos">+${a.bonus_points} ball</span>
            </div>
            ${a.description ? `<p class="item-desc">${escapeHtml(a.description)}</p>` : ""}
            <div class="item-footer">
              <span>📚 ${escapeHtml(a.subject)}</span>
              <span>📅 Muddat: <b>${formatUzDateShort(a.due_date)}</b></span>
            </div>
          </div>
        `
            )
            .join("");
  } else if (state.studentTab === "reyting") {
    bodyHtml = `
      <div class="card">
        <div class="card-header-row">
          <h2 class="card-title">Guruh reytingi</h2>
          <span class="count-pill">${lb.leaderboard.length} o'quvchi</span>
        </div>
        ${lb.leaderboard
          .map(
            (st, idx) => `
          <div class="leader-row" style="${st.id === state.selectedStudentId ? "background:#fffbeb;margin:0 -10px;padding:10px;border-radius:12px;" : ""}">
            <div class="rank-badge r${idx + 1}">${idx + 1}</div>
            <div style="flex:1;min-width:0;">
              <div style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(st.full_name)} ${st.id === state.selectedStudentId ? "(Siz)" : ""}
              </div>
              <div style="font-size:12px;color:var(--text-muted);">🔥 ${st.streak} ketma-ket</div>
            </div>
            <div class="gami-pill">
              ${shieldIconSvg()} <b>${st.gamification_points}</b>
              ${st.today_delta > 0 ? `<span class="delta-badge pos">+${st.today_delta}</span>` : ""}
            </div>
          </div>
        `
          )
          .join("")}
      </div>
    `;
  } else if (state.studentTab === "tarix") {
    const logs = portal.gamification_logs || [];
    bodyHtml = `
      <div class="card">
        <div class="card-header-row">
          <h2 class="card-title">Gamifikatsiya tarixi</h2>
          <span class="count-pill">${portal.student.gamification_points} ball</span>
        </div>
        ${
          logs.length === 0
            ? `<div class="empty-state">Hali yozuvlar yo'q</div>`
            : logs
                .map(
                  (g) => `
              <div class="leader-row">
                <div style="flex:1;min-width:0;">
                  <div style="font-weight:700;font-size:14px;">${escapeHtml(g.reason)}</div>
                  <div style="font-size:12px;color:var(--text-muted);">${formatUzDateShort(g.log_date)}</div>
                </div>
                <span class="delta-badge ${g.delta >= 0 ? "pos" : "neg"}">
                  ${g.delta > 0 ? "+" : ""}${g.delta} ball
                </span>
              </div>
            `
                )
                .join("")
        }
      </div>
    `;
  }

  mainContent.innerHTML = selectorHtml + bodyHtml;

  const picker = document.getElementById("studentPickerSelect");
  if (picker) {
    picker.addEventListener("change", () => {
      state.selectedStudentId = Number(picker.value);
      renderStudentView();
    });
  }
}

// =========================================================================
// Global Controls Wiring
// =========================================================================
headerLeftBtn.addEventListener("click", () => {
  state.activeLessonId = null;
  renderAll();
});

roleToggleBtn.addEventListener("click", () => {
  if (!state.bootstrap?.can_switch_role) return;
  state.role = state.role === "teacher" ? "student" : "teacher";
  state.activeLessonId = null;
  renderAll();
});

prevDateBtn.addEventListener("click", () => {
  state.selectedDate = shiftIsoDate(state.selectedDate, -1);
  renderAll();
});

nextDateBtn.addEventListener("click", () => {
  state.selectedDate = shiftIsoDate(state.selectedDate, 1);
  renderAll();
});

dateLabelBtn.addEventListener("click", () => {
  state.selectedDate = state.bootstrap.today;
  renderAll();
});

saveLessonBtn.addEventListener("click", async () => {
  if (state.activeLessonId === null) return;
  saveLessonBtn.disabled = true;
  saveLessonBtn.textContent = "Saqlanmoqda...";
  try {
    await api(`/api/lessons/${state.activeLessonId}/save`, {
      method: "POST",
      body: JSON.stringify({
        records: Object.values(state.draftRecords),
        notify_parents: true,
      }),
    });
    showToast("Saqlandi! Dars 'O'tildi' deb belgilandi ✅");
    state.activeLessonId = null;
    await renderAll();
  } catch (err) {
    showToast("Xatolik: " + err.message);
  } finally {
    saveLessonBtn.disabled = false;
    saveLessonBtn.textContent = "Saqlash";
  }
});

init();
