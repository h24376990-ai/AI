
'use strict';

/* Autonomous Core - Initial Foundation
 * ブラウザでは Publishable Key のみを使用する。
 * Secret Key は絶対にここへ記載しない。
 */

const SUPABASE_URL = 'https://dknhnybkkygtbvvqtnap.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_01hTBJo_yHoQzFnGygDhYQ_P7IOYJ_g';

const STATUS_LABELS = {
  queued: '待機中',
  running: '実行中',
  paused: '一時停止',
  completed: '完了',
  cancelled: 'キャンセル'
};

const EDITABLE_STATUSES = [
  'queued',
  'paused',
  'completed',
  'cancelled'
];

const state = {
  supabase: null,
  user: null,
  projects: [],
  tasks: [],
  loading: false,
  toastTimer: null
};

const $ = (id) => document.getElementById(id);

function setText(id, value) {
  const element = $(id);
  if (element) {
    element.textContent = value == null ? '' : String(value);
  }
}

function showMessage(id, message, isError = false) {
  const element = $(id);
  if (!element) return;

  element.textContent = message || '';
  element.classList.toggle('error', Boolean(isError));
  element.classList.toggle(
    'success',
    Boolean(message) && !isError
  );
}

function showToast(message, isError = false) {
  const toast = $('toast');
  if (!toast) return;

  toast.textContent = message;
  toast.classList.toggle('error', Boolean(isError));
  toast.classList.add('visible');

  if (state.toastTimer) {
    window.clearTimeout(state.toastTimer);
  }

  state.toastTimer = window.setTimeout(() => {
    toast.classList.remove('visible');
  }, 3200);
}

function setConnection(connected, message) {
  const pill = $('connectionStatus');

  if (pill) {
    pill.textContent =
      message || (connected ? '接続済み' : '未接続');

    pill.classList.toggle('connected', Boolean(connected));
    pill.classList.toggle('disconnected', !connected);
  }

  setText(
    'supabaseStatus',
    message || (connected ? '接続済み' : '未接続')
  );
}

function setAuthView(isAuthenticated) {
  const authView = $('authView');
  const dashboardView = $('dashboardView');

  if (authView) {
    authView.hidden = Boolean(isAuthenticated);
  }

  if (dashboardView) {
    dashboardView.hidden = !isAuthenticated;
  }

  if (isAuthenticated && state.user) {
    setText('userEmail', state.user.email || 'ログイン中');
  }
}

function setBusy(button, busy, busyText) {
  if (!button) return;

  if (busy) {
    button.dataset.originalText = button.textContent;
    button.textContent = busyText || '処理中…';
    button.disabled = true;
  } else {
    button.textContent =
      button.dataset.originalText || button.textContent;

    button.disabled = false;
    delete button.dataset.originalText;
  }
}

function getErrorMessage(error) {
  if (!error) {
    return '不明なエラーが発生しました。';
  }

  return error.message || String(error);
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);

  if (className) {
    element.className = className;
  }

  if (text !== undefined && text !== null) {
    element.textContent = String(text);
  }

  return element;
}

function formatDate(value) {
  if (!value) return '';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return date.toLocaleString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

/* Supabase設定確認 */

function validateConfiguration() {
  if (
    !window.supabase ||
    typeof window.supabase.createClient !== 'function'
  ) {
    throw new Error(
      'Supabaseライブラリを読み込めません。ページを再読み込みしてください。'
    );
  }

  const url = SUPABASE_URL.trim();
  const key = SUPABASE_PUBLISHABLE_KEY.trim();

  if (!url || url.includes('ここに')) {
    throw new Error(
      'app.js の SUPABASE_URL に Supabase URL を設定してください。'
    );
  }

  if (!key || key.includes('ここに')) {
    throw new Error(
      'app.js の SUPABASE_PUBLISHABLE_KEY に Publishable Key を設定してください。'
    );
  }

  if (!/^https:\/\//i.test(url)) {
    throw new Error(
      'Supabase URL の形式を確認してください。'
    );
  }

  if (!key.startsWith('sb_publishable_')) {
    throw new Error(
      'sb_publishable_ 形式の Publishable Key を設定してください。Secret Keyは使用できません。'
    );
  }
}

/* Supabase初期化 */

async function initializeSupabase() {
  validateConfiguration();

  state.supabase = window.supabase.createClient(
    SUPABASE_URL.trim(),
    SUPABASE_PUBLISHABLE_KEY.trim(),
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    }
  );

  setConnection(false, '接続確認中');

  const { data, error } =
    await state.supabase.auth.getSession();

  if (error) throw error;

  if (data.session && data.session.user) {
    state.user = data.session.user;
    setAuthView(true);
    await loadDashboard();
  } else {
    state.user = null;
    setAuthView(false);
    setConnection(true, '接続済み');
  }

  state.supabase.auth.onAuthStateChange(
    (event, session) => {
      if (event === 'SIGNED_OUT' || !session) {
        state.user = null;
        state.projects = [];
        state.tasks = [];

        setAuthView(false);
        clearDashboard();
        setConnection(true, '接続済み');
        return;
      }

      state.user = session.user;
      setAuthView(true);

      // 認証イベント内ではSupabase通信をawaitしない
      if (
        event === 'SIGNED_IN' ||
        event === 'TOKEN_REFRESHED' ||
        event === 'USER_UPDATED'
      ) {
        window.setTimeout(() => {
          if (
            state.user &&
            state.user.id === session.user.id
          ) {
            loadDashboard().catch((error) => {
              showToast(getErrorMessage(error), true);
            });
          }
        }, 0);
      }
    }
  );
}

