
"use strict";

/* =========================================================
   AUTONOMOUS CORE
   Frontend Application
   Version: 1.0
   ========================================================= */

/* ---------- 1. Supabase Configuration ---------- */

// Supabase Dashboard → Project Settings → API
const SUPABASE_URL = "https://dknhnybkkygtbvvqtnap.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_01hTBJo_yHoQzFnGygDhYQ_P7IOYJ_g";

const CONFIG = {
  maxProjectName: 120,
  maxTaskTitle: 200,
  maxDescription: 10000,
  taskLimit: 100
};

/* ---------- 2. Application State ---------- */

const state = {
  supabase: null,
  user: null,
  projects: [],
  tasks: [],
  initialized: false,
  loading: false
};

const $ = (id) => document.getElementById(id);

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
  if (element) element.textContent = String(value);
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

/* ---------- 4. Supabase Initialization ---------- */

function validateConfiguration() {
  if (
    !SUPABASE_URL ||
    SUPABASE_URL.includes("YOUR_SUPABASE") ||
    !SUPABASE_PUBLISHABLE_KEY ||
    SUPABASE_PUBLISHABLE_KEY.includes("YOUR_SUPABASE")
  ) {
    throw new Error(
      "app.js内のSupabase URLとPublishable Keyを設定してください。"
    );
  }

  if (!window.supabase || !window.supabase.createClient) {
    throw new Error(
      "Supabaseライブラリを読み込めませんでした。"
    );
  }
}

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

  if (data.session && data.session.user) {
    state.user = data.session.user;
  } else {
    const result =
      await state.supabase.auth.signInAnonymously();

    if (result.error) throw result.error;

    state.user = result.data.user;
  }

  if (!state.user) {
    throw new Error("ユーザー情報を取得できませんでした。");
  }

  state.initialized = true;
  setConnectionStatus("データベース接続済み", true);
}

/* ---------- 5. Database Access ---------- */

function getDatabase() {
  if (!state.supabase || !state.user) {
    throw new Error("データベースが初期化されていません。");
  }

  return state.supabase;
}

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

