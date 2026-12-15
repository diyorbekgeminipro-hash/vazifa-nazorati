import React, { useEffect, useMemo, useRef, useState } from "https://esm.sh/react@18.3.1";
import { createRoot } from "https://esm.sh/react-dom@18.3.1/client";
import htm from "https://esm.sh/htm@3.1.1";

import {
  COIN_MINUS_DELTAS,
  COIN_PLUS_DELTAS,
  INITIAL_COINS,
  QUICK_NOTES,
  STATUS_AUTO_COINS,
  STATUS_CONFIG,
  buildParentShareText,
  buildTeacherInviteText,
  cloudAdminDeleteTeacher,
  cloudAdminListTeachers,
  cloudAdminUpsertTeacher,
  cloudChangeTeacherPin,
  cloudGetParentPortal,
  cloudTeacherLoad,
  cloudTeacherSync,
  createId,
  generateParentCode,
  getDayRecords,
  getRecordKey,
  getTodayIso,
  loadAuthSession,
  loadState,
  saveAuthSession,
  saveState,
  shiftDateIso,
} from "./storage.js?v=6";

const html = htm.bind(React.createElement);

const UZ_MONTHS = [
  "yanvar", "fevral", "mart", "aprel", "may", "iyun",
  "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr",
];

function formatUzDate(isoDate) {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  return `${d}-${UZ_MONTHS[(m || 1) - 1]} ${y}`;
}

function getTelegramWebApp() {
  return window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
}

function triggerHaptic(style = "light") {
  try {
    const tg = getTelegramWebApp();
    if (tg && tg.HapticFeedback && tg.HapticFeedback.impactOccurred) {
      tg.HapticFeedback.impactOccurred(style);
    }
  } catch {
    // Ignore outside Telegram
  }
}

function getDeepLinkCode() {
  try {
    const params = new URLSearchParams(window.location.search);
    const urlCode = params.get("code");
    if (urlCode && urlCode.trim()) return urlCode.trim().toUpperCase();
    const tg = getTelegramWebApp();
    const startParam = tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param;
    if (startParam && startParam.trim()) return startParam.trim().toUpperCase();
  } catch {
    // ignore
  }
  return "";
}

function applyTelegramTheme(isDarkOverride = null) {
  const tg = getTelegramWebApp();
  const root = document.documentElement;
  const tp = (tg && tg.themeParams) || {};
  const isDark =
    isDarkOverride !== null
      ? isDarkOverride
      : tg && tg.colorScheme
      ? tg.colorScheme === "dark"
      : false;

  root.classList.toggle("dark", isDark);

  if (isDarkOverride === null && Object.keys(tp).length > 0) {
    if (tp.secondary_bg_color) root.style.setProperty("--tg-bg", tp.secondary_bg_color);
    if (tp.bg_color) root.style.setProperty("--tg-card", tp.bg_color);
    if (tp.text_color) root.style.setProperty("--tg-text", tp.text_color);
    if (tp.hint_color) root.style.setProperty("--tg-hint", tp.hint_color);
    if (tp.button_color) root.style.setProperty("--tg-accent", tp.button_color);
    if (tp.button_text_color) root.style.setProperty("--tg-accent-text", tp.button_text_color);
  } else {
    root.style.removeProperty("--tg-bg");
    root.style.removeProperty("--tg-card");
    root.style.removeProperty("--tg-text");
    root.style.removeProperty("--tg-hint");
    root.style.removeProperty("--tg-accent");
    root.style.removeProperty("--tg-accent-text");
  }
  return isDark;
}

async function copyTextSafe(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    return true;
  }
}

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------
function TabIcon({ name }) {
  const props = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  };
  if (name === "home") {
    return html`<svg ...${props}><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/><path d="M9 21v-6h6v6"/></svg>`;
  }
  if (name === "trophy") {
    return html`<svg ...${props}><path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4a1 1 0 0 0-1 1v1a3 3 0 0 0 3 3h1"/><path d="M17 6h3a1 1 0 0 1 1 1v1a3 3 0 0 1-3 3h-1"/></svg>`;
  }
  if (name === "check") {
    return html`<svg ...${props}><rect x="4" y="4" width="16" height="16" rx="3"/><polyline points="9 12 11 14 15 10"/></svg>`;
  }
  if (name === "groups") {
    return html`<svg ...${props}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`;
  }
  if (name === "stats") {
    return html`<svg ...${props}><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`;
  }
  return html`<svg ...${props}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`;
}