/* ダッシュボード初期化 */

function clearDashboard() {
  state.projects = [];
  state.tasks = [];

  renderProjects();
  renderTasks();
  updateStats();
  populateTaskProjectSelect();
}

/* ログイン */

async function handleLogin(event) {
  event.preventDefault();

  if (!state.supabase) {
    return showMessage(
      'authMessage',
      'Supabaseが初期化されていません。',
      true
    );
  }

  const email = $('email')?.value.trim();
  const password = $('password')?.value;
  const button = $('loginButton');

  if (!email || !password) {
    return showMessage(
      'authMessage',
      'メールアドレスとパスワードを入力してください。',
      true
    );
  }

  setBusy(button, true, 'ログイン中…');
  showMessage('authMessage', '');

  try {
    const { data, error } =
      await state.supabase.auth.signInWithPassword({
        email,
        password
      });

    if (error) throw error;

    state.user = data.user;
    setAuthView(true);

    await loadDashboard();

    showToast('ログインしました。');
  } catch (error) {
    showMessage(
      'authMessage',
      `ログインできませんでした：${getErrorMessage(error)}`,
      true
    );
  } finally {
    setBusy(button, false);
  }
}

/* 新規登録 */

async function handleSignup() {
  if (!state.supabase) {
    return showMessage(
      'authMessage',
      'Supabaseが初期化されていません。',
      true
    );
  }

  const email = $('email')?.value.trim();
  const password = $('password')?.value;
  const button = $('signupButton');

  if (!email || !password) {
    return showMessage(
      'authMessage',
      'メールアドレスと6文字以上のパスワードを入力してください。',
      true
    );
  }

  if (password.length < 6) {
    return showMessage(
      'authMessage',
      'パスワードは6文字以上にしてください。',
      true
    );
  }

  setBusy(button, true, '作成中…');
  showMessage('authMessage', '');

  try {
    const { data, error } =
      await state.supabase.auth.signUp({
        email,
        password
      });

    if (error) throw error;

    if (data.session && data.user) {
      state.user = data.user;
      setAuthView(true);

      await loadDashboard();

      showToast('アカウントを作成しました。');
    } else {
      showMessage(
        'authMessage',
        '確認メールを送信しました。メール内のリンクから登録を完了してください。'
      );
    }
  } catch (error) {
    showMessage(
      'authMessage',
      `アカウントを作成できませんでした：${getErrorMessage(error)}`,
      true
    );
  } finally {
    setBusy(button, false);
  }
}

/* ログアウト */

async function handleLogout() {
  if (!state.supabase) return;

  const button = $('logoutButton');

  setBusy(button, true, 'ログアウト中…');

  try {
    const { error } =
      await state.supabase.auth.signOut();

    if (error) throw error;

    state.user = null;

    clearDashboard();
    setAuthView(false);

    showToast('ログアウトしました。');
  } catch (error) {
    showToast(
      `ログアウトできませんでした：${getErrorMessage(error)}`,
      true
    );
  } finally {
    setBusy(button, false);
  }
}

/* プロジェクト・タスク取得 */

