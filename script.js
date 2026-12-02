// ===== DueNext — track deadlines with live countdowns =====

const STORAGE_KEY = "duenext-tasks";
const THEME_KEY = "duenext-theme";

let tasks = loadTasks();
let activeSubject = "All";

// ---- DOM ----
const form = document.getElementById("taskForm");
const titleInput = document.getElementById("title");
const subjectInput = document.getElementById("subject");
const typeInput = document.getElementById("type");
const dueInput = document.getElementById("due");
const taskList = document.getElementById("taskList");
const emptyState = document.getElementById("emptyState");
const statusFilter = document.getElementById("statusFilter");
const subjectChips = document.getElementById("subjectChips");
const subjectList = document.getElementById("subjectList");
const themeToggle = document.getElementById("themeToggle");

// ---- Storage ----
function loadTasks() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function saveTasks() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  } catch {
    /* storage unavailable — app still works for this session */
  }
}

// ---- Helpers ----
const HOUR = 1000 * 60 * 60;
const DAY = HOUR * 24;

function getUrgency(task) {
  if (task.done) return "done";
  const left = new Date(task.due) - Date.now();
  if (left < 0) return "overdue";
  if (left < DAY) return "urgent";
  if (left < 3 * DAY) return "soon";
  return "safe";
}

function formatCountdown(ms) {
  const abs = Math.abs(ms);
  const d = Math.floor(abs / DAY);
  const h = Math.floor((abs % DAY) / HOUR);
  const m = Math.floor((abs % HOUR) / 60000);
  const s = Math.floor((abs % 60000) / 1000);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  return `${m}m ${s}s`;
}

function formatDate(iso) {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short", day: "numeric", month: "short",
    hour: "numeric", minute: "2-digit",
  });
}