// ---------------------------------------------------------------------------
// Main App Component
// ---------------------------------------------------------------------------
function App() {
  const initialDeepCode = useMemo(() => getDeepLinkCode(), []);
  const initialSession = useMemo(() => loadAuthSession(), []);

  // Auth / Role state: 'welcome' | 'teacher' | 'parent'
  const [appMode, setAppMode] = useState(() => {
    if (initialDeepCode) return "parent";
    if (initialSession.mode === "teacher" && initialSession.teacherPin) return "teacher";
    if (initialSession.mode === "parent" && initialSession.parentCode) return "parent";
    return "welcome";
  });
  const [teacherLogin, setTeacherLogin] = useState(
    () => initialSession.teacherLogin || "admin"
  );
  const [teacherPin, setTeacherPin] = useState(() => initialSession.teacherPin || "");
  const [teacherName, setTeacherName] = useState(() => initialSession.teacherName || "");
  const [teacherRole, setTeacherRole] = useState(
    () => initialSession.teacherRole || "teacher"
  );
  const [parentCode, setParentCode] = useState(
    () => initialDeepCode || initialSession.parentCode || ""
  );

  // Welcome form inputs
  const [welcomeTab, setWelcomeTab] = useState("parent"); // 'parent' | 'teacher'
  const [codeInput, setCodeInput] = useState(initialDeepCode || "");
  const [loginInput, setLoginInput] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  // Admin Teachers Modal state
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminTeachers, setAdminTeachers] = useState([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState("");
  const [adminSaving, setAdminSaving] = useState(false);
  const [adminForm, setAdminForm] = useState({
    id: "",
    name: "",
    login: "",
    password: "",
    is_active: true,
  });

  // Parent Portal state
  const [parentData, setParentData] = useState(null);
  const [parentLoading, setParentLoading] = useState(false);
  const [parentError, setParentError] = useState("");
  const [parentTab, setParentTab] = useState("home"); // 'home' | 'stats' | 'rating'
  const [parentStatsPeriod, setParentStatsPeriod] = useState("30"); // '7' | '30' | 'all'
  const [parentRatingMode, setParentRatingMode] = useState("coins"); // 'coins' | 'homework'

  // Teacher app state
  const [data, setData] = useState(() => loadState());
  const [cloudStatus, setCloudStatus] = useState("idle"); // 'idle' | 'syncing' | 'synced' | 'offline'
  const [activeTab, setActiveTab] = useState("check");
  const [selectedDate, setSelectedDate] = useState(() => getTodayIso());
  const [searchQuery, setSearchQuery] = useState("");
  const [groupSearchQuery, setGroupSearchQuery] = useState("");
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [globalSearchQuery, setGlobalSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [onlyUnfinishedReport, setOnlyUnfinishedReport] = useState(false);
  const [includeCoinsInReport, setIncludeCoinsInReport] = useState(true);
  const [statsMode, setStatsMode] = useState("coins"); // 'coins' | 'homework'
  const [studentProfileModal, setStudentProfileModal] = useState(null); // { studentId, groupId }
  const [studentDraft, setStudentDraft] = useState(null);
  const [isDark, setIsDark] = useState(false);
  const [toast, setToast] = useState("");

  // Modals state for Groups tab & PIN change
  const [groupModal, setGroupModal] = useState(null);
  const [groupNameInput, setGroupNameInput] = useState("");
  const [studentModal, setStudentModal] = useState(null);
  const [studentInput, setStudentInput] = useState("");
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [oldPinField, setOldPinField] = useState("");
  const [newPinField, setNewPinField] = useState("");
  const [pinModalError, setPinModalError] = useState("");
  const [pinModalLoading, setPinModalLoading] = useState(false);

  const syncTimerRef = useRef(null);
  const skipNextSyncRef = useRef(true);

  // Initialize Telegram WebApp SDK
  useEffect(() => {
    const tg = getTelegramWebApp();
    if (tg) {
      tg.ready();
      tg.expand();
      const dark = applyTelegramTheme(null);
      setIsDark(dark);
      const onThemeChanged = () => setIsDark(applyTelegramTheme(null));
      tg.onEvent && tg.onEvent("themeChanged", onThemeChanged);
      return () => tg.offEvent && tg.offEvent("themeChanged", onThemeChanged);
    } else {
      setIsDark(applyTelegramTheme(false));
    }
  }, []);

  // Load teacher data from Supabase Cloud when entering teacher mode
  useEffect(() => {
    if (appMode !== "teacher" || !teacherPin) return;
    let cancelled = false;
    (async () => {
      setCloudStatus("syncing");
      try {
        const cloud = await cloudTeacherLoad(teacherLogin, teacherPin);
        if (cancelled) return;
        const tInfo = cloud.teacher || {};
        const nextLogin = tInfo.login || teacherLogin || "admin";
        const nextName = tInfo.name || "";
        const nextRole = tInfo.role || "teacher";
        setTeacherLogin(nextLogin);
        setTeacherName(nextName);
        setTeacherRole(nextRole);
        saveAuthSession({
          mode: "teacher",
          teacherLogin: nextLogin,
          teacherPin,
          teacherName: nextName,
          teacherRole: nextRole,
          parentCode: "",
        });
        skipNextSyncRef.current = true;
        setData((prev) => ({
          groups: cloud.groups || [],
          records: cloud.records || {},
          coinLogs: cloud.coinLogs || [],
          selectedGroupId:
            (cloud.groups || []).find((g) => g.id === prev.selectedGroupId)?.id ||
            (cloud.groups && cloud.groups[0] ? cloud.groups[0].id : null),
        }));
        setCloudStatus("synced");
      } catch (err) {
        if (!cancelled) {
          console.warn("Cloud load warning:", err.message);
          setCloudStatus("offline");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [appMode, teacherLogin, teacherPin]);

  // Persist locally + debounced cloud sync in teacher mode
  useEffect(() => {
    saveState(data);
    if (appMode !== "teacher" || !teacherPin) return;
    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false;
      return;
    }
    setCloudStatus("syncing");
    clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(async () => {
      try {
        await cloudTeacherSync(teacherLogin, teacherPin, data);
        setCloudStatus("synced");
      } catch (err) {
        console.warn("Cloud sync failed:", err.message);
        setCloudStatus("offline");
      }
    }, 650);
    return () => clearTimeout(syncTimerRef.current);
  }, [data, appMode, teacherLogin, teacherPin]);

  // Load Parent Portal when in parent mode
  async function fetchParentPortal(codeToLoad) {
    const clean = String(codeToLoad || "").trim().toUpperCase();
    if (!clean) return;
    setParentLoading(true);
    setParentError("");
    try {
      const res = await cloudGetParentPortal(clean);
      setParentData(res);
      setParentCode(clean);
      saveAuthSession({ mode: "parent", teacherPin: "", parentCode: clean });
    } catch (err) {
      setParentError(err.message || "Ma'lumot topilmadi");
      setParentData(null);
    } finally {
      setParentLoading(false);
    }
  }

  useEffect(() => {
    if (appMode === "parent" && parentCode) {
      fetchParentPortal(parentCode);
    }
  }, [appMode]);

  function showToast(message) {
    setToast(message);
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => setToast(""), 2400);
  }

  function toggleTheme() {
    triggerHaptic("light");
    const next = !isDark;
    setIsDark(next);
    applyTelegramTheme(next);
  }

  function handleLogout() {
    triggerHaptic("light");
    saveAuthSession({
      mode: null,
      teacherLogin: "",
      teacherPin: "",
      teacherName: "",
      teacherRole: "teacher",
      parentCode: "",
    });
    skipNextSyncRef.current = true;
    setData({ groups: [], records: {}, coinLogs: [], selectedGroupId: null });
    setTeacherLogin("admin");
    setTeacherPin("");
    setTeacherName("");
    setTeacherRole("teacher");
    setParentCode("");
    setParentData(null);
    setAdminModalOpen(false);
    setAdminTeachers([]);
    setAppMode("welcome");
  }

  async function openAdminTeachersModal() {
    triggerHaptic("light");
    setAdminModalOpen(true);
    setAdminError("");
    setAdminForm({ id: "", name: "", login: "", password: "", is_active: true });
    setAdminLoading(true);
    try {
      const list = await cloudAdminListTeachers(teacherLogin, teacherPin);
      setAdminTeachers(list);
    } catch (err) {
      setAdminError(err.message || "Ustozlar ro'yxatini yuklab bo'lmadi");
    } finally {
      setAdminLoading(false);
    }
  }

  async function handleAdminSaveTeacher(e) {
    e.preventDefault();
    setAdminError("");
    if (adminForm.name.trim().length < 2) {
      setAdminError("Ustoz ismini kiriting");
      return;
    }
    if (adminForm.login.trim().length < 3) {
      setAdminError("Login kamida 3 ta belgi bo'lsin");
      return;
    }
    if (adminForm.password.trim().length < 4) {
      setAdminError("Parol kamida 4 ta belgi bo'lsin");
      return;
    }
    triggerHaptic("light");
    setAdminSaving(true);
    try {
      const saved = await cloudAdminUpsertTeacher(teacherLogin, teacherPin, adminForm);
      const list = await cloudAdminListTeachers(teacherLogin, teacherPin);
      setAdminTeachers(list);
      setAdminForm({ id: "", name: "", login: "", password: "", is_active: true });
      showToast(
        adminForm.id
          ? `✅ ${saved.name} yangilandi`
          : `✅ ${saved.name} qo'shildi (login: ${saved.login})`
      );
    } catch (err) {
      setAdminError(err.message || "Saqlashda xato");
    } finally {
      setAdminSaving(false);
    }
  }

  async function handleAdminDeleteTeacher(t) {
    if (!window.confirm(`"${t.name}" (${t.login}) va uning barcha guruhlari o'chirilsinmi?`)) {
      return;
    }
    triggerHaptic("medium");
    setAdminError("");
    try {
      await cloudAdminDeleteTeacher(teacherLogin, teacherPin, t.id);
      setAdminTeachers((prev) => prev.filter((item) => item.id !== t.id));
      showToast(`🗑️ ${t.name} o'chirildi`);
    } catch (err) {
      setAdminError(err.message || "O'chirishda xato");
    }
  }

  async function handleCopyTeacherInvite(t) {
    triggerHaptic("light");
    await copyTextSafe(buildTeacherInviteText(t));
    showToast(`📤 ${t.name} uchun login-parol nusxalandi`);
  }

  async function handleChangePinSubmit(e) {
    e.preventDefault();
    const oldP = (oldPinField || teacherPin).trim();
    const newP = newPinField.trim();
    if (newP.length < 4) {
      setPinModalError("Yangi parol kamida 4 ta belgidan iborat bo'lsin");
      return;
    }
    triggerHaptic("light");
    setPinModalLoading(true);
    setPinModalError("");
    try {
      await cloudChangeTeacherPin(teacherLogin, oldP, newP);
      setTeacherPin(newP);
      saveAuthSession({
        mode: "teacher",
        teacherLogin,
        teacherPin: newP,
        teacherName,
        teacherRole,
        parentCode: "",
      });
      setPinModalOpen(false);
      setOldPinField("");
      setNewPinField("");
      showToast("Parol yangilandi 🔐");
    } catch (err) {
      setPinModalError(err.message || "Parolni o'zgartirishda xato");
    } finally {
      setPinModalLoading(false);
    }
  }

  async function handleParentLoginSubmit(e) {
    e.preventDefault();
    const clean = codeInput.trim().toUpperCase();
    if (!clean) {
      setAuthError("O'quvchi kodini kiriting");
      return;
    }
    triggerHaptic("light");
    setAuthLoading(true);
    setAuthError("");
    try {
      const res = await cloudGetParentPortal(clean);
      setParentData(res);
      setParentCode(clean);
      saveAuthSession({ mode: "parent", teacherPin: "", parentCode: clean });
      setAppMode("parent");
    } catch (err) {
      setAuthError(err.message || "Bunday kod topilmadi. O'qituvchingizdan kodni tekshiring.");
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleTeacherLoginSubmit(e) {
    e.preventDefault();
    const login = (loginInput || "admin").trim().toLowerCase();
    const pin = pinInput.trim();
    if (!login) {
      setAuthError("Loginingizni kiriting");
      return;
    }
    if (!pin) {
      setAuthError("Parolni kiriting");
      return;
    }
    triggerHaptic("light");
    setAuthLoading(true);
    setAuthError("");
    try {
      const cloud = await cloudTeacherLoad(login, pin);
      const tInfo = cloud.teacher || {
        login,
        name: login === "admin" ? "Asosiy Ustoz (Admin)" : login,
        role: login === "admin" ? "admin" : "teacher",
      };
      skipNextSyncRef.current = true;
      setData({
        groups: cloud.groups || [],
        records: cloud.records || {},
        coinLogs: cloud.coinLogs || [],
        selectedGroupId: cloud.groups && cloud.groups[0] ? cloud.groups[0].id : null,
      });
      setTeacherLogin(tInfo.login);
      setTeacherPin(pin);
      setTeacherName(tInfo.name || "");
      setTeacherRole(tInfo.role || "teacher");
      saveAuthSession({
        mode: "teacher",
        teacherLogin: tInfo.login,
        teacherPin: pin,
        teacherName: tInfo.name || "",
        teacherRole: tInfo.role || "teacher",
        parentCode: "",
      });
      setCloudStatus("synced");
      setAppMode("teacher");
    } catch (err) {
      setAuthError(err.message || "Login yoki parol noto'g'ri");
    } finally {
      setAuthLoading(false);
    }
  }

  // -------------------------------------------------------------------------
  // Teacher Computed Data
  // -------------------------------------------------------------------------
  const activeGroup = useMemo(() => {
    return (
      data.groups.find((g) => g.id === data.selectedGroupId) ||
      data.groups[0] ||
      null
    );
  }, [data.groups, data.selectedGroupId]);

  const activeGroupId = activeGroup ? activeGroup.id : null;
  const students = activeGroup ? activeGroup.students : [];
  const dayRecords = useMemo(
    () => (activeGroupId ? getDayRecords(data, activeGroupId, selectedDate) : {}),
    [data, activeGroupId, selectedDate]
  );

  const dayCoinDeltaByStudent = useMemo(() => {
    const map = {};
    (data.coinLogs || []).forEach((log) => {
      if (log.log_date !== selectedDate) return;
      if (activeGroupId && log.group_id !== activeGroupId) return;
      map[log.student_id] = (map[log.student_id] || 0) + (Number(log.delta) || 0);
    });
    return map;
  }, [data.coinLogs, selectedDate, activeGroupId]);

  function computeStudentDraftOutcome(prevData, groupId, dateIso, draft) {
    const targetGroup = (prevData.groups || []).find((g) => g.id === groupId);
    const targetSt = targetGroup?.students?.find((s) => s.id === draft.studentId) || null;
    const savedCoins = targetSt ? (targetSt.coins ?? INITIAL_COINS) : INITIAL_COINS;

    let nextGroups = prevData.groups || [];
    let nextCoinLogs = prevData.coinLogs || [];

    // 1. Apply any staged deletions of existing saved coin logs
    if (draft.deletedLogIds && draft.deletedLogIds.length > 0) {
      draft.deletedLogIds.forEach((logId) => {
        const targetLog = nextCoinLogs.find((l) => l.id === logId);
        if (!targetLog) return;
        nextGroups = nextGroups.map((g) => {
          if (g.id !== targetLog.group_id) return g;
          return {
            ...g,
            students: g.students.map((st) => {
              if (st.id !== targetLog.student_id) return st;
              const current = st.coins ?? INITIAL_COINS;
              return {
                ...st,
                coins: Math.max(0, current - (Number(targetLog.delta) || 0)),
              };
            }),
          };
        });
        nextCoinLogs = nextCoinLogs.filter((l) => l.id !== logId);
      });
    }

    // 2. Apply automatic homework status coin if status changed
    if (draft.status !== draft.initialStatus) {
      const coinRes = applyAutoStatusCoin(
        nextGroups,
        nextCoinLogs,
        groupId,
        dateIso,
        draft.studentId,
        draft.status
      );
      nextGroups = coinRes.groups;
      nextCoinLogs = coinRes.coinLogs;
    }

    // 3. Apply staged manual coin operations (+/-)
    if (draft.pendingCoinOps && draft.pendingCoinOps.length > 0) {
      draft.pendingCoinOps.forEach((op) => {
        nextGroups = nextGroups.map((g) => {
          if (g.id !== groupId) return g;
          return {
            ...g,
            students: g.students.map((st) => {
              if (st.id !== draft.studentId) return st;
              const current = st.coins ?? INITIAL_COINS;
              return { ...st, coins: Math.max(0, current + (Number(op.delta) || 0)) };
            }),
          };
        });
        nextCoinLogs = [
          {
            id: op.id,
            group_id: groupId,
            student_id: draft.studentId,
            delta: op.delta,
            reason: op.reason,
            log_date: dateIso,
            created_at: op.created_at,
          },
          ...nextCoinLogs,
        ].slice(0, 500);
      });
    }

    // 4. Update homework status & note for the date
    const recKey = getRecordKey(groupId, dateIso);
    const prevDay = prevData.records[recKey] || {};
    const existingRec = prevDay[draft.studentId] || { status: null, note: "" };
    const nextRecords = {
      ...prevData.records,
      [recKey]: {
        ...prevDay,
        [draft.studentId]: {
          ...existingRec,
          status: draft.status,
          note: draft.note,
        },
      },
    };

    const nextGroup = nextGroups.find((g) => g.id === groupId);
    const nextSt = nextGroup?.students?.find((s) => s.id === draft.studentId) || null;
    const projectedCoins = nextSt ? (nextSt.coins ?? INITIAL_COINS) : savedCoins;

    const hasChanges =
      draft.status !== draft.initialStatus ||
      draft.note !== draft.initialNote ||
      (draft.pendingCoinOps && draft.pendingCoinOps.length > 0) ||
      (draft.deletedLogIds && draft.deletedLogIds.length > 0);

    return {
      nextState: {
        ...prevData,
        groups: nextGroups,
        coinLogs: nextCoinLogs,
        records: nextRecords,
      },
      savedCoins,
      projectedCoins,
      netCoinDelta: projectedCoins - savedCoins,
      hasChanges,
    };
  }

  function openStudentProfileModal(studentId, groupIdOverride = null) {
    const targetGroupId = groupIdOverride || activeGroupId;
    if (!targetGroupId) return;
    const targetGroup = data.groups.find((g) => g.id === targetGroupId);
    const st = targetGroup?.students?.find((s) => s.id === studentId);
    if (!st) return;

    triggerHaptic("light");
    const rec = getDayRecords(data, targetGroupId, selectedDate)[studentId] || {
      status: null,
      note: "",
    };
    setStudentProfileModal({ studentId, groupId: targetGroupId });
    setStudentDraft({
      studentId,
      initialStatus: rec.status || null,
      status: rec.status || null,
      initialNote: rec.note || "",
      note: rec.note || "",
      pendingCoinOps: [],
      deletedLogIds: [],
      coinReasonInput: "",
    });
  }

  function closeStudentProfileModal(force = false) {
    if (!force && studentProfileModal && studentDraft) {
      const { hasChanges } = computeStudentDraftOutcome(
        data,
        studentProfileModal.groupId,
        selectedDate,
        studentDraft
      );
      if (
        hasChanges &&
        !window.confirm("Saqlanmagan o'zgarishlar bor. Saqlamasdan yopasizmi?")
      ) {
        return;
      }
    }
    triggerHaptic("light");
    setStudentProfileModal(null);
    setStudentDraft(null);
  }

  function handleDraftToggleStatus(statusKey) {
    triggerHaptic("light");
    setStudentDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        status: prev.status === statusKey ? null : statusKey,
      };
    });
  }

  function handleDraftAddCoin(delta) {
    if (!studentProfileModal || !studentDraft) return;
    if (![-15, -10, -5, 5, 10, 15].includes(delta)) return;

    const preview = computeStudentDraftOutcome(
      data,
      studentProfileModal.groupId,
      selectedDate,
      studentDraft
    );
    if (delta < 0 && preview.projectedCoins <= 0) {
      triggerHaptic("light");
      showToast("Coin allaqachon 0");
      return;
    }

    triggerHaptic(delta > 0 ? "light" : "medium");
    const reasonText =
      (studentDraft.coinReasonInput || "").trim() ||
      (delta > 0 ? "Rag'batlantirish" : "Jarima");

    const op = {
      id: createId("coin"),
      delta,
      reason: reasonText,
      created_at: new Date().toISOString(),
    };

    setStudentDraft((prev) =>
      prev
        ? {
            ...prev,
            pendingCoinOps: [...prev.pendingCoinOps, op],
            coinReasonInput: "",
          }
        : prev
    );
  }

  function handleDraftRemovePendingCoin(opId) {
    triggerHaptic("light");
    setStudentDraft((prev) =>
      prev
        ? {
            ...prev,
            pendingCoinOps: prev.pendingCoinOps.filter((op) => op.id !== opId),
          }
        : prev
    );
  }

  function handleDraftToggleDeleteLog(logId) {
    triggerHaptic("light");
    setStudentDraft((prev) => {
      if (!prev) return prev;
      const exists = prev.deletedLogIds.includes(logId);
      return {
        ...prev,
        deletedLogIds: exists
          ? prev.deletedLogIds.filter((id) => id !== logId)
          : [...prev.deletedLogIds, logId],
      };
    });
  }

  function handleSaveStudentProfile() {
    if (!studentProfileModal || !studentDraft) return;
    const { groupId, studentId } = studentProfileModal;
    const outcome = computeStudentDraftOutcome(data, groupId, selectedDate, studentDraft);

    if (!outcome.hasChanges) {
      setStudentProfileModal(null);
      setStudentDraft(null);
      return;
    }

    const targetGroup = data.groups.find((g) => g.id === groupId);
    const targetSt = targetGroup?.students?.find((s) => s.id === studentId);

    triggerHaptic("medium");
    setData((prev) => {
      const res = computeStudentDraftOutcome(prev, groupId, selectedDate, studentDraft);
      return res.nextState;
    });

    setStudentProfileModal(null);
    setStudentDraft(null);

    const deltaPart =
      outcome.netCoinDelta !== 0
        ? ` (${outcome.netCoinDelta > 0 ? `+${outcome.netCoinDelta}` : outcome.netCoinDelta} 🪙)`
        : "";
    showToast(`✅ Saqlandi · ${targetSt ? targetSt.name : "O'quvchi"}${deltaPart}`);
  }

  const dailyStats = useMemo(() => {
    const counts = { done: 0, partial: 0, missed: 0, absent: 0, unmarked: 0 };
    students.forEach((st) => {
      const rec = dayRecords[st.id];
      if (rec && rec.status && counts[rec.status] !== undefined) {
        counts[rec.status] += 1;
      } else {
        counts.unmarked += 1;
      }
    });
    const presentTotal = Math.max(0, students.length - counts.absent);
    const completionPct =
      presentTotal > 0 ? Math.round((counts.done / presentTotal) * 100) : 0;
    return { ...counts, total: students.length, completionPct };
  }, [students, dayRecords]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((st) => {
      if (q && !st.name.toLowerCase().includes(q)) return false;
      if (statusFilter === "all") return true;
      const rec = dayRecords[st.id];
      return rec && rec.status === statusFilter;
    });
  }, [students, searchQuery, statusFilter, dayRecords]);

  // Actions: Homework Marking
  function selectGroup(groupId) {
    triggerHaptic("light");
    setData((prev) => ({ ...prev, selectedGroupId: groupId }));
  }

  function applyAutoStatusCoin(prevGroups, prevCoinLogs, groupId, dateIso, studentId, nextStatus) {
    const autoLogId = `auto_hw_${studentId}_${dateIso}`;
    const prevLogs = prevCoinLogs || [];
    const existingLog = prevLogs.find((l) => l.id === autoLogId) || null;
    const prevDelta = existingLog ? Number(existingLog.delta) || 0 : 0;
    const autoCfg = nextStatus ? STATUS_AUTO_COINS[nextStatus] || null : null;
    const nextDelta = autoCfg ? Number(autoCfg.delta) || 0 : 0;
    const netDiff = nextDelta - prevDelta;

    let updatedCoins = INITIAL_COINS;
    const nextGroups = prevGroups.map((g) => {
      if (g.id !== groupId) return g;
      return {
        ...g,
        students: g.students.map((st) => {
          if (st.id !== studentId) return st;
          const current = st.coins ?? INITIAL_COINS;
          updatedCoins = Math.max(0, current + netDiff);
          return { ...st, coins: updatedCoins };
        }),
      };
    });

    const filteredLogs = prevLogs.filter((l) => l.id !== autoLogId);
    const nextLogs =
      nextDelta !== 0
        ? [
            {
              id: autoLogId,
              group_id: groupId,
              student_id: studentId,
              delta: nextDelta,
              reason: autoCfg.reason,
              log_date: dateIso,
              created_at: new Date().toISOString(),
            },
            ...filteredLogs,
          ].slice(0, 500)
        : filteredLogs;

    return { groups: nextGroups, coinLogs: nextLogs, nextDelta, netDiff, updatedCoins };
  }

  function markAllDone() {
    if (!activeGroupId || students.length === 0) return;
    if (
      !window.confirm(
        `Guruhdagi barcha ${students.length} ta o'quvchini ✅ Bajardi (+5 🪙) deb belgilaysizmi?`
      )
    ) {
      return;
    }
    triggerHaptic("medium");
    const recKey = getRecordKey(activeGroupId, selectedDate);
    setData((prev) => {
      const prevDay = prev.records[recKey] || {};
      const nextDay = { ...prevDay };
      let nextGroups = prev.groups;
      let nextCoinLogs = prev.coinLogs || [];

      students.forEach((st) => {
        const existing = nextDay[st.id] || { status: null, note: "" };
        nextDay[st.id] = { ...existing, status: "done" };
        const coinRes = applyAutoStatusCoin(
          nextGroups,
          nextCoinLogs,
          activeGroupId,
          selectedDate,
          st.id,
          "done"
        );
        nextGroups = coinRes.groups;
        nextCoinLogs = coinRes.coinLogs;
      });

      return {
        ...prev,
        groups: nextGroups,
        coinLogs: nextCoinLogs,
        records: { ...prev.records, [recKey]: nextDay },
      };
    });
    showToast("Barcha o'quvchilar ✅ Bajardi (+5 🪙) deb belgilandi");
  }

  // Actions: Groups & Students CRUD
  function handleSaveGroup(e) {
    e.preventDefault();
    const name = groupNameInput.trim();
    if (!name) return;
    triggerHaptic("light");

    if (groupModal.mode === "add") {
      const newGroup = { id: createId("grp"), name, students: [] };
      setData((prev) => ({
        ...prev,
        groups: [...prev.groups, newGroup],
        selectedGroupId: newGroup.id,
      }));
      showToast(`"${name}" guruhi yaratildi`);
    } else if (groupModal.mode === "edit" && groupModal.group) {
      setData((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === groupModal.group.id ? { ...g, name } : g
        ),
      }));
      showToast("Guruh nomi yangilandi");
    }
    setGroupModal(null);
    setGroupNameInput("");
  }

  function handleDeleteGroup(group) {
    if (!window.confirm(`"${group.name}" guruhini va uning barcha o'quvchilarini o'chirasizmi?`)) {
      return;
    }
    triggerHaptic("medium");
    setData((prev) => {
      const remaining = prev.groups.filter((g) => g.id !== group.id);
      const nextRecords = {};
      Object.entries(prev.records).forEach(([k, v]) => {
        if (!k.startsWith(`${group.id}__`)) nextRecords[k] = v;
      });
      return {
        ...prev,
        groups: remaining,
        records: nextRecords,
        coinLogs: (prev.coinLogs || []).filter((l) => l.group_id !== group.id),
        selectedGroupId:
          prev.selectedGroupId === group.id
            ? remaining[0]?.id || null
            : prev.selectedGroupId,
      };
    });
    showToast(`"${group.name}" o'chirildi`);
  }

  function handleSaveStudent(e) {
    e.preventDefault();
    const raw = studentInput.trim();
    if (!raw || !studentModal) return;
    triggerHaptic("light");

    if (studentModal.mode === "single") {
      const newSt = {
        id: createId("st"),
        name: raw,
        parentCode: generateParentCode(),
        coins: INITIAL_COINS,
      };
      setData((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === studentModal.groupId
            ? { ...g, students: [...g.students, newSt] }
            : g
        ),
      }));
      showToast(`"${raw}" qo'shildi (🪙 ${INITIAL_COINS} coin)`);
    } else if (studentModal.mode === "bulk") {
      const lines = raw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) return;
      const newStudents = lines.map((name) => ({
        id: createId("st"),
        name,
        parentCode: generateParentCode(),
        coins: INITIAL_COINS,
      }));
      setData((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === studentModal.groupId
            ? { ...g, students: [...g.students, ...newStudents] }
            : g
        ),
      }));
      showToast(`${newStudents.length} ta o'quvchi qo'shildi (🪙 ${INITIAL_COINS} coin)`);
    } else if (studentModal.mode === "edit" && studentModal.student) {
      setData((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === studentModal.groupId
            ? {
                ...g,
                students: g.students.map((st) =>
                  st.id === studentModal.student.id ? { ...st, name: raw } : st
                ),
              }
            : g
        ),
      }));
      showToast("O'quvchi ismi yangilandi");
    }

    setStudentModal(null);
    setStudentInput("");
  }

  function handleDeleteStudent(groupId, student) {
    if (!window.confirm(`"${student.name}" o'quvchisini o'chirasizmi?`)) return;
    triggerHaptic("light");
    setData((prev) => ({
      ...prev,
      groups: prev.groups.map((g) =>
        g.id === groupId
          ? { ...g, students: g.students.filter((st) => st.id !== student.id) }
          : g
      ),
      coinLogs: (prev.coinLogs || []).filter((l) => l.student_id !== student.id),
    }));
    showToast("O'quvchi o'chirildi");
  }

  async function handleCopyParentCodeOnly(student) {
    triggerHaptic("light");
    await copyTextSafe(student.parentCode);
    showToast(`🔑 Kod nusxalandi: ${student.parentCode} (${student.name})`);
  }

  async function handleShareStudentWithParent(student, groupName) {
    triggerHaptic("light");
    const msg = buildParentShareText(student, groupName);
    await copyTextSafe(msg);
    showToast(`Ota-ona taklifi nusxalandi (${student.parentCode}) 📤`);
  }

  // Group Statistics Calculation
  const groupStats = useMemo(() => {
    if (!activeGroup) {
      return {
        checkedDays: 0,
        avgCompletion: 0,
        avgCoins: INITIAL_COINS,
        topCoins: INITIAL_COINS,
        rankings: [],
        coinRankings: [],
      };
    }
    const prefix = `${activeGroup.id}__`;
    const dayEntries = Object.entries(data.records).filter(([key, dayObj]) => {
      if (!key.startsWith(prefix)) return false;
      return Object.values(dayObj || {}).some((r) => r && r.status);
    });

    const checkedDays = dayEntries.length;
    let totalDayPctSum = 0;

    dayEntries.forEach(([, dayObj]) => {
      let done = 0;
      let present = 0;
      activeGroup.students.forEach((st) => {
        const stRec = dayObj[st.id];
        if (!stRec || !stRec.status) return;
        if (stRec.status !== "absent") present += 1;
        if (stRec.status === "done") done += 1;
      });
      if (present > 0) totalDayPctSum += (done / present) * 100;
    });

    const avgCompletion =
      checkedDays > 0 ? Math.round(totalDayPctSum / checkedDays) : 0;

    const studentItems = activeGroup.students.map((st) => {
      let done = 0;
      let partial = 0;
      let missed = 0;
      let absent = 0;
      dayEntries.forEach(([, dayObj]) => {
        const rec = dayObj[st.id];
        if (!rec || !rec.status) return;
        if (rec.status === "done") done += 1;
        else if (rec.status === "partial") partial += 1;
        else if (rec.status === "missed") missed += 1;
        else if (rec.status === "absent") absent += 1;
      });
      const evaluated = done + partial + missed;
      const pct = evaluated > 0 ? Math.round((done / evaluated) * 100) : 0;
      const needsAttention = evaluated > 0 && pct < 50;
      const coins = st.coins ?? INITIAL_COINS;
      return {
        ...st,
        coins,
        done,
        partial,
        missed,
        absent,
        evaluated,
        pct,
        needsAttention,
      };
    });

    const rankings = [...studentItems].sort(
      (a, b) => b.pct - a.pct || b.done - a.done || a.name.localeCompare(b.name)
    );
    const coinRankings = [...studentItems].sort(
      (a, b) => b.coins - a.coins || b.pct - a.pct || a.name.localeCompare(b.name)
    );
    const totalCoins = studentItems.reduce((acc, s) => acc + s.coins, 0);
    const avgCoins =
      studentItems.length > 0 ? Math.round(totalCoins / studentItems.length) : INITIAL_COINS;
    const topCoins = coinRankings[0] ? coinRankings[0].coins : INITIAL_COINS;

    return { checkedDays, avgCompletion, avgCoins, topCoins, rankings, coinRankings };
  }, [activeGroup, data.records]);

  // Formatted Report Text
  const reportText = useMemo(() => {
    if (!activeGroup) return "Guruh tanlanmagan.";
    const lines = [
      `📚 Uy vazifasi hisoboti`,
      `👥 Guruh: ${activeGroup.name}`,
      `📅 Sana: ${formatUzDate(selectedDate)}`,
      `📊 Bajarilish: ${dailyStats.completionPct}% (✅ ${dailyStats.done} | ⚠️ ${dailyStats.partial} | ❌ ${dailyStats.missed} | ➖ ${dailyStats.absent})`,
      ``,
    ];

    const list = onlyUnfinishedReport
      ? students.filter((st) => {
          const stKey = dayRecords[st.id]?.status;
          return stKey === "missed" || stKey === "partial";
        })
      : students;

    if (onlyUnfinishedReport) {
      lines.push(`⚠️ Bajarmagan / chala qilgan o'quvchilar:`);
    } else {
      lines.push(`📋 O'quvchilar holati:`);
    }

    if (list.length === 0) {
      lines.push(
        onlyUnfinishedReport
          ? `🎉 Barcha qatnashgan o'quvchilar uy vazifasini bajargan!`
          : `Ro'yxat bo'sh.`
      );
    } else {
      list.forEach((st, idx) => {
        const rec = dayRecords[st.id] || {};
        const cfg = rec.status ? STATUS_CONFIG[rec.status] : null;
        const badge = cfg ? `${cfg.emoji} ${cfg.label}` : "⬜ Belgilanmagan";
        const notePart = rec.note ? ` — "${rec.note}"` : "";
        let coinPart = "";
        if (includeCoinsInReport) {
          const coins = st.coins ?? INITIAL_COINS;
          const delta = dayCoinDeltaByStudent[st.id] || 0;
          const deltaStr = delta !== 0 ? ` (${delta > 0 ? "+" : ""}${delta})` : "";
          coinPart = ` | 🪙 ${coins}${deltaStr}`;
        }
        lines.push(`${idx + 1}. ${st.name} — ${badge}${coinPart}${notePart}`);
      });
    }

    if (includeCoinsInReport && groupStats.coinRankings.length > 0) {
      const medals = ["🥇", "🥈", "🥉"];
      lines.push(``);
      lines.push(`🏆 Coin Top-3:`);
      groupStats.coinRankings.slice(0, 3).forEach((st, i) => {
        lines.push(`${medals[i]} ${st.name} — 🪙 ${st.coins} coin`);
      });
    }

    return lines.join("\n");
  }, [
    activeGroup,
    selectedDate,
    dailyStats,
    students,
    dayRecords,
    onlyUnfinishedReport,
    includeCoinsInReport,
    dayCoinDeltaByStudent,
    groupStats.coinRankings,
  ]);

  async function handleCopyReport() {
    triggerHaptic("light");
    await copyTextSafe(reportText);
    showToast("Hisobot nusxalandi 📋");
  }

  function handleExportCsv() {
    if (!activeGroup) return;
    triggerHaptic("light");
    const headers = ["#", "O'quvchi", "Guruh", "Sana", "Holat", "Coin", "Bugungi coin", "Izoh"];
    const escapeCsv = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;

    const rows = students.map((st, idx) => {
      const rec = dayRecords[st.id] || {};
      const statusLabel = rec.status ? STATUS_CONFIG[rec.status].label : "Belgilanmagan";
      const coins = st.coins ?? INITIAL_COINS;
      const dayDelta = dayCoinDeltaByStudent[st.id] || 0;
      return [
        idx + 1,
        st.name,
        activeGroup.name,
        selectedDate,
        statusLabel,
        coins,
        dayDelta > 0 ? `+${dayDelta}` : dayDelta,
        rec.note || "",
      ]
        .map(escapeCsv)
        .join(",");
    });

    const csvContent = "\uFEFF" + [headers.map(escapeCsv).join(","), ...rows].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `vazifa_${activeGroup.name.replace(/\s+/g, "_")}_${selectedDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("CSV fayl yuklab olindi 📥");
  }

  // -------------------------------------------------------------------------
  // WELCOME / ROLE SELECTION SCREEN
  // -------------------------------------------------------------------------
  if (appMode === "welcome") {
    return html`
      <div class="app-container flex flex-col justify-between p-5">
        <div class="flex justify-end">
          <button
            type="button"
            onClick=${toggleTheme}
            class="w-9 h-9 rounded-xl tg-card flex items-center justify-center text-base"
          >
            ${isDark ? "☀️" : "🌙"}
          </button>
        </div>

        <div class="space-y-5 my-auto py-6 animate-fade-up">
          <div class="text-center space-y-2">
            <div class="w-16 h-16 mx-auto rounded-2xl bg-blue-600 text-white flex items-center justify-center font-black text-3xl shadow-lg shadow-blue-500/30">
              ✓
            </div>
            <h1 class="text-2xl font-black m-0">Vazifa Nazorati</h1>
            <p class="text-sm tg-hint m-0">
              O'quvchilarning uy vazifalari va kunlik natijalari
            </p>
          </div>

          <div class="tg-card rounded-3xl p-4 shadow-sm space-y-4">
            <div class="grid grid-cols-2 gap-1.5 p-1 rounded-2xl tg-secondary">
              <button
                type="button"
                onClick=${() => {
                  setWelcomeTab("parent");
                  setAuthError("");
                }}
                class=${`py-2.5 rounded-xl text-xs font-extrabold transition-all ${
                  welcomeTab === "parent"
                    ? "bg-blue-600 text-white shadow-sm"
                    : "tg-hint"
                }`}
              >
                👨‍👩‍👧 Ota-ona / O'quvchi
              </button>
              <button
                type="button"
                onClick=${() => {
                  setWelcomeTab("teacher");
                  setAuthError("");
                }}
                class=${`py-2.5 rounded-xl text-xs font-extrabold transition-all ${
                  welcomeTab === "teacher"
                    ? "bg-blue-600 text-white shadow-sm"
                    : "tg-hint"
                }`}
              >
                👨‍🏫 O'qituvchi
              </button>
            </div>

            ${welcomeTab === "parent"
              ? html`
                  <form onSubmit=${handleParentLoginSubmit} class="space-y-3">
                    <div>
                      <label class="block text-xs font-bold tg-hint mb-1.5">
                        Farzandingizning 6 xonali kodini kiriting
                      </label>
                      <input
                        type="text"
                        value=${codeInput}
                        onInput=${(e) => setCodeInput(e.target.value.toUpperCase())}
                        placeholder="Masalan: AZI201"
                        maxLength="10"
                        class="w-full tg-secondary tg-text text-center tracking-widest uppercase font-extrabold text-lg py-3 px-4 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/40"
                      />
                    </div>
                    ${authError &&
                    html`<div class="text-xs text-rose-500 font-semibold text-center">${authError}</div>`}
                    <button
                      type="submit"
                      disabled=${authLoading}
                      class="w-full py-3.5 rounded-xl bg-blue-600 text-white font-extrabold text-sm shadow-sm active:scale-95 transition-transform disabled:opacity-60"
                    >
                      ${authLoading ? "Tekshirilmoqda..." : "Natijalarni ko'rish"}
                    </button>
                    <p class="text-[11px] tg-hint text-center m-0">
                      Kodni o'qituvchingizdan oling (bir marta kiritilsa, ilova eslab qoladi).
                    </p>
                  </form>
                `
              : html`
                  <form onSubmit=${handleTeacherLoginSubmit} class="space-y-3">
                    <div>
                      <label class="block text-xs font-bold tg-hint mb-1">
                        O'qituvchi logini
                      </label>
                      <input
                        type="text"
                        autoCapitalize="none"
                        autoCorrect="off"
                        value=${loginInput}
                        onInput=${(e) => setLoginInput(e.target.value)}
                        placeholder="Masalan: admin"
                        class="w-full tg-secondary tg-text font-bold text-sm py-3 px-4 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/40"
                      />
                    </div>
                    <div>
                      <label class="block text-xs font-bold tg-hint mb-1">
                        Parol / PIN kod
                      </label>
                      <input
                        type="password"
                        value=${pinInput}
                        onInput=${(e) => setPinInput(e.target.value)}
                        placeholder="••••"
                        class="w-full tg-secondary tg-text font-extrabold text-base py-3 px-4 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/40"
                      />
                    </div>
                    ${authError &&
                    html`<div class="text-xs text-rose-500 font-semibold text-center">${authError}</div>`}
                    <button
                      type="submit"
                      disabled=${authLoading}
                      class="w-full py-3.5 rounded-xl bg-blue-600 text-white font-extrabold text-sm shadow-sm active:scale-95 transition-transform disabled:opacity-60"
                    >
                      ${authLoading ? "Kirilmoqda..." : "O'qituvchi sifatida kirish"}
                    </button>
                    <p class="text-[11px] tg-hint text-center m-0">
                      Login va parolni admindan oling
                    </p>
                  </form>
                `}
          </div>
        </div>

        <div class="text-center text-[11px] tg-hint">
          Vazifa Nazorati · Cloud sinxronizatsiya
        </div>
      </div>
    `;
  }

  // -------------------------------------------------------------------------
  // PARENT / STUDENT PORTAL SCREEN
  // -------------------------------------------------------------------------
  if (appMode === "parent") {
    const todayIso = getTodayIso();
    const records = Array.isArray(parentData?.records) ? parentData.records : [];
    const coinLogs = Array.isArray(parentData?.coin_logs) ? parentData.coin_logs : [];
    const leaderboard = Array.isArray(parentData?.leaderboard) ? parentData.leaderboard : [];
    const groupStatsCloud = parentData?.group_stats || null;
    const todayRec = records.find((r) => r.date === todayIso) || null;
    const st = parentData?.student;
    const stats = parentData?.stats;

    const parentNavTabs = [
      { id: "home", label: "Asosiy", icon: "home" },
      { id: "stats", label: "Statistika", icon: "stats" },
      { id: "rating", label: "Reyting", icon: "trophy" },
    ];

    const studentCoins = stats?.coins ?? st?.coins ?? INITIAL_COINS;

    // Best streak across all records (ignoring absent)
    let bestStreak = 0;
    let runningStreak = 0;
    [...records]
      .sort((a, b) => (a.date > b.date ? 1 : -1))
      .forEach((r) => {
        if (r.status === "absent" || !r.status) return;
        if (r.status === "done") {
          runningStreak += 1;
          if (runningStreak > bestStreak) bestStreak = runningStreak;
        } else {
          runningStreak = 0;
        }
      });

    // Period-filtered homework stats
    const periodCutoff =
      parentStatsPeriod === "7"
        ? shiftDateIso(todayIso, -6)
        : parentStatsPeriod === "30"
        ? shiftDateIso(todayIso, -29)
        : null;

    const periodRecords = periodCutoff
      ? records.filter((r) => r.date >= periodCutoff)
      : records;

    let pDone = 0;
    let pPartial = 0;
    let pMissed = 0;
    let pAbsent = 0;
    periodRecords.forEach((r) => {
      if (r.status === "done") pDone += 1;
      else if (r.status === "partial") pPartial += 1;
      else if (r.status === "missed") pMissed += 1;
      else if (r.status === "absent") pAbsent += 1;
    });
    const pEval = pDone + pPartial + pMissed;
    const pTotal = pEval + pAbsent;
    const pPct = pEval > 0 ? Math.round((pDone / pEval) * 100) : 0;
    const pAttendance = pTotal > 0 ? Math.round((pEval / pTotal) * 100) : 0;

    // Coin summary for selected period
    const periodCoinLogs = periodCutoff
      ? coinLogs.filter((l) => (l.date || "") >= periodCutoff)
      : coinLogs;
    let coinEarned = 0;
    let coinDeducted = 0;
    periodCoinLogs.forEach((l) => {
      const d = Number(l.delta) || 0;
      if (d > 0) coinEarned += d;
      else if (d < 0) coinDeducted += Math.abs(d);
    });
    const coinNet = coinEarned - coinDeducted;

    // Last 14 days visual activity map
    const recByDate = {};
    records.forEach((r) => {
      recByDate[r.date] = r;
    });
    const last14Days = [];
    for (let i = 13; i >= 0; i--) {
      const iso = shiftDateIso(todayIso, -i);
      const dayNum = Number(iso.split("-")[2]);
      last14Days.push({
        iso,
        dayNum,
        rec: recByDate[iso] || null,
        isToday: iso === todayIso,
      });
    }

    function renderParentHomeTab() {
      return html`
        <!-- Hero Card -->
        <div class="rounded-3xl p-5 bg-gradient-to-br from-slate-900 to-blue-950 text-white shadow-md space-y-4">
          <div class="flex items-start justify-between gap-2">
            <div>
              <div class="text-xs text-blue-200 font-semibold">${st.group_name}</div>
              <div class="text-xl font-black mt-0.5">${st.name}</div>
            </div>
            ${stats.evaluated > 0 && stats.pct < 50
              ? html`<span class="px-2.5 py-1 rounded-full bg-rose-500/25 text-rose-200 text-[11px] font-extrabold">⚠️ Nazorat kerak</span>`
              : html`<span class="px-2.5 py-1 rounded-full bg-emerald-500/25 text-emerald-200 text-[11px] font-extrabold">☁️ Jonli</span>`}
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div class="rounded-2xl bg-amber-400/20 border border-amber-300/25 p-3 text-center">
              <div class="text-2xl font-black text-amber-300">🪙 ${studentCoins}</div>
              <div class="text-[11px] text-amber-100/90 mt-0.5">Jami coin</div>
            </div>
            <button
              type="button"
              onClick=${() => {
                triggerHaptic("light");
                setParentTab("rating");
              }}
              class="rounded-2xl bg-white/10 hover:bg-white/15 active:scale-[0.98] transition p-3 text-center"
            >
              <div class="text-2xl font-black text-amber-200">#${stats.coin_rank ?? stats.rank}</div>
              <div class="text-[11px] text-slate-300 mt-0.5">Coin reytingi (${stats.group_size} tadan) →</div>
            </button>
            <button
              type="button"
              onClick=${() => {
                triggerHaptic("light");
                setParentTab("stats");
              }}
              class="rounded-2xl bg-white/10 hover:bg-white/15 active:scale-[0.98] transition p-2.5 text-center"
            >
              <div class="text-lg font-black text-emerald-300">${stats.pct}%</div>
              <div class="text-[11px] text-slate-300 mt-0.5">Bajarilish →</div>
            </button>
            <div class="rounded-2xl bg-white/10 p-2.5 text-center">
              <div class="text-lg font-black text-sky-300">🔥 ${stats.streak}</div>
              <div class="text-[11px] text-slate-300 mt-0.5">Ketma-ket</div>
            </div>
          </div>
        </div>

        <!-- Today's Status -->
        <div class="tg-card rounded-2xl p-4 shadow-sm space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold uppercase tracking-wider tg-hint">Bugungi holat</span>
            <span class="text-xs tg-hint">${formatUzDate(todayIso)}</span>
          </div>
          ${todayRec && STATUS_CONFIG[todayRec.status]
            ? html`
                <div class="flex items-center gap-3 pt-1">
                  <div class="text-2xl">${STATUS_CONFIG[todayRec.status].emoji}</div>
                  <div>
                    <div class="font-extrabold text-base">${STATUS_CONFIG[todayRec.status].label}</div>
                    ${todayRec.note &&
                    html`<div class="text-xs tg-hint mt-0.5">💬 Izoh: "${todayRec.note}"</div>`}
                  </div>
                </div>
              `
            : html`
                <div class="text-sm tg-hint py-1">
                  Bugungi uy vazifasi hali tekshirilmagan.
                </div>
              `}
        </div>

        <!-- Summary Counts -->
        <div class="grid grid-cols-4 gap-2 text-center text-xs">
          <div class="tg-card rounded-2xl py-2.5">
            <div class="font-black text-base text-emerald-600 dark:text-emerald-400">${stats.done}</div>
            <div class="tg-hint text-[11px]">✅ Bajardi</div>
          </div>
          <div class="tg-card rounded-2xl py-2.5">
            <div class="font-black text-base text-amber-600 dark:text-amber-400">${stats.partial}</div>
            <div class="tg-hint text-[11px]">⚠️ Chala</div>
          </div>
          <div class="tg-card rounded-2xl py-2.5">
            <div class="font-black text-base text-rose-600 dark:text-rose-400">${stats.missed}</div>
            <div class="tg-hint text-[11px]">❌ Yo'q</div>
          </div>
          <div class="tg-card rounded-2xl py-2.5">
            <div class="font-black text-base text-slate-500">${stats.absent}</div>
            <div class="tg-hint text-[11px]">➖ Kelmadi</div>
          </div>
        </div>

        <!-- Coin History -->
        <div class="tg-card rounded-2xl p-4 shadow-sm space-y-2.5">
          <div class="flex items-center justify-between">
            <h2 class="text-[15px] font-extrabold m-0">🪙 Coin tarixi</h2>
            <span class="text-xs font-extrabold text-amber-600 dark:text-amber-400">
              ${studentCoins} coin
            </span>
          </div>
          ${coinLogs.length === 0
            ? html`<div class="py-4 text-center text-xs tg-hint">Hali coin o'zgarishlari yo'q (boshlang'ich: ${INITIAL_COINS} coin).</div>`
            : html`
                <div class="divide-y divide-slate-200/60 dark:divide-slate-700/60">
                  ${coinLogs.map((log) => {
                    const isPlus = Number(log.delta) > 0;
                    return html`
                      <div key=${log.id} class="py-2 flex items-center justify-between gap-3">
                        <div class="min-w-0">
                          <div class="text-sm font-bold truncate">
                            ${log.reason || (isPlus ? "Rag'batlantirish" : "Jarima")}
                          </div>
                          <div class="text-[11px] tg-hint">${formatUzDate(log.date)}</div>
                        </div>
                        <span
                          class=${`shrink-0 px-2.5 py-1 rounded-xl text-xs font-extrabold ${
                            isPlus
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          }`}
                        >
                          ${isPlus ? `+${log.delta}` : log.delta} 🪙
                        </span>
                      </div>
                    `;
                  })}
                </div>
              `}
        </div>

        <!-- Full History -->
        <div class="tg-card rounded-2xl p-4 shadow-sm space-y-2.5">
          <h2 class="text-[15px] font-extrabold m-0">Uy vazifalari tarixi</h2>
          ${records.length === 0
            ? html`<div class="py-6 text-center text-sm tg-hint">Hali yozuvlar yo'q.</div>`
            : html`
                <div class="divide-y divide-slate-200/60 dark:divide-slate-700/60">
                  ${records.map((r) => {
                    const cfg = STATUS_CONFIG[r.status] || { emoji: "⬜", label: "Belgilanmagan" };
                    return html`
                      <div key=${r.date} class="py-2.5 flex items-start justify-between gap-3">
                        <div>
                          <div class="text-sm font-bold">${formatUzDate(r.date)}</div>
                          ${r.note &&
                          html`<div class="text-xs tg-hint mt-0.5">💬 ${r.note}</div>`}
                        </div>
                        <span class="shrink-0 px-2.5 py-1 rounded-xl tg-secondary text-xs font-bold">
                          ${cfg.emoji} ${cfg.label}
                        </span>
                      </div>
                    `;
                  })}
                </div>
              `}
        </div>
      `;
    }

    function renderParentStatsTab() {
      const avgPct = groupStatsCloud ? Number(groupStatsCloud.avg_pct) || 0 : null;
      const avgCoins = groupStatsCloud ? Number(groupStatsCloud.avg_coins) || INITIAL_COINS : null;
      const maxCompareCoins = Math.max(
        INITIAL_COINS,
        studentCoins,
        avgCoins || INITIAL_COINS,
        Number(groupStatsCloud?.top_coins) || INITIAL_COINS
      );
      const pctDiff = avgPct !== null ? stats.pct - avgPct : null;
      const coinDiff = avgCoins !== null ? studentCoins - avgCoins : null;

      return html`
        <!-- Period selector -->
        <div class="grid grid-cols-3 gap-1.5 p-1 rounded-2xl tg-card shadow-sm">
          ${[
            { key: "7", label: "7 kun" },
            { key: "30", label: "30 kun" },
            { key: "all", label: "Hammasi" },
          ].map(
            (opt) => html`
              <button
                key=${opt.key}
                type="button"
                onClick=${() => {
                  triggerHaptic("light");
                  setParentStatsPeriod(opt.key);
                }}
                class=${`py-2 rounded-xl text-xs font-extrabold transition-all ${
                  parentStatsPeriod === opt.key
                    ? "bg-blue-600 text-white shadow-sm"
                    : "tg-hint"
                }`}
              >
                ${opt.label}
              </button>
            `
          )}
        </div>

        <!-- Completion & Attendance Card -->
        <div class="tg-card rounded-2xl p-4 shadow-sm space-y-3.5">
          <div class="flex items-center justify-between">
            <div>
              <div class="text-xs font-bold uppercase tracking-wider tg-hint">Vazifa bajarilishi</div>
              <div class="text-2xl font-black mt-0.5">
                ${pPct}%
                <span class="text-xs font-semibold tg-hint ml-1.5">
                  (${pDone}/${pEval} dars)
                </span>
              </div>
            </div>
            <div class="text-right">
              <div class="text-[11px] tg-hint font-semibold">Davomat</div>
              <div class="text-base font-extrabold text-blue-600 dark:text-blue-400">
                ${pTotal > 0 ? `${pAttendance}%` : "—"}
              </div>
            </div>
          </div>

          <div class="w-full h-3 rounded-full tg-secondary overflow-hidden">
            <div
              class=${`h-full rounded-full transition-all duration-300 ${
                pPct >= 80
                  ? "bg-emerald-500"
                  : pPct >= 50
                  ? "bg-amber-500"
                  : "bg-rose-500"
              }`}
              style=${{ width: `${pPct}%` }}
            ></div>
          </div>

          <div class="grid grid-cols-4 gap-2 text-center pt-1">
            <div class="rounded-xl tg-secondary py-2">
              <div class="text-sm font-black text-emerald-600 dark:text-emerald-400">${pDone}</div>
              <div class="text-[10px] tg-hint">✅ Bajardi</div>
            </div>
            <div class="rounded-xl tg-secondary py-2">
              <div class="text-sm font-black text-amber-600 dark:text-amber-400">${pPartial}</div>
              <div class="text-[10px] tg-hint">⚠️ Chala</div>
            </div>
            <div class="rounded-xl tg-secondary py-2">
              <div class="text-sm font-black text-rose-600 dark:text-rose-400">${pMissed}</div>
              <div class="text-[10px] tg-hint">❌ Yo'q</div>
            </div>
            <div class="rounded-xl tg-secondary py-2">
              <div class="text-sm font-black text-slate-500">${pAbsent}</div>
              <div class="text-[10px] tg-hint">➖ Kelmadi</div>
            </div>
          </div>
        </div>

        <!-- 14-day Activity Strip -->
        <div class="tg-card rounded-2xl p-4 shadow-sm space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="text-[15px] font-extrabold m-0">📅 Oxirgi 14 kun</h2>
            <span class="text-[11px] tg-hint">Chapdan o'ngga</span>
          </div>
          <div class="grid grid-cols-7 gap-1.5">
            ${last14Days.map((d) => {
              const status = d.rec?.status;
              let tileClass = "tg-secondary tg-hint";
              let icon = "·";
              if (status === "done") {
                tileClass = "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30";
                icon = "✅";
              } else if (status === "partial") {
                tileClass = "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30";
                icon = "⚠️";
              } else if (status === "missed") {
                tileClass = "bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30";
                icon = "❌";
              } else if (status === "absent") {
                tileClass = "bg-slate-400/15 text-slate-500 border border-slate-400/25";
                icon = "➖";
              }
              return html`
                <div
                  key=${d.iso}
                  title=${`${formatUzDate(d.iso)}${status && STATUS_CONFIG[status] ? ` — ${STATUS_CONFIG[status].label}` : ""}`}
                  class=${`rounded-xl py-1.5 flex flex-col items-center justify-center ${tileClass} ${
                    d.isToday ? "ring-2 ring-blue-500/60" : ""
                  }`}
                >
                  <span class="text-xs leading-none">${icon}</span>
                  <span class="text-[10px] font-bold mt-1 opacity-80">${d.dayNum}</span>
                </div>
              `;
            })}
          </div>
        </div>

        <!-- Comparison with Group Average -->
        ${groupStatsCloud &&
        html`
          <div class="tg-card rounded-2xl p-4 shadow-sm space-y-3.5">
            <div class="flex items-center justify-between">
              <h2 class="text-[15px] font-extrabold m-0">📊 Guruh bilan solishtirish</h2>
              <span class="text-[11px] tg-hint">${groupStatsCloud.group_size} o'quvchi</span>
            </div>

            <!-- Homework % comparison -->
            <div class="space-y-1.5">
              <div class="flex items-center justify-between text-xs">
                <span class="font-bold">Vazifa bajarilishi</span>
                <span
                  class=${`font-extrabold ${
                    pctDiff >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  ${pctDiff >= 0 ? `+${pctDiff}% yuqori` : `${pctDiff}% past`}
                </span>
              </div>
              <div class="space-y-1">
                <div class="flex items-center gap-2 text-[11px]">
                  <span class="w-24 shrink-0 font-bold truncate">Farzandingiz</span>
                  <div class="flex-1 h-2 rounded-full tg-secondary overflow-hidden">
                    <div
                      class="h-full rounded-full bg-blue-600"
                      style=${{ width: `${stats.pct}%` }}
                    ></div>
                  </div>
                  <span class="w-9 text-right font-extrabold">${stats.pct}%</span>
                </div>
                <div class="flex items-center gap-2 text-[11px] tg-hint">
                  <span class="w-24 shrink-0 truncate">Guruh o'rtachasi</span>
                  <div class="flex-1 h-2 rounded-full tg-secondary overflow-hidden">
                    <div
                      class="h-full rounded-full bg-slate-400 dark:bg-slate-500"
                      style=${{ width: `${avgPct}%` }}
                    ></div>
                  </div>
                  <span class="w-9 text-right font-bold">${avgPct}%</span>
                </div>
              </div>
            </div>

            <!-- Coins comparison -->
            <div class="space-y-1.5 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
              <div class="flex items-center justify-between text-xs">
                <span class="font-bold">🪙 Coin ko'rsatkichi</span>
                <span
                  class=${`font-extrabold ${
                    coinDiff >= 0
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  ${coinDiff >= 0 ? `+${coinDiff} ko'p` : `${coinDiff} kam`}
                </span>
              </div>
              <div class="space-y-1">
                <div class="flex items-center gap-2 text-[11px]">
                  <span class="w-24 shrink-0 font-bold truncate">Farzandingiz</span>
                  <div class="flex-1 h-2 rounded-full tg-secondary overflow-hidden">
                    <div
                      class="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-400"
                      style=${{ width: `${Math.min(100, Math.round((studentCoins / maxCompareCoins) * 100))}%` }}
                    ></div>
                  </div>
                  <span class="w-9 text-right font-extrabold">${studentCoins}</span>
                </div>
                <div class="flex items-center gap-2 text-[11px] tg-hint">
                  <span class="w-24 shrink-0 truncate">Guruh o'rtachasi</span>
                  <div class="flex-1 h-2 rounded-full tg-secondary overflow-hidden">
                    <div
                      class="h-full rounded-full bg-slate-400 dark:bg-slate-500"
                      style=${{ width: `${Math.min(100, Math.round((avgCoins / maxCompareCoins) * 100))}%` }}
                    ></div>
                  </div>
                  <span class="w-9 text-right font-bold">${avgCoins}</span>
                </div>
              </div>
            </div>
          </div>
        `}

        <!-- Coin & Streak Analytics -->
        <div class="tg-card rounded-2xl p-4 shadow-sm space-y-3">
          <h2 class="text-[15px] font-extrabold m-0">🪙 Coin va intizom tahlili</h2>
          <div class="grid grid-cols-3 gap-2 text-center">
            <div class="rounded-xl bg-emerald-500/10 py-2.5 px-1">
              <div class="text-sm font-black text-emerald-600 dark:text-emerald-400">+${coinEarned}</div>
              <div class="text-[10px] tg-hint mt-0.5">Rag'bat</div>
            </div>
            <div class="rounded-xl bg-rose-500/10 py-2.5 px-1">
              <div class="text-sm font-black text-rose-600 dark:text-rose-400">-${coinDeducted}</div>
              <div class="text-[10px] tg-hint mt-0.5">Jarima</div>
            </div>
            <div class="rounded-xl bg-amber-500/10 py-2.5 px-1">
              <div class="text-sm font-black text-amber-600 dark:text-amber-400">
                ${coinNet > 0 ? `+${coinNet}` : coinNet}
              </div>
              <div class="text-[10px] tg-hint mt-0.5">Sof o'zgarish</div>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2 pt-1">
            <div class="rounded-xl tg-secondary p-3 flex items-center gap-2.5">
              <span class="text-xl">🔥</span>
              <div>
                <div class="text-base font-black leading-tight">${stats.streak} kun</div>
                <div class="text-[11px] tg-hint">Hozirgi ketma-ketlik</div>
              </div>
            </div>
            <div class="rounded-xl tg-secondary p-3 flex items-center gap-2.5">
              <span class="text-xl">🏅</span>
              <div>
                <div class="text-base font-black leading-tight">${Math.max(bestStreak, stats.streak)} kun</div>
                <div class="text-[11px] tg-hint">Eng yaxshi rekord</div>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    function renderParentRatingTab() {
      const sortedList = [...leaderboard].sort((a, b) =>
        parentRatingMode === "coins"
          ? (a.coin_rank || 0) - (b.coin_rank || 0)
          : (a.hw_rank || 0) - (b.hw_rank || 0)
      );
      const maxCoins = Math.max(
        INITIAL_COINS,
        ...sortedList.map((item) => Number(item.coins) || 0)
      );
      const myIdx = sortedList.findIndex((item) => item.is_me || item.id === st.id);
      const myItem = myIdx >= 0 ? sortedList[myIdx] : null;
      const aheadItem = myIdx > 0 ? sortedList[myIdx - 1] : null;

      let gapHint = "";
      if (myIdx === 0 && sortedList.length > 0) {
        gapHint = "🏆 Guruhda 1-o'rindasiz! Ajoyib natija!";
      } else if (myItem && aheadItem) {
        if (parentRatingMode === "coins") {
          const diff = Math.max(0, (aheadItem.coins || 0) - (myItem.coins || 0));
          gapHint =
            diff > 0
              ? `⬆️ Keyingi o'ringa chiqish uchun yana ${diff + 1} coin kerak`
              : `⚡ ${myIdx}-o'rin bilan coinlar teng!`;
        } else {
          const diff = Math.max(0, (aheadItem.pct || 0) - (myItem.pct || 0));
          gapHint =
            diff > 0
              ? `⬆️ Keyingi o'ringa chiqish uchun yana +${diff}% kerak`
              : `⚡ ${myIdx}-o'rin bilan bajarilish foizi teng!`;
        }
      }

      const podiumTop3 = sortedList.length >= 3 ? [sortedList[1], sortedList[0], sortedList[2]] : [];

      return html`
        <!-- Child Standing Banner -->
        <div class="rounded-3xl p-4 bg-gradient-to-br from-slate-900 to-indigo-950 text-white shadow-md space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <div class="text-xs text-indigo-200 font-semibold">${st.group_name}</div>
              <div class="text-lg font-black mt-0.5">${st.name}</div>
            </div>
            <span class="px-2.5 py-1 rounded-full bg-white/15 text-xs font-extrabold">
              ${stats.group_size} o'quvchi
            </span>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div class="rounded-2xl bg-amber-400/20 border border-amber-300/25 p-2.5 text-center">
              <div class="text-xl font-black text-amber-300">#${stats.coin_rank ?? stats.rank}</div>
              <div class="text-[11px] text-amber-100/90">🪙 Coin reytingi</div>
            </div>
            <div class="rounded-2xl bg-white/10 p-2.5 text-center">
              <div class="text-xl font-black text-emerald-300">#${stats.rank}</div>
              <div class="text-[11px] text-slate-300">📚 Vazifa reytingi</div>
            </div>
          </div>

          ${gapHint &&
          html`
            <div class="text-xs font-semibold text-indigo-100 bg-white/10 rounded-xl px-3 py-2 text-center">
              ${gapHint}
            </div>
          `}
        </div>

        <!-- Mode Switcher -->
        <div class="grid grid-cols-2 gap-1.5 p-1 rounded-2xl tg-card shadow-sm">
          <button
            type="button"
            onClick=${() => {
              triggerHaptic("light");
              setParentRatingMode("coins");
            }}
            class=${`py-2 rounded-xl text-xs font-extrabold transition-all ${
              parentRatingMode === "coins"
                ? "bg-amber-500 text-white shadow-sm"
                : "tg-hint"
            }`}
          >
            🪙 Coin reytingi
          </button>
          <button
            type="button"
            onClick=${() => {
              triggerHaptic("light");
              setParentRatingMode("homework");
            }}
            class=${`py-2 rounded-xl text-xs font-extrabold transition-all ${
              parentRatingMode === "homework"
                ? "bg-blue-600 text-white shadow-sm"
                : "tg-hint"
            }`}
          >
            📚 Bajarilish reytingi
          </button>
        </div>

        ${sortedList.length === 0
          ? html`
              <div class="tg-card rounded-2xl p-6 text-center space-y-2">
                <div class="text-2xl">🏆</div>
                <div class="text-sm font-bold">Guruh reytingi hali yoqilmagan</div>
                <div class="text-xs tg-hint">
                  O'qituvchi Supabase SQL Editor'da yangilangan <code>supabase_schema.sql</code> skriptini ishga tushirgandan so'ng guruh reytingi avtomatik ko'rinadi.
                </div>
              </div>
            `
          : html`
              <!-- Top 3 Podium -->
              ${podiumTop3.length === 3 &&
              html`
                <div class="grid grid-cols-3 gap-2 items-end pt-1">
                  ${podiumTop3.map((item, pIdx) => {
                    const rankPos = pIdx === 0 ? 2 : pIdx === 1 ? 1 : 3;
                    const medal = rankPos === 1 ? "🥇" : rankPos === 2 ? "🥈" : "🥉";
                    const isMe = item.is_me || item.id === st.id;
                    const shortName = String(item.name || "").split(" ").slice(0, 2).join(" ");
                    return html`
                      <div
                        key=${item.id}
                        class=${`tg-card rounded-2xl p-2.5 text-center shadow-sm flex flex-col items-center justify-end ${
                          rankPos === 1
                            ? "py-4 border border-amber-400/50 bg-amber-500/5"
                            : "py-3"
                        } ${isMe ? "ring-2 ring-blue-500" : ""}`}
                      >
                        <div class=${rankPos === 1 ? "text-2xl" : "text-xl"}>${medal}</div>
                        <div class="text-xs font-extrabold mt-1 line-clamp-2 leading-tight">
                          ${shortName}
                        </div>
                        <div
                          class=${`mt-1.5 text-xs font-black px-2 py-0.5 rounded-lg ${
                            parentRatingMode === "coins"
                              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              : "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                          }`}
                        >
                          ${parentRatingMode === "coins" ? `🪙 ${item.coins}` : `${item.pct}%`}
                        </div>
                      </div>
                    `;
                  })}
                </div>
              `}

              <!-- Full Group Leaderboard -->
              <div class="tg-card rounded-2xl p-4 shadow-sm space-y-3">
                <div class="flex items-center justify-between">
                  <h2 class="text-[15px] font-extrabold m-0">
                    ${parentRatingMode === "coins"
                      ? "🏆 Guruh coin reytingi"
                      : "📚 Guruh bajarilish reytingi"}
                  </h2>
                  <span class="text-xs tg-hint">${sortedList.length} o'quvchi</span>
                </div>

                <div class="space-y-2.5">
                  ${sortedList.map((item, idx) => {
                    const isMe = item.is_me || item.id === st.id;
                    const coinBarPct = Math.min(100, Math.round(((item.coins || 0) / maxCoins) * 100));
                    return html`
                      <div
                        key=${item.id}
                        class=${`rounded-2xl p-2.5 space-y-1.5 transition-all ${
                          isMe
                            ? "bg-blue-500/10 border border-blue-500/40"
                            : "tg-secondary/60"
                        }`}
                      >
                        <div class="flex items-center justify-between gap-2">
                          <div class="flex items-center gap-2 min-w-0">
                            <span
                              class=${`w-6 h-6 rounded-lg text-xs font-extrabold flex items-center justify-center shrink-0 ${
                                idx === 0
                                  ? "bg-amber-400/25 text-amber-700 dark:text-amber-300"
                                  : idx === 1
                                  ? "bg-slate-400/20 text-slate-700 dark:text-slate-200"
                                  : idx === 2
                                  ? "bg-orange-400/20 text-orange-700 dark:text-orange-300"
                                  : "tg-secondary tg-hint"
                              }`}
                            >
                              ${idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : idx + 1}
                            </span>
                            <div class="min-w-0">
                              <div class="text-sm font-bold truncate flex items-center gap-1.5">
                                <span class="truncate">${item.name}</span>
                                ${isMe &&
                                html`
                                  <span class="shrink-0 px-1.5 py-0.5 rounded-md bg-blue-600 text-white text-[9px] font-extrabold">
                                    Siz
                                  </span>
                                `}
                              </div>
                            </div>
                          </div>

                          <div class="flex items-center gap-1.5 shrink-0">
                            ${parentRatingMode === "coins"
                              ? html`
                                  <span class="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-extrabold">
                                    🪙 ${item.coins}
                                  </span>
                                `
                              : html`
                                  <span class="text-xs font-bold text-amber-600 dark:text-amber-400">🪙 ${item.coins}</span>
                                  <span class="text-sm font-extrabold">${item.pct}%</span>
                                `}
                          </div>
                        </div>

                        <div class="w-full h-1.5 rounded-full tg-secondary overflow-hidden">
                          <div
                            class=${`h-full rounded-full transition-all duration-300 ${
                              parentRatingMode === "coins"
                                ? "bg-gradient-to-r from-amber-500 to-yellow-400"
                                : item.pct >= 80
                                ? "bg-emerald-500"
                                : item.pct >= 50
                                ? "bg-amber-500"
                                : "bg-rose-500"
                            }`}
                            style=${{ width: `${parentRatingMode === "coins" ? coinBarPct : item.pct}%` }}
                          ></div>
                        </div>

                        <div class="flex items-center gap-3 text-[11px] tg-hint">
                          <span>✅ ${item.done}</span>
                          <span>⚠️ ${item.partial}</span>
                          <span>❌ ${item.missed}</span>
                          <span>➖ ${item.absent}</span>
                          ${parentRatingMode === "coins" &&
                          html`<span class="ml-auto font-bold">${item.pct}% vazifa</span>`}
                        </div>
                      </div>
                    `;
                  })}
                </div>
              </div>
            `}
      `;
    }

    return html`
      <div class="app-container flex flex-col">
        <header class="sticky top-0 z-20 backdrop-blur-md bg-white/85 dark:bg-slate-900/85 border-b border-slate-200/70 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-black text-base">
              ✓
            </div>
            <div>
              <h1 class="text-[15px] font-extrabold leading-tight m-0">Ota-ona kabineti</h1>
              <div class="text-[11px] tg-hint">Kod: ${parentCode}</div>
            </div>
          </div>
          <div class="flex items-center gap-1.5">
            <button
              type="button"
              onClick=${() => fetchParentPortal(parentCode)}
              class="px-2.5 h-9 rounded-xl tg-secondary text-xs font-bold active:scale-95"
              title="Yangilash"
            >
              🔄
            </button>
            <button
              type="button"
              onClick=${toggleTheme}
              class="w-9 h-9 rounded-xl tg-secondary flex items-center justify-center text-sm"
            >
              ${isDark ? "☀️" : "🌙"}
            </button>
            <button
              type="button"
              onClick=${handleLogout}
              class="px-2.5 h-9 rounded-xl tg-secondary text-xs font-bold"
              title="Chiqish"
            >
              Chiqish
            </button>
          </div>
        </header>

        <main class="flex-1 px-3.5 pt-3.5 pb-28 space-y-3 animate-fade-up">
          ${parentLoading
            ? html`<div class="tg-card rounded-2xl p-10 text-center text-sm tg-hint">Cloud'dan yuklanmoqda...</div>`
            : parentError
            ? html`
                <div class="tg-card rounded-2xl p-6 text-center space-y-3">
                  <div class="text-sm font-bold text-rose-500">${parentError}</div>
                  <button
                    type="button"
                    onClick=${handleLogout}
                    class="px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold"
                  >
                    Boshqa kod kiritish
                  </button>
                </div>
              `
            : st &&
              html`
                ${parentTab === "home" && renderParentHomeTab()}
                ${parentTab === "stats" && renderParentStatsTab()}
                ${parentTab === "rating" && renderParentRatingTab()}
              `}
        </main>

        ${st &&
        !parentError &&
        html`
          <nav class="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[480px] z-30 tg-card border-t border-x-0 border-b-0 px-2 pt-1.5 pb-2.5 grid grid-cols-3">
            ${parentNavTabs.map((t) => {
              const active = parentTab === t.id;
              return html`
                <button
                  key=${t.id}
                  type="button"
                  onClick=${() => {
                    triggerHaptic("light");
                    setParentTab(t.id);
                  }}
                  class=${`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl transition-colors ${
                    active ? "text-blue-600 dark:text-blue-400" : "tg-hint"
                  }`}
                >
                  <${TabIcon} name=${t.icon} />
                  <span class="text-[11px] font-bold">${t.label}</span>
                </button>
              `;
            })}
          </nav>
        `}
      </div>
    `;
  }

  // -------------------------------------------------------------------------
  // TEACHER MODE RENDERERS
  // -------------------------------------------------------------------------
  function renderGroupSelector() {
    if (data.groups.length === 0) {
      return html`
        <div class="tg-card rounded-2xl p-4 text-center text-sm tg-hint">
          Guruhlar yo'q. "Guruhlar" bo'limidan yangi guruh yarating.
        </div>
      `;
    }
    return html`
      <div class="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        ${data.groups.map((g) => {
          const active = g.id === activeGroupId;
          return html`
            <button
              key=${g.id}
              type="button"
              onClick=${() => selectGroup(g.id)}
              class=${`shrink-0 px-3.5 py-2 rounded-xl text-sm font-semibold transition-all ${
                active
                  ? "bg-blue-600 text-white shadow-sm shadow-blue-500/30"
                  : "tg-card tg-text hover:opacity-90"
              }`}
            >
              ${g.name}
              <span class=${`ml-1.5 text-xs ${active ? "text-blue-100" : "tg-hint"}`}>
                ${g.students.length}
              </span>
            </button>
          `;
        })}
      </div>
    `;
  }

  function renderCheckTab() {
    const filterItems = [
      { key: "all", label: `Hammasi (${dailyStats.total})` },
      { key: "done", label: `✅ ${dailyStats.done}` },
      { key: "partial", label: `⚠️ ${dailyStats.partial}` },
      { key: "missed", label: `❌ ${dailyStats.missed}` },
      { key: "absent", label: `➖ ${dailyStats.absent}` },
    ];

    return html`
      <div class="space-y-3 animate-fade-up">
        ${renderGroupSelector()}

        <div class="tg-card rounded-2xl p-3.5 space-y-3 shadow-sm">
          <div class="flex items-center justify-between gap-2">
            <div>
              <div class="text-xs font-medium tg-hint">Sana</div>
              <div class="text-sm font-bold">${formatUzDate(selectedDate)}</div>
            </div>
            <input
              type="date"
              value=${selectedDate}
              onChange=${(e) => setSelectedDate(e.target.value || getTodayIso())}
              class="tg-secondary tg-text text-sm font-semibold px-3 py-1.5 rounded-xl border-0 outline-none"
            />
          </div>

          <div>
            <div class="flex items-center justify-between text-xs mb-1.5">
              <span class="font-semibold tg-hint">Kunlik bajarilish</span>
              <span class="font-extrabold text-sm text-emerald-600 dark:text-emerald-400">
                ${dailyStats.completionPct}%
              </span>
            </div>
            <div class="w-full h-2.5 rounded-full tg-secondary overflow-hidden">
              <div
                class="h-full rounded-full bg-gradient-to-r from-emerald-500 to-green-400 transition-all duration-300"
                style=${{ width: `${dailyStats.completionPct}%` }}
              ></div>
            </div>
            <div class="grid grid-cols-4 gap-1.5 mt-2.5 text-center text-xs">
              <div class="rounded-xl py-1.5 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold">
                ✅ ${dailyStats.done}
              </div>
              <div class="rounded-xl py-1.5 bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold">
                ⚠️ ${dailyStats.partial}
              </div>
              <div class="rounded-xl py-1.5 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-semibold">
                ❌ ${dailyStats.missed}
              </div>
              <div class="rounded-xl py-1.5 bg-slate-500/10 text-slate-600 dark:text-slate-300 font-semibold">
                ➖ ${dailyStats.absent}
              </div>
            </div>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <div class="relative flex-1">
            <input
              type="text"
              value=${searchQuery}
              onInput=${(e) => setSearchQuery(e.target.value)}
              placeholder="O'quvchini qidirish..."
              class="w-full tg-card tg-text text-sm pl-3.5 pr-8 py-2.5 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/40"
            />
            ${searchQuery &&
            html`
              <button
                type="button"
                onClick=${() => setSearchQuery("")}
                class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs tg-hint font-bold"
              >
                ✕
              </button>
            `}
          </div>
          <button
            type="button"
            onClick=${markAllDone}
            class="shrink-0 px-3.5 py-2.5 rounded-xl bg-emerald-600 active:scale-95 text-white text-xs font-bold shadow-sm transition-transform"
          >
            Hammasini ✅
          </button>
        </div>

        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          ${filterItems.map(
            (f) => html`
              <button
                key=${f.key}
                type="button"
                onClick=${() => {
                  triggerHaptic("light");
                  setStatusFilter(f.key);
                }}
                class=${`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  statusFilter === f.key
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                    : "tg-card tg-hint"
                }`}
              >
                ${f.label}
              </button>
            `
          )}
        </div>

        <div class="space-y-2">
          ${filteredStudents.length === 0
            ? html`
                <div class="tg-card rounded-2xl p-8 text-center text-sm tg-hint">
                  Mos o'quvchilar topilmadi.
                </div>
              `
            : filteredStudents.map((st, idx) => {
                const rec = dayRecords[st.id] || { status: null, note: "" };
                const coins = st.coins ?? INITIAL_COINS;
                const todayCoinDelta = dayCoinDeltaByStudent[st.id] || 0;
                const statusCfg = rec.status ? STATUS_CONFIG[rec.status] : null;
                const statusBadgeCls =
                  rec.status === "done"
                    ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                    : rec.status === "partial"
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    : rec.status === "missed"
                    ? "bg-rose-500/12 text-rose-700 dark:text-rose-300"
                    : rec.status === "absent"
                    ? "bg-slate-500/12 text-slate-600 dark:text-slate-300"
                    : "tg-secondary tg-hint";

                return html`
                  <button
                    key=${st.id}
                    type="button"
                    onClick=${() => openStudentProfileModal(st.id)}
                    class="w-full text-left tg-card rounded-2xl px-3.5 py-3 shadow-sm flex items-center justify-between gap-2.5 active:scale-[0.985] transition-transform"
                  >
                    <div class="flex items-center gap-2.5 min-w-0">
                      <span class="w-7 h-7 rounded-xl tg-secondary tg-hint text-xs font-extrabold flex items-center justify-center shrink-0">
                        ${idx + 1}
                      </span>
                      <div class="min-w-0">
                        <div class="font-bold text-[15px] leading-snug truncate">${st.name}</div>
                        <div class="flex items-center gap-1.5 mt-1">
                          <span class=${`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold ${statusBadgeCls}`}>
                            ${statusCfg ? `${statusCfg.emoji} ${statusCfg.label}` : "Belgilanmagan"}
                          </span>
                          ${rec.note &&
                          html`<span class="text-[11px] tg-hint truncate max-w-[120px]">💬 ${rec.note}</span>`}
                        </div>
                      </div>
                    </div>

                    <div class="flex items-center gap-1.5 shrink-0">
                      <span class="px-2.5 py-1.5 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-extrabold flex items-center gap-1">
                        <span>🪙 ${coins}</span>
                        ${todayCoinDelta !== 0 &&
                        html`
                          <span
                            class=${`text-[10px] font-black ${
                              todayCoinDelta > 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            (${todayCoinDelta > 0 ? `+${todayCoinDelta}` : todayCoinDelta})
                          </span>
                        `}
                      </span>
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2.4"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        class="tg-hint opacity-60 shrink-0"
                      >
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                    </div>
                  </button>
                `;
              })}
        </div>
      </div>
    `;
  }

  function renderGroupsTab() {
    const gq = groupSearchQuery.trim().toLowerCase();
    const filteredGroups = gq
      ? data.groups
          .map((g) => {
            const groupMatch = g.name.toLowerCase().includes(gq);
            const matchedStudents = groupMatch
              ? g.students
              : g.students.filter(
                  (st) =>
                    st.name.toLowerCase().includes(gq) ||
                    String(st.parentCode || "").toLowerCase().includes(gq)
                );
            return { ...g, students: matchedStudents };
          })
          .filter((g) => g.students.length > 0)
      : data.groups;

    const totalMatchedStudents = filteredGroups.reduce((sum, g) => sum + g.students.length, 0);

    return html`
      <div class="space-y-3 animate-fade-up">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-base font-extrabold">Guruhlar (${data.groups.length})</h2>
            <p class="text-xs tg-hint">O'quvchilarni boshqarish va ota-onalarga kod ulashish</p>
          </div>
          <button
            type="button"
            onClick=${() => {
              setGroupNameInput("");
              setGroupModal({ mode: "add" });
            }}
            class="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold active:scale-95 transition-transform"
          >
            + Yangi guruh
          </button>
        </div>

        <!-- All-Groups Student & Code Search -->
        <div class="relative">
          <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm tg-hint pointer-events-none">🔍</span>
          <input
            type="text"
            value=${groupSearchQuery}
            onInput=${(e) => setGroupSearchQuery(e.target.value)}
            placeholder="Barcha guruhlardan ism, kod yoki guruh qidirish..."
            class="w-full tg-card tg-text pl-9 pr-9 py-2.5 rounded-2xl text-sm shadow-sm outline-none focus:ring-2 focus:ring-blue-500/40"
          />
          ${groupSearchQuery &&
          html`
            <button
              type="button"
              onClick=${() => setGroupSearchQuery("")}
              class="absolute right-3 top-1/2 -translate-y-1/2 text-xs tg-hint font-bold px-1.5 py-0.5 rounded-lg tg-secondary"
            >
              ✕
            </button>
          `}
        </div>

        ${gq &&
        html`
          <div class="text-xs tg-hint px-1 font-semibold">
            Topildi: <b>${totalMatchedStudents}</b> ta o'quvchi (${filteredGroups.length} ta guruhda)
          </div>
        `}

        ${filteredGroups.length === 0
          ? html`
              <div class="tg-card rounded-2xl p-8 text-center space-y-2">
                <div class="text-2xl">🔍</div>
                <div class="text-sm font-bold">O'quvchi topilmadi</div>
                <div class="text-xs tg-hint">Boshqa ism yoki 6 belgili kodni kiritib ko'ring.</div>
              </div>
            `
          : filteredGroups.map(
          (g) => html`
            <div key=${g.id} class="tg-card rounded-2xl p-4 shadow-sm space-y-3">
              <div class="flex items-center justify-between gap-2">
                <div>
                  <div class="font-extrabold text-[15px]">${g.name}</div>
                  <div class="text-xs tg-hint">${g.students.length} ta o'quvchi</div>
                </div>
                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick=${() => {
                      setGroupNameInput(g.name);
                      setGroupModal({ mode: "edit", group: g });
                    }}
                    class="px-2.5 py-1.5 rounded-lg tg-secondary text-xs font-semibold"
                  >
                    ✏️
                  </button>
                  <button
                    type="button"
                    onClick=${() => handleDeleteGroup(g)}
                    class="px-2.5 py-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold"
                  >
                    🗑️
                  </button>
                </div>
              </div>

              ${!gq &&
              html`
                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick=${() => {
                      setStudentInput("");
                      setStudentModal({ mode: "single", groupId: g.id });
                    }}
                    class="py-2 px-3 rounded-xl tg-secondary text-xs font-bold active:scale-95 transition-transform"
                  >
                    + Bittalab qo'shish
                  </button>
                  <button
                    type="button"
                    onClick=${() => {
                      setStudentInput("");
                      setStudentModal({ mode: "bulk", groupId: g.id });
                    }}
                    class="py-2 px-3 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-bold active:scale-95 transition-transform"
                  >
                    📋 Ko'plab qo'shish
                  </button>
                </div>
              `}

              <div class="divide-y divide-slate-200/60 dark:divide-slate-700/60">
                ${g.students.length === 0
                  ? html`<div class="py-3 text-center text-xs tg-hint">Hali o'quvchi qo'shilmagan</div>`
                  : g.students.map(
                      (st, idx) => html`
                        <div key=${st.id} class="py-2.5 flex items-center justify-between gap-2">
                          <div class="min-w-0">
                            <div class="flex items-center gap-1.5">
                              <span class="text-xs tg-hint">${idx + 1}.</span>
                              <span class="text-sm font-semibold truncate">${st.name}</span>
                            </div>
                            <div class="text-[11px] tg-hint mt-0.5 flex items-center gap-2">
                              <button
                                type="button"
                                onClick=${() => handleCopyParentCodeOnly(st)}
                                class="font-mono hover:text-blue-600 dark:hover:text-blue-400 active:scale-95"
                                title="Faqat kodni nusxalash"
                              >
                                🔑 <b>${st.parentCode}</b>
                              </button>
                              <span class="font-extrabold text-amber-600 dark:text-amber-400">🪙 ${st.coins ?? INITIAL_COINS}</span>
                            </div>
                          </div>
                          <div class="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick=${() => handleShareStudentWithParent(st, g.name)}
                              class="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold active:scale-95"
                              title="Ota-onaga yuborish uchun nusxalash"
                            >
                              📤 Ota-ona
                            </button>
                            <button
                              type="button"
                              onClick=${() => {
                                setStudentInput(st.name);
                                setStudentModal({ mode: "edit", groupId: g.id, student: st });
                              }}
                              class="px-2 py-1.5 rounded-lg tg-secondary text-xs"
                              title="Tahrirlash"
                            >
                              ✏️
                            </button>
                            <button
                              type="button"
                              onClick=${() => handleDeleteStudent(g.id, st)}
                              class="px-2 py-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs"
                              title="O'chirish"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      `
                    )}
              </div>
            </div>
          `
        )}
      </div>
    `;
  }

  function renderStatsTab() {
    const activeList = statsMode === "coins" ? groupStats.coinRankings : groupStats.rankings;
    const maxCoins = Math.max(INITIAL_COINS, groupStats.topCoins || INITIAL_COINS);

    return html`
      <div class="space-y-3 animate-fade-up">
        ${renderGroupSelector()}

        <div class="grid grid-cols-3 gap-2">
          <div class="tg-card rounded-2xl p-3 shadow-sm">
            <div class="text-[11px] tg-hint font-medium">O'rtacha coin</div>
            <div class="text-xl font-extrabold mt-1 text-amber-600 dark:text-amber-400">
              🪙 ${groupStats.avgCoins}
            </div>
          </div>
          <div class="tg-card rounded-2xl p-3 shadow-sm">
            <div class="text-[11px] tg-hint font-medium">Bajarilish</div>
            <div class="text-xl font-extrabold mt-1 text-emerald-600 dark:text-emerald-400">
              ${groupStats.avgCompletion}%
            </div>
          </div>
          <div class="tg-card rounded-2xl p-3 shadow-sm">
            <div class="text-[11px] tg-hint font-medium">Kunlar</div>
            <div class="text-xl font-extrabold mt-1">${groupStats.checkedDays}</div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-1.5 p-1 rounded-2xl tg-card shadow-sm">
          <button
            type="button"
            onClick=${() => {
              triggerHaptic("light");
              setStatsMode("coins");
            }}
            class=${`py-2 rounded-xl text-xs font-extrabold transition-all ${
              statsMode === "coins"
                ? "bg-amber-500 text-white shadow-sm"
                : "tg-hint"
            }`}
          >
            🪙 Coin reytingi
          </button>
          <button
            type="button"
            onClick=${() => {
              triggerHaptic("light");
              setStatsMode("homework");
            }}
            class=${`py-2 rounded-xl text-xs font-extrabold transition-all ${
              statsMode === "homework"
                ? "bg-blue-600 text-white shadow-sm"
                : "tg-hint"
            }`}
          >
            📚 Bajarilish reytingi
          </button>
        </div>

        <div class="tg-card rounded-2xl p-4 shadow-sm space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="font-extrabold text-[15px]">
              ${statsMode === "coins" ? "🏆 Coin bo'yicha Top o'quvchilar" : "O'quvchilar reytingi"}
            </h3>
            <span class="text-xs tg-hint">${activeList.length} o'quvchi</span>
          </div>

          ${activeList.length === 0
            ? html`<div class="py-6 text-center text-sm tg-hint">Ma'lumot yo'q</div>`
            : html`
                <div class="space-y-3">
                  ${activeList.map((st, idx) => {
                    const coinBarPct = Math.min(100, Math.round((st.coins / maxCoins) * 100));
                    return html`
                      <div key=${st.id} class="space-y-1.5">
                        <div class="flex items-center justify-between gap-2">
                          <div class="flex items-center gap-2 min-w-0">
                            <span
                              class=${`w-6 h-6 rounded-lg text-xs font-extrabold flex items-center justify-center shrink-0 ${
                                idx === 0
                                  ? "bg-amber-400/25 text-amber-700 dark:text-amber-300"
                                  : idx === 1
                                  ? "bg-slate-400/20 text-slate-700 dark:text-slate-200"
                                  : idx === 2
                                  ? "bg-orange-400/20 text-orange-700 dark:text-orange-300"
                                  : "tg-secondary tg-hint"
                              }`}
                            >
                              ${idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : idx + 1}
                            </span>
                            <span class="text-sm font-bold truncate">${st.name}</span>
                          </div>
                          <div class="flex items-center gap-1.5 shrink-0">
                            ${statsMode === "homework" &&
                            st.needsAttention &&
                            html`
                              <span class="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[10px] font-extrabold">
                                ⚠️ Nazorat kerak
                              </span>
                            `}
                            ${statsMode === "coins"
                              ? html`
                                  <span class="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-extrabold">
                                    🪙 ${st.coins}
                                  </span>
                                `
                              : html`
                                  <span class="text-xs font-bold text-amber-600 dark:text-amber-400">🪙 ${st.coins}</span>
                                  <span class="text-sm font-extrabold">${st.pct}%</span>
                                `}
                          </div>
                        </div>

                        <div class="w-full h-2 rounded-full tg-secondary overflow-hidden">
                          <div
                            class=${`h-full rounded-full transition-all duration-300 ${
                              statsMode === "coins"
                                ? "bg-gradient-to-r from-amber-500 to-yellow-400"
                                : st.pct >= 80
                                ? "bg-emerald-500"
                                : st.pct >= 50
                                ? "bg-amber-500"
                                : "bg-rose-500"
                            }`}
                            style=${{ width: `${statsMode === "coins" ? coinBarPct : st.pct}%` }}
                          ></div>
                        </div>

                        <div class="flex items-center gap-3 text-[11px] tg-hint">
                          <span>✅ ${st.done}</span>
                          <span>⚠️ ${st.partial}</span>
                          <span>❌ ${st.missed}</span>
                          <span>➖ ${st.absent}</span>
                          ${statsMode === "coins" && html`<span class="ml-auto font-bold">${st.pct}% vazifa</span>`}
                        </div>
                      </div>
                    `;
                  })}
                </div>
              `}
        </div>
      </div>
    `;
  }

  function renderReportTab() {
    return html`
      <div class="space-y-3 animate-fade-up">
        ${renderGroupSelector()}

        <div class="tg-card rounded-2xl p-3.5 shadow-sm space-y-3">
          <div class="flex items-center justify-between gap-3">
            <div>
              <div class="text-sm font-bold">Faqat bajarmaganlarni ajratish</div>
              <div class="text-xs tg-hint">Hisobotda faqat ❌ va ⚠️ larni qoldiradi</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked=${onlyUnfinishedReport}
              onClick=${() => {
                triggerHaptic("light");
                setOnlyUnfinishedReport((v) => !v);
              }}
              class=${`w-12 h-7 rounded-full p-0.5 transition-colors shrink-0 ${
                onlyUnfinishedReport ? "bg-blue-600" : "bg-slate-300 dark:bg-slate-600"
              }`}
            >
              <div
                class=${`w-6 h-6 rounded-full bg-white shadow transition-transform ${
                  onlyUnfinishedReport ? "translate-x-5" : "translate-x-0"
                }`}
              ></div>
            </button>
          </div>

          <div class="border-t border-slate-200/60 dark:border-slate-700/60 pt-3 flex items-center justify-between gap-3">
            <div>
              <div class="text-sm font-bold">🪙 Coinlarni hisobotga qo'shish</div>
              <div class="text-xs tg-hint">Balans, bugungi o'zgarish va Top-3 ko'rinadi</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked=${includeCoinsInReport}
              onClick=${() => {
                triggerHaptic("light");
                setIncludeCoinsInReport((v) => !v);
              }}
              class=${`w-12 h-7 rounded-full p-0.5 transition-colors shrink-0 ${
                includeCoinsInReport ? "bg-amber-500" : "bg-slate-300 dark:bg-slate-600"
              }`}
            >
              <div
                class=${`w-6 h-6 rounded-full bg-white shadow transition-transform ${
                  includeCoinsInReport ? "translate-x-5" : "translate-x-0"
                }`}
              ></div>
            </button>
          </div>
        </div>

        <div class="tg-card rounded-2xl p-4 shadow-sm">
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs font-bold uppercase tracking-wider tg-hint">
              Telegram hisobot ko'rinishi
            </span>
            <span class="text-xs tg-hint">${formatUzDate(selectedDate)}</span>
          </div>
          <pre class="whitespace-pre-wrap font-sans text-[13px] leading-relaxed tg-secondary p-3.5 rounded-xl overflow-x-auto m-0">${reportText}</pre>
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick=${handleCopyReport}
            class="py-3 px-4 rounded-2xl bg-blue-600 text-white text-sm font-bold shadow-sm active:scale-95 transition-transform"
          >
            📋 Nusxalash
          </button>
          <button
            type="button"
            onClick=${handleExportCsv}
            class="py-3 px-4 rounded-2xl bg-emerald-600 text-white text-sm font-bold shadow-sm active:scale-95 transition-transform"
          >
            📥 CSV yuklab olish
          </button>
        </div>
      </div>
    `;
  }

  const navTabs = [
    { id: "check", label: "Tekshirish", icon: "check" },
    { id: "groups", label: "Guruhlar", icon: "groups" },
    { id: "stats", label: "Statistika", icon: "stats" },
    { id: "report", label: "Hisobot", icon: "report" },
  ];

  const syncLabel =
    cloudStatus === "synced"
      ? "☁️ Cloud"
      : cloudStatus === "syncing"
      ? "⏳ Saqlanmoqda"
      : cloudStatus === "offline"
      ? "⚠️ Lokal"
      : "O'qituvchi";

  return html`
    <div class="app-container flex flex-col">
      <header class="sticky top-0 z-20 backdrop-blur-md bg-white/85 dark:bg-slate-900/85 border-b border-slate-200/70 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-black text-base shadow-sm shadow-blue-500/30">
            ✓
          </div>
          <div>
            <h1 class="text-[16px] font-extrabold leading-tight m-0">Vazifa Nazorati</h1>
            <div class="text-[11px] tg-hint truncate max-w-[165px]">
              ${teacherName ? `${teacherName} · ${syncLabel}` : syncLabel}
            </div>
          </div>
        </div>
        <div class="flex items-center gap-1.5">
          ${teacherRole === "admin" &&
          html`
            <button
              type="button"
              onClick=${openAdminTeachersModal}
              class="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center text-sm active:scale-95 transition-transform"
              title="Ustozlarni boshqarish (Admin)"
            >
              👥
            </button>
          `}
          <button
            type="button"
            onClick=${() => {
              triggerHaptic("light");
              setGlobalSearchQuery("");
              setGlobalSearchOpen(true);
            }}
            class="w-9 h-9 rounded-xl bg-blue-500/12 text-blue-600 dark:text-blue-400 flex items-center justify-center text-sm active:scale-95 transition-transform"
            title="Barcha guruhlardan o'quvchi qidirish"
          >
            🔍
          </button>
          <button
            type="button"
            onClick=${() => {
              setOldPinField(teacherPin);
              setNewPinField("");
              setPinModalError("");
              setPinModalOpen(true);
            }}
            class="w-9 h-9 rounded-xl tg-secondary flex items-center justify-center text-sm active:scale-95 transition-transform"
            title="PIN kodni o'zgartirish"
          >
            🔐
          </button>
          <button
            type="button"
            onClick=${toggleTheme}
            class="w-9 h-9 rounded-xl tg-secondary flex items-center justify-center text-base active:scale-95 transition-transform"
            title="Yorug'/Qorong'u mavzu"
          >
            ${isDark ? "☀️" : "🌙"}
          </button>
          <button
            type="button"
            onClick=${handleLogout}
            class="px-2.5 h-9 rounded-xl tg-secondary text-xs font-bold active:scale-95"
            title="Rejimni almashtirish"
          >
            Chiqish
          </button>
        </div>
      </header>

      <main class="flex-1 px-3.5 pt-3.5 pb-28">
        ${activeTab === "check" && renderCheckTab()}
        ${activeTab === "groups" && renderGroupsTab()}
        ${activeTab === "stats" && renderStatsTab()}
        ${activeTab === "report" && renderReportTab()}
      </main>

      <nav class="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[480px] z-30 tg-card border-t border-x-0 border-b-0 px-2 pt-1.5 pb-2.5 grid grid-cols-4">
        ${navTabs.map((t) => {
          const active = activeTab === t.id;
          return html`
            <button
              key=${t.id}
              type="button"
              onClick=${() => {
                triggerHaptic("light");
                setActiveTab(t.id);
              }}
              class=${`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl transition-colors ${
                active ? "text-blue-600 dark:text-blue-400" : "tg-hint"
              }`}
            >
              <${TabIcon} name=${t.icon} />
              <span class="text-[11px] font-bold">${t.label}</span>
            </button>
          `;
        })}
      </nav>

      ${groupModal &&
      html`
        <div
          class="fixed inset-0 z-50 bg-black/50 flex items-end justify-center"
          onClick=${(e) => e.target === e.currentTarget && setGroupModal(null)}
        >
          <form
            onSubmit=${handleSaveGroup}
            class="w-full max-w-[480px] tg-card rounded-t-3xl p-5 space-y-4 animate-fade-up"
          >
            <div class="flex items-center justify-between">
              <h3 class="text-base font-extrabold m-0">
                ${groupModal.mode === "add" ? "Yangi guruh yaratish" : "Guruh nomini tahrirlash"}
              </h3>
              <button type="button" onClick=${() => setGroupModal(null)} class="tg-hint font-bold">✕</button>
            </div>
            <input
              type="text"
              autoFocus
              value=${groupNameInput}
              onInput=${(e) => setGroupNameInput(e.target.value)}
              placeholder="Masalan: IELTS Pro yoki 9-sinf"
              class="w-full tg-secondary tg-text px-3.5 py-3 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500/40"
            />
            <button
              type="submit"
              class="w-full py-3 rounded-xl bg-blue-600 text-white font-bold text-sm"
            >
              Saqlash
            </button>
          </form>
        </div>
      `}

      ${studentModal &&
      html`
        <div
          class="fixed inset-0 z-50 bg-black/50 flex items-end justify-center"
          onClick=${(e) => e.target === e.currentTarget && setStudentModal(null)}
        >
          <form
            onSubmit=${handleSaveStudent}
            class="w-full max-w-[480px] tg-card rounded-t-3xl p-5 space-y-4 animate-fade-up"
          >
            <div class="flex items-center justify-between">
              <h3 class="text-base font-extrabold m-0">
                ${studentModal.mode === "bulk"
                  ? "Ko'plab o'quvchi qo'shish"
                  : studentModal.mode === "edit"
                  ? "O'quvchini tahrirlash"
                  : "Yangi o'quvchi qo'shish"}
              </h3>
              <button type="button" onClick=${() => setStudentModal(null)} class="tg-hint font-bold">✕</button>
            </div>
            ${studentModal.mode === "bulk"
              ? html`
                  <div class="space-y-1.5">
                    <div class="text-xs tg-hint">Har bir qatorga bitta o'quvchi ismini yozing:</div>
                    <textarea
                      rows="6"
                      autoFocus
                      value=${studentInput}
                      onInput=${(e) => setStudentInput(e.target.value)}
                      placeholder=${"Karimov Sardor\nAliyeva Madina\nTursunov Jasur"}
                      class="w-full tg-secondary tg-text px-3.5 py-3 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500/40"
                    ></textarea>
                  </div>
                `
              : html`
                  <input
                    type="text"
                    autoFocus
                    value=${studentInput}
                    onInput=${(e) => setStudentInput(e.target.value)}
                    placeholder="O'quvchi ism-familiyasi"
                    class="w-full tg-secondary tg-text px-3.5 py-3 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                `}
            <button
              type="submit"
              class="w-full py-3 rounded-xl bg-blue-600 text-white font-bold text-sm"
            >
              Saqlash
            </button>
          </form>
        </div>
      `}

      ${studentProfileModal &&
      studentDraft &&
      (() => {
        const modalGroup = data.groups.find((g) => g.id === studentProfileModal.groupId);
        const modalSt = modalGroup?.students?.find((s) => s.id === studentProfileModal.studentId);
        if (!modalSt || !modalGroup) return null;

        const outcome = computeStudentDraftOutcome(
          data,
          studentProfileModal.groupId,
          selectedDate,
          studentDraft
        );
        const stLogs = (data.coinLogs || [])
          .filter((l) => l.student_id === modalSt.id)
          .slice(0, 15);

        const statusButtons = [
          {
            key: "done",
            label: "Bajardi",
            emoji: "✅",
            activeCls: "bg-emerald-500 text-white border-emerald-500 shadow-sm",
            idleCls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-transparent",
          },
          {
            key: "partial",
            label: "Chala",
            emoji: "⚠️",
            activeCls: "bg-amber-500 text-white border-amber-500 shadow-sm",
            idleCls: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-transparent",
          },
          {
            key: "missed",
            label: "Bajarmadi",
            emoji: "❌",
            activeCls: "bg-rose-500 text-white border-rose-500 shadow-sm",
            idleCls: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-transparent",
          },
          {
            key: "absent",
            label: "Kelmadi",
            emoji: "➖",
            activeCls: "bg-slate-600 text-white border-slate-600 shadow-sm",
            idleCls: "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-transparent",
          },
        ];

        return html`
          <div
            class="fixed inset-0 z-50 bg-black/55 flex items-end justify-center"
            onClick=${(e) => e.target === e.currentTarget && closeStudentProfileModal(false)}
          >
            <div class="w-full max-w-[480px] tg-card rounded-t-3xl max-h-[90vh] flex flex-col animate-fade-up overflow-hidden">
              <!-- Modal Header -->
              <div class="px-5 pt-4 pb-3 border-b border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-2 shrink-0">
                <div class="min-w-0">
                  <div class="text-[11px] tg-hint font-semibold truncate">
                    ${modalGroup.name} · ${formatUzDate(selectedDate)}
                  </div>
                  <h3 class="text-base font-extrabold m-0 truncate">${modalSt.name}</h3>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <span class="px-3 py-1 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 text-sm font-black flex items-center gap-1">
                    <span>🪙 ${outcome.projectedCoins}</span>
                    ${outcome.netCoinDelta !== 0 &&
                    html`
                      <span
                        class=${`text-xs font-extrabold ${
                          outcome.netCoinDelta > 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        (${outcome.netCoinDelta > 0 ? `+${outcome.netCoinDelta}` : outcome.netCoinDelta})
                      </span>
                    `}
                  </span>
                  <button
                    type="button"
                    onClick=${() => closeStudentProfileModal(false)}
                    class="w-8 h-8 rounded-xl tg-secondary tg-hint font-bold flex items-center justify-center active:scale-95"
                    aria-label="Yopish"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <!-- Scrollable Modal Body -->
              <div class="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                <!-- 1. Homework Status -->
                <div class="space-y-2">
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-bold uppercase tracking-wider tg-hint">Uy vazifasi holati</span>
                    ${studentDraft.status &&
                    html`
                      <button
                        type="button"
                        onClick=${() => handleDraftToggleStatus(studentDraft.status)}
                        class="text-[11px] font-bold text-rose-500"
                      >
                        Tozalash
                      </button>
                    `}
                  </div>
                  <div class="grid grid-cols-4 gap-1.5">
                    ${statusButtons.map((btn) => {
                      const isActive = studentDraft.status === btn.key;
                      const autoDelta = STATUS_AUTO_COINS[btn.key]?.delta || 0;
                      return html`
                        <button
                          key=${btn.key}
                          type="button"
                          onClick=${() => handleDraftToggleStatus(btn.key)}
                          class=${`py-2.5 px-1 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-all ${
                            isActive ? btn.activeCls : btn.idleCls
                          }`}
                        >
                          <span class="text-base leading-none">${btn.emoji}</span>
                          <span>${btn.label}</span>
                          ${autoDelta !== 0 &&
                          html`
                            <span class="text-[9px] font-extrabold opacity-85">
                              ${autoDelta > 0 ? `+${autoDelta}` : autoDelta} 🪙
                            </span>
                          `}
                        </button>
                      `;
                    })}
                  </div>
                </div>

                <!-- 2. Extra Coins (+/-) -->
                <div class="space-y-2">
                  <div class="text-xs font-bold uppercase tracking-wider tg-hint">Coin qo'shish / ayirish</div>
                  <input
                    type="text"
                    value=${studentDraft.coinReasonInput}
                    onInput=${(e) =>
                      setStudentDraft((prev) =>
                        prev ? { ...prev, coinReasonInput: e.target.value } : prev
                      )
                    }
                    placeholder="Sabab yozing (ixtiyoriy, masalan: Darsda faol)..."
                    class="w-full tg-secondary tg-text text-xs px-3.5 py-2.5 rounded-xl outline-none focus:ring-2 focus:ring-amber-500/40"
                  />
                  <div class="grid grid-cols-3 gap-1.5">
                    ${COIN_PLUS_DELTAS.map(
                      (d) => html`
                        <button
                          key=${d}
                          type="button"
                          onClick=${() => handleDraftAddCoin(d)}
                          class="py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-sm font-extrabold active:scale-95 transition-transform"
                        >
                          +${d} 🪙
                        </button>
                      `
                    )}
                  </div>
                  <div class="grid grid-cols-3 gap-1.5">
                    ${COIN_MINUS_DELTAS.map(
                      (d) => html`
                        <button
                          key=${d}
                          type="button"
                          disabled=${outcome.projectedCoins <= 0}
                          onClick=${() => handleDraftAddCoin(d)}
                          class="py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-sm font-extrabold active:scale-95 transition-transform disabled:opacity-40"
                        >
                          ${d} 🪙
                        </button>
                      `
                    )}
                  </div>

                  ${studentDraft.pendingCoinOps.length > 0 &&
                  html`
                    <div class="rounded-2xl tg-secondary p-2.5 space-y-1.5">
                      <div class="text-[11px] font-bold tg-hint">Saqlashga tayyor coinlar:</div>
                      <div class="flex flex-wrap gap-1.5">
                        ${studentDraft.pendingCoinOps.map((op) => {
                          const isPlus = op.delta > 0;
                          return html`
                            <span
                              key=${op.id}
                              class=${`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-xl text-xs font-extrabold ${
                                isPlus
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                              }`}
                            >
                              <span>${isPlus ? `+${op.delta}` : op.delta} 🪙</span>
                              <span class="font-semibold opacity-80 max-w-[120px] truncate">${op.reason}</span>
                              <button
                                type="button"
                                onClick=${() => handleDraftRemovePendingCoin(op.id)}
                                class="w-5 h-5 rounded-lg bg-black/10 dark:bg-white/10 flex items-center justify-center text-[10px] active:scale-90"
                                title="Bekor qilish"
                              >
                                ✕
                              </button>
                            </span>
                          `;
                        })}
                      </div>
                    </div>
                  `}
                </div>

                <!-- 3. Note -->
                <div class="space-y-2">
                  <div class="text-xs font-bold uppercase tracking-wider tg-hint">Izoh</div>
                  <input
                    type="text"
                    value=${studentDraft.note || ""}
                    onInput=${(e) =>
                      setStudentDraft((prev) =>
                        prev ? { ...prev, note: e.target.value } : prev
                      )
                    }
                    placeholder="Izoh yozish..."
                    class="w-full tg-secondary tg-text text-xs px-3.5 py-2.5 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                  <div class="flex flex-wrap gap-1.5">
                    ${QUICK_NOTES.map(
                      (qNote) => html`
                        <button
                          key=${qNote}
                          type="button"
                          onClick=${() => {
                            triggerHaptic("light");
                            setStudentDraft((prev) =>
                              prev
                                ? { ...prev, note: prev.note === qNote ? "" : qNote }
                                : prev
                            );
                          }}
                          class=${`text-[11px] px-2.5 py-1 rounded-full font-medium transition-colors ${
                            studentDraft.note === qNote
                              ? "bg-blue-600 text-white"
                              : "tg-secondary tg-hint hover:opacity-80"
                          }`}
                        >
                          ${qNote}
                        </button>
                      `
                    )}
                  </div>
                </div>

                <!-- 4. Recent Coin History -->
                <div class="space-y-2 pt-1">
                  <div class="text-xs font-bold uppercase tracking-wider tg-hint">Oxirgi coin tarixi</div>
                  ${stLogs.length === 0
                    ? html`<div class="py-3 text-center text-xs tg-hint">Hali coin o'zgarishlari yo'q.</div>`
                    : html`
                        <div class="divide-y divide-slate-200/60 dark:divide-slate-700/60">
                          ${stLogs.map((log) => {
                            const isPlus = Number(log.delta) > 0;
                            const isMarkedDelete = studentDraft.deletedLogIds.includes(log.id);
                            return html`
                              <div
                                key=${log.id}
                                class=${`py-2 flex items-center justify-between gap-2 transition-opacity ${
                                  isMarkedDelete ? "opacity-45 line-through" : ""
                                }`}
                              >
                                <div class="min-w-0">
                                  <div class="text-xs font-bold truncate">
                                    ${log.reason || (isPlus ? "Rag'batlantirish" : "Jarima")}
                                  </div>
                                  <div class="text-[10px] tg-hint">${formatUzDate(log.log_date)}</div>
                                </div>
                                <div class="flex items-center gap-1.5 shrink-0">
                                  <span
                                    class=${`px-2 py-0.5 rounded-lg text-xs font-extrabold ${
                                      isPlus
                                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                        : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                    }`}
                                  >
                                    ${isPlus ? `+${log.delta}` : log.delta} 🪙
                                  </span>
                                  <button
                                    type="button"
                                    onClick=${() => handleDraftToggleDeleteLog(log.id)}
                                    class=${`w-7 h-7 rounded-lg flex items-center justify-center active:scale-90 transition-transform ${
                                      isMarkedDelete
                                        ? "bg-blue-500/15 text-blue-600 dark:text-blue-400"
                                        : "bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400"
                                    }`}
                                    title=${isMarkedDelete ? "Qayta tiklash" : "O'chirish va coinni qaytarish"}
                                    aria-label=${isMarkedDelete ? "Qayta tiklash" : "O'chirish"}
                                  >
                                    ${isMarkedDelete
                                      ? html`<span class="text-xs font-black">↩</span>`
                                      : html`
                                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                            <polyline points="3 6 5 6 21 6" />
                                            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                            <path d="M10 11v6" />
                                            <path d="M14 11v6" />
                                            <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                                          </svg>
                                        `}
                                  </button>
                                </div>
                              </div>
                            `;
                          })}
                        </div>
                      `}
                </div>
              </div>

              <!-- Sticky Footer with Cancel & Save -->
              <div class="px-5 py-3.5 border-t border-slate-200/60 dark:border-slate-700/60 tg-card shrink-0 space-y-2">
                ${outcome.hasChanges &&
                html`
                  <div class="text-[11px] font-bold text-amber-600 dark:text-amber-400 text-center">
                    Saqlanmagan o'zgarishlar bor — saqlash uchun tugmani bosing
                  </div>
                `}
                <div class="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick=${() => closeStudentProfileModal(true)}
                    class="py-3 rounded-xl tg-secondary tg-text text-sm font-bold active:scale-95 transition-transform"
                  >
                    Bekor
                  </button>
                  <button
                    type="button"
                    onClick=${handleSaveStudentProfile}
                    disabled=${!outcome.hasChanges}
                    class=${`col-span-2 py-3 rounded-xl text-sm font-extrabold shadow-sm active:scale-95 transition-all ${
                      outcome.hasChanges
                        ? "bg-blue-600 text-white shadow-blue-500/30"
                        : "tg-secondary tg-hint opacity-60 cursor-not-allowed"
                    }`}
                  >
                    ${outcome.hasChanges ? "💾 Saqlash" : "O'zgarish yo'q"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        `;
      })()}

      ${pinModalOpen &&
      html`
        <div
          class="fixed inset-0 z-50 bg-black/50 flex items-end justify-center"
          onClick=${(e) => e.target === e.currentTarget && setPinModalOpen(false)}
        >
          <form
            onSubmit=${handleChangePinSubmit}
            class="w-full max-w-[480px] tg-card rounded-t-3xl p-5 space-y-3.5 animate-fade-up"
          >
            <div class="flex items-center justify-between">
              <h3 class="text-base font-extrabold m-0">🔐 O'qituvchi PIN kodini o'zgartirish</h3>
              <button type="button" onClick=${() => setPinModalOpen(false)} class="tg-hint font-bold">✕</button>
            </div>
            <div>
              <label class="block text-xs font-bold tg-hint mb-1">Hozirgi PIN kod</label>
              <input
                type="password"
                inputMode="numeric"
                value=${oldPinField}
                onInput=${(e) => setOldPinField(e.target.value)}
                placeholder="Hozirgi PIN"
                class="w-full tg-secondary tg-text px-3.5 py-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>
            <div>
              <label class="block text-xs font-bold tg-hint mb-1">Yangi PIN kod (kamida 4 belgi)</label>
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                value=${newPinField}
                onInput=${(e) => setNewPinField(e.target.value)}
                placeholder="Yangi PIN kiriting"
                class="w-full tg-secondary tg-text px-3.5 py-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>
            ${pinModalError &&
            html`<div class="text-xs text-rose-500 font-semibold">${pinModalError}</div>`}
            <button
              type="submit"
              disabled=${pinModalLoading}
              class="w-full py-3 rounded-xl bg-blue-600 text-white font-bold text-sm disabled:opacity-60"
            >
              ${pinModalLoading ? "Saqlanmoqda..." : "Yangi PIN ni saqlash"}
            </button>
          </form>
        </div>
      `}

      ${globalSearchOpen &&
      (() => {
        const q = globalSearchQuery.trim().toLowerCase();
        const allItems = [];
        data.groups.forEach((g) => {
          (g.students || []).forEach((st) => {
            if (
              !q ||
              st.name.toLowerCase().includes(q) ||
              String(st.parentCode || "").toLowerCase().includes(q) ||
              g.name.toLowerCase().includes(q)
            ) {
              allItems.push({ student: st, group: g });
            }
          });
        });

        return html`
          <div
            class="fixed inset-0 z-50 bg-black/50 flex items-end justify-center"
            onClick=${(e) => e.target === e.currentTarget && setGlobalSearchOpen(false)}
          >
            <div class="w-full max-w-[480px] max-h-[85vh] flex flex-col tg-card rounded-t-3xl p-5 space-y-3 animate-fade-up">
              <div class="flex items-center justify-between">
                <div>
                  <h3 class="text-base font-extrabold m-0">🔍 O'quvchi qidirish</h3>
                  <div class="text-[11px] tg-hint">Barcha guruhlar bo'yicha ism yoki kod</div>
                </div>
                <button
                  type="button"
                  onClick=${() => setGlobalSearchOpen(false)}
                  class="w-8 h-8 rounded-xl tg-secondary tg-hint font-bold flex items-center justify-center"
                >
                  ✕
                </button>
              </div>

              <div class="relative">
                <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm tg-hint pointer-events-none">🔍</span>
                <input
                  type="text"
                  autoFocus
                  value=${globalSearchQuery}
                  onInput=${(e) => setGlobalSearchQuery(e.target.value)}
                  placeholder="Ism, familiya, kod yoki guruh yozing..."
                  class="w-full tg-secondary tg-text pl-9 pr-9 py-2.5 rounded-2xl text-sm outline-none focus:ring-2 focus:ring-blue-500/40"
                />
                ${globalSearchQuery &&
                html`
                  <button
                    type="button"
                    onClick=${() => setGlobalSearchQuery("")}
                    class="absolute right-3 top-1/2 -translate-y-1/2 text-xs tg-hint font-bold px-1.5 py-0.5 rounded-lg tg-card"
                  >
                    ✕
                  </button>
                `}
              </div>

              <div class="text-[11px] tg-hint font-semibold px-0.5">
                ${allItems.length} ta o'quvchi ${q ? "topildi" : "jami"}
              </div>

              <div class="flex-1 overflow-y-auto divide-y divide-slate-200/60 dark:divide-slate-700/60 -mx-1 px-1">
                ${allItems.length === 0
                  ? html`
                      <div class="py-10 text-center space-y-1">
                        <div class="text-2xl">😕</div>
                        <div class="text-sm font-bold">Hech kim topilmadi</div>
                        <div class="text-xs tg-hint">Boshqa so'z bilan qidirib ko'ring</div>
                      </div>
                    `
                  : allItems.map(
                      ({ student: st, group: g }) => html`
                        <div key=${`${g.id}_${st.id}`} class="py-2.5 space-y-2">
                          <div class="flex items-start justify-between gap-2">
                            <div class="min-w-0">
                              <div class="text-sm font-extrabold truncate">${st.name}</div>
                              <div class="text-[11px] tg-hint flex items-center flex-wrap gap-2 mt-0.5">
                                <span class="px-1.5 py-0.5 rounded-md tg-secondary font-semibold">${g.name}</span>
                                <span class="font-mono font-bold">🔑 ${st.parentCode}</span>
                                <span class="font-extrabold text-amber-600 dark:text-amber-400">🪙 ${st.coins ?? INITIAL_COINS}</span>
                              </div>
                            </div>
                          </div>
                          <div class="grid grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              onClick=${() => handleCopyParentCodeOnly(st)}
                              class="py-1.5 px-2 rounded-xl tg-secondary text-[11px] font-bold active:scale-95"
                            >
                              🔑 Kodni olish
                            </button>
                            <button
                              type="button"
                              onClick=${() => handleShareStudentWithParent(st, g.name)}
                              class="py-1.5 px-2 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold active:scale-95"
                            >
                              📤 Ota-onaga
                            </button>
                            <button
                              type="button"
                              onClick=${() => {
                                selectGroup(g.id);
                                setSearchQuery("");
                                setActiveTab("check");
                                setGlobalSearchOpen(false);
                                openStudentProfileModal(st.id, g.id);
                              }}
                              class="py-1.5 px-2 rounded-xl bg-blue-500/12 text-blue-600 dark:text-blue-400 text-[11px] font-bold active:scale-95"
                            >
                              ✓ Tekshirish
                            </button>
                          </div>
                        </div>
                      `
                    )}
              </div>
            </div>
          </div>
        `;
      })()}

      ${adminModalOpen &&
      html`
        <div
          class="fixed inset-0 z-50 bg-black/50 flex items-end justify-center"
          onClick=${(e) => e.target === e.currentTarget && setAdminModalOpen(false)}
        >
          <div class="w-full max-w-[480px] max-h-[88vh] flex flex-col tg-card rounded-t-3xl p-5 space-y-3.5 animate-fade-up">
            <div class="flex items-center justify-between">
              <div>
                <h3 class="text-base font-extrabold m-0">👥 Ustozlarni boshqarish</h3>
                <div class="text-[11px] tg-hint">Admin panel · Har bir ustoz alohida kabinetda ishlaydi</div>
              </div>
              <button
                type="button"
                onClick=${() => setAdminModalOpen(false)}
                class="w-8 h-8 rounded-xl tg-secondary tg-hint font-bold flex items-center justify-center"
              >
                ✕
              </button>
            </div>

            <!-- Add / Edit Teacher Form -->
            <form onSubmit=${handleAdminSaveTeacher} class="rounded-2xl tg-secondary p-3.5 space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-extrabold">
                  ${adminForm.id ? "✏️ Ustozni tahrirlash" : "➕ Yangi ustoz qo'shish"}
                </span>
                ${adminForm.id &&
                html`
                  <button
                    type="button"
                    onClick=${() =>
                      setAdminForm({ id: "", name: "", login: "", password: "", is_active: true })
                    }
                    class="text-[11px] text-blue-600 dark:text-blue-400 font-bold"
                  >
                    Bekor qilish
                  </button>
                `}
              </div>

              <input
                type="text"
                value=${adminForm.name}
                onInput=${(e) => setAdminForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Ustoz ismi (masalan: Malika ustoz)"
                class="w-full tg-card tg-text px-3 py-2 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500/40"
              />

              <div class="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value=${adminForm.login}
                  onInput=${(e) => setAdminForm((f) => ({ ...f, login: e.target.value }))}
                  placeholder="Login (masalan: malika)"
                  class="w-full tg-card tg-text px-3 py-2 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500/40"
                />
                <input
                  type="text"
                  value=${adminForm.password}
                  onInput=${(e) => setAdminForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder="Parol (kamida 4 belgi)"
                  class="w-full tg-card tg-text px-3 py-2 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>

              ${adminForm.id &&
              adminForm.id !== "admin_main" &&
              html`
                <label class="flex items-center justify-between text-xs font-semibold px-1 pt-0.5 cursor-pointer">
                  <span>Akkount faol (kirishga ruxsat)</span>
                  <input
                    type="checkbox"
                    checked=${adminForm.is_active}
                    onChange=${(e) =>
                      setAdminForm((f) => ({ ...f, is_active: e.target.checked }))
                    }
                    class="w-4 h-4 accent-blue-600"
                  />
                </label>
              `}

              ${adminError &&
              html`<div class="text-xs text-rose-500 font-semibold">${adminError}</div>`}

              <button
                type="submit"
                disabled=${adminSaving}
                class="w-full py-2.5 rounded-xl bg-blue-600 text-white text-xs font-extrabold active:scale-[0.98] disabled:opacity-60"
              >
                ${adminSaving
                  ? "Saqlanmoqda..."
                  : adminForm.id
                  ? "O'zgarishlarni saqlash"
                  : "+ Ustoz qo'shish"}
              </button>
            </form>

            <!-- Teachers List -->
            <div class="flex-1 overflow-y-auto space-y-2 -mx-1 px-1">
              ${adminLoading
                ? html`<div class="py-8 text-center text-xs tg-hint">Yuklanmoqda...</div>`
                : adminTeachers.length === 0
                ? html`<div class="py-8 text-center text-xs tg-hint">Ustozlar topilmadi</div>`
                : adminTeachers.map(
                    (t) => html`
                      <div key=${t.id} class="rounded-2xl tg-secondary p-3 space-y-2">
                        <div class="flex items-start justify-between gap-2">
                          <div class="min-w-0">
                            <div class="flex items-center gap-1.5 flex-wrap">
                              <span class="text-sm font-extrabold truncate">${t.name}</span>
                              ${t.role === "admin"
                                ? html`<span class="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-extrabold">Admin</span>`
                                : html`<span class="px-1.5 py-0.5 rounded-md bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[10px] font-extrabold">Ustoz</span>`}
                              ${!t.is_active &&
                              html`<span class="px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[10px] font-extrabold">Bloklangan</span>`}
                            </div>
                            <div class="text-[11px] tg-hint mt-1 flex items-center flex-wrap gap-2">
                              <span class="font-mono">👤 <b>${t.login}</b></span>
                              <span class="font-mono">🔐 <b>${t.password}</b></span>
                            </div>
                            <div class="text-[11px] tg-hint mt-0.5">
                              📚 ${t.group_count || 0} guruh · 👨‍🎓 ${t.student_count || 0} o'quvchi
                            </div>
                          </div>
                        </div>

                        <div class="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick=${() => handleCopyTeacherInvite(t)}
                            class="flex-1 py-1.5 px-2.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold active:scale-95"
                          >
                            📤 Login-parolni yuborish
                          </button>
                          <button
                            type="button"
                            onClick=${() =>
                              setAdminForm({
                                id: t.id,
                                name: t.name,
                                login: t.login,
                                password: t.password,
                                is_active: t.is_active !== false,
                              })
                            }
                            class="px-2.5 py-1.5 rounded-xl tg-card text-xs font-bold active:scale-95"
                            title="Tahrirlash"
                          >
                            ✏️
                          </button>
                          ${t.id !== "admin_main" &&
                          html`
                            <button
                              type="button"
                              onClick=${() => handleAdminDeleteTeacher(t)}
                              class="px-2.5 py-1.5 rounded-xl bg-rose-500/12 text-rose-600 dark:text-rose-400 text-xs font-bold active:scale-95"
                              title="O'chirish"
                            >
                              🗑️
                            </button>
                          `}
                        </div>
                      </div>
                    `
                  )}
            </div>
          </div>
        </div>
      `}

      ${toast &&
      html`
        <div class="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold shadow-lg whitespace-nowrap animate-fade-up">
          ${toast}
        </div>
      `}
    </div>
  `;
}

createRoot(document.getElementById("root")).render(html`<${App} />`);
