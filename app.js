
"use strict";

/* =========================================================
   AUTONOMOUS CORE
   Frontend Application
   Version: 2.1
   Research Engine Integration
   ========================================================= */

/* ---------- 1. Configuration ---------- */

const SUPABASE_URL = "https://dknhnybkkygtbvvqtnap.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_01hTBJo_yHoQzFnGygDhYQ_P7IOYJ_g";

const CONFIG = {
  maxProjectName: 120,
  maxTaskTitle: 200,
  maxDescription: 10000,
  taskLimit: 100,
  researchResultLimit: 100,
  researchPrefix: "[研究] ",
  researchEndpoint: "/functions/v1/core-engine"
};

const AUTH_CONFIG = {
  usernameMin: 3,
  usernameMax: 24,
  passwordMin: 8,
  emailDomain: "@login.autonomous-core.invalid"
};

/* ---------- 2. State ---------- */

const state = {
  supabase: null,
  user: null,
  projects: [],
  tasks: [],
  researchResults: [],
  initialized: false,
  loading: false,
  activeResearchId: null,
  activeCenter: null,
  researchRunningTaskIds: new Set()
};

const $ = (id) => document.getElementById(id);

const ALLOWED_TASK_STATUSES = [
  "queued",
  "running",
  "paused",
  "completed",
  "failed",
  "cancelled"
];

/* ---------- 3. Utilities ---------- */

function showToast(message, type = "info") {
  const toast = $("toast");
  if (!toast) return;

  toast.textContent = message;
  toast.dataset.type = type;
  toast.classList.add("show");

  window.clearTimeout(showToast.timer);

  showToast.timer = window.setTimeout(() => {
    toast.classList.remove("show");
  }, 3500);
}

function setConnectionStatus(message, connected = false) {
  const status = $("connectionStatus");
  const systemLabel = $("systemLabel");
  const dot = $("systemDot");
  const supabaseStatus = $("supabaseStatus");

  if (status) status.textContent = message;
  if (systemLabel) systemLabel.textContent = message;
  if (supabaseStatus) supabaseStatus.textContent = message;

  if (dot) {
    dot.classList.toggle("connected", connected);
    dot.classList.toggle("disconnected", !connected);
  }
}

function setRuntimeStatus(message) {
  const element = $("runtimeStatus");
  if (element) element.textContent = message;
}

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = String(value ?? "");
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);

  if (className) element.className = className;

  if (text !== undefined && text !== null) {
    element.textContent = String(text);
  }

  return element;
}

function createEmptyState(message) {
  return createElement("div", "empty-state", message);
}

function formatDate(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString("ja-JP");
}

function getErrorMessage(error) {
  if (!error) return "不明なエラーが発生しました。";
  return error.message || String(error);
}

