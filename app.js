import React, { useEffect, useMemo, useState } from "https://esm.sh/react@18.3.1";
import { createRoot } from "https://esm.sh/react-dom@18.3.1/client";
import htm from "https://esm.sh/htm@3.1.1";

import {
  QUICK_NOTES,
  STATUS_CONFIG,
  createId,
  getDayRecords,
  getRecordKey,
  getTodayIso,
  loadState,
  saveState,
} from "./storage.js";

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
  const [data, setData] = useState(() => loadState());
  const [activeTab, setActiveTab] = useState("check"); // 'check' | 'groups' | 'stats' | 'report'
  const [selectedDate, setSelectedDate] = useState(() => getTodayIso());
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all"); // 'all' | 'done' | 'partial' | 'missed' | 'absent'
  const [onlyUnfinishedReport, setOnlyUnfinishedReport] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [toast, setToast] = useState("");

  // Modals state for Groups tab
  const [groupModal, setGroupModal] = useState(null); // { mode: 'add' | 'edit', group?: {} }
  const [groupNameInput, setGroupNameInput] = useState("");
  const [studentModal, setStudentModal] = useState(null); // { mode: 'single' | 'bulk' | 'edit', groupId, student?: {} }
  const [studentInput, setStudentInput] = useState("");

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

  // Persist to localStorage on every state update
  useEffect(() => {
    saveState(data);
  }, [data]);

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

  // Daily summary stats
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

  // Filtered students for Tekshirish tab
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

  function setStudentStatus(studentId, statusKey) {
    if (!activeGroupId) return;
    triggerHaptic("light");
    const recKey = getRecordKey(activeGroupId, selectedDate);
    setData((prev) => {
      const prevDay = prev.records[recKey] || {};
      const existing = prevDay[studentId] || { status: null, note: "" };
      const nextStatus = existing.status === statusKey ? null : statusKey;
      return {
        ...prev,
        records: {
          ...prev.records,
          [recKey]: {
            ...prevDay,
            [studentId]: { ...existing, status: nextStatus },
          },
        },
      };
    });
  }

  function setStudentNote(studentId, noteText) {
    if (!activeGroupId) return;
    const recKey = getRecordKey(activeGroupId, selectedDate);
    setData((prev) => {
      const prevDay = prev.records[recKey] || {};
      const existing = prevDay[studentId] || { status: null, note: "" };
      return {
        ...prev,
        records: {
          ...prev.records,
          [recKey]: {
            ...prevDay,
            [studentId]: { ...existing, note: noteText },
          },
        },
      };
    });
  }

  function markAllDone() {
    if (!activeGroupId || students.length === 0) return;
    triggerHaptic("medium");
    const recKey = getRecordKey(activeGroupId, selectedDate);
    setData((prev) => {
      const prevDay = prev.records[recKey] || {};
      const nextDay = { ...prevDay };
      students.forEach((st) => {
        const existing = nextDay[st.id] || { status: null, note: "" };
        nextDay[st.id] = { ...existing, status: "done" };
      });
      return {
        ...prev,
        records: { ...prev.records, [recKey]: nextDay },
      };
    });
    showToast("Barcha o'quvchilar ✅ Bajardi deb belgilandi");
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
      const newSt = { id: createId("st"), name: raw };
      setData((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === studentModal.groupId
            ? { ...g, students: [...g.students, newSt] }
            : g
        ),
      }));
      showToast(`"${raw}" qo'shildi`);
    } else if (studentModal.mode === "bulk") {
      const lines = raw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) return;
      const newStudents = lines.map((name) => ({ id: createId("st"), name }));
      setData((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === studentModal.groupId
            ? { ...g, students: [...g.students, ...newStudents] }
            : g
        ),
      }));
      showToast(`${newStudents.length} ta o'quvchi qo'shildi`);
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
    }));
    showToast("O'quvchi o'chirildi");
  }

  // Group Statistics Calculation (Statistika tab)
  const groupStats = useMemo(() => {
    if (!activeGroup) {
      return { checkedDays: 0, avgCompletion: 0, rankings: [] };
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

    const rankings = activeGroup.students
      .map((st) => {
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
        return {
          ...st,
          done,
          partial,
          missed,
          absent,
          evaluated,
          pct,
          needsAttention,
        };
      })
      .sort((a, b) => b.pct - a.pct || b.done - a.done || a.name.localeCompare(b.name));

    return { checkedDays, avgCompletion, rankings };
  }, [activeGroup, data.records]);

  // Formatted Report Text (Hisobot tab)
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
        lines.push(`${idx + 1}. ${st.name} — ${badge}${notePart}`);
      });
    }

    return lines.join("\n");
  }, [activeGroup, selectedDate, dailyStats, students, dayRecords, onlyUnfinishedReport]);

  async function handleCopyReport() {
    triggerHaptic("light");
    try {
      await navigator.clipboard.writeText(reportText);
      showToast("Hisobot nusxalandi 📋");
    } catch {
      const ta = document.createElement("textarea");
      ta.value = reportText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      showToast("Hisobot nusxalandi 📋");
    }
  }

  function handleExportCsv() {
    if (!activeGroup) return;
    triggerHaptic("light");
    const headers = ["#", "O'quvchi", "Guruh", "Sana", "Holat", "Izoh"];
    const escapeCsv = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;

    const rows = students.map((st, idx) => {
      const rec = dayRecords[st.id] || {};
      const statusLabel = rec.status ? STATUS_CONFIG[rec.status].label : "Belgilanmagan";
      return [
        idx + 1,
        st.name,
        activeGroup.name,
        selectedDate,
        statusLabel,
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

  // Group Chips Selector (reused across Tekshirish, Statistika, Hisobot)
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

  // -------------------------------------------------------------------------
  // Render Tabs
  // -------------------------------------------------------------------------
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
        <!-- Group & Date Bar -->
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

          <!-- Progress Bar & Live Daily Stats -->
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

        <!-- Search + Bulk Done -->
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

        <!-- Status Filter Pills -->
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

        <!-- Student Cards -->
        <div class="space-y-2.5">
          ${filteredStudents.length === 0
            ? html`
                <div class="tg-card rounded-2xl p-8 text-center text-sm tg-hint">
                  Mos o'quvchilar topilmadi.
                </div>
              `
            : filteredStudents.map((st, idx) => {
                const rec = dayRecords[st.id] || { status: null, note: "" };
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
                  <div key=${st.id} class="tg-card rounded-2xl p-3.5 shadow-sm space-y-2.5">
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-2 min-w-0">
                        <span class="w-6 h-6 rounded-lg tg-secondary tg-hint text-xs font-bold flex items-center justify-center shrink-0">
                          ${idx + 1}
                        </span>
                        <span class="font-bold text-[15px] truncate">${st.name}</span>
                      </div>
                      ${rec.status &&
                      html`
                        <span class="text-xs font-bold shrink-0">
                          ${STATUS_CONFIG[rec.status].emoji}
                        </span>
                      `}
                    </div>

                    <!-- 4 One-Tap Status Buttons -->
                    <div class="grid grid-cols-4 gap-1.5">
                      ${statusButtons.map((btn) => {
                        const isActive = rec.status === btn.key;
                        return html`
                          <button
                            key=${btn.key}
                            type="button"
                            onClick=${() => setStudentStatus(st.id, btn.key)}
                            class=${`py-2 px-1 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-all ${
                              isActive ? btn.activeCls : btn.idleCls
                            }`}
                          >
                            <span class="text-sm leading-none">${btn.emoji}</span>
                            <span>${btn.label}</span>
                          </button>
                        `;
                      })}
                    </div>

                    <!-- Note Input & Quick Note Chips -->
                    <div class="space-y-1.5 pt-0.5">
                      <input
                        type="text"
                        value=${rec.note || ""}
                        onInput=${(e) => setStudentNote(st.id, e.target.value)}
                        placeholder="Izoh yozish..."
                        class="w-full tg-secondary tg-text text-xs px-3 py-2 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/30"
                      />
                      <div class="flex flex-wrap gap-1.5">
                        ${QUICK_NOTES.map(
                          (qNote) => html`
                            <button
                              key=${qNote}
                              type="button"
                              onClick=${() => {
                                triggerHaptic("light");
                                setStudentNote(st.id, rec.note === qNote ? "" : qNote);
                              }}
                              class=${`text-[11px] px-2.5 py-1 rounded-full font-medium transition-colors ${
                                rec.note === qNote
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
                  </div>
                `;
              })}
        </div>
      </div>
    `;
  }

  function renderGroupsTab() {
    return html`
      <div class="space-y-3 animate-fade-up">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-base font-extrabold">Guruhlar (${data.groups.length})</h2>
            <p class="text-xs tg-hint">Guruhlar va o'quvchilar ro'yxatini boshqarish</p>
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

        ${data.groups.map(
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
                    ✏️ Tahrirlash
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

              <!-- 2 ways to add students -->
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

              <!-- Students list -->
              <div class="divide-y divide-slate-200/60 dark:divide-slate-700/60">
                ${g.students.length === 0
                  ? html`<div class="py-3 text-center text-xs tg-hint">Hali o'quvchi qo'shilmagan</div>`
                  : g.students.map(
                      (st, idx) => html`
                        <div key=${st.id} class="py-2 flex items-center justify-between gap-2">
                          <div class="flex items-center gap-2 min-w-0">
                            <span class="text-xs tg-hint w-5 text-right">${idx + 1}.</span>
                            <span class="text-sm font-semibold truncate">${st.name}</span>
                          </div>
                          <div class="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick=${() => {
                                setStudentInput(st.name);
                                setStudentModal({ mode: "edit", groupId: g.id, student: st });
                              }}
                              class="px-2 py-1 rounded-lg tg-secondary text-xs"
                              title="Tahrirlash"
                            >
                              ✏️
                            </button>
                            <button
                              type="button"
                              onClick=${() => handleDeleteStudent(g.id, st)}
                              class="px-2 py-1 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs"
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
    return html`
      <div class="space-y-3 animate-fade-up">
        ${renderGroupSelector()}

        <div class="grid grid-cols-2 gap-2.5">
          <div class="tg-card rounded-2xl p-4 shadow-sm">
            <div class="text-xs tg-hint font-medium">Tekshirilgan kunlar</div>
            <div class="text-2xl font-extrabold mt-1">${groupStats.checkedDays}</div>
          </div>
          <div class="tg-card rounded-2xl p-4 shadow-sm">
            <div class="text-xs tg-hint font-medium">O'rtacha bajarilish</div>
            <div class="text-2xl font-extrabold mt-1 text-emerald-600 dark:text-emerald-400">
              ${groupStats.avgCompletion}%
            </div>
          </div>
        </div>

        <div class="tg-card rounded-2xl p-4 shadow-sm space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="font-extrabold text-[15px]">O'quvchilar reytingi</h3>
            <span class="text-xs tg-hint">${groupStats.rankings.length} o'quvchi</span>
          </div>

          ${groupStats.rankings.length === 0
            ? html`<div class="py-6 text-center text-sm tg-hint">Ma'lumot yo'q</div>`
            : html`
                <div class="space-y-3">
                  ${groupStats.rankings.map(
                    (st, idx) => html`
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
                              ${idx + 1}
                            </span>
                            <span class="text-sm font-bold truncate">${st.name}</span>
                          </div>
                          <div class="flex items-center gap-1.5 shrink-0">
                            ${st.needsAttention &&
                            html`
                              <span class="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[10px] font-extrabold">
                                ⚠️ Nazorat kerak
                              </span>
                            `}
                            <span class="text-sm font-extrabold">${st.pct}%</span>
                          </div>
                        </div>

                        <div class="w-full h-2 rounded-full tg-secondary overflow-hidden">
                          <div
                            class=${`h-full rounded-full transition-all duration-300 ${
                              st.pct >= 80
                                ? "bg-emerald-500"
                                : st.pct >= 50
                                ? "bg-amber-500"
                                : "bg-rose-500"
                            }`}
                            style=${{ width: `${st.pct}%` }}
                          ></div>
                        </div>

                        <div class="flex items-center gap-3 text-[11px] tg-hint">
                          <span>✅ ${st.done}</span>
                          <span>⚠️ ${st.partial}</span>
                          <span>❌ ${st.missed}</span>
                          <span>➖ ${st.absent}</span>
                        </div>
                      </div>
                    `
                  )}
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

        <div class="tg-card rounded-2xl p-3.5 shadow-sm flex items-center justify-between gap-3">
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

  // -------------------------------------------------------------------------
  // Shell Layout
  // -------------------------------------------------------------------------
  const navTabs = [
    { id: "check", label: "Tekshirish", icon: "check" },
    { id: "groups", label: "Guruhlar", icon: "groups" },
    { id: "stats", label: "Statistika", icon: "stats" },
    { id: "report", label: "Hisobot", icon: "report" },
  ];

  return html`
    <div class="app-container flex flex-col">
      <!-- Top Header -->
      <header class="sticky top-0 z-20 backdrop-blur-md bg-white/85 dark:bg-slate-900/85 border-b border-slate-200/70 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-black text-base shadow-sm shadow-blue-500/30">
            ✓
          </div>
          <div>
            <h1 class="text-[16px] font-extrabold leading-tight m-0">Vazifa Nazorati</h1>
            <div class="text-[11px] tg-hint">Uy vazifalari nazorati</div>
          </div>
        </div>
        <button
          type="button"
          onClick=${toggleTheme}
          class="w-9 h-9 rounded-xl tg-secondary flex items-center justify-center text-base active:scale-95 transition-transform"
          title="Yorug'/Qorong'u mavzu"
        >
          ${isDark ? "☀️" : "🌙"}
        </button>
      </header>

      <!-- Main Body -->
      <main class="flex-1 px-3.5 pt-3.5 pb-24">
        ${activeTab === "check" && renderCheckTab()}
        ${activeTab === "groups" && renderGroupsTab()}
        ${activeTab === "stats" && renderStatsTab()}
        ${activeTab === "report" && renderReportTab()}
      </main>

      <!-- Bottom Navigation -->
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

      <!-- Group Add/Edit Modal -->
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

      <!-- Student Single / Bulk / Edit Modal -->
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

      <!-- Toast -->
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