async function loadDashboard() {
  if (
    !state.supabase ||
    !state.user ||
    state.loading
  ) {
    return;
  }

  state.loading = true;

  setConnection(true, '接続済み');

  const projectList = $('projectList');
  const taskList = $('taskList');

  if (projectList) {
    projectList.replaceChildren(
      createElement('p', 'muted', '読み込み中…')
    );
  }

  if (taskList) {
    taskList.replaceChildren(
      createElement('p', 'muted', '読み込み中…')
    );
  }

  try {
    const [projectsResult, tasksResult] =
      await Promise.all([
        state.supabase
          .from('projects')
          .select('id, name, type, created_at')
          .order('created_at', { ascending: false }),

        state.supabase
          .from('tasks')
          .select(
            'id, project_id, title, description, status, priority, created_at, updated_at'
          )
          .order('created_at', { ascending: false })
      ]);

    if (projectsResult.error) {
      throw projectsResult.error;
    }

    if (tasksResult.error) {
      throw tasksResult.error;
    }

    state.projects = projectsResult.data || [];
    state.tasks = tasksResult.data || [];

    renderProjects();
    renderTasks();
    populateTaskProjectSelect();
    updateStats();

    setConnection(true, '接続済み');
  } catch (error) {
    setConnection(false, 'データ取得エラー');

    if (projectList) {
      projectList.replaceChildren(
        createElement(
          'p',
          'message error',
          `プロジェクト取得エラー：${getErrorMessage(error)}`
        )
      );
    }

    if (taskList) {
      taskList.replaceChildren(
        createElement(
          'p',
          'message error',
          'タスクを取得できませんでした。'
        )
      );
    }

    throw error;
  } finally {
    state.loading = false;
  }
}

/* プロジェクト追加 */

async function handleCreateProject(event) {
  event.preventDefault();

  if (!state.supabase || !state.user) {
    return showToast('ログインしてください。', true);
  }

  const name = $('projectName')?.value.trim();
  const type = $('projectType')?.value || 'general';

  const button = $('projectForm')
    ?.querySelector('button[type="submit"]');

  if (!name) return;

  setBusy(button, true, '追加中…');

  try {
    const { error } =
      await state.supabase
        .from('projects')
        .insert({
          owner_id: state.user.id,
          name,
          type
        });

    if (error) throw error;

    $('projectForm').reset();

    await loadDashboard();

    showToast('プロジェクトを追加しました。');
  } catch (error) {
    showToast(
      `プロジェクトを追加できませんでした：${getErrorMessage(error)}`,
      true
    );
  } finally {
    setBusy(button, false);
  }
}

/* タスク追加 */

async function handleCreateTask(event) {
  event.preventDefault();

  if (!state.supabase || !state.user) {
    return showToast('ログインしてください。', true);
  }

  const title = $('taskTitle')?.value.trim();
  const projectId = $('taskProject')?.value || null;
  const priority = Number(
    $('taskPriority')?.value || 5
  );
  const description =
    $('taskDescription')?.value.trim() || null;

  const button = $('taskForm')
    ?.querySelector('button[type="submit"]');

  if (!title) return;

  setBusy(button, true, '追加中…');

  try {
    const task = {
      owner_id: state.user.id,
      project_id: projectId,
      title,
      description,
      priority,
      status: 'queued'
    };

    const { error } =
      await state.supabase
        .from('tasks')
        .insert(task);

    if (error) throw error;

    $('taskForm').reset();

    await loadDashboard();

    showToast('タスクを追加しました。');
  } catch (error) {
    showToast(
      `タスクを追加できませんでした：${getErrorMessage(error)}`,
      true
    );
  } finally {
    setBusy(button, false);
  }
}

/* プロジェクト表示 */

function renderProjects() {
  const container = $('projectList');
  if (!container) return;

  container.replaceChildren();

  if (!state.projects.length) {
    container.append(
      createElement(
        'p',
        'muted',
        'まだプロジェクトがありません。'
      )
    );
    return;
  }

  for (const project of state.projects) {
    const card = createElement('article', 'project-item');
    const info = createElement('div', 'item-main');

    info.append(
      createElement(
        'strong',
        'item-title',
        project.name
      ),
      createElement(
        'span',
        'item-meta',
        `${project.type || 'general'} · ${formatDate(project.created_at)}`
      )
    );

    card.append(info);
    container.append(card);
  }
}

/* タスク表示 */