function safeJsonParse(value, fallback) {
  try {
    if (typeof value !== "string") return value ?? fallback;
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function normalizeArray(value) {
  if (Array.isArray(value)) return value;

  const parsed = safeJsonParse(value, []);

  return Array.isArray(parsed) ? parsed : [];
}

/* ---------- 4. Supabase Configuration ---------- */

function validateConfiguration() {
  if (
    !SUPABASE_URL ||
    !SUPABASE_PUBLISHABLE_KEY ||
    SUPABASE_PUBLISHABLE_KEY.includes("YOUR_SUPABASE")
  ) {
    throw new Error("Supabaseの設定を確認してください。");
  }

  if (!window.supabase || !window.supabase.createClient) {
    throw new Error("Supabaseライブラリを読み込めませんでした。");
  }
}

/* ---------- 5. Authentication ---------- */

function usernameToInternalEmail(username) {
  return username.trim().toLowerCase() + AUTH_CONFIG.emailDomain;
}

function validateUsername(username) {
  return new RegExp(
    "^[a-zA-Z0-9._-]{" +
    AUTH_CONFIG.usernameMin +
    "," +
    AUTH_CONFIG.usernameMax +
    "}$"
  ).test(username);
}

function injectAuthStyles() {
  if ($("autonomousAuthStyles")) return;

  const style = document.createElement("style");
  style.id = "autonomousAuthStyles";

  style.textContent = `
    #autonomousAuthOverlay {
      position:fixed;inset:0;z-index:99999;
      display:flex;align-items:center;justify-content:center;
      padding:20px;background:rgba(7,10,18,.95);
      backdrop-filter:blur(12px);
    }
    #autonomousAuthCard {
      width:min(100%,420px);padding:28px;
      border:1px solid rgba(255,255,255,.12);
      border-radius:18px;background:#151a27;color:#f4f6fb;
      box-shadow:0 24px 80px rgba(0,0,0,.45);
    }
    #autonomousAuthCard h2 {margin:0 0 8px;font-size:22px}
    #autonomousAuthCard p {
      color:#aeb8ca;line-height:1.65;font-size:13px
    }
    #autonomousAuthCard label {
      display:block;margin:16px 0 7px;
      color:#dce3ef;font-size:13px
    }
    #autonomousAuthCard input {
      box-sizing:border-box;width:100%;padding:12px 13px;
      border:1px solid #39445a;border-radius:9px;
      background:#0d1220;color:#fff;font:inherit
    }
    #autonomousAuthSubmit {
      width:100%;margin-top:20px;padding:12px;
      border:0;border-radius:9px;background:#6688f5;
      color:white;font-weight:700;cursor:pointer
    }
    #autonomousAuthSubmit:disabled {opacity:.55;cursor:wait}
    #autonomousAuthSwitch {
      display:block;width:100%;margin-top:14px;padding:8px;
      border:0;background:transparent;color:#a9bcff;cursor:pointer
    }
    #autonomousAuthError {
      min-height:20px;margin-top:12px;
      color:#ff9b9b;font-size:13px;white-space:pre-wrap
    }
    #autonomousAuthNote {
      padding:10px 12px;border-radius:8px;
      background:rgba(255,190,80,.09);color:#f3d49a;
      font-size:12px;line-height:1.6
    }
    #autonomousAccountBadge {
      position:fixed;right:14px;bottom:75px;z-index:1000;
      display:flex;align-items:center;gap:10px;
      padding:8px 10px;border:1px solid rgba(255,255,255,.12);
      border-radius:10px;background:#151a27;color:#e8edf7;
      font-size:12px
    }
    #autonomousAccountBadge button {
      border:0;border-radius:6px;padding:6px 9px;
      background:#303b52;color:#fff;cursor:pointer
    }
  `;

  document.head.appendChild(style);
}

function showAuthScreen(mode) {
  injectAuthStyles();

  return new Promise((resolve) => {
    let currentMode = mode;
    let finished = false;

    const overlay = document.createElement("div");
    overlay.id = "autonomousAuthOverlay";

    overlay.innerHTML = `
      <section id="autonomousAuthCard"
        role="dialog" aria-modal="true"
        aria-labelledby="autonomousAuthTitle">

        <div style="font-size:11px;letter-spacing:2px;color:#91a8ff;margin-bottom:12px">
          AUTONOMOUS CORE
        </div>

        <h2 id="autonomousAuthTitle"></h2>
        <p id="autonomousAuthDescription"></p>
        <div id="autonomousAuthNote"></div>

        <form id="autonomousAuthForm" autocomplete="on">
          <label for="autonomousAuthUsername">ログインID</label>
          <input id="autonomousAuthUsername"
            name="username" type="text"
            minlength="3" maxlength="24"
            pattern="[A-Za-z0-9._-]+"
            autocomplete="username" required>

          <label for="autonomousAuthPassword">パスワード</label>
          <input id="autonomousAuthPassword"
            name="password" type="password"
            minlength="8" autocomplete="current-password"
            required>

          <div id="autonomousAuthConfirmWrap" hidden>
            <label for="autonomousAuthConfirm">パスワード（確認）</label>
            <input id="autonomousAuthConfirm"
              name="confirmPassword" type="password"
              minlength="8" autocomplete="new-password">
          </div>

          <button id="autonomousAuthSubmit" type="submit">ログイン</button>
        </form>

        <button id="autonomousAuthSwitch" type="button"></button>
        <div id="autonomousAuthError" role="alert"></div>
      </section>
    `;

    document.body.appendChild(overlay);

    const form = $("autonomousAuthForm");
    const usernameInput = $("autonomousAuthUsername");
    const passwordInput = $("autonomousAuthPassword");
    const confirmInput = $("autonomousAuthConfirm");
    const confirmWrap = $("autonomousAuthConfirmWrap");
    const submit = $("autonomousAuthSubmit");
    const switchButton = $("autonomousAuthSwitch");
    const errorBox = $("autonomousAuthError");

    function finish(user) {
      if (finished) return;
      finished = true;
      overlay.remove();
      resolve(user);
    }

    function setMode(nextMode) {
      currentMode = nextMode;

      errorBox.textContent = "";
      passwordInput.value = "";
      confirmInput.value = "";

      const title = $("autonomousAuthTitle");
      const description = $("autonomousAuthDescription");
      const note = $("autonomousAuthNote");

      if (currentMode === "upgrade") {
        title.textContent = "ログイン情報を設定";
        description.textContent =
          "現在の匿名アカウントをID・パスワード方式に切り替えます。";
        note.textContent =
          "IDは半角英数字と . _ - の3〜24文字、パスワードは8文字以上です。";
        confirmWrap.hidden = false;
        submit.textContent = "設定してデータを引き継ぐ";
        switchButton.hidden = true;
        passwordInput.autocomplete = "new-password";
      } else if (currentMode === "signup") {
        title.textContent = "アカウント作成";
        description.textContent =
          "自分で決めたIDとパスワードを登録します。";
        note.textContent =
          "SupabaseのConfirm emailをOFFにする必要があります。";
        confirmWrap.hidden = false;
        submit.textContent = "アカウントを作成";
        switchButton.textContent =
          "既にアカウントがある場合はログイン";
        switchButton.hidden = false;
        passwordInput.autocomplete = "new-password";
      } else {
        title.textContent = "ログイン";
        description.textContent =
          "登録したIDとパスワードを入力してください。";
        note.textContent =
          "この画面ではパスワードを保存しません。";
        confirmWrap.hidden = true;
        submit.textContent = "ログイン";
        switchButton.textContent =
          "初めて利用する場合はアカウント作成";
        switchButton.hidden = false;
        passwordInput.autocomplete = "current-password";
      }
    }

    switchButton.addEventListener("click", () => {
      setMode(currentMode === "login" ? "signup" : "login");
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      errorBox.textContent = "";

      const username = usernameInput.value.trim();
      const password = passwordInput.value;
      const confirmation = confirmInput.value;

      if (!validateUsername(username)) {
        errorBox.textContent =
          "IDは半角英数字と . _ - の3〜24文字で入力してください。";
        return;
      }

      if (password.length < AUTH_CONFIG.passwordMin) {
        errorBox.textContent = "パスワードは8文字以上にしてください。";
        return;
      }

      if (currentMode !== "login" && password !== confirmation) {
        errorBox.textContent = "確認用パスワードが一致しません。";
        return;
      }

      submit.disabled = true;
      submit.textContent = "処理中...";

      try {
        const email = usernameToInternalEmail(username);
        let user = null;

        if (currentMode === "upgrade") {
          const { data, error } =
            await state.supabase.auth.updateUser({
              email,
              password,
              data: { username: username.toLowerCase() }
            });

          if (error) throw error;
          user = data.user;

        } else if (currentMode === "signup") {
          const { data, error } =
            await state.supabase.auth.signUp({
              email,
              password,
              options: {
                data: { username: username.toLowerCase() }
              }
            });

          if (error) throw error;
          user = data.user;

          if (!data.session) {
            throw new Error(
              "登録は受け付けられましたがログインできませんでした。SupabaseのConfirm emailをOFFにしてください。"
            );
          }

        } else {
          const { data, error } =
            await state.supabase.auth.signInWithPassword({
              email,
              password
            });

          if (error) throw error;
          user = data.user;
        }

        if (!user) throw new Error("ユーザー情報を取得できませんでした。");

        finish(user);

      } catch (error) {
        console.error("Authentication error:", error);
        submit.disabled = false;
        setMode(currentMode);
        errorBox.textContent = getErrorMessage(error);
      }
    });

    setMode(currentMode);
    usernameInput.focus();
  });
}

/* ---------- 6. Account Badge ---------- */

function showAccountBadge() {
  const oldBadge = $("autonomousAccountBadge");
  if (oldBadge) oldBadge.remove();

  const badge = createElement("div");
  badge.id = "autonomousAccountBadge";

  const username =
    state.user?.user_metadata?.username || "ログイン中";

  const label = createElement("span", "", "ID: " + username);
  const logout = createElement("button", "", "ログアウト");

  logout.type = "button";

  logout.addEventListener("click", async () => {
    if (!window.confirm("ログアウトしますか？")) return;

    const { error } = await state.supabase.auth.signOut();

    if (error) {
      showToast("ログアウトに失敗しました: " + getErrorMessage(error), "error");
      return;
    }

    window.location.reload();
  });

  badge.append(label, logout);
  document.body.appendChild(badge);
}

/* ---------- 7. Supabase Initialization ---------- */

async function initializeSupabase() {
  validateConfiguration();

  state.supabase = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
      }
    }
  );

  const { data, error } =
    await state.supabase.auth.getSession();

  if (error) throw error;

  if (data.session?.user) {
    const currentUser = data.session.user;

    if (currentUser.is_anonymous) {
      state.user = await showAuthScreen("upgrade");
    } else {
      state.user = currentUser;
    }
  } else {
    state.user = await showAuthScreen("login");
  }

  if (!state.user) {
    throw new Error("ログインできませんでした。");
  }

  state.initialized = true;

  setConnectionStatus("データベース接続済み", true);
  showAccountBadge();
}