async function loadAllData() {
  if (state.loading) return;

  state.loading = true;

  try {
    await Promise.all([
      loadProjects(),
      loadTasks()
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

/* ---------- 6. Project Management ---------- */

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
    showToast(
      "作成に失敗しました: " + getErrorMessage(error),
      "error"
    );
  }
}

/* ---------- 7. Task Management ---------- */

async function createTask(event) {
  event.preventDefault();

  const title = $("taskTitle")?.value.trim();
  const projectId = $("taskProject")?.value || null;
  const priority = $("taskPriority")?.value || "normal";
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
    const db = getDatabase();

    const { error } = await db
      .from("tasks")
      .insert({
        owner_id: state.user.id,
        project_id: projectId,
        title,
        description,
        priority,
        status: "pending"
      });

    if (error) throw error;

    $("taskForm").reset();

    await loadTasks();
    renderAll();

    showToast("タスクを登録しました。", "success");
  } catch (error) {
    console.error("Task creation error:", error);
    showToast(
      "登録に失敗しました: " + getErrorMessage(error),
      "error"
    );
  }
}

async function updateTaskStatus(taskId, newStatus) {
  const allowedStatuses = [
    "pending",
    "running",
    "completed",
    "failed",
    "cancelled"
  ];

  if (!allowedStatuses.includes(newStatus)) {
    showToast("不正なステータスです。", "error");
    return;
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

    showToast("タスク状態を更新しました。", "success");
  } catch (error) {
    console.error("Task update error:", error);
    showToast(
      "更新に失敗しました: " + getErrorMessage(error),
      "error"
    );
  }
}

/* ---------- 8. Rendering: Projects ---------- */

function renderProjects() {
  const container = $("projectList");
  const taskProject = $("taskProject");

  if (!container || !taskProject) return;

  container.replaceChildren();

  taskProject.replaceChildren();

  const defaultOption = createElement(
    "option",
    "",
    "プロジェクトを選択"
  );
  defaultOption.value = "";
  taskProject.appendChild(defaultOption);

  if (state.projects.length === 0) {
    container.appendChild(
      createEmptyState("プロジェクトはまだありません。")
    );
    return;
  }

  state.projects.forEach((project) => {
    const option = createElement(
      "option",
      "",
      project.name || "名称未設定"
    );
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

    const date = createElement(
      "span",
      "item-date",
      formatDate(project.created_at)
    );

    card.append(info, date);
    container.appendChild(card);
  });
}

/* ---------- 9. Rendering: Tasks ---------- */

function getProjectName(projectId) {
  const project = state.projects.find(
    (item) => item.id === projectId
  );

  return project ? project.name : "未分類";
}

function getStatusLabel(status) {
  const labels = {
    pending: "待機中",
    running: "実行中",
    completed: "完了",
    failed: "失敗",
    cancelled: "キャンセル"
  };

  return labels[status] || status || "不明";
}

function renderTaskItem(task, compact = false) {
  const card = createElement("div", "task-item");

  const main = createElement("div", "item-main");

  main.appendChild(
    createElement("strong", "item-title", task.title || "名称未設定")
  );

  const projectName = getProjectName(task.project_id);

  main.appendChild(
    createElement(
      "span",
      "item-meta",
      `${projectName} · 優先度: ${task.priority || "normal"}`
    )
  );

  if (task.description && !compact) {
    main.appendChild(
      createElement("p", "item-description", task.description)
    );
  }

  const controls = createElement("div", "task-controls");

  const status = createElement(
    "span",
    `status-label status-${task.status || "pending"}`,
    getStatusLabel(task.status)
  );

  controls.appendChild(status);

  if (!compact) {
    const select = document.createElement("select");
    select.className = "status-select";
    select.setAttribute("aria-label", "タスク状態");

    const statuses = [
      ["pending", "待機中"],
      ["running", "実行中"],
      ["completed", "完了"],
      ["failed", "失敗"],
      ["cancelled", "キャンセル"]
    ];

    statuses.forEach(([value, label]) => {
      const option = createElement("option", "", label);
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
  const dashboard = $("dashboardTaskList");

  if (container) {
    container.replaceChildren();

    if (state.tasks.length === 0) {
      container.appendChild(
        createEmptyState("タスクはまだありません。")
      );
    } else {
      state.tasks.forEach((task) => {
        container.appendChild(renderTaskItem(task));
      });
    }
  }

  if (dashboard) {
    dashboard.replaceChildren();

    if (state.tasks.length === 0) {
      dashboard.appendChild(
        createEmptyState("タスクはまだありません。")
      );
    } else {
      state.tasks.slice(0, 5).forEach((task) => {
        dashboard.appendChild(renderTaskItem(task, true));
      });
    }
  }
}

/* ---------- 10. Dashboard ---------- */

function renderDashboard() {
  const projectCount = state.projects.length;
  const taskCount = state.tasks.length;

  const runningCount = state.tasks.filter(
    (task) => task.status === "running"
  ).length;

  const completedCount = state.tasks.filter(
    (task) => task.status === "completed"
  ).length;

  setText("projectCount", projectCount);
  setText("taskCount", taskCount);
  setText("runningCount", runningCount);
  setText("completedCount", completedCount);
}

/* ---------- 11. Navigation ---------- */

const VIEW_NAMES = {
  dashboard: ["dashboardView", "ダッシュボード", "DASHBOARD"],
  projects: ["projectsView", "プロジェクト", "PROJECTS"],
  tasks: ["tasksView", "タスク管理", "TASKS"],
  studio: ["studioView", "Core Studio", "CORE STUDIO"],
  research: ["researchView", "自律研究", "RESEARCH"],
  memory: ["memoryView", "知識・記憶", "MEMORY"],
  assets: ["assetsView", "アセット管理", "ASSETS"],
  plugins: ["pluginsView", "プラグイン", "PLUGINS"],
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
    item.classList.toggle(
      "active",
      item.dataset.view === viewName
    );
  });

  setText("pageTitle", config[1]);
  setText("currentSection", config[2]);

  $("sidebar")?.classList.remove("mobile-open");
}

/* ---------- 12. Event Listeners ---------- */

function setupNavigation() {
  document.querySelectorAll("[data-view]").forEach((element) => {
    element.addEventListener("click", () => {
      navigateTo(element.dataset.view);
    });
  });

  $("mobileMenu")?.addEventListener("click", () => {
    $("sidebar")?.classList.toggle("mobile-open");
  });
}

function setupForms() {
  $("projectForm")?.addEventListener("submit", createProject);
  $("taskForm")?.addEventListener("submit", createTask);

  $("researchForm")?.addEventListener("submit", (event) => {
    event.preventDefault();

    showToast(
      "研究エンジンはまだ接続されていません。現在は登録処理を行いません。",
      "info"
    );
  });
}

function setupRefresh() {
  $("refreshButton")?.addEventListener("click", async () => {
    await loadAllData();
    showToast("データを更新しました。", "success");
  });
}

/* ---------- 13. Render All ---------- */

function renderAll() {
  renderProjects();
  renderTasks();
  renderDashboard();
}

/* ---------- 14. Error Handling ---------- */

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

/* ---------- 15. Application Startup ---------- */

async function startApplication() {
  setupNavigation();
  setupForms();
  setupRefresh();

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

document.addEventListener("DOMContentLoaded", startApplication);
