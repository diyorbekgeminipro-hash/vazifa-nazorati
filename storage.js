/**
 * Vazifa Nazorati — Data Persistence Layer (localStorage)
 *
 * All data operations are isolated here so migrating later to a REST backend
 * or window.Telegram.WebApp.CloudStorage only requires changing this file.
 */

const STORAGE_KEY = "vazifa_nazorati_v1";

export const STATUS_CONFIG = {
  done: { key: "done", label: "Bajardi", emoji: "✅", short: "Bajardi" },
  partial: { key: "partial", label: "Chala", emoji: "⚠️", short: "Chala" },
  missed: { key: "missed", label: "Bajarmadi", emoji: "❌", short: "Bajarmadi" },
  absent: { key: "absent", label: "Kelmadi", emoji: "➖", short: "Kelmadi" },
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
        { id: "st_f1", name: "Abdullayev Azizbek" },
        { id: "st_f2", name: "Karimova Madinabonu" },
        { id: "st_f3", name: "Tursunov Sardorbek" },
        { id: "st_f4", name: "Rahmonova Mohinur" },
        { id: "st_f5", name: "Mirzayev Javohir" },
        { id: "st_f6", name: "Aliyeva Ma'sumaxon" },
      ],
    },
    {
      id: g2,
      name: "Intermediate",
      students: [
        { id: "st_i1", name: "Ahmadaliyev Zinnur" },
        { id: "st_i2", name: "Ahmadjonova Shahrizoda" },
        { id: "st_i3", name: "Eraliyev Akbarshoh" },
        { id: "st_i4", name: "Fazliddinova Shahrizoda" },
        { id: "st_i5", name: "Abdufattoyev Fathullo" },
      ],
    },
    {
      id: g3,
      name: "8-sinf",
      students: [
        { id: "st_81", name: "Qodirov Bekzod" },
        { id: "st_82", name: "Saidova Nilufar" },
        { id: "st_83", name: "Usmonov Jasurbek" },
        { id: "st_84", name: "Xolmatova Sevinch" },
        { id: "st_85", name: "Nazarov Dostonbek" },
      ],
    },
  ];

  // Seed 2 recent days of records so Statistics & Reports look meaningful right away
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
    groups,
    records,
    selectedGroupId: g1,
  };
}

export function loadState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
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
    return {
      groups: parsed.groups,
      records: parsed.records || {},
      selectedGroupId:
        parsed.selectedGroupId || (parsed.groups[0] ? parsed.groups[0].id : null),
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

export function getRecordKey(groupId, dateIso) {
  return `${groupId}__${dateIso}`;
}

export function getDayRecords(state, groupId, dateIso) {
  return state.records[getRecordKey(groupId, dateIso)] || {};
}