/* ---------- 8. Database Access ---------- */

function getDatabase() {
  if (!state.supabase || !state.user) {
    throw new Error("データベースが初期化されていません。");
  }

  return state.supabase;
}

/* ---------- 9. Load Data ---------- */

async function loadProjects() {
  const db = getDatabase();

  const { data, error } = await db
    .from("projects")
    .select("*")
    .eq("owner_id", state.user.id)
    .order("created_at", { ascending: false });

  if (error) throw error;

  state.projects = data || [];
}

async function loadTasks() {
  const db = getDatabase();

  const { data, error } = await db
    .from("tasks")
    .select("*")
    .eq("owner_id", state.user.id)
    .order("created_at", { ascending: false })
    .limit(CONFIG.taskLimit);

  if (error) throw error;

  state.tasks = data || [];
}

async function loadResearchResults() {
  const db = getDatabase();

  const { data, error } = await db
    .from("research_results")
    .select("*")
    .eq("owner_id", state.user.id)
    .order("created_at", { ascending: false })
    .limit(CONFIG.researchResultLimit);

  if (error) throw error;

  state.researchResults = data || [];
}

async function loadAllData() {
  if (state.loading) return;

  state.loading = true;

  try {
    await Promise.all([
      loadProjects(),
      loadTasks(),
      loadResearchResults()
    ]);

    renderAll();

  } catch (error) {
    console.error("Data loading error:", error);
    showToast(
      "データ取得に失敗しました: " + getErrorMessage(error),
      "error"
    );
  } finally {
    state.loading = false;
  }
}

/* ---------- 10. Project Management ---------- */

async function createProject(event) {
  event.preventDefault();

  const name = $("projectName")?.value.trim();
  const type = $("projectType")?.value || "general";

  if (!name) {
    showToast("プロジェクト名を入力してください。", "error");
    return;
  }

  if (name.length > CONFIG.maxProjectName) {
    showToast("プロジェクト名が長すぎます。", "error");
    return;
  }

  try {
    const db = getDatabase();

    const { error } = await db
      .from("projects")
      .insert({
        owner_id: state.user.id,
        name,
        type
      });

    if (error) throw error;

    $("projectForm").reset();

    await loadProjects();
    renderAll();

    showToast("プロジェクトを作成しました。", "success");

  } catch (error) {
    console.error("Project creation error:", error);
    showToast("作成に失敗しました: " + getErrorMessage(error), "error");
  }
}

/* ---------- 11. Task Management ---------- */

function getPriorityValue(value) {
  const number = Number(value);

  if (!Number.isInteger(number)) return 5;

  return Math.max(1, Math.min(10, number));
}

async function insertTask({
  title,
  description,
  priority = 5,
  projectId = null
}) {
  const db = getDatabase();

  const { data, error } = await db
    .from("tasks")
    .insert({
      owner_id: state.user.id,
      project_id: projectId,
      title,
      description,
      priority: getPriorityValue(priority),
      status: "queued"
    })
    .select("*")
    .single();

  if (error) throw error;

  return data;
}

async function createTask(event) {
  event.preventDefault();

  const title = $("taskTitle")?.value.trim();
  const projectId = $("taskProject")?.value || null;
  const priority = getPriorityValue($("taskPriority")?.value || 5);
  const description = $("taskDescription")?.value.trim() || "";

  if (!title) {
    showToast("タスク名を入力してください。", "error");
    return;
  }

  if (title.length > CONFIG.maxTaskTitle) {
    showToast("タスク名が長すぎます。", "error");
    return;
  }

  if (description.length > CONFIG.maxDescription) {
    showToast("説明文が長すぎます。", "error");
    return;
  }

  if (
    projectId &&
    !state.projects.some((project) => project.id === projectId)
  ) {
    showToast("選択したプロジェクトが見つかりません。", "error");
    return;
  }

  try {
    await insertTask({
      title,
      description,
      priority,
      projectId
    });

    $("taskForm").reset();

    await loadTasks();
    renderAll();

    showToast("タスクを登録しました。", "success");

  } catch (error) {
    console.error("Task creation error:", error);
    showToast("登録に失敗しました: " + getErrorMessage(error), "error");
  }
}