function escapeHTML(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

const TYPE_ICONS = { Assignment: "📝", Quiz: "❓", Exam: "📚", Project: "🛠️", Other: "📌" };

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

// ---- Smart Quick Add (natural language parser) ----
const quickInput = document.getElementById("quickInput");
const quickBtn = document.getElementById("quickBtn");
const quickPreview = document.getElementById("quickPreview");

const TYPE_WORDS = {
  quiz: "Quiz", test: "Quiz",
  exam: "Exam", midterm: "Exam", mids: "Exam", finals: "Exam", viva: "Exam",
  assignment: "Assignment", homework: "Assignment", hw: "Assignment", lab: "Assignment",
  project: "Project", presentation: "Project",
  hackathon: "Project", sprint: "Project", workshop: "Other", event: "Other", meetup: "Other",
};
const WEEKDAY_RE = /\b(next\s+|this\s+|on\s+)?(sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thu|friday|fri|saturday|sat)\b/i;
const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_RE_SRC = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";

function pad(n) { return String(n).padStart(2, "0"); }
function toLocalInput(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseQuickAdd(text) {
  let rest = ` ${text} `;
  const now = new Date();
  let date = null;      // calendar day (Date at midnight) or exact moment
  let exact = false;    // true when "in 2 hours" gives an exact moment
  let time = null;      // [hours, minutes]
  let m;

  const cut = (match) => { rest = rest.replace(match, " "); };

  // --- Time ---
  if ((m = rest.match(/\b(?:at\s+|by\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i))) {
    let h = Number(m[1]) % 12;
    if (m[3].toLowerCase() === "pm") h += 12;
    time = [h, m[2] ? Number(m[2]) : 0];
    cut(m[0]);
  } else if ((m = rest.match(/\b(?:at\s+|by\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/i))) {
    time = [Number(m[1]), Number(m[2])];
    cut(m[0]);
  } else if ((m = rest.match(/\b(?:at\s+|by\s+)?noon\b/i))) {
    time = [12, 0]; cut(m[0]);
  } else if ((m = rest.match(/\b(?:at\s+|by\s+)?midnight\b/i))) {
    time = [23, 59]; cut(m[0]);
  }

  // --- Date ---
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const addDays = (n) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n);

  if ((m = rest.match(/\bin\s+(\d+)\s*(days?|hours?|hrs?|weeks?|mins?|minutes?)\b/i))) {
    const n = Number(m[1]);
    const unit = m[2].toLowerCase();
    if (unit.startsWith("d")) date = addDays(n);
    else if (unit.startsWith("w")) date = addDays(n * 7);
    else {
      const ms = unit.startsWith("h") ? n * 3600000 : n * 60000;
      date = new Date(now.getTime() + ms);
      exact = true;
    }
    cut(m[0]);
  } else if ((m = rest.match(/\b(today|tonight|aaj)\b/i))) {
    date = today;
    if (!time && m[1].toLowerCase() === "tonight") time = [21, 0];
    cut(m[0]);
  } else if ((m = rest.match(/\b(tomorrow|tmrw|tmr|kal)\b/i))) {
    date = addDays(1); cut(m[0]);
  } else if ((m = rest.match(/\b(day after tomorrow|parson)\b/i))) {
    date = addDays(2); cut(m[0]);
  } else if ((m = rest.match(/\bnext\s+week\b/i))) {
    date = addDays(7); cut(m[0]);
  } else if ((m = rest.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE_SRC}\\b`, "i")))) {
    date = makeDate(Number(m[1]), MONTH_NAMES.indexOf(m[2].toLowerCase()), today);
    cut(m[0]);
  } else if ((m = rest.match(new RegExp(`\\b${MONTH_RE_SRC}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, "i")))) {
    date = makeDate(Number(m[2]), MONTH_NAMES.indexOf(m[1].toLowerCase()), today);
    cut(m[0]);
  } else if ((m = rest.match(/\b(\d{1,2})[\/\-.](\d{1,2})\b/))) {
    // Pakistani format: day/month
    date = makeDate(Number(m[1]), Number(m[2]) - 1, today);
    cut(m[0]);
  } else if ((m = rest.match(WEEKDAY_RE))) {
    const names = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
    const target = names.indexOf(m[2].toLowerCase().slice(0, 3));
    let diff = (target - today.getDay() + 7) % 7;
    if (diff === 0) diff = 7;
    date = addDays(diff);
    cut(m[0]);
  }

  // Time but no date → today if still ahead, otherwise tomorrow
  if (!date && time) {
    const t = new Date(today); t.setHours(time[0], time[1]);
    date = t > now ? today : addDays(1);
  }
  if (!date) return { error: "Add a day or time, e.g. \"friday 5pm\", \"tomorrow\" or \"15 dec\"" };

  let due = new Date(date);
  if (!exact) {
    const [h, min] = time || [23, 59]; // no time given → end of day
    due.setHours(h, min, 0, 0);
  }

  // --- Type, subject, title ---
  rest = rest.replace(/\b(due|on|at|by|for|the|deadline)\b/gi, " ").replace(/\s+/g, " ").trim();
  const words = rest.split(" ").filter(Boolean);

  let type = "Other";
  for (const w of words) {
    const t = TYPE_WORDS[w.toLowerCase()];
    if (t) { type = t; break; }
  }

  const knownSubjects = [...new Set(tasks.map((t) => t.subject))];
  let subject = null;
  for (const w of words) {
    const hit = knownSubjects.find((s) => s.toLowerCase() === w.toLowerCase());
    if (hit) { subject = hit; break; }
  }
  if (!subject && words[0] && !TYPE_WORDS[words[0].toLowerCase()]) {
    const w = words[0];
    if (/^[A-Z]{2,6}$/.test(w)) subject = w;                       // DSA, OOP, ICT
    else if (words.length > 1) subject = w[0].toUpperCase() + w.slice(1); // Physics exam → Physics
  }

  const title = words.map((w) => (w === w.toLowerCase() ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
  if (!title) return { error: "What's the task? e.g. \"DSA quiz friday 5pm\"" };

  return { title, subject: subject || "General", type, due: toLocalInput(due) };
}

function makeDate(day, month, today) {
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  let d = new Date(today.getFullYear(), month, day);
  if (d < today) d = new Date(today.getFullYear() + 1, month, day); // already passed → next year
  return d;
}

function updateQuickPreview() {
  const text = quickInput.value.trim();
  quickPreview.className = "quick-preview";
  if (!text) {
    quickPreview.textContent = "Smart add understands subjects, task types, days, dates and times.";
    return;
  }
  const r = parseQuickAdd(text);
  if (r.error) {
    quickPreview.classList.add("warn");
    quickPreview.textContent = "🤔 " + r.error;
  } else {
    quickPreview.classList.add("ok");
    quickPreview.textContent = `${TYPE_ICONS[r.type]} ${r.title} · ${r.subject} · ${formatDate(r.due)} (press Enter)`;
  }
}

function quickAdd() {
  const text = quickInput.value.trim();
  if (!text) return;
  const r = parseQuickAdd(text);
  if (r.error) { showToast("🤔 " + r.error); return; }
  addTask(r);
  quickInput.value = "";
  updateQuickPreview();
}

quickInput.addEventListener("input", updateQuickPreview);
quickInput.addEventListener("keydown", (e) => { if (e.key === "Enter") quickAdd(); });
quickBtn.addEventListener("click", quickAdd);

// ---- Actions ----
function addTask({ title, subject, type, due }) {
  const task = {
    id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
    title,
    subject: subject || "General",
    type,
    due,
    done: false,
  };
  tasks.push(task);
  saveTasks();
  render();
  showToast(new Date(task.due) < Date.now() ? "Added — but that's already overdue 😬" : "Deadline added ✅");
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const title = titleInput.value.trim();
  if (!title || !dueInput.value) return;
  addTask({ title, subject: subjectInput.value.trim(), type: typeInput.value, due: dueInput.value });
  form.reset();
});

taskList.addEventListener("click", (e) => {
  const item = e.target.closest(".task");
  if (!item) return;
  const id = item.dataset.id;

  if (e.target.closest(".check")) {
    const task = tasks.find((t) => t.id === id);
    task.done = !task.done;
    saveTasks();
    render();
    if (task.done) showToast("Nice! One less thing to worry about 🎉");
  }

  if (e.target.closest(".delete")) {
    tasks = tasks.filter((t) => t.id !== id);
    saveTasks();
    render();
    showToast("Deleted 🗑️");
  }
});

statusFilter.addEventListener("change", render);

subjectChips.addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  activeSubject = chip.dataset.subject;
  render();
});

