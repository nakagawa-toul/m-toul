/**
 * 能美農業協同組合様 法名・戒名管理システム (JARVIS HUD 版)
 * M-toulと共通ストレージ (m_toul_projects_v2) で完全連動
 */

// マスターデータ互換解決（ALL_EXISTING_PROJECTS / INITIAL_PROJECTS）
if (typeof ALL_EXISTING_PROJECTS === 'undefined' && typeof INITIAL_PROJECTS !== 'undefined') {
  window.ALL_EXISTING_PROJECTS = INITIAL_PROJECTS;
}
if (typeof INITIAL_PROJECTS === 'undefined' && typeof ALL_EXISTING_PROJECTS !== 'undefined') {
  window.INITIAL_PROJECTS = ALL_EXISTING_PROJECTS;
}

const STORAGE_KEY = 'm_toul_projects_v2';
const GAS_URL_KEY = 'm_toul_gas_url';
const PASSCODE_KEY = 'm_toul_app_passcode';
const DEFAULT_GAS_URL = 'https://script.google.com/macros/s/AKfycbzC_QDda8yAkZIRbpXUMh0lnk37-DbgFn1UKSYv7A0vond0HUfouX85DhtP1WubSFye/exec';

function getGasUrl() {
  const saved = localStorage.getItem(GAS_URL_KEY);
  if (saved === 'DISABLED') return '';
  return saved || DEFAULT_GAS_URL;
}

function getAppPasscode() {
  return (localStorage.getItem(PASSCODE_KEY) || '').trim();
}

function showAuthLockScreen(errorMsg = '') {
  const lockEl = document.getElementById('authLockScreen');
  const appEl = document.getElementById('hud-app');
  const errEl = document.getElementById('authErrorMsg');
  if (appEl) appEl.style.display = 'none';
  if (lockEl) lockEl.style.display = 'flex';
  if (errEl) {
    if (errorMsg) {
      errEl.textContent = errorMsg;
      errEl.style.display = 'block';
    } else {
      errEl.textContent = '';
      errEl.style.display = 'none';
    }
  }
}

function unlockHudUI() {
  const lockEl = document.getElementById('authLockScreen');
  const appEl = document.getElementById('hud-app');
  if (lockEl) lockEl.style.display = 'none';
  if (appEl) appEl.style.display = '';
}

function clearAuthAndLock(errorMsg = '') {
  try {
    localStorage.removeItem(PASSCODE_KEY);
    localStorage.removeItem(STORAGE_KEY);
  } catch (e) {}
  projects = [];
  showAuthLockScreen(errorMsg);
}

const STAGES = [
  '書類打合せ',
  '原稿作成',
  '原稿確認',
  '字彫',
  '設置',
  '請求'
];

let projects = [];
let filterAssignee = 'all';
let filterStatus = 'ongoing'; // デフォルト「進行中のみ」
let searchQuery = '';

function loadProjects() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      let parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        parsed = parsed.filter(p => p.manageId !== 'N048');
        if (typeof ALL_EXISTING_PROJECTS !== 'undefined') {
          const ep39 = ALL_EXISTING_PROJECTS.find(ep => ep.manageId === 'N039');
          if (ep39) {
            const idx39 = parsed.findIndex(p => p.manageId === 'N039');
            if (idx39 !== -1) parsed[idx39] = ep39;
          }
        }

        // 過去データから欠落していた案件（N051〜N057）を自動マージ
        if (typeof ALL_EXISTING_PROJECTS !== 'undefined' && Array.isArray(ALL_EXISTING_PROJECTS)) {
          const existingIds = new Set(parsed.map(p => p.manageId));
          ALL_EXISTING_PROJECTS.forEach(ep => {
            if (!existingIds.has(ep.manageId)) {
              parsed.push(ep);
            }
          });
        }
        projects = parsed.map(p => {
          if (!p.assignee || p.assignee === '実鶴' || p.assignee === '夫') p.assignee = '朋';
          return p;
        });
        saveProjects(true);
      } else if (typeof ALL_EXISTING_PROJECTS !== 'undefined') {
        projects = ALL_EXISTING_PROJECTS.map(p => {
          if (!p.assignee || p.assignee === '実鶴' || p.assignee === '夫') p.assignee = '朋';
          return p;
        });
        saveProjects(true);
      }
    } else if (typeof ALL_EXISTING_PROJECTS !== 'undefined') {
      projects = ALL_EXISTING_PROJECTS.map(p => {
        if (!p.assignee || p.assignee === '実鶴' || p.assignee === '夫') p.assignee = '朋';
        return p;
      });
      saveProjects(true);
    }
  } catch (e) {
    if (typeof ALL_EXISTING_PROJECTS !== 'undefined') {
      projects = ALL_EXISTING_PROJECTS;
    }
  }

  // 起動時にGoogleスプレッドシートから最新データを自動取得
  fetchFromDrive();
}

function fetchFromDrive() {
  const gasUrl = getGasUrl();
  const passcode = getAppPasscode();
  if (!gasUrl || !passcode) {
    showAuthLockScreen('社内合言葉を入力してログインしてください。');
    return;
  }
  const sep = gasUrl.includes('?') ? '&' : '?';
  fetch(`${gasUrl}${sep}passcode=${encodeURIComponent(passcode)}`)
    .then(res => res.json())
    .then(result => {
      if (result && (result.code === 'UNAUTHORIZED' || result.code === 'AUTH_NOT_CONFIGURED')) {
        clearAuthAndLock('社内合言葉が変更されたか無効です。新しい合言葉でログインしてください。');
        return;
      }
      if (result && result.status === 'success' && Array.isArray(result.data) && result.data.length > 0) {
        projects = result.data.map(p => {
          if (!p.assignee || p.assignee === '実鶴' || p.assignee === '夫') p.assignee = '朋';
          return p;
        });
        saveProjects(true);
        renderHUD();
      }
    })
    .catch(err => console.warn('Drive fetch notice:', err));
}

function saveProjects(skipDriveSync = false) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
  } catch (e) {}

  if (skipDriveSync) return;

  // Googleドライブ連携があれば非同期送信
  const gasUrl = getGasUrl();
  const passcode = getAppPasscode();
  if (gasUrl && passcode) {
    fetch(gasUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify({ action: 'sync_all', passcode: passcode, projects: projects })
    }).catch(err => console.warn('Drive sync:', err));
  }
}

// 法名案件の判定
function isHoumyouProject(p) {
  const mid = p.manageId || '';
  const title = p.title || '';
  return mid.startsWith('H-') || title.includes('JA') || title.includes('法名');
}

// ステージインデックス算出（0〜6）
function getProjectStage(p) {
  const tasks = p.tasks || [];
  let highestDone = 0;
  STAGES.forEach((stageName, idx) => {
    const t = tasks.find(item => item.name.includes(stageName));
    if (t && t.completed) {
      highestDone = idx + 1;
    }
  });
  return highestDone;
}

// 完了判定
function isProjectCompleted(p) {
  if (p.listName === '入金済み' || p.listName === '請求済' || p.listName === '工事完了') {
    return true;
  }
  const stage = getProjectStage(p);
  return stage >= 6;
}