/* ---------- 12. Task Status ---------- */

async function updateTaskStatus(taskId, newStatus) {
  if (!ALLOWED_TASK_STATUSES.includes(newStatus)) {
    showToast("不正なステータスです。", "error");
    return false;
  }

  try {
    const db = getDatabase();

    const { error } = await db
      .from("tasks")
      .update({ status: newStatus })
      .eq("id", taskId)
      .eq("owner_id", state.user.id);

    if (error) throw error;

    await loadTasks();
    renderAll();

    return true;

  } catch (error) {
    console.error("Task update error:", error);
    showToast("更新に失敗しました: " + getErrorMessage(error), "error");
    return false;
  }
}

/* ---------- 13. Project Rendering ---------- */

function renderProjects() {
  const container = $("projectList");
  const taskProject = $("taskProject");

  if (!container || !taskProject) return;

  container.replaceChildren();
  taskProject.replaceChildren();

  const defaultOption = createElement("option", "", "プロジェクトを選択");
  defaultOption.value = "";
  taskProject.appendChild(defaultOption);

  if (state.projects.length === 0) {
    container.appendChild(createEmptyState("プロジェクトはまだありません。"));
    return;
  }

  state.projects.forEach((project) => {
    const option = createElement("option", "", project.name || "名称未設定");
    option.value = project.id;
    taskProject.appendChild(option);

    const card = createElement("div", "project-item");
    const info = createElement("div", "item-main");

    info.appendChild(
      createElement("strong", "item-title", project.name || "名称未設定")
    );

    info.appendChild(
      createElement("span", "item-meta", project.type || "general")
    );

    card.append(
      info,
      createElement("span", "item-date", formatDate(project.created_at))
    );

    container.appendChild(card);
  });
}

/* ---------- 14. Task Rendering ---------- */

function getProjectName(projectId) {
  const project = state.projects.find((item) => item.id === projectId);
  return project ? project.name : "未分類";
}

function getStatusLabel(status) {
  const labels = {
    queued: "待機中",
    running: "実行中",
    paused: "一時停止",
    completed: "完了",
    failed: "失敗",
    cancelled: "停止"
  };

  return labels[status] || status || "不明";
}

function renderTaskItem(task, compact = false) {
  const card = createElement("div", "task-item");
  const main = createElement("div", "item-main");

  main.appendChild(
    createElement("strong", "item-title", task.title || "名称未設定")
  );

  main.appendChild(
    createElement(
      "span",
      "item-meta",
      `${getProjectName(task.project_id)} · 優先度: ${task.priority ?? 5}`
    )
  );

  if (task.description && !compact) {
    main.appendChild(
      createElement("p", "item-description", task.description)
    );
  }

  const controls = createElement("div", "task-controls");

  controls.appendChild(
    createElement(
      "span",
      `status-label status-${task.status || "queued"}`,
      getStatusLabel(task.status)
    )
  );

  if (!compact) {
    const select = document.createElement("select");
    select.className = "status-select";
    select.setAttribute("aria-label", "タスク状態");

    ALLOWED_TASK_STATUSES.forEach((value) => {
      const option = createElement("option", "", getStatusLabel(value));
      option.value = value;
      option.selected = task.status === value;
      select.appendChild(option);
    });

    select.addEventListener("change", () => {
      updateTaskStatus(task.id, select.value);
    });

    controls.appendChild(select);
  }

  card.append(main, controls);
  return card;
}

function renderTasks() {
  const container = $("taskList");

  if (!container) return;

  container.replaceChildren();

  if (state.tasks.length === 0) {
    container.appendChild(createEmptyState("タスクはまだありません。"));
    return;
  }

  state.tasks.forEach((task) => {
    container.appendChild(renderTaskItem(task));
  });
}

/* ---------- 15. Dashboard ---------- */

function renderDashboard() {
  setText("projectCount", state.projects.length);
  setText("taskCount", state.tasks.length);

  setText(
    "runningCount",
    state.tasks.filter((task) => task.status === "running").length
  );

  setText(
    "completedCount",
    state.tasks.filter((task) => task.status === "completed").length
  );

  const engineList = $("engineStatusList");

  if (engineList) {
    engineList.replaceChildren();

    const rows = [
      ["Core Runtime", "基礎準備完了"],
      ["Thinking Engine", "未実装"],
      ["Research Engine", "接続済み"],
      ["Development Engine", "未接続"],
      ["Validation Engine", "未接続"],
      ["Memory Engine", "一部実装"]
    ];

    rows.forEach(([name, status]) => {
      const row = createElement("div", "engine-row");
      row.append(
        createElement("span", "", name),
        createElement("span", "engine-state pending", status)
      );
      engineList.appendChild(row);
    });
  }
}

/* ---------- 16. Navigation ---------- */

const VIEW_NAMES = {
  dashboard: ["dashboardView", "ダッシュボード", "DASHBOARD"],
  projects: ["projectsView", "プロジェクト", "PROJECTS"],
  tasks: ["tasksView", "タスク管理", "TASKS"],
  studio: ["studioView", "Core Studio", "CORE STUDIO"],
  research: ["researchView", "自律研究室", "RESEARCH LAB"],
  memory: ["memoryView", "知識・記憶", "MEMORY"],
  assets: ["assetsView", "アセット管理", "ASSETS"],
  plugins: ["pluginsView", "外部連携", "INTEGRATIONS"],
  providers: ["providersView", "AIプロバイダー", "PROVIDERS"],
  security: ["securityView", "セキュリティ", "SECURITY"],
  approvals: ["approvalsView", "承認管理", "APPROVALS"],
  logs: ["logsView", "システムログ", "LOGS"],
  settings: ["settingsView", "設定", "SETTINGS"]
};