// ---- Theme ----
function applyTheme(theme) {
  document.body.classList.toggle("dark", theme === "dark");
  themeToggle.textContent = theme === "dark" ? "☀️" : "🌙";
}
themeToggle.addEventListener("click", () => {
  const next = document.body.classList.contains("dark") ? "light" : "dark";
  applyTheme(next);
  try { localStorage.setItem(THEME_KEY, next); } catch {}
});
try { applyTheme(localStorage.getItem(THEME_KEY) || "light"); } catch { applyTheme("light"); }

// ---- Rendering ----
function getVisibleTasks() {
  const status = statusFilter.value;
  return tasks
    .filter((t) => (status === "all" ? true : status === "done" ? t.done : !t.done))
    .filter((t) => activeSubject === "All" || t.subject === activeSubject)
    .sort((a, b) => new Date(a.due) - new Date(b.due));
}

function renderChips() {
  const subjects = [...new Set(tasks.map((t) => t.subject))].sort();
  if (activeSubject !== "All" && !subjects.includes(activeSubject)) activeSubject = "All";
  subjectChips.innerHTML = ["All", ...subjects]
    .map((s) => `<button class="chip ${s === activeSubject ? "active" : ""}" data-subject="${escapeHTML(s)}">${escapeHTML(s)}</button>`)
    .join("");
  subjectList.innerHTML = subjects.map((s) => `<option value="${escapeHTML(s)}">`).join("");
}

function renderTasks() {
  const visible = getVisibleTasks();
  emptyState.style.display = visible.length ? "none" : "block";
  taskList.innerHTML = visible
    .map((t) => {
      const urgency = getUrgency(t);
      return `
      <article class="task ${urgency}" data-id="${t.id}" data-due="${t.due}">
        <button class="check" title="Mark done">${t.done ? "✓" : ""}</button>
        <div class="task-info">
          <p class="task-title">${TYPE_ICONS[t.type] || "📌"} ${escapeHTML(t.title)}</p>
          <div class="task-meta">
            <span class="tag">${escapeHTML(t.subject)}</span>
            <span>${formatDate(t.due)}</span>
          </div>
        </div>
        <div class="countdown">
          <p class="time"></p>
          <p class="label"></p>
        </div>
        <button class="delete" title="Delete">🗑️</button>
      </article>`;
    })
    .join("");
  updateCountdowns();
}

function updateCountdowns() {
  document.querySelectorAll(".task").forEach((el) => {
    const task = tasks.find((t) => t.id === el.dataset.id);
    if (!task) return;
    const timeEl = el.querySelector(".time");
    const labelEl = el.querySelector(".label");
    const left = new Date(task.due) - Date.now();

    // Update urgency class live (e.g. task crosses into "urgent")
    el.classList.remove("safe", "soon", "urgent", "overdue", "done");
    el.classList.add(getUrgency(task));

    if (task.done) {
      timeEl.textContent = "Done";
      labelEl.textContent = "completed";
    } else if (left < 0) {
      timeEl.textContent = formatCountdown(left);
      labelEl.textContent = "overdue";
    } else {
      timeEl.textContent = formatCountdown(left);
      labelEl.textContent = "left";
    }
  });
}

