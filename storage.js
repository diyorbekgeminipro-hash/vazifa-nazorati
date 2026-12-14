/**
 * Vazifa Nazorati — Data Persistence & Supabase Cloud Sync Layer
 *
 * - Offline-first localStorage cache for instant UI
 * - Automatic Supabase Cloud sync via secure RPCs (vn_teacher_load / vn_teacher_sync)
 * - Parent/Student read-only portal via 6-character parentCode (vn_get_parent_portal)
 */

const STORAGE_KEY = "vazifa_nazorati_v2";
const AUTH_KEY = "vazifa_nazorati_auth_v1";

export const SUPABASE_URL = "https://yuownvvwtexuwltgfphq.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_K8iFz9labfV7hb1UCLSLig_uFayQ9Zd";

export const BOT_USERNAME = "H_Wcheck_bot";
export const MINIAPP_PUBLIC_URL =
  "https://diyorbekgeminipro-hash.github.io/vazifa-nazorati/";

export const STATUS_CONFIG = {
  done: { key: "done", label: "Bajardi", emoji: "✅", short: "Bajardi" },
  partial: { key: "partial", label: "Chala", emoji: "⚠️", short: "Chala" },
  missed: { key: "missed", label: "Bajarmadi", emoji: "❌", short: "Bajarmadi" },
  absent: { key: "absent", label: "Kelmadi", emoji: "➖", short: "Kelmadi" },
};

export const INITIAL_COINS = 100;
export const COIN_PLUS_DELTAS = [5, 10, 15];
export const COIN_MINUS_DELTAS = [-5, -10, -15];

export const STATUS_AUTO_COINS = {
  done: { delta: 5, reason: "Uy vazifasi: Bajardi" },
  partial: { delta: -3, reason: "Uy vazifasi: Chala" },
  missed: { delta: -5, reason: "Uy vazifasi: Bajarmadi" },
  absent: { delta: 0, reason: "" },
};

export const QUICK_NOTES = [
  "Daftar qolib ketgan",
  "Yarmini qilgan",
  "Juda yaxshi",
];

export function getTodayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function shiftDateIso(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function createId(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function generateParentCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function normalizeCoins(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return INITIAL_COINS;
  return Math.max(0, Math.round(num));
}

function ensureStudentDefaults(groups) {
  return (groups || []).map((g) => ({
    ...g,
    students: (g.students || []).map((st) => ({
      ...st,
      parentCode: st.parentCode || generateParentCode(),
      coins:
        st.coins === undefined || st.coins === null
          ? INITIAL_COINS
          : normalizeCoins(st.coins),
    })),
  }));
}

function createInitialData() {
  const today = getTodayIso();
  const yesterday = shiftDateIso(today, -1);
  const twoDaysAgo = shiftDateIso(today, -2);

  const g1 = "grp_foundation";
  const g2 = "grp_intermediate";
  const g3 = "grp_8sinf";

  const groups = [
    {
      id: g1,
      name: "Foundation",
      students: [
        { id: "st_f1", name: "Abdullayev Azizbek", parentCode: "AZI201" },
        { id: "st_f2", name: "Karimova Madinabonu", parentCode: "MAD202" },
        { id: "st_f3", name: "Tursunov Sardorbek", parentCode: "SAR203" },
        { id: "st_f4", name: "Rahmonova Mohinur", parentCode: "MOH204" },
        { id: "st_f5", name: "Mirzayev Javohir", parentCode: "JAV205" },
        { id: "st_f6", name: "Aliyeva Ma'sumaxon", parentCode: "MAS206" },
      ],
    },
    {
      id: g2,
      name: "Intermediate",
      students: [
        { id: "st_i1", name: "Ahmadaliyev Zinnur", parentCode: "ZIN301" },
        { id: "st_i2", name: "Ahmadjonova Shahrizoda", parentCode: "SHA302" },
        { id: "st_i3", name: "Eraliyev Akbarshoh", parentCode: "AKB303" },
        { id: "st_i4", name: "Fazliddinova Shahrizoda", parentCode: "FAZ304" },
        { id: "st_i5", name: "Abdufattoyev Fathullo", parentCode: "FAT305" },
      ],
    },
    {
      id: g3,
      name: "8-sinf",
      students: [
        { id: "st_81", name: "Qodirov Bekzod", parentCode: "BEK801" },
        { id: "st_82", name: "Saidova Nilufar", parentCode: "NIL802" },
        { id: "st_83", name: "Usmonov Jasurbek", parentCode: "JAS803" },
        { id: "st_84", name: "Xolmatova Sevinch", parentCode: "SEV804" },
        { id: "st_85", name: "Nazarov Dostonbek", parentCode: "DOS805" },
      ],
    },
  ];

  const records = {
    [`${g1}__${twoDaysAgo}`]: {
      st_f1: { status: "done", note: "Juda yaxshi" },
      st_f2: { status: "done", note: "" },
      st_f3: { status: "partial", note: "Yarmini qilgan" },
      st_f4: { status: "done", note: "" },
      st_f5: { status: "missed", note: "Daftar qolib ketgan" },
      st_f6: { status: "done", note: "" },
    },
    [`${g1}__${yesterday}`]: {
      st_f1: { status: "done", note: "" },
      st_f2: { status: "done", note: "Juda yaxshi" },
      st_f3: { status: "missed", note: "" },
      st_f4: { status: "done", note: "" },
      st_f5: { status: "missed", note: "Tayyorlanmagan" },
      st_f6: { status: "absent", note: "" },
    },
    [`${g2}__${yesterday}`]: {
      st_i1: { status: "done", note: "Juda yaxshi" },
      st_i2: { status: "done", note: "" },
      st_i3: { status: "partial", note: "Yarmini qilgan" },
      st_i4: { status: "done", note: "" },
      st_i5: { status: "missed", note: "Daftar qolib ketgan" },
    },
  };

  return {
    groups: ensureStudentDefaults(groups),
    records,
    coinLogs: [],
    selectedGroupId: g1,
  };
}

export function loadState() {
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ||
      window.localStorage.getItem("vazifa_nazorati_v1");
    if (!raw) {
      const initial = createInitialData();
      saveState(initial);
      return initial;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.groups)) {
      const initial = createInitialData();
      saveState(initial);
      return initial;
    }
    const groups = ensureStudentDefaults(parsed.groups);
    return {
      groups,
      records: parsed.records || {},
      coinLogs: Array.isArray(parsed.coinLogs) ? parsed.coinLogs : [],
      selectedGroupId:
        parsed.selectedGroupId || (groups[0] ? groups[0].id : null),
    };
  } catch {
    return createInitialData();
  }
}

export function saveState(nextState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  } catch (err) {
    console.warn("localStorage save failed:", err);
  }
}

export function loadAuthSession() {
  try {
    const raw = window.localStorage.getItem(AUTH_KEY);
    if (!raw) {
      return {
        mode: null,
        teacherLogin: "admin",
        teacherPin: "",
        teacherName: "",
        teacherRole: "teacher",
        parentCode: "",
      };
    }
    const parsed = JSON.parse(raw);
    return {
      mode: parsed.mode || null,
      teacherLogin: parsed.teacherLogin || "admin",
      teacherPin: parsed.teacherPin || "",
      teacherName: parsed.teacherName || "",
      teacherRole: parsed.teacherRole || (parsed.teacherLogin ? "teacher" : "admin"),
      parentCode: parsed.parentCode || "",
    };
  } catch {
    return {
      mode: null,
      teacherLogin: "admin",
      teacherPin: "",
      teacherName: "",
      teacherRole: "teacher",
      parentCode: "",
    };
  }
}

export function saveAuthSession(session) {
  try {
    window.localStorage.setItem(AUTH_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export function getRecordKey(groupId, dateIso) {
  return `${groupId}__${dateIso}`;
}

export function getDayRecords(state, groupId, dateIso) {
  return state.records[getRecordKey(groupId, dateIso)] || {};
}

// ---------------------------------------------------------------------------
// Supabase RPC Helpers
// ---------------------------------------------------------------------------
async function callSupabaseRpc(fnName, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Supabase RPC error (${res.status}): ${errText}`);
  }
  return res.json();
}

export async function cloudTeacherLoad(login, pin) {
  const res = await callSupabaseRpc("vn_teacher_load", {
    p_login: String(login || "admin").trim().toLowerCase(),
    p_pin: String(pin || "").trim(),
  });
  if (!res || !res.ok) {
    throw new Error((res && res.error) || "Login yoki parol noto'g'ri");
  }

  // Convert flat records array back into { "groupId__date": { studentId: { status, note } } }
  const recordsMap = {};
  (res.records || []).forEach((r) => {
    const key = getRecordKey(r.group_id, r.record_date);
    if (!recordsMap[key]) recordsMap[key] = {};
    recordsMap[key][r.student_id] = {
      status: r.status || null,
      note: r.note || "",
    };
  });

  const coinLogs = (res.coin_logs || []).map((l) => ({
    id: l.id,
    group_id: l.group_id,
    student_id: l.student_id,
    delta: Number(l.delta) || 0,
    reason: l.reason || "",
    log_date: l.log_date || getTodayIso(),
    created_at: l.created_at || new Date().toISOString(),
  }));

  return {
    teacher: res.teacher || {
      id: "admin_main",
      name: "Asosiy Ustoz (Admin)",
      login: String(login || "admin").trim().toLowerCase(),
      role: "admin",
    },
    groups: ensureStudentDefaults(res.groups || []),
    records: recordsMap,
    coinLogs,
  };
}

export async function cloudTeacherSync(login, pin, state) {
  const flatRecords = [];
  Object.entries(state.records || {}).forEach(([key, dayObj]) => {
    const [group_id, record_date] = key.split("__");
    if (!group_id || !record_date) return;
    Object.entries(dayObj || {}).forEach(([student_id, rec]) => {
      if (!rec) return;
      flatRecords.push({
        group_id,
        student_id,
        record_date,
        status: rec.status || null,
        note: rec.note || "",
      });
    });
  });

  const coinLogsPayload = (state.coinLogs || []).slice(0, 1000).map((l) => ({
    id: l.id,
    group_id: l.group_id,
    student_id: l.student_id,
    delta: Number(l.delta) || 0,
    reason: l.reason || "",
    log_date: l.log_date || getTodayIso(),
    created_at: l.created_at || new Date().toISOString(),
  }));

  const res = await callSupabaseRpc("vn_teacher_sync", {
    p_login: String(login || "admin").trim().toLowerCase(),
    p_pin: String(pin || "").trim(),
    p_groups: state.groups || [],
    p_records: flatRecords,
    p_coin_logs: coinLogsPayload,
  });

  if (!res || !res.ok) {
    throw new Error((res && res.error) || "Cloud saqlashda xato");
  }
  return res;
}

export async function cloudGetParentPortal(code) {
  const res = await callSupabaseRpc("vn_get_parent_portal", {
    p_code: String(code || "").trim().toUpperCase(),
  });
  if (!res || !res.ok) {
    throw new Error((res && res.error) || "Bunday o'quvchi kodi topilmadi");
  }
  return res;
}

export async function cloudChangeTeacherPin(login, oldPin, newPin) {
  const res = await callSupabaseRpc("vn_change_pin", {
    p_login: String(login || "admin").trim().toLowerCase(),
    p_old_pin: String(oldPin || "").trim(),
    p_new_pin: String(newPin || "").trim(),
  });
  if (!res || !res.ok) {
    throw new Error((res && res.error) || "Parolni o'zgartirishda xato");
  }
  return res;
}

// Admin-only teacher management RPCs
export async function cloudAdminListTeachers(adminLogin, adminPassword) {
  const res = await callSupabaseRpc("vn_admin_list_teachers", {
    p_admin_login: String(adminLogin || "admin").trim().toLowerCase(),
    p_admin_password: String(adminPassword || "").trim(),
  });
  if (!res || !res.ok) {
    throw new Error((res && res.error) || "Ustozlar ro'yxatini olishda xato");
  }
  return res.teachers || [];
}

export async function cloudAdminUpsertTeacher(adminLogin, adminPassword, payload) {
  const res = await callSupabaseRpc("vn_admin_upsert_teacher", {
    p_admin_login: String(adminLogin || "admin").trim().toLowerCase(),
    p_admin_password: String(adminPassword || "").trim(),
    p_id: payload.id || "",
    p_name: String(payload.name || "").trim(),
    p_login: String(payload.login || "").trim().toLowerCase(),
    p_password: String(payload.password || "").trim(),
    p_is_active: payload.is_active !== false,
  });
  if (!res || !res.ok) {
    throw new Error((res && res.error) || "Ustozni saqlashda xato");
  }
  return res.teacher;
}

export async function cloudAdminDeleteTeacher(adminLogin, adminPassword, teacherId) {
  const res = await callSupabaseRpc("vn_admin_delete_teacher", {
    p_admin_login: String(adminLogin || "admin").trim().toLowerCase(),
    p_admin_password: String(adminPassword || "").trim(),
    p_teacher_id: teacherId,
  });
  if (!res || !res.ok) {
    throw new Error((res && res.error) || "Ustozni o'chirishda xato");
  }
  return res;
}

export function buildTeacherInviteText(teacher) {
  return (
    `Assalomu alaykum, ${teacher.name}! 👋\n` +
    `📚 "Vazifa Nazorati" ilovasida sizga shaxsiy o'qituvchi kabineti ochildi.\n\n` +
    `👤 Login: ${teacher.login}\n` +
    `🔐 Parol: ${teacher.password}\n\n` +
    `Kirish uchun:\n` +
    `1️⃣ @${BOT_USERNAME} botiga kiring va "Vazifa Nazorati" tugmasini bosing\n` +
    `2️⃣ "O'qituvchi" bo'limiga o'tib login va parolni kiriting\n\n` +
    `Yoki to'g'ridan-to'g'ri havola:\n${MINIAPP_PUBLIC_URL}`
  );
}

export function buildParentShareText(student, groupName) {
  const webLink = `${MINIAPP_PUBLIC_URL}?code=${student.parentCode}`;
  const coins = student.coins ?? INITIAL_COINS;
  return (
    `Assalomu alaykum! 👋\n` +
    `👤 O'quvchi: ${student.name} (${groupName})\n` +
    `🪙 Coin balansi: ${coins} coin\n` +
    `🔑 Ota-ona kodi: ${student.parentCode}\n\n` +
    `Farzandingizning uy vazifalari va coinlarini jonli ko'rib borish uchun:\n` +
    `1️⃣ @${BOT_USERNAME} botiga kiring va "Vazifa Nazorati" tugmasini bosing\n` +
    `2️⃣ "Ota-ona" bo'limiga kirib ${student.parentCode} kodini yozing\n\n` +
    `Yoki to'g'ridan-to'g'ri havola:\n${webLink}`
  );
}