function navigateTo(viewName) {
  const config = VIEW_NAMES[viewName];
  if (!config) return;

  document.querySelectorAll(".view").forEach((view) => {
    view.classList.remove("active");
  });

  const target = $(config[0]);
  if (target) target.classList.add("active");

  document.querySelectorAll(".nav-item").forEach((item) => {
    item.classList.toggle("active", item.dataset.view === viewName);
  });

  document.querySelectorAll(".bottom-nav-button").forEach((item) => {
    item.classList.toggle("active", item.dataset.view === viewName);
  });

  setText("pageTitle", config[1]);
  setText("currentSection", config[2]);

  $("sidebar")?.classList.remove("mobile-open");
}

function setupNavigation() {
  document.querySelectorAll("[data-view]").forEach((element) => {
    element.addEventListener("click", () => {
      navigateTo(element.dataset.view);
    });
  });

  document.querySelectorAll("[data-go-view]").forEach((element) => {
    element.addEventListener("click", () => {
      navigateTo(element.dataset.goView);
    });
  });

  $("mobileMenu")?.addEventListener("click", () => {
    $("sidebar")?.classList.toggle("mobile-open");
  });
}

/* ---------- 17. Research Task Management ---------- */

function isResearchTask(task) {
  return String(task.title || "").startsWith(CONFIG.researchPrefix);
}

function getResearchTasks() {
  return state.tasks.filter(isResearchTask);
}

function getResearchTitle(task) {
  return String(task.title || "").replace(CONFIG.researchPrefix, "");
}

function getResearchNotesStorageKey(taskId) {
  return `autonomous_core_research_notes_${state.user.id}_${taskId}`;
}

function getResearchNotes(taskId) {
  return safeJsonParse(
    localStorage.getItem(getResearchNotesStorageKey(taskId)) || "[]",
    []
  );
}

function saveResearchNotes(taskId, notes) {
  localStorage.setItem(
    getResearchNotesStorageKey(taskId),
    JSON.stringify(notes)
  );
}

/* ---------- 18. Research Engine API ---------- */