function renderTasks() {
  const container = $('taskList');
  if (!container) return;

  container.replaceChildren();

  if (!state.tasks.length) {
    container.append(
      createElement(
        'p',
        'muted',
        'まだタスクがありません。'
      )
    );
    return;
  }

  const projectNames = new Map(
    state.projects.map((project) => [
      project.id,
      project.name
    ])
  );

  for (const task of state.tasks) {
    const card = createElement('article', 'task-item');
    const info = createElement('div', 'item-main');

    const title = createElement(
      'strong',
      'item-title',
      task.title
    );

    const details = [];

    if (
      task.project_id &&
      projectNames.has(task.project_id)
    ) {
      details.push(projectNames.get(task.project_id));
    }

    details.push(
      `優先度 ${Number(task.priority ?? 5)}`
    );

    if (task.created_at) {
      details.push(formatDate(task.created_at));
    }

    info.append(
      title,
      createElement(
        'span',
        'item-meta',
        details.join(' · ')
      )
    );

    if (task.description) {
      info.append(
        createElement(
          'p',
          'task-description',
          task.description
        )
      );
    }

    const controls = createElement(
      'div',
      'task-controls'
    );

    const status = createElement(
      'select',
      'task-status'
    );

    status.setAttribute(
      'aria-label',
      `${task.title} の状態`
    );

    const allowedStatuses =
      task.status === 'running'
        ? ['running', ...EDITABLE_STATUSES]
        : EDITABLE_STATUSES;

    for (const value of allowedStatuses) {
      const option = document.createElement('option');

      option.value = value;
      option.textContent =
        STATUS_LABELS[value] || value;

      status.append(option);
    }

    status.value = allowedStatuses.includes(task.status)
      ? task.status
      : 'queued';

    status.addEventListener('change', () => {
      updateTaskStatus(
        task.id,
        status.value,
        status
      );
    });

    controls.append(status);
    card.append(info, controls);
    container.append(card);
  }
}

/* タスク用プロジェクト選択欄 */

function populateTaskProjectSelect() {
  const select = $('taskProject');
  if (!select) return;

  const selectedValue = select.value;

  select.replaceChildren();

  const noProject = document.createElement('option');

  noProject.value = '';
  noProject.textContent = 'プロジェクトなし';

  select.append(noProject);

  for (const project of state.projects) {
    const option = document.createElement('option');

    option.value = project.id;
    option.textContent = project.name;

    select.append(option);
  }

  if (
    state.projects.some(
      (project) => project.id === selectedValue
    )
  ) {
    select.value = selectedValue;
  }
}

/* 統計更新 */

function updateStats() {
  setText('projectCount', state.projects.length);
  setText('taskCount', state.tasks.length);

  setText(
    'runningCount',
    state.tasks.filter(
      (task) => task.status === 'running'
    ).length
  );

  setText(
    'completedCount',
    state.tasks.filter(
      (task) => task.status === 'completed'
    ).length
  );
}

/* タスク状態変更 */

async function updateTaskStatus(
  taskId,
  newStatus,
  selectElement
) {
  if (!EDITABLE_STATUSES.includes(newStatus)) {
    return;
  }

  const task = state.tasks.find(
    (item) => item.id === taskId
  );

  if (!task || !state.supabase) return;

  const previousStatus = task.status;

  if (selectElement) {
    selectElement.disabled = true;
  }

  try {
    const { error } =
      await state.supabase
        .from('tasks')
        .update({ status: newStatus })
        .eq('id', taskId);

    if (error) throw error;

    task.status = newStatus;

    updateStats();

    if (selectElement) {
      selectElement.value = newStatus;
    }

    showToast('タスクの状態を更新しました。');
  } catch (error) {
    if (selectElement) {
      selectElement.value = previousStatus;
    }

    showToast(
      `状態を更新できませんでした：${getErrorMessage(error)}`,
      true
    );
  } finally {
    if (selectElement) {
      selectElement.disabled = false;
    }
  }
}

/* イベント登録 */

function bindEvents() {
  $('authForm')?.addEventListener(
    'submit',
    handleLogin
  );

  $('signupButton')?.addEventListener(
    'click',
    handleSignup
  );

  $('logoutButton')?.addEventListener(
    'click',
    handleLogout
  );

  $('projectForm')?.addEventListener(
    'submit',
    handleCreateProject
  );

  $('taskForm')?.addEventListener(
    'submit',
    handleCreateTask
  );

  $('refreshButton')?.addEventListener(
    'click',
    async () => {
      const button = $('refreshButton');

      setBusy(button, true, '更新中…');

      try {
        await loadDashboard();
        showToast('最新の情報に更新しました。');
      } catch (error) {
        showToast(
          `更新できませんでした：${getErrorMessage(error)}`,
          true
        );
      } finally {
        setBusy(button, false);
      }
    }
  );
}

/* 起動 */

async function startApp() {
  bindEvents();

  try {
    await initializeSupabase();
  } catch (error) {
    setConnection(false, '接続できません');

    showMessage(
      'authMessage',
      getErrorMessage(error),
      true
    );

    console.error(
      '[Autonomous Core] Initialization failed:',
      error
    );
  }
}

document.addEventListener(
  'DOMContentLoaded',
  startApp,
  { once: true }
);