function renderHUD() {
  const grid = document.getElementById('houmyouCardsGrid');
  grid.innerHTML = '';

  const houmyouList = projects.filter(isHoumyouProject);

  // フィルター
  const filtered = houmyouList.filter(p => {
    // 担当者
    if (filterAssignee !== 'all' && p.assignee !== filterAssignee) {
      return false;
    }
    // ステータス
    const completed = isProjectCompleted(p);
    if (filterStatus === 'ongoing' && completed) return false;
    if (filterStatus === 'completed' && !completed) return false;
    // 検索
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      const txt = `${p.manageId} ${p.title} ${p.clientName || ''} ${p.address || ''} ${p.desc || ''}`.toLowerCase();
      if (!txt.includes(q)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    grid.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; color: var(--hud-text-dim); padding: 60px 0; font-size: 0.95rem;">
      一致するJA法名案件がありません（フィルター設定をご確認ください）
    </div>`;
  } else {
    filtered.forEach(p => {
      grid.appendChild(createHUDCard(p));
    });
  }

  // ボトムバー更新
  const ongoingCount = houmyouList.filter(p => !isProjectCompleted(p)).length;
  const doneCount = houmyouList.filter(p => isProjectCompleted(p)).length;
  document.getElementById('hudStatTotal').textContent = houmyouList.length;
  document.getElementById('hudStatOngoing').textContent = ongoingCount;
  document.getElementById('hudStatDone').textContent = doneCount;
}

// お客様名（「様」「家」）と場所（町名・墓地等）の自動判定・分離
function extractClientAndLocation(p) {
  let client = String(p.clientName || '').trim();
  let loc = String(p.address || '').trim();
  const title = String(p.title || '').trim();

  // タイトルからプレフィックス（JA、年度番号など）を除去してトークン分割
  const cleanTitle = title
    .replace(/^(?:JA|[\d]{2}-[\d]{2}|[\d]{4}|ASP|田中石材紹介)[\s　]+/g, '')
    .replace(/\[.*?\]/g, ''); // [担当者] などを除去

  const tokens = cleanTitle.split(/[\s　|｜/]+/).map(t => t.trim()).filter(Boolean);

  let extractedName = '';
  let extractedLoc = '';

  tokens.forEach(tok => {
    // 1. お客様名判定：「様」または「家」が含まれるトークン
    if (!extractedName && (tok.includes('様') || tok.includes('家'))) {
      const cleanTok = tok.replace(/(?:法名.*|追加彫.*|墓石.*|解体.*|見積.*|新築.*|工事.*)$/, '').trim();
      extractedName = cleanTok || tok;
    }
    // 2. 場所判定：「町」「墓地」「霊園」「墓苑」「寺」「清水」「とだしの」「大長野」「辰口」「川北」「能美」「金剛寺」等
    else if (!extractedLoc && /(町|墓地|霊園|墓苑|寺|清水|とだしの|大長野|辰口|川北|能美|金剛寺|宮竹|宮武|末信|小野|出口|佐美|岩内|赤井)/.test(tok)) {
      extractedLoc = tok;
    }
  });

  // clientNameが空、または「町」などの場所名になってしまっている場合
  if (!client || (/(町|墓地|霊園|墓苑)$/.test(client) && !client.includes('様') && !client.includes('家'))) {
    if (extractedName) {
      if (!loc && client) loc = client;
      client = extractedName;
    }
  }

  // 場所が未設定で抽出できた場所がある場合
  if (!loc && extractedLoc) {
    loc = extractedLoc;
  }

  // 万一clientに場所名、locにお客様名（「様」付き）が入って逆転している場合の入れ替え
  if (loc && (loc.includes('様') || loc.includes('家')) && (!client.includes('様') && !client.includes('家'))) {
    const tmp = client;
    client = loc;
    loc = tmp;
  }

  return {
    clientName: client || title,
    location: loc || '場所未設定'
  };
}

function createHUDCard(p) {
  const card = document.createElement('div');
  card.className = 'hud-card';

  const completed = isProjectCompleted(p);
  const curStage = getProjectStage(p);
  const tasks = p.tasks || [];

  // お客様名（「様」付き）と場所（町名・墓地等）の抽出
  const extracted = extractClientAndLocation(p);
  const dispClient = extracted.clientName;
  const dispLoc = extracted.location;

  // ステッパーHTML生成
  let stepperHtml = '';
  STAGES.forEach((stageName, idx) => {
    const stepNum = idx + 1;
    const taskObj = tasks.find(t => t.name.includes(stageName));
    const isDone = taskObj ? taskObj.completed : (curStage >= stepNum);
    const isActive = (curStage === idx && !completed);
    const dateText = taskObj && taskObj.date ? taskObj.date.slice(5) : '';

    stepperHtml += `
      <div class="stepper-step ${isDone ? 'done' : ''} ${isActive ? 'active' : ''}" data-step="${idx}">
        <div class="step-left">
          <span class="step-indicator">${isDone ? '✓' : stepNum}</span>
          <span class="step-name">${stageName}</span>
        </div>
        <span class="step-date">${dateText}</span>
      </div>
    `;
  });

  const deadlineAlert = p.deadline ? `期日: ${p.deadline}` : '期日: 未定';

  card.innerHTML = `
    <div>
      <div class="hud-card-header">
        <span class="hud-manage-no">${p.manageId}</span>
        <span class="hud-assignee-badge">${escapeHtml(p.assignee || '実鶴')}</span>
      </div>
      <div class="hud-customer-name">${escapeHtml(dispClient || p.title)}</div>
      <div class="hud-location">📍 ${escapeHtml(dispLoc || '墓地場所未設定')}</div>
      <div class="hud-stepper">
        ${stepperHtml}
      </div>
      ${p.desc ? `<div class="hud-desc">${escapeHtml(p.desc)}</div>` : ''}
    </div>
    <div class="hud-card-footer">
      <span class="hud-deadline">${deadlineAlert}</span>
      <span style="font-size: 0.75rem; color: ${completed ? 'var(--hud-emerald)' : 'var(--hud-cyan)'}; font-weight: bold;">
        ${completed ? '✅ 完了' : `進行中 (Stage ${curStage}/6)`}
      </span>
    </div>
  `;

  // ステッパーのクリックイベント
  const stepEls = card.querySelectorAll('.stepper-step');
  stepEls.forEach(stepEl => {
    stepEl.addEventListener('click', (e) => {
      e.stopPropagation();
      const stepIdx = parseInt(stepEl.dataset.step, 10);
      toggleStep(p, stepIdx);
    });
  });

  return card;
}

// ステップの完了トグル
function toggleStep(p, stepIdx) {
  const targetStageName = STAGES[stepIdx];
  if (!p.tasks) p.tasks = [];

  let t = p.tasks.find(item => item.name.includes(targetStageName));
  if (!t) {
    t = {
      id: 'task_' + Date.now(),
      name: targetStageName,
      days: 2,
      date: p.deadline || '',
      completed: true
    };
    p.tasks.push(t);
  } else {
    t.completed = !t.completed;
  }

  // ステージが請求（最終）まで完了したらリストも連動
  const stage = getProjectStage(p);
  if (stage >= 6) {
    p.listName = '請求済';
  } else if (p.listName === '入金済み' || p.listName === '請求済') {
    p.listName = '進行中・着工・契約';
  }

  p.updatedAt = new Date().toISOString();
  saveProjects();
  renderHUD();
}

// -------------------------------------------------------------
// イベントリスナー設定
// -------------------------------------------------------------
function setupEventListeners() {
  // 担当者チップ
  document.querySelectorAll('.hud-chips button[data-assignee]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.hud-chips button[data-assignee]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      filterAssignee = btn.dataset.assignee;
      renderHUD();
    });
  });

  // ステータスチップ
  document.querySelectorAll('.hud-chips button[data-status]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.hud-chips button[data-status]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      filterStatus = btn.dataset.status;
      renderHUD();
    });
  });

  // 検索
  const searchInput = document.getElementById('hudSearch');
  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderHUD();
  });

  // 新規ボタン
  document.getElementById('btnNewHoumyou').addEventListener('click', () => {
    document.getElementById('formNewJA').reset();
    const today = new Date().toISOString().slice(0, 10);
    document.getElementById('jaStartDate').value = today;
    document.getElementById('jaManageId').value = getNextJAManageId();
    updateJAPreview();
    document.getElementById('modalNewJA').style.display = 'flex';
  });

  // モーダル閉じる
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => {
      const modalId = btn.dataset.close;
      document.getElementById(modalId).style.display = 'none';
    });
  });

  // JAプレビュー
  ['jaClientName', 'jaLocation', 'jaAssignee'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', updateJAPreview);
    }
  });

  // フォーム送信
  document.getElementById('formNewJA').addEventListener('submit', (e) => {
    e.preventDefault();
    const clientName = document.getElementById('jaClientName').value.trim();
    const location = document.getElementById('jaLocation').value.trim();
    const assignee = document.getElementById('jaAssignee').value || 'JA担当者';
    const startDate = document.getElementById('jaStartDate').value || new Date().toISOString().slice(0, 10);
    const deadline = document.getElementById('jaDeadline').value || '';
    const manageId = document.getElementById('jaManageId').value.trim() || getNextJAManageId();
    const phone = document.getElementById('jaPhone').value.trim();
    const desc = document.getElementById('jaDesc').value.trim();

    const title = `JA　${clientName}　${location}　法名[${assignee}]`;

    // 6工程初期化
    const tasks = STAGES.map((s, idx) => ({
      id: `task_${Date.now()}_${idx}`,
      name: s,
      days: idx === 3 ? 5 : 2,
      date: deadline,
      completed: false
    }));

    const newP = {
      manageId: manageId,
      title: title,
      listName: '進行中・着工・契約',
      assignee: assignee,
      clientName: clientName,
      phone: phone,
      address: location,
      startDate: startDate,
      deadline: deadline,
      desc: desc,
      url: '',
      color: '#059669',
      tasks: tasks,
      history: [{ date: new Date().toLocaleString(), desc: 'JA法名案件登録' }],
      updatedAt: new Date().toISOString()
    };

    projects.unshift(newP);
    saveProjects();
    renderHUD();

    document.getElementById('modalNewJA').style.display = 'none';
  });
}

function updateJAPreview() {
  const client = document.getElementById('jaClientName').value.trim() || '（お客様名）';
  const loc = document.getElementById('jaLocation').value.trim() || '（場所）';
  const assignee = (document.getElementById('jaAssignee') && document.getElementById('jaAssignee').value) || 'JA担当者';
  const el = document.getElementById('jaTitlePreview');
  if (el) el.textContent = `JA　${client}　${loc}　法名[${assignee}]`;
}

function getNextJAManageId() {
  const yearSuffix = String(new Date().getFullYear()).slice(-2);
  let maxNum = 0;
  const prefix = `H-${yearSuffix}-`;
  projects.forEach(p => {
    if (p.manageId && p.manageId.startsWith(prefix)) {
      const num = parseInt(p.manageId.slice(prefix.length), 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  });
  return `${prefix}${String(maxNum + 1).padStart(2, '0')}`;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

let hudInitialized = false;

function startAuthenticatedHud() {
  unlockHudUI();
  if (!hudInitialized) {
    hudInitialized = true;
    setupEventListeners();
  }
  loadProjects();
  renderHUD();
}

function setupHudAuthGate() {
  const form = document.getElementById('authLoginForm');
  const input = document.getElementById('authPasscodeInput');
  const btnSubmit = document.getElementById('btnAuthSubmit');
  const errEl = document.getElementById('authErrorMsg');

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const candidate = (input ? input.value : '').trim();
      if (!candidate) return;
      const gasUrl = getGasUrl();
      if (!gasUrl) return;

      if (btnSubmit) {
        btnSubmit.disabled = true;
        btnSubmit.textContent = '認証確認中...';
      }
      if (errEl) errEl.style.display = 'none';

      try {
        const sep = gasUrl.includes('?') ? '&' : '?';
        const res = await fetch(`${gasUrl}${sep}action=ping&passcode=${encodeURIComponent(candidate)}`);
        const data = await res.json();
        if (data && data.status === 'success' && data.authenticated) {
          localStorage.setItem(PASSCODE_KEY, candidate);
          if (input) input.value = '';
          startAuthenticatedHud();
        } else {
          if (errEl) {
            errEl.textContent = (data && data.message) ? data.message : '社内合言葉が正しくありません。';
            errEl.style.display = 'block';
          }
        }
      } catch (err) {
        if (errEl) {
          errEl.textContent = 'サーバーとの通信に失敗しました。再試行してください。';
          errEl.style.display = 'block';
        }
      } finally {
        if (btnSubmit) {
          btnSubmit.disabled = false;
          btnSubmit.textContent = 'ログインする';
        }
      }
    });
  }

  if (getAppPasscode()) {
    startAuthenticatedHud();
  } else {
    showAuthLockScreen('');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  setupHudAuthGate();
});