async function invokeResearchEngine(theme, description, projectId = null) {
  const db = getDatabase();

  const { data: sessionData, error: sessionError } =
    await db.auth.getSession();

  if (sessionError) throw sessionError;

  const accessToken = sessionData.session?.access_token;

  if (!accessToken) {
    throw new Error("ログイン情報を取得できません。再ログインしてください。");
  }

  const endpoint = SUPABASE_URL + CONFIG.researchEndpoint;

  let response;

  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${accessToken}`,
        "apikey": SUPABASE_PUBLISHABLE_KEY
      },
      body: JSON.stringify({
        theme,
        description,
        project_id: projectId
      })
    });
  } catch (error) {
    throw new Error(
      "研究エンジンに接続できませんでした。ネットワークを確認してください。"
    );
  }

  const responseText = await response.text();
  const payload = safeJsonParse(responseText, null);

  if (!response.ok) {
    const message =
      payload?.error ||
      payload?.message ||
      `研究エンジンの応答エラー (${response.status})`;

    throw new Error(message);
  }

  if (!payload || payload.success === false) {
    throw new Error(
      payload?.error ||
      payload?.message ||
      "研究エンジンから正常な結果を取得できませんでした。"
    );
  }

  return payload;
}

/* ---------- 19. Associate Research Result ---------- */

function getResultIdFromResponse(payload) {
  const candidates = [
    payload?.research_result?.id,
    payload?.result?.id,
    payload?.data?.id
  ];

  return candidates.find(
    (value) => typeof value === "string" && value.length > 0
  ) || null;
}

async function associateResearchResult(taskId, startedAt, payload) {
  const db = getDatabase();

  let resultId = getResultIdFromResponse(payload);

  if (!resultId) {
    const { data, error } = await db
      .from("research_results")
      .select("id,created_at,task_id")
      .eq("owner_id", state.user.id)
      .gte("created_at", startedAt)
      .order("created_at", { ascending: false })
      .limit(5);

    if (error) throw error;

    const candidate = (data || []).find(
      (item) => !item.task_id
    );

    resultId = candidate?.id || null;
  }

  if (!resultId) {
    return false;
  }

  const { error } = await db
    .from("research_results")
    .update({ task_id: taskId })
    .eq("id", resultId)
    .eq("owner_id", state.user.id);

  if (error) {
    console.warn(
      "Research result association warning:",
      error
    );
    return false;
  }

  return true;
}

/* ---------- 20. Create Research Task ---------- */

async function createResearchTask(event) {
  event.preventDefault();

  const theme = $("researchTheme")?.value.trim();
  const description = $("researchDescription")?.value.trim() || "";

  if (!theme) {
    showToast("研究テーマを入力してください。", "error");
    return;
  }

  if (theme.length > 300) {
    showToast("研究テーマが長すぎます。", "error");
    return;
  }

  if (description.length > CONFIG.maxDescription) {
    showToast("研究目的が長すぎます。", "error");
    return;
  }

  let task = null;
  const startedAt = new Date().toISOString();

  try {
    task = await insertTask({
      title: CONFIG.researchPrefix + theme,
      description,
      priority: 7
    });

    $("researchForm").reset();

    state.researchRunningTaskIds.add(task.id);

    await updateTaskStatus(task.id, "running");

    setRuntimeStatus("RUNTIME: RESEARCH RUNNING");
    showToast("研究エンジンを実行しています。", "info");

    const payload = await invokeResearchEngine(
      theme,
      description,
      null
    );

    await associateResearchResult(
      task.id,
      startedAt,
      payload
    );

    const { error: statusError } = await getDatabase()
      .from("tasks")
      .update({ status: "completed" })
      .eq("id", task.id)
      .eq("owner_id", state.user.id);

    if (statusError) {
      console.warn("Task completion status warning:", statusError);
    }

    await Promise.all([
      loadTasks(),
      loadResearchResults()
    ]);

    renderAll();

    if (state.activeResearchId === task.id) {
      renderResearchWorkspace();
    }

    setRuntimeStatus("RUNTIME: FOUNDATION READY");

    showToast(
      "Geminiの研究結果を取得しました。",
      "success"
    );

  } catch (error) {
    console.error("Research execution error:", error);

    if (task) {
      try {
        await getDatabase()
          .from("tasks")
          .update({ status: "failed" })
          .eq("id", task.id)
          .eq("owner_id", state.user.id);

        await loadTasks();
      } catch (statusError) {
        console.error("Failed to update research task:", statusError);
      }
    }

    setRuntimeStatus("RUNTIME: RESEARCH ERROR");

    showToast(
      "研究の実行に失敗しました: " + getErrorMessage(error),
      "error"
    );

  } finally {
    if (task) {
      state.researchRunningTaskIds.delete(task.id);
    }

    try {
      await loadResearchResults();
      await loadTasks();
      renderAll();
    } catch (refreshError) {
      console.error("Research refresh error:", refreshError);
    }

    if (state.activeResearchId === task?.id) {
      renderResearchWorkspace();
    }
  }
}

/* ---------- 21. Research Task List ---------- */

function renderResearchTaskList() {
  const container = $("researchTaskList");
  if (!container) return;

  container.replaceChildren();

  const tasks = getResearchTasks();

  if (tasks.length === 0) {
    container.appendChild(
      createEmptyState(
        "研究タスクはまだありません。上のフォームから登録してください。"
      )
    );
    return;
  }

  tasks.forEach((task) => {
    const button = createElement("button", "research-task-card");
    button.type = "button";

    const content = createElement("div");
    const title = createElement("strong", "", getResearchTitle(task));

    const description = createElement(
      "small",
      "",
      `${getStatusLabel(task.status)} · 登録日 ${formatDate(task.created_at)}`
    );

    content.append(title, description);

    const arrow = createElement("span", "research-task-arrow", "›");

    button.append(content, arrow);

    button.addEventListener("click", () => {
      openResearchWorkspace(task.id);
    });

    container.appendChild(button);
  });
}

/* ---------- 22. Research Workspace ---------- */

function findResearchTask(taskId) {
  return getResearchTasks().find((task) => task.id === taskId) || null;
}

function getResultsForTask(taskId) {
  return state.researchResults.filter(
    (result) => result.task_id === taskId
  );
}

function openResearchWorkspace(taskId) {
  const task = findResearchTask(taskId);

  if (!task) {
    showToast("研究タスクが見つかりません。", "error");
    return;
  }

  state.activeResearchId = taskId;
  state.activeCenter = null;

  $("researchTaskScreen").hidden = true;
  $("researchWorkspace").hidden = false;

  setText("activeResearchTitle", getResearchTitle(task));
  setText(
    "activeResearchDescription",
    task.description || "研究目的は未登録です。"
  );

  renderResearchWorkspace();
  navigateTo("research");
}

function closeResearchWorkspace() {
  state.activeResearchId = null;
  state.activeCenter = null;

  $("researchWorkspace").hidden = true;
  $("researchTaskScreen").hidden = false;

  renderResearchTaskList();
}

function renderResearchWorkspace() {
  const task = findResearchTask(state.activeResearchId);

  if (!task) {
    closeResearchWorkspace();
    return;
  }

  setText("activeResearchTitle", getResearchTitle(task));
  setText(
    "activeResearchDescription",
    task.description || "研究目的は未登録です。"
  );

  const running = state.researchRunningTaskIds.has(task.id);

  setText(
    "researchExecutionStatus",
    running
      ? "Gemini研究処理を実行中"
      : getStatusLabel(task.status)
  );

  setText(
    "researchProgressLabel",
    running ? "分析中" : task.status === "completed" ? "1回の分析完了" : "未計測"
  );

  setText(
    "researchLogCount",
    getResearchNotes(task.id).length + getResultsForTask(task.id).length
  );

  const pauseButton = $("researchPauseButton");

  if (pauseButton) {
    pauseButton.textContent =
      task.status === "paused" ? "再開" : "一時停止";

    pauseButton.disabled = running;
  }

  const stopButton = $("researchStopButton");

  if (stopButton) {
    stopButton.disabled = running;
  }

  renderResearchNotes();
  renderResearchHistory();
  renderResearchResults();

  if (state.activeCenter) {
    showResearchCenter(state.activeCenter);
  }
}

/* ---------- 23. Research Pause / Resume / Stop ---------- */

async function toggleResearchPause() {
  const task = findResearchTask(state.activeResearchId);
  if (!task) return;

  if (state.researchRunningTaskIds.has(task.id)) {
    showToast(
      "Geminiの処理中は一時停止できません。",
      "error"
    );
    return;
  }

  if (task.status === "paused") {
    const success = await updateTaskStatus(task.id, "queued");

    if (success) {
      showToast("研究タスクを待機状態に戻しました。", "success");
    }
  } else {
    const success = await updateTaskStatus(task.id, "paused");

    if (success) {
      showToast("研究タスクを一時停止状態にしました。", "success");
    }
  }

  renderResearchWorkspace();
}

async function stopResearchTask() {
  const task = findResearchTask(state.activeResearchId);
  if (!task) return;

  if (state.researchRunningTaskIds.has(task.id)) {
    showToast(
      "Geminiの処理中は停止できません。処理完了後に停止してください。",
      "error"
    );
    return;
  }

  if (!window.confirm("この研究タスクを停止しますか？")) return;

  const success = await updateTaskStatus(task.id, "cancelled");

  if (success) {
    showToast("研究タスクを停止状態にしました。", "success");
  }

  renderResearchWorkspace();
}

/* ---------- 24. Research Centers ---------- */

const RESEARCH_CENTERS = {
  planning: {
    title: "立案センター",
    subtitle: "研究方針・仮説生成",
    description:
      "研究テーマを分析し、解決すべき問題を整理します。",
    tasks: [
      "研究目的の明確化",
      "既知の条件・前提の整理",
      "複数の仮説候補の作成",
      "検証可能な形への変換"
    ]
  },
  decomposition: {
    title: "仮説分解センター",
    subtitle: "命題・条件の分解",
    description:
      "仮説を小さな命題や必要条件に分解します。",
    tasks: [
      "仮説の論理構造を整理",
      "必要条件と十分条件の分離",
      "未確認の前提を抽出",
      "検証単位の作成"
    ]
  },
  direct: {
    title: "直接証明センター",
    subtitle: "直接証明ルート",
    description:
      "定義・既知の定理・論理的推論を用いて検討します。",
    tasks: [
      "定義からの導出",
      "既知の定理との接続",
      "補題の構築",
      "各推論段階の検査"
    ]
  },
  counterexample: {
    title: "反例探索センター",
    subtitle: "反例・境界条件",
    description:
      "仮説が成立しない条件や例外を探します。",
    tasks: [
      "特殊ケースの検討",
      "境界条件の確認",
      "反例候補の探索",
      "反例の妥当性確認"
    ]
  },
  contradiction: {
    title: "背理法センター",
    subtitle: "矛盾導出ルート",
    description:
      "仮説の否定を仮定した場合に矛盾が導かれるか検討します。",
    tasks: [
      "否定命題の整理",
      "仮定からの帰結の導出",
      "矛盾候補の確認",
      "論理的な前提の監査"
    ]
  },
  numerical: {
    title: "数値実験センター",
    subtitle: "計算・数値的検査",
    description:
      "数値計算やシミュレーションで仮説の挙動を調べます。",
    tasks: [
      "数値実験の設計",
      "計算結果の記録",
      "誤差・精度の検討",
      "反例候補の抽出"
    ]
  },
  logic: {
    title: "論理監査センター",
    subtitle: "論理の飛躍・誤り検査",
    description:
      "証明案の前提・推論・結論を点検します。",
    tasks: [
      "推論の妥当性確認",
      "未証明の前提の検出",
      "循環論法の確認",
      "定義・記号の整合性確認"
    ]
  },
  evaluation: {
    title: "統合評価センター",
    subtitle: "証拠・結果の総合評価",
    description:
      "研究ルートごとの結果を整理し、証拠の強さを評価します。",
    tasks: [
      "複数ルートの比較",
      "証拠の強さの評価",
      "失敗理由の整理",
      "次の研究課題の決定"
    ]
  }
};

function showResearchCenter(centerId) {
  const center = RESEARCH_CENTERS[centerId];
  if (!center) return;

  state.activeCenter = centerId;

  setText("researchCenterTitle", center.title);
  setText("researchCenterSubtitle", center.subtitle);

  const container = $("researchCenterDetails");
  if (!container) return;

  container.className = "center-details";
  container.replaceChildren();

  const title = createElement("h4", "", center.title);
  const description = createElement("p", "", center.description);
  const listTitle = createElement("h4", "", "担当する処理");

  const list = document.createElement("ul");

  center.tasks.forEach((task) => {
    list.appendChild(createElement("li", "", task));
  });

  const status = createElement(
    "p",
    "",
    "現在の接続状態：工程表示のみ。各センターの個別実行は未実装です。"
  );

  container.append(title, description, listTitle, list, status);

  document.querySelectorAll(".map-node").forEach((node) => {
    node.classList.toggle(
      "selected",
      node.dataset.center === centerId
    );
  });
}

function setupResearchCenters() {
  document.querySelectorAll(".map-node").forEach((node) => {
    const activate = () => {
      showResearchCenter(node.dataset.center);
    };

    node.addEventListener("click", activate);

    node.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        activate();
      }
    });
  });
}

/* ---------- 25. Research Notes ---------- */

function renderResearchNotes() {
  const container = $("researchNotesList");
  if (!container || !state.activeResearchId) return;

  container.replaceChildren();

  const notes = getResearchNotes(state.activeResearchId);

  if (notes.length === 0) {
    container.appendChild(
      createEmptyState("この研究に登録されたメモはありません。")
    );
    return;
  }

  notes.forEach((note) => {
    const item = createElement("div", "research-note-item");

    item.appendChild(
      createElement("strong", "", note.title || "無題のメモ")
    );

    item.appendChild(
      createElement("p", "", note.content || "")
    );

    item.appendChild(
      createElement("p", "", formatDate(note.createdAt))
    );

    container.appendChild(item);
  });
}

function createResearchNote(event) {
  event.preventDefault();

  if (!state.activeResearchId) {
    showToast("先に研究タスクを選択してください。", "error");
    return;
  }

  const title = $("researchNoteTitle")?.value.trim() || "無題のメモ";
  const content = $("researchNoteContent")?.value.trim();

  if (!content) {
    showToast("研究メモの内容を入力してください。", "error");
    return;
  }

  const notes = getResearchNotes(state.activeResearchId);

  notes.unshift({
    title,
    content,
    createdAt: new Date().toISOString()
  });

  try {
    saveResearchNotes(state.activeResearchId, notes);
  } catch (error) {
    showToast(
      "メモを保存できませんでした。ブラウザの保存容量を確認してください。",
      "error"
    );
    return;
  }

  $("researchNoteForm").reset();

  renderResearchNotes();
  renderResearchWorkspace();

  showToast(
    "研究メモをこのブラウザに保存しました。",
    "success"
  );
}

/* ---------- 26. Research Results ---------- */

function getClassificationInfo(classification) {
  const value = String(classification || "").toLowerCase();

  if (
    value === "proven" ||
    value === "verified" ||
    value === "⭕"
  ) {
    return {
      label: "⭕ 検証済み",
      className: "verified"
    };
  }

  if (
    value === "refuted" ||
    value === "rejected" ||
    value === "counterexample" ||
    value === "❌"
  ) {
    return {
      label: "❌ 棄却・反例",
      className: "refuted"
    };
  }

  return {
    label: "△ 未検証",
    className: "unverified"
  };
}

function renderResearchResultItem(result) {
  const card = createElement("div", "research-note-item");

  const heading = createElement("div", "research-result-heading");

  const title = createElement(
    "strong",
    "",
    result.title || "研究結果"
  );

  const classification = getClassificationInfo(
    result.classification
  );

  const badge = createElement(
    "span",
    `research-classification ${classification.className}`,
    classification.label
  );

  heading.append(title, badge);
  card.appendChild(heading);

  if (result.hypothesis) {
    card.appendChild(
      createElement("h4", "", "仮説")
    );

    card.appendChild(
      createElement("p", "", result.hypothesis)
    );
  }

  if (result.result) {
    card.appendChild(
      createElement("h4", "", "分析結果")
    );

    card.appendChild(
      createElement("p", "", result.result)
    );
  }

  const confidence = Number(result.confidence_level);

  card.appendChild(
    createElement(
      "p",
      "",
      `信頼度：${Number.isInteger(confidence) ? confidence + " / 5" : "未評価"}`
    )
  );

  const evidence = normalizeArray(result.evidence);

  if (evidence.length > 0) {
    card.appendChild(
      createElement("h4", "", "証拠・参考情報")
    );

    const list = document.createElement("ul");

    evidence.forEach((item) => {
      const value =
        typeof item === "string"
          ? item
          : JSON.stringify(item);

      list.appendChild(createElement("li", "", value));
    });

    card.appendChild(list);
  }

  card.appendChild(
    createElement(
      "small",
      "",
      "保存日時：" + formatDate(result.created_at)
    )
  );

  return card;
}

function renderResearchResults() {
  const container = $("researchResults");
  if (!container) return;

  container.replaceChildren();

  const results = getResultsForTask(state.activeResearchId);

  if (results.length === 0) {
    container.appendChild(
      createEmptyState(
        "この研究タスクに関連付けられた研究結果はまだありません。"
      )
    );
    return;
  }

  results.forEach((result) => {
    container.appendChild(
      renderResearchResultItem(result)
    );
  });
}

/* ---------- 27. Research History ---------- */

function renderResearchHistory() {
  const container = $("researchHistory");
  if (!container) return;

  container.replaceChildren();

  const task = findResearchTask(state.activeResearchId);

  if (!task) {
    container.appendChild(
      createEmptyState("研究タスクが選択されていません。")
    );
    return;
  }

  const item = createElement("div", "research-note-item");

  item.appendChild(
    createElement("strong", "", "研究タスクの登録")
  );

  item.appendChild(
    createElement(
      "p",
      "",
      `登録日時：${formatDate(task.created_at)}\n現在の状態：${getStatusLabel(task.status)}`
    )
  );

  container.appendChild(item);

  const results = getResultsForTask(task.id);

  results.forEach((result) => {
    const resultItem = createElement("div", "research-note-item");

    resultItem.appendChild(
      createElement("strong", "", "研究結果：" + (result.title || "分析"))
    );

    resultItem.appendChild(
      createElement(
        "p",
        "",
        `${getClassificationInfo(result.classification).label} · ${formatDate(result.created_at)}`
      )
    );

    container.appendChild(resultItem);
  });

  const notes = getResearchNotes(task.id);

  notes.forEach((note) => {
    const noteItem = createElement("div", "research-note-item");

    noteItem.appendChild(
      createElement("strong", "", "研究メモ：" + note.title)
    );

    noteItem.appendChild(
      createElement("p", "", formatDate(note.createdAt))
    );

    container.appendChild(noteItem);
  });
}

/* ---------- 28. Research Navigation ---------- */

function setupResearchNavigation() {
  $("researchBackButton")?.addEventListener(
    "click",
    closeResearchWorkspace
  );

  $("researchPauseButton")?.addEventListener(
    "click",
    toggleResearchPause
  );

  $("researchStopButton")?.addEventListener(
    "click",
    stopResearchTask
  );
}

/* ---------- 29. Forms ---------- */

function setupForms() {
  $("projectForm")?.addEventListener("submit", createProject);
  $("taskForm")?.addEventListener("submit", createTask);
  $("researchForm")?.addEventListener("submit", createResearchTask);
  $("researchNoteForm")?.addEventListener("submit", createResearchNote);
}

/* ---------- 30. Refresh ---------- */

function setupRefresh() {
  $("refreshButton")?.addEventListener("click", async () => {
    await loadAllData();

    if (state.activeResearchId) {
      renderResearchWorkspace();
    }

    showToast("データを更新しました。", "success");
  });
}

/* ---------- 31. Render All ---------- */

function renderAll() {
  renderProjects();
  renderTasks();
  renderDashboard();
  renderResearchTaskList();

  if (state.activeResearchId) {
    renderResearchWorkspace();
  }
}

/* ---------- 32. Error Handling ---------- */

function showFatalError(error) {
  console.error("Autonomous Core initialization error:", error);

  setConnectionStatus("接続エラー", false);
  setRuntimeStatus("RUNTIME: ERROR");

  showToast(
    "初期化に失敗しました: " + getErrorMessage(error),
    "error"
  );

  const statusList = $("engineStatusList");

  if (statusList) {
    statusList.replaceChildren(
      createElement(
        "div",
        "engine-row",
        "データベース接続を確認してください。"
      )
    );
  }
}

/* ---------- 33. Application Startup ---------- */

async function startApplication() {
  setupNavigation();
  setupForms();
  setupRefresh();
  setupResearchCenters();
  setupResearchNavigation();

  setConnectionStatus("接続確認中", false);
  setRuntimeStatus("RUNTIME: STANDBY");

  try {
    await initializeSupabase();
    await loadAllData();

    setRuntimeStatus("RUNTIME: FOUNDATION READY");

    showToast(
      "Autonomous Coreの基礎画面を起動しました。",
      "success"
    );

  } catch (error) {
    showFatalError(error);
  }
}

/* ---------- 34. Start ---------- */

document.addEventListener("DOMContentLoaded", startApplication);