function renderStats() {
  const total = tasks.length;
  const done = tasks.filter((t) => t.done).length;
  const pct = total ? Math.round((done / total) * 100) : 0;

  document.getElementById("progressRing").style.background =
    `conic-gradient(var(--accent) ${pct * 3.6}deg, var(--border) 0deg)`;
  document.getElementById("progressText").textContent = `${pct}%`;
  document.getElementById("doneCount").textContent = `${done} / ${total} done`;

  // Crunch Meter: weighted stress score from pending tasks
  const pending = tasks.filter((t) => !t.done);
  let score = 0;
  pending.forEach((t) => {
    const u = getUrgency(t);
    score += u === "overdue" ? 35 : u === "urgent" ? 25 : u === "soon" ? 12 : 4;
  });
  score = Math.min(score, 100);

  const levels = [
    [20, "Chill 😌", "var(--green)"],
    [45, "Manageable 🙂", "var(--green)"],
    [70, "Getting Busy 😅", "var(--yellow)"],
    [90, "Crunch Time 😰", "var(--red)"],
    [101, "Full Panic 🔥", "var(--red)"],
  ];
  const [, label, color] = levels.find(([max]) => score < max);
  document.getElementById("crunchLabel").textContent = label;
  const fill = document.getElementById("crunchFill");
  fill.style.width = `${Math.max(score, 3)}%`;
  fill.style.background = color;

  // Next up
  const next = pending
    .filter((t) => new Date(t.due) > Date.now())
    .sort((a, b) => new Date(a.due) - new Date(b.due))[0];
  document.getElementById("nextUpTitle").textContent = next ? next.title : "Nothing due 🎉";
  document.getElementById("nextUpTime").textContent = next
    ? `in ${formatCountdown(new Date(next.due) - Date.now())}`
    : "";
}

function render() {
  renderChips();
  renderTasks();
  renderStats();
}

// ---- Tech Projects, Hackathons, Events & Workshops ----
const TECH_HUB_KEY = "duenext-tech-hub";
const techHubForm = document.getElementById("techHubForm");
const techHubList = document.getElementById("techHubList");

const CATEGORY_ICONS = {
  "Tech Project": "💻",
  "Hackathon": "⚡",
  "Event": "🎤",
  "Workshop": "🛠️",
};

function getDefaultTechHub() {
  const ahead = (days) => {
    const d = new Date(Date.now() + days * DAY);
    d.setHours(20, 0, 0, 0);
    return toLocalInput(d);
  };
  return [
    { id: "th-1", title: "AI & Agents Mini-App", stack: "AI / JS", category: "Tech Project", due: ahead(2) },
    { id: "th-2", title: "24-Hour Campus Build Hackathon", stack: "Full-Stack", category: "Hackathon", due: ahead(4) },
    { id: "th-3", title: "Git & Cloud Deployment Hands-On", stack: "DevOps", category: "Workshop", due: ahead(5) },
    { id: "th-4", title: "Developer Community Tech Meetup", stack: "CS", category: "Event", due: ahead(7) },
  ];
}

let techHubItems = [];
try {
  techHubItems = JSON.parse(localStorage.getItem(TECH_HUB_KEY)) || getDefaultTechHub();
} catch {
  techHubItems = getDefaultTechHub();
}

function saveTechHub() {
  try { localStorage.setItem(TECH_HUB_KEY, JSON.stringify(techHubItems)); } catch {}
}

function renderTechHub() {
  if (!techHubList) return;
  const sorted = [...techHubItems].sort((a, b) => new Date(a.due) - new Date(b.due));
  techHubList.innerHTML = sorted
    .map((item) => `
      <article class="task safe" data-th-id="${item.id}">
        <div class="task-info">
          <p class="task-title">${CATEGORY_ICONS[item.category] || "🚀"} ${escapeHTML(item.title)}</p>
          <div class="task-meta">
            <span class="tag">${escapeHTML(item.category)}</span>
            <span class="tag">${escapeHTML(item.stack || "CS")}</span>
            <span>${formatDate(item.due)}</span>
          </div>
        </div>
        <button type="button" class="btn-primary th-track" style="padding:8px 12px;font-size:13px;">+ Track</button>
        <button type="button" class="delete th-del" title="Delete">🗑️</button>
      </article>`)
    .join("");
}

if (techHubForm) {
  techHubForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const title = document.getElementById("thTitle").value.trim();
    const stack = document.getElementById("thStack").value.trim() || "CS";
    const category = document.getElementById("thCategory").value;
    const due = document.getElementById("thDue").value;
    if (!title || !due) return;
    techHubItems.push({ id: "th-" + Date.now(), title, stack, category, due });
    saveTechHub();
    renderTechHub();
    techHubForm.reset();
    showToast("Added ✅");
  });
}

if (techHubList) {
  techHubList.addEventListener("click", (e) => {
    const card = e.target.closest("[data-th-id]");
    if (!card) return;
    const item = techHubItems.find((x) => x.id === card.dataset.thId);
    if (!item) return;

    if (e.target.closest(".th-track")) {
      addTask({
        title: `${item.title} (${item.category})`,
        subject: item.stack || "CS",
        type: item.category === "Tech Project" || item.category === "Hackathon" ? "Project" : "Other",
        due: item.due,
      });
    } else if (e.target.closest(".th-del")) {
      techHubItems = techHubItems.filter((x) => x.id !== item.id);
      saveTechHub();
      renderTechHub();
      showToast("Deleted 🗑️");
    }
  });
}

// Tick every second for live countdowns
setInterval(() => {
  updateCountdowns();
  renderStats();
}, 1000);

render();
renderTechHub();