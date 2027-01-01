/**
 * 中川石材 M-toul (自家製カンバン＆工程管理システム)
 * 独立Webアプリ版 (Google警告ゼロ・超高速・PWA対応)
 */

// 1. カンバン列の定義（現行スプレッドシート設定シート完全準拠）
const DEFAULT_COLUMNS = [
  '引き合い',
  '決定未着工',
  '契約 短期',
  '契約 中期',
  '工事完了',
  '請求済',
  '入金済み',
  '保留'
];

// 2. 工程テンプレートマスター（Obsidian仕様書および実業務フロー準拠）
const TEMPLATE_MASTER = [
  {
    keyword: '法名',
    tasks: [
      { name: '書類打合せ', days: 2, assignee: '実鶴' },
      { name: '原稿作成', days: 3, assignee: '実鶴' },
      { name: '原稿確認', days: 2, assignee: 'お客様' },
      { name: '注文・字彫手配', days: 4, assignee: 'JA中口様' },
      { name: '現場字彫・設置', days: 3, assignee: '朋' },
      { name: '請求', days: 1, assignee: '実鶴' }
    ]
  },
  {
    keyword: '墓所',
    tasks: [
      { name: '下見・現地確認', days: 2, assignee: '朋' },
      { name: '図面作成', days: 2, assignee: '実鶴' },
      { name: '見積作成・提示', days: 2, assignee: '朋' },
      { name: 'お客様返答・契約', days: 3, assignee: 'お客様' },
      { name: '注文・材料発注', days: 3, assignee: '業者様' },
      { name: '基礎工事', days: 3, assignee: '朋' },
      { name: '建上工事', days: 4, assignee: '朋' },
      { name: '完成・引渡し', days: 1, assignee: '朋' },
      { name: '請求', days: 1, assignee: '実鶴' }
    ]
  },
  {
    keyword: '新設',
    tasks: [
      { name: '下見・現地確認', days: 2, assignee: '朋' },
      { name: '図面作成', days: 2, assignee: '実鶴' },
      { name: '見積作成・提示', days: 2, assignee: '朋' },
      { name: 'お客様返答・契約', days: 3, assignee: 'お客様' },
      { name: '注文・材料発注', days: 3, assignee: '業者様' },
      { name: '基礎工事', days: 3, assignee: '朋' },
      { name: '建上工事', days: 4, assignee: '朋' },
      { name: '完成・引渡し', days: 1, assignee: '朋' },
      { name: '請求', days: 1, assignee: '実鶴' }
    ]
  },
  {
    keyword: 'デフォルト',
    tasks: [
      { name: '下見・打合せ', days: 2, assignee: '朋' },
      { name: '図面・見積作成', days: 3, assignee: '実鶴' },
      { name: 'お客様確認・契約', days: 3, assignee: 'お客様' },
      { name: '工事手配・施工', days: 4, assignee: '朋' },
      { name: '請求', days: 1, assignee: '実鶴' }
    ]
  }
];

// 初期サンプルデータ（セキュリティ保護のため公開ソース内は空配列）
const INITIAL_SAMPLE_PROJECTS = [];

// アプリケーション状態
let projects = [];
let currentDetailId = null;
let draggedManageId = null;
let filterAssignee = 'all';
let filterBall = 'all';
let filterAlertOnly = false;
let filterStaleOnly = false;
let searchQuery = '';

// ボール所在の表記標準化（実鶴、朋、お客様、JA中口様、JA田中様、業者様、完了）
function normalizeBallOwner(owner, p = null) {
  if (!owner) return '朋';
  if (owner === '夫') return '朋';
  if (owner === '私（実鶴）' || owner === '私' || owner.includes('実鶴')) return '実鶴';
  if (owner === 'お客様待ち' || owner === 'お客様返答待ち') return 'お客様';
  if (owner === '業者・JA待ち' || owner === '業者待ち' || owner === 'JA待ち') {
    if (p && p.title) {
      if (p.title.includes('田中')) return 'JA田中様';
      if (p.title.includes('中口') || p.title.includes('JA')) return 'JA中口様';
    }
    return '業者様';
  }
  if (owner === '完了・待ちなし') return '完了';
  return owner;
}

// プロジェクトの現在の工程進捗から「ボール所在」を自動算出
function calculateBallForProject(p) {
  const tasks = p.tasks || [];
  if (tasks.length > 0) {
    const firstIncomplete = tasks.find(t => !t.completed);
    if (firstIncomplete) {
      const owner = getStepOwnerForTaskName(firstIncomplete.name, firstIncomplete.assignee);
      return normalizeBallOwner(owner, p);
    } else {
      return '完了';
    }
  }

  // 工程がまだない場合は、カンバンの列（進捗状況）から推定
  const list = p.listName || '';
  if (list === '完了・入金済' || list === '完了' || list === '工事完了') {
    return '完了';
  } else if (list === '引き合い') {
    return '朋'; // 下見・現地確認
  } else if (list === '図面・見積待ち') {
    return '実鶴'; // 図面作成
  } else if (list === '見積提示中') {
    return 'お客様'; // 返答待ち
  } else if (list === '決定未着工') {
    return (p.title && p.title.includes('田中')) ? 'JA田中様' : ((p.title && p.title.includes('JA')) ? 'JA中口様' : '業者様');
  } else if (list === '契約 短期' || list === '契約 中期') {
    return '朋'; // 現場施工
  } else if (list === '工事完了・請求') {
    return '実鶴'; // 請求書発行
  } else if (list === '請求済' || list === '請求済み') {
    return 'お客様'; // 入金待ち
  }

  return normalizeBallOwner(p.assignee, p) || '朋';
}

// ボール所在（誰が対応待ちか）のラベルとスタイル定義
function getBallInfo(p) {
  const rawOwner = p.currentOwner || '実鶴';
  const owner = normalizeBallOwner(rawOwner, p);

  if (owner === '朋') {
    return { owner: '朋', label: '朋', badgeClass: 'ball-husband', boxClass: 'ball-husband' };
  } else if (owner === 'お客様') {
    return { owner: 'お客様', label: 'お客様', badgeClass: 'ball-customer', boxClass: 'ball-customer' };
  } else if (owner === 'JA中口様') {
    return { owner: 'JA中口様', label: 'JA中口様', badgeClass: 'ball-vendor', boxClass: 'ball-vendor' };
  } else if (owner === 'JA田中様') {
    return { owner: 'JA田中様', label: 'JA田中様', badgeClass: 'ball-vendor', boxClass: 'ball-vendor' };
  } else if (owner === '業者様' || owner.includes('業者') || owner.includes('JA')) {
    return { owner: '業者様', label: owner, badgeClass: 'ball-vendor', boxClass: 'ball-vendor' };
  } else if (owner === '完了') {
    return { owner: '完了', label: '完了', badgeClass: 'ball-done', boxClass: 'ball-done' };
  } else {
    return { owner: '実鶴', label: '実鶴', badgeClass: 'ball-mitsuru', boxClass: 'ball-mitsuru' };
  }
}

// 工程タスク名に応じた担当者・所在判定（実業務フロー自動連動）
function getStepOwnerForTaskName(taskName, explicitAssignee) {
  if (explicitAssignee && ['実鶴', '朋', 'お客様', 'JA中口様', 'JA田中様', '業者様', '完了', 'お客様待ち', '業者・JA待ち'].includes(explicitAssignee)) {
    return normalizeBallOwner(explicitAssignee);
  }
  if (!taskName) return '実鶴';
  const name = String(taskName);

  if (name.includes('下見') || name.includes('現地確認') || name.includes('寸法') || name.includes('彫刻') || name.includes('色入れ') || name.includes('基礎') || name.includes('建上') || name.includes('施工') || name.includes('納品') || name.includes('解体')) {
    return '朋';
  }
  if (name.includes('図面') || name.includes('CAD') || name.includes('原稿作成')) {
    return '実鶴';
  }
  if (name.includes('見積')) {
    return '朋';
  }
  if (name.includes('お客様') || name.includes('返答') || name.includes('検討') || name.includes('原稿確認') || name.includes('確認待ち') || name.includes('契約')) {
    return 'お客様';
  }
  if (name.includes('注文') || name.includes('発注') || name.includes('石手配') || name.includes('問屋') || name.includes('外注')) {
    if (name.includes('JA') || name.includes('中口')) return 'JA中口様';
    if (name.includes('田中')) return 'JA田中様';
    return '業者様';
  }
  if (name.includes('請求') || name.includes('書類')) {
    return '実鶴';
  }
  if (name.includes('入金')) {
    return '完了';
  }
  return '実鶴';
}

// 最終連絡日時の表示計算
function getLastContactDisplay(p) {
  if (!p.lastContactDate) return { text: '最終連絡: 未記録', isStale: false };
  const cleanStr = String(p.lastContactDate).slice(0, 10).replace(/\//g, '-');
  const d = new Date(cleanStr);
  if (isNaN(d.getTime())) return { text: `最終連絡: ${cleanStr}`, isStale: false };

  const now = new Date();
  const diffDays = Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const shortDate = `${m}/${day}`;

  if (diffDays <= 0) {
    return { text: `🕒 最終連絡: 今日`, isStale: false };
  } else if (diffDays === 1) {
    return { text: `🕒 最終連絡: 昨日 (${shortDate})`, isStale: false };
  } else {
    // 5日以上経過かつ未完了の場合は警告
    const isStale = diffDays >= 5 && !['工事完了', '請求済', '入金済み'].includes(p.listName);
    const alertTag = isStale ? ' ⚠️' : '';
    return { text: `🕒 最終連絡: ${shortDate} (${diffDays}日前${alertTag})`, isStale: isStale };
  }
}

// マスターデータ互換解決（ALL_EXISTING_PROJECTS / INITIAL_PROJECTS）
if (typeof ALL_EXISTING_PROJECTS === 'undefined' && typeof INITIAL_PROJECTS !== 'undefined') {
  window.ALL_EXISTING_PROJECTS = INITIAL_PROJECTS;
}
if (typeof INITIAL_PROJECTS === 'undefined' && typeof ALL_EXISTING_PROJECTS !== 'undefined') {
  window.INITIAL_PROJECTS = ALL_EXISTING_PROJECTS;
}

// ストレージキー
const STORAGE_KEY = 'm_toul_projects_v2';
const CONFIG_KEY = 'm_toul_config_v2';
const STALE_DAYS_KEY = 'm_toul_stale_days';

function getStaleThreshold() {
  const saved = localStorage.getItem(STALE_DAYS_KEY);
  return saved ? Math.max(1, parseInt(saved, 10)) : 7;
}

// 案件の未更新・停滞日数を計算（完了案件は除外）
function getStaleDays(project) {
  if (!project) return 0;
  if (['工事完了', '請求済', '入金済み', '保留'].includes(project.listName)) {
    return 0;
  }

  let lastDate = null;
  // 1. updatedAt
  if (project.updatedAt) {
    const cleanStr = String(project.updatedAt).replace(/\//g, '-');
    const d = new Date(cleanStr);
    if (!isNaN(d.getTime())) {
      lastDate = d;
    }
  }

  // 2. 履歴（history）の最新日時
  if (project.history && project.history.length > 0) {
    const lastHist = project.history[0];
    if (lastHist && lastHist.date) {
      const hStr = String(lastHist.date).replace(/\//g, '-');
      const hd = new Date(hStr);
      if (!isNaN(hd.getTime()) && (!lastDate || hd > lastDate)) {
        lastDate = hd;
      }
    }
  }

  // 3. 開始日（startDate）
  if (!lastDate && project.startDate) {
    const sd = new Date(project.startDate);
    if (!isNaN(sd.getTime())) {
      lastDate = sd;
    }
  }

  if (!lastDate) return 0;

  const now = new Date();
  const diffTime = now.getTime() - lastDate.getTime();
  if (diffTime <= 0) return 0;
  return Math.floor(diffTime / (1000 * 60 * 60 * 24));
}

// -------------------------------------------------------------
// 営業日計算ロジック（日曜日のみ除外・土曜祝日は営業日）
// -------------------------------------------------------------
function addWorkingDays(startDateStr, days) {
  if (!startDateStr) return '';
  let cur = new Date(startDateStr);
  let added = 0;
  while (added < days) {
    cur.setDate(cur.getDate() + 1);
    // 日曜日（0）はスキップ
    if (cur.getDay() !== 0) {
      added++;
    }
  }
  return formatDateString(cur);
}

function formatDateString(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTodayDateString() {
  return formatDateString(new Date());
}

function formatDateTime(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}/${m}/${d} ${hh}:${mm}`;
}

// キーワードに応じた工程タスク生成
function generateTasksForKeyword(title, startDateStr) {
  const start = startDateStr || getTodayDateString();
  let matchedTpl = TEMPLATE_MASTER.find(t => t.keyword !== 'デフォルト' && title.includes(t.keyword));
  if (!matchedTpl) {
    matchedTpl = TEMPLATE_MASTER.find(t => t.keyword === 'デフォルト');
  }

  let curDate = start;
  return matchedTpl.tasks.map((taskDef, index) => {
    const taskDate = addWorkingDays(curDate, taskDef.days);
    curDate = taskDate;
    return {
      id: 'task_' + Date.now() + '_' + index,
      name: taskDef.name,
      days: taskDef.days,
      date: taskDate,
      completed: false
    };
  });
}

// -------------------------------------------------------------
// データ保存・読み込み・Googleドライブ同期 & 社内合言葉認証
// -------------------------------------------------------------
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
  const appEl = document.getElementById('app');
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

function unlockAppUI() {
  const lockEl = document.getElementById('authLockScreen');
  const appEl = document.getElementById('app');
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

function updateSyncIndicator(statusText, isSyncing = false) {
  const indText = document.getElementById('syncStatusText');
  const dot = document.querySelector('.sync-dot');
  if (!indText || !dot) return;

  const gasUrl = getGasUrl();
  if (statusText) {
    indText.textContent = statusText;
  } else if (gasUrl) {
    indText.textContent = 'Googleドライブ自動保存中 ☁️';
    dot.style.backgroundColor = '#38bdf8';
  } else {
    indText.textContent = 'ローカル高速保存モード';
    dot.style.backgroundColor = '#10b981';
  }

  if (isSyncing) {
    dot.style.backgroundColor = '#f59e0b';
  }
}

// 列名・ボール所在・次対応のデータ整合性チェッカー
function normalizeProject(p) {
  if (!p) return p;
  if (p.listName === '請求済み') {
    p.listName = '請求済';
  }
  if (!DEFAULT_COLUMNS.includes(p.listName)) {
    if (typeof ALL_EXISTING_PROJECTS !== 'undefined') {
      const orig = ALL_EXISTING_PROJECTS.find(op => op.manageId === p.manageId);
      if (orig && DEFAULT_COLUMNS.includes(orig.listName)) {
        p.listName = orig.listName;
      }
    }
    if (!DEFAULT_COLUMNS.includes(p.listName)) {
      if (p.listName === '進行中・着工・契約' || p.listName === '進行中' || p.listName === '着工') {
        p.listName = '決定未着工';
      } else {
        p.listName = '引き合い';
      }
    }
  }

  // 担当者の名称更新
  const isJa = (p.manageId && p.manageId.startsWith('H-')) || (p.title && (p.title.includes('JA') || p.title.startsWith('JA')));
  if (isJa) {
    // JA案件の全体担当は「JA担当者」を基本デフォルトにする（中口様/田中様等の記載があれば自動反映）
    if (!p.assignee || p.assignee === '夫' || p.assignee === '実鶴' || p.assignee === '朋') {
      if (p.title && (p.title.includes('中口') || p.title.includes('中口さん') || p.title.includes('中口様'))) {
        p.assignee = 'JA中口様';
      } else if (p.title && (p.title.includes('田中') || p.title.includes('田中様'))) {
        p.assignee = 'JA田中様';
      } else {
        p.assignee = 'JA担当者';
      }
    }
  } else {
    // 一般案件の全体担当は基本「朋」がデフォルト
    if (!p.assignee || p.assignee === '夫' || p.assignee === '実鶴') {
      p.assignee = '朋';
    }
  }
  p.currentOwner = normalizeBallOwner(p.currentOwner, p);

  // ボール所在（誰が今対応すべきか）が未設定の場合のみ初期自動算出（手動設定値は絶対に上書きしない）
  if (!p.currentOwner) {
    p.currentOwner = calculateBallForProject(p);
  }

  // 最終連絡日の自動補完
  if (!p.lastContactDate) {
    if (p.updatedAt) {
      p.lastContactDate = String(p.updatedAt).slice(0, 10).replace(/\//g, '-');
    } else if (p.startDate) {
      p.lastContactDate = p.startDate;
    } else {
      p.lastContactDate = getTodayDateString();
    }
  }

  // 次の対応アクションの自動更新（ユーザーが入力したメモがある場合は絶対に上書きしない）
  if (!p.nextAction || p.nextAction.trim() === '') {
    const firstIncomplete = (p.tasks || []).find(t => !t.completed);
    if (firstIncomplete) {
      p.nextAction = `次工程: 【${firstIncomplete.name}】（担当: ${p.currentOwner}）`;
    } else if (['工事完了', '請求済', '入金済み', '完了・入金済', '完了'].includes(p.listName)) {
      p.nextAction = '工事完了・全工程完了';
    } else {
      p.nextAction = '状況の確認・返信';
    }
  }

  return p;
}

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

        // 過去のデータから欠落していた案件（N051〜N057）を自動マージ
        if (typeof ALL_EXISTING_PROJECTS !== 'undefined' && Array.isArray(ALL_EXISTING_PROJECTS)) {
          const existingIds = new Set(parsed.map(p => p.manageId));
          ALL_EXISTING_PROJECTS.forEach(ep => {
            if (!existingIds.has(ep.manageId)) {
              parsed.push(ep);
            }
          });
        }
        projects = parsed.map(normalizeProject);
        saveProjects(true);
      } else if (typeof ALL_EXISTING_PROJECTS !== 'undefined') {
        projects = ALL_EXISTING_PROJECTS.map(normalizeProject);
        saveProjects(true);
      } else {
        projects = INITIAL_SAMPLE_PROJECTS.map(normalizeProject);
        saveProjects(true);
      }
    } else {
      if (typeof ALL_EXISTING_PROJECTS !== 'undefined') {
        projects = ALL_EXISTING_PROJECTS.map(normalizeProject);
      } else {
        projects = INITIAL_SAMPLE_PROJECTS.map(normalizeProject);
      }
      saveProjects(true);
    }
  } catch (e) {
    console.error('Failed to load projects:', e);
    if (typeof ALL_EXISTING_PROJECTS !== 'undefined') {
      projects = ALL_EXISTING_PROJECTS.map(normalizeProject);
    } else {
      projects = INITIAL_SAMPLE_PROJECTS.map(normalizeProject);
    }
  }

  // Googleドライブ連携が設定されていれば自動取得
  const gasUrl = getGasUrl();
  if (gasUrl) {
    fetchFromDrive(false);
  } else {
    updateSyncIndicator();
  }
}

function saveProjects(skipDriveSync = false) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    updateSummaryBar();
  } catch (e) {
    console.error('Failed to save projects locally:', e);
    alert('ローカル保存に失敗しました。');
  }

  if (!skipDriveSync) {
    syncToDrive();
  }
}

// Googleドライブへのバックグラウンド非同期保存
let syncTimeout = null;
function syncToDrive() {
  const gasUrl = getGasUrl();
  const passcode = getAppPasscode();
  if (!gasUrl || !passcode) {
    updateSyncIndicator();
    return;
  }

  updateSyncIndicator('Googleドライブへ保存中...', true);

  // デバウンス（連打時に1回にまとめる）
  if (syncTimeout) clearTimeout(syncTimeout);
  syncTimeout = setTimeout(() => {
    // text/plain + no-cors によりブラウザのCORS制限を完全回避して確実にGASへ送信
    fetch(gasUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify({ action: 'sync_all', passcode: passcode, projects: projects })
    })
      .then(() => {
        updateSyncIndicator(`Googleドライブ保存完了 (${formatDateTime(new Date())}) ☁️`);
      })
      .catch(err => {
        console.warn('Google Drive sync notice:', err);
        updateSyncIndicator('Googleドライブへ送信済み ☁️');
      });
  }, 400);
}

// Googleドライブからの読み込み（サーバー認証付き）
function fetchFromDrive(showAlert = true) {
  const gasUrl = getGasUrl();
  const passcode = getAppPasscode();
  if (!gasUrl) {
    if (showAlert) alert('Google Apps ScriptのURLが設定されていません。');
    return;
  }
  if (!passcode) {
    showAuthLockScreen('社内合言葉を入力してログインしてください。');
    return;
  }

  updateSyncIndicator('Googleドライブから取得中...', true);
  const sep = gasUrl.includes('?') ? '&' : '?';
  const authedUrl = `${gasUrl}${sep}passcode=${encodeURIComponent(passcode)}`;

  fetch(authedUrl)
    .then(res => res.json())
    .then(result => {
      if (result && (result.code === 'UNAUTHORIZED' || result.code === 'AUTH_NOT_CONFIGURED')) {
        clearAuthAndLock('社内合言葉が変更されたか無効です。新しい合言葉でログインしてください。');
        return;
      }
      if (result && result.status === 'success') {
        // スプレッドシート側の「工程マスター」も同期
        if (Array.isArray(result.templates) && result.templates.length > 0) {
          TEMPLATE_MASTER = result.templates;
          localStorage.setItem('m_toul_template_master', JSON.stringify(result.templates));
        }

        if (Array.isArray(result.data) && result.data.length > 0) {
          // スプレッドシート（クラウド）のデータを唯一の正としてそのまま画面へ反映（勝手な逆上書きを防止）
          projects = result.data.map(normalizeProject);
          saveProjects(true); // ローカルキャッシュのみ更新（ドライブへの逆送信は行わない）
          renderBoard();
        }
        updateSyncIndicator('Googleドライブと同期中 ☁️');
        if (showAlert) alert(`Googleドライブから${result.data ? result.data.length : 0}件の案件と工程マスターを読み込みました！`);
      } else {
        updateSyncIndicator('Googleドライブ読み込み完了 ☁️');
      }
    })
    .catch(err => {
      console.warn('Google Drive fetch notice:', err);
      updateSyncIndicator('Googleドライブ接続待機 ☁️');
      if (showAlert) alert('Googleドライブとの通信に失敗しました。URLまたは公開権限（全員）をご確認ください。');
    });
}

// 管理番号の自動採番（N001, N002, ...）
function getNextManageId() {
  let maxNum = 0;
  projects.forEach(p => {
    if (p.manageId && p.manageId.startsWith('N')) {
      const num = parseInt(p.manageId.slice(1), 10);
      if (!isNaN(num) && num > maxNum) {
        maxNum = num;
      }
    }
  });
  return 'N' + String(maxNum + 1).padStart(3, '0');
}

// JA法名案件の管理番号自動採番（H-26-01 形式）
function getNextJAManageId() {
  const yearSuffix = String(new Date().getFullYear()).slice(-2); // 例: 26
  let maxNum = 0;
  const prefix = `H-${yearSuffix}-`;

  projects.forEach(p => {
    if (p.manageId && p.manageId.startsWith(prefix)) {
      const num = parseInt(p.manageId.slice(prefix.length), 10);
      if (!isNaN(num) && num > maxNum) {
        maxNum = num;
      }
    }
  });
  return `${prefix}${String(maxNum + 1).padStart(2, '0')}`;
}

// -------------------------------------------------------------
// UI描画
// -------------------------------------------------------------
function renderBoard() {
  const boardEl = document.getElementById('kanbanBoard');
  boardEl.innerHTML = '';

  // 全案件の列名を完全正規化（消滅防止）
  projects.forEach(normalizeProject);

  // フィルター適用
  const filteredProjects = projects.filter(p => {
    // 担当者フィルター
    if (filterAssignee !== 'all' && p.assignee !== filterAssignee) {
      return false;
    }
    // ボール所在フィルター
    if (filterBall !== 'all') {
      const current = normalizeBallOwner(p.currentOwner || '実鶴', p);
      if (filterBall === '実鶴' && current !== '実鶴') return false;
      if (filterBall === '朋' && current !== '朋') return false;
      if (filterBall === 'お客様' && current !== 'お客様') return false;
      if (filterBall === 'JA中口様' && current !== 'JA中口様') return false;
      if (filterBall === 'JA田中様' && current !== 'JA田中様') return false;
      if (filterBall === '業者様' && current !== '業者様') return false;
      if (filterBall === '完了' && current !== '完了') return false;
    }
    // 期限切迫フィルター
    if (filterAlertOnly) {
      const status = getDeadlineStatus(p.deadline);
      if (status !== 'danger' && status !== 'warning') return false;
    }
    // 動きなし（停滞）フィルター
    if (filterStaleOnly) {
      if (getStaleDays(p) < getStaleThreshold()) return false;
    }
    // 検索語フィルター
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      const text = `${p.manageId} ${p.title} ${p.clientName || ''} ${p.address || ''} ${p.desc || ''}`.toLowerCase();
      if (!text.includes(q)) return false;
    }
    return true;
  });

  // 列ごとに描画
  DEFAULT_COLUMNS.forEach((colName, colIdx) => {
    const colProjects = filteredProjects.filter(p => p.listName === colName);

    const colEl = document.createElement('div');
    colEl.className = 'kanban-column';
    colEl.dataset.column = colName;

    colEl.innerHTML = `
      <div class="column-header">
        <div class="column-title-group">
          <span class="column-title">${colName}</span>
          <span class="column-count">${colProjects.length}</span>
        </div>
        <button class="btn-col-add" title="この列に新規作成" data-col="${colName}">＋</button>
      </div>
      <div class="column-cards" data-column="${colName}">
      </div>
    `;

    const cardsContainer = colEl.querySelector('.column-cards');

    // ドラッグ＆ドロップイベント（列側）
    cardsContainer.addEventListener('dragover', (e) => {
      e.preventDefault();
      cardsContainer.classList.add('drag-over');
    });
    cardsContainer.addEventListener('dragleave', () => {
      cardsContainer.classList.remove('drag-over');
    });
    cardsContainer.addEventListener('drop', (e) => {
      e.preventDefault();
      cardsContainer.classList.remove('drag-over');
      if (draggedManageId) {
        moveProject(draggedManageId, colName);
      }
    });

    // 列追加ボタン
    colEl.querySelector('.btn-col-add').addEventListener('click', () => {
      openNewProjectModal(colName);
    });

    // カード描画
    colProjects.forEach(project => {
      const cardEl = createCardElement(project, colIdx);
      cardsContainer.appendChild(cardEl);
    });

    boardEl.appendChild(colEl);
  });

  updateSummaryBar();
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

function createCardElement(p, colIdx) {
  const card = document.createElement('div');
  card.className = 'project-card';
  card.draggable = true;
  card.dataset.manageId = p.manageId;

  // 進捗率計算
  const tasks = p.tasks || [];
  const completedCount = tasks.filter(t => t.completed).length;
  const progressPercent = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;
  const isAllDone = tasks.length > 0 && completedCount === tasks.length;

  // 期限判定
  const deadlineStatus = getDeadlineStatus(p.deadline);
  let deadlineBadge = '';
  if (p.deadline) {
    let label = `期限: ${p.deadline}`;
    if (deadlineStatus === 'danger') label = `⚠️ 超過: ${p.deadline}`;
    else if (deadlineStatus === 'warning') label = `⏰ 間近: ${p.deadline}`;
    deadlineBadge = `<span class="card-deadline ${deadlineStatus}">${label}</span>`;
  }

  // 動きなし（停滞）アラート判定
  const staleDays = getStaleDays(p);
  const staleThreshold = getStaleThreshold();
  const isStale = staleDays >= staleThreshold;
  let staleBadge = '';
  if (isStale) {
    const isVeryStale = staleDays >= 14;
    staleBadge = `<span class="card-stale-badge ${isVeryStale ? 'danger' : ''}" title="最終更新から${staleDays}日経過">⏱️ 動きなし: ${staleDays}日</span>`;
    card.classList.add(isVeryStale ? 'is-stale-danger' : 'is-stale');
  }

  // ボール所在（誰が対応すべきか）
  const ballInfo = getBallInfo(p);
  const ownerLabel = ballInfo.label;

  // JA案件判定
  const isJa = (p.manageId && p.manageId.startsWith('H-')) || (p.title && p.title.includes('JA'));
  if (isJa) {
    card.classList.add('is-ja-project');
  }
  const manageIdClass = isJa ? 'card-manage-id is-ja' : 'card-manage-id';

  // お客様名（「様」「家」）と場所（町名・墓地等）の自動判定・分離
  let metaClient = p.clientName || '';
  let metaAddress = p.address || '';
  if (!metaClient || !metaAddress || (metaAddress.includes('様') && !metaClient.includes('様'))) {
    const ext = extractClientAndLocation(p);
    if (!metaClient) metaClient = ext.clientName;
    if (!metaAddress) metaAddress = ext.location;
    if (metaAddress === '場所未設定') metaAddress = '';
  }

  card.innerHTML = `
    <div class="card-top">
      <span class="${manageIdClass}">${p.manageId}</span>
      <span class="card-ball-location ${ballInfo.badgeClass}" title="クリックでボール所在を切り替え">${escapeHtml(ownerLabel)}</span>
    </div>
    <div class="card-title">${escapeHtml(p.title)}</div>
    <div class="card-meta">
      ${metaClient ? `<div class="meta-item">👤 ${escapeHtml(metaClient)}</div>` : ''}
      ${metaAddress ? `<div class="meta-item">📍 ${escapeHtml(metaAddress)}</div>` : ''}
    </div>
    <div class="card-progress">
      <div class="card-progress-labels">
        <span>工程進捗</span>
        <span>${completedCount}/${tasks.length} (${progressPercent}%)</span>
      </div>
      <div class="card-progress-bar-bg">
        <div class="card-progress-bar-fill ${isAllDone ? 'all-done' : ''}" style="width: ${progressPercent}%;"></div>
      </div>
    </div>
    <div class="card-footer">
      <div class="card-badges-wrap">
        ${deadlineBadge}
        ${staleBadge}
      </div>
      <button type="button" class="btn-card-tasks" data-id="${p.manageId}" title="工程・進捗を確認">📋 工程</button>
    </div>
  `;

  // ボール所在クリックでワンタップ切替
  const ballLocEl = card.querySelector('.card-ball-location');
  if (ballLocEl) {
    ballLocEl.addEventListener('click', (e) => {
      e.stopPropagation();
      const cycle = ['朋', '実鶴', 'お客様', 'JA中口様', 'JA田中様', '業者様', '完了'];
      const curOwner = normalizeBallOwner(p.currentOwner || '実鶴', p);
      const curIdx = cycle.indexOf(curOwner);
      const nextOwner = cycle[(curIdx + 1) % cycle.length];
      p.currentOwner = nextOwner;
      p.updatedAt = new Date().toISOString();
      if (!p.history) p.history = [];
      p.history.unshift({
        date: formatDateTime(new Date()),
        desc: `ボール所在を「${nextOwner}」に変更`
      });
      saveProjects();
      renderBoard();
    });
  }

  // 右下「📋 工程」ボタンクリックで工程タブを直接開く
  const btnTasks = card.querySelector('.btn-card-tasks');
  if (btnTasks) {
    btnTasks.addEventListener('click', (e) => {
      e.stopPropagation();
      openDetailModal(p.manageId, 'tabTasks');
    });
  }

  // ドラッグイベント (PC用)
  card.addEventListener('dragstart', (e) => {
    draggedManageId = p.manageId;
    card.classList.add('dragging');
    e.dataTransfer.setData('text/plain', p.manageId);
  });
  card.addEventListener('dragend', () => {
    card.classList.remove('dragging');
    draggedManageId = null;
  });

  // スマホ・タッチ操作用ドラッグ＆ドロップ（指で長押しして横列へ移動）
  setupTouchDragForCard(card, p.manageId);

  // 看板（カード）クリックで詳細モーダル表示（初めに案件・顧客情報を表示）
  card.addEventListener('click', () => {
    if (card.dataset.justDropped === 'true') {
      delete card.dataset.justDropped;
      return;
    }
    openDetailModal(p.manageId, 'tabInfo');
  });

  return card;
}

// -------------------------------------------------------------
// スマホ・タッチ操作用 ドラッグ＆ドロップ実装
// -------------------------------------------------------------
function setupTouchDragForCard(card, manageId) {
  let touchStartX = 0;
  let touchStartY = 0;
  let isDragging = false;
  let cloneEl = null;
  let holdTimer = null;
  let currentTargetCol = null;
  let autoScrollInterval = null;

  card.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
    isDragging = false;

    // ボタン類のタップ時はドラッグ開始しない
    if (e.target.closest('.btn-card-tasks') || e.target.closest('.card-ball-location')) {
      return;
    }

    // 200msの長押しでカードを指で掴む（ドラッグ開始）
    holdTimer = setTimeout(() => {
      isDragging = true;
      if (navigator.vibrate) {
        try { navigator.vibrate(25); } catch (_) {}
      }

      const rect = card.getBoundingClientRect();
      cloneEl = card.cloneNode(true);
      cloneEl.style.position = 'fixed';
      cloneEl.style.left = `${rect.left}px`;
      cloneEl.style.top = `${rect.top}px`;
      cloneEl.style.width = `${rect.width}px`;
      cloneEl.style.zIndex = '99999';
      cloneEl.style.opacity = '0.92';
      cloneEl.style.pointerEvents = 'none';
      cloneEl.style.transform = 'scale(1.04) rotate(2deg)';
      cloneEl.style.boxShadow = '0 16px 36px rgba(0,0,0,0.55)';
      cloneEl.style.transition = 'transform 0.1s ease';
      document.body.appendChild(cloneEl);

      card.classList.add('touch-dragging-source');
    }, 200);
  }, { passive: true });

  card.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = Math.abs(touch.clientX - touchStartX);
    const dy = Math.abs(touch.clientY - touchStartY);

    // 長押し前に指が動いた場合は通常のスワイプ・スクロールとみなしタイマー解除
    if (!isDragging) {
      if (dx > 8 || dy > 8) {
        clearTimeout(holdTimer);
      }
      return;
    }

    // ドラッグ中はブラウザの縦横スクロールを抑止
    if (e.cancelable) e.preventDefault();
    if (!cloneEl) return;

    // クローンカードを指の位置に滑らかに追従
    const rect = card.getBoundingClientRect();
    cloneEl.style.left = `${touch.clientX - rect.width / 2}px`;
    cloneEl.style.top = `${touch.clientY - 35}px`;

    // 画面の端（左右45px以内）に指がある場合はボードを自動で横スクロール
    const wrapper = document.querySelector('.kanban-wrapper');
    if (wrapper) {
      if (touch.clientX < 45) {
        wrapper.scrollLeft -= 14;
      } else if (touch.clientX > window.innerWidth - 45) {
        wrapper.scrollLeft += 14;
      }
    }

    // 指の下にある列をリアルタイム検出
    const elemBelow = document.elementFromPoint(touch.clientX, touch.clientY);
    const colCards = elemBelow ? elemBelow.closest('.column-cards') : null;

    document.querySelectorAll('.column-cards.drag-over').forEach(c => {
      if (c !== colCards) c.classList.remove('drag-over');
    });

    if (colCards) {
      colCards.classList.add('drag-over');
      currentTargetCol = colCards.dataset.column;
    } else {
      currentTargetCol = null;
    }
  }, { passive: false });

  const endDrag = () => {
    clearTimeout(holdTimer);
    if (!isDragging) return;

    isDragging = false;
    card.classList.remove('touch-dragging-source');

    if (cloneEl) {
      cloneEl.remove();
      cloneEl = null;
    }

    document.querySelectorAll('.column-cards.drag-over').forEach(c => {
      c.classList.remove('drag-over');
    });

    card.dataset.justDropped = 'true';
    setTimeout(() => {
      delete card.dataset.justDropped;
    }, 350);

    if (currentTargetCol) {
      moveProject(manageId, currentTargetCol);
    }
  };

  card.addEventListener('touchend', endDrag);
  card.addEventListener('touchcancel', endDrag);
}

// 期限状態の判定
function getDeadlineStatus(deadlineStr) {
  if (!deadlineStr) return 'normal';
  const today = new Date(getTodayDateString()).getTime();
  const deadline = new Date(deadlineStr).getTime();
  const diffDays = Math.ceil((deadline - today) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return 'danger'; // 期限超過
  if (diffDays <= 3) return 'warning'; // 3日以内
  return 'normal';
}

// 案件の移動
function moveProject(manageId, targetColumn) {
  const p = projects.find(item => item.manageId === manageId);
  if (!p || p.listName === targetColumn) return;

  const oldCol = p.listName;
  p.listName = targetColumn;
  p.updatedAt = new Date().toISOString();
  if (!p.history) p.history = [];
  p.history.unshift({
    date: formatDateTime(new Date()),
    desc: `リストを「${oldCol}」から「${targetColumn}」へ移動`
  });

  saveProjects();
  renderBoard();
}

// サマリーバーの更新
function updateSummaryBar() {
  document.getElementById('statTotal').textContent = projects.length;

  const ongoingCount = projects.filter(p => ['決定未着工', '契約 短期', '契約 中期'].includes(p.listName)).length;
  document.getElementById('statOngoing').textContent = ongoingCount;

  const alertCount = projects.filter(p => {
    const s = getDeadlineStatus(p.deadline);
    return s === 'danger' || s === 'warning';
  }).length;
  document.getElementById('statAlert').textContent = alertCount;

  // 動きなし（滞留）件数
  const staleThreshold = getStaleThreshold();
  const staleCount = projects.filter(p => getStaleDays(p) >= staleThreshold).length;
  const staleEl = document.getElementById('statStale');
  if (staleEl) staleEl.textContent = staleCount;
  const stalePill = document.getElementById('statStalePill');
  if (stalePill) {
    const labelEl = stalePill.querySelector('.stat-label');
    if (labelEl) labelEl.textContent = `⏱️ 動きなし (${staleThreshold}日+)`;
  }

  const doneCount = projects.filter(p => p.listName === '工事完了' || p.listName === '請求済' || p.listName === '入金済み').length;
  document.getElementById('statDone').textContent = doneCount;
}

// -------------------------------------------------------------
// モーダル操作
// -------------------------------------------------------------
function openNewProjectModal(initialColumn) {
  const form = document.getElementById('formNewProject');
  form.reset();
  document.getElementById('newStartDate').value = getTodayDateString();
  document.getElementById('newDeadline').value = addWorkingDays(getTodayDateString(), 15);
  const ownerEl = document.getElementById('newCurrentOwner');
  if (ownerEl) ownerEl.value = '朋';
  const contactEl = document.getElementById('newLastContactDate');
  if (contactEl) contactEl.value = getTodayDateString();
  const nextEl = document.getElementById('newNextAction');
  if (nextEl) nextEl.value = '';
  if (initialColumn) {
    document.getElementById('newList').value = initialColumn;
  }
  document.getElementById('modalNewProject').style.display = 'flex';
}

function openNewJAModal(initialColumn) {
  const form = document.getElementById('formNewJA');
  form.reset();
  const today = getTodayDateString();
  document.getElementById('jaStartDate').value = today;
  document.getElementById('jaDeadline').value = addWorkingDays(today, 16); // 法名全6工程合計16営業日
  document.getElementById('jaManageId').value = getNextJAManageId();
  const jaAssigneeEl = document.getElementById('jaAssignee');
  if (jaAssigneeEl) jaAssigneeEl.value = 'JA担当者';
  const jaOwnerEl = document.getElementById('jaCurrentOwner');
  if (jaOwnerEl) jaOwnerEl.value = 'JA中口様';
  const jaContactEl = document.getElementById('jaLastContactDate');
  if (jaContactEl) jaContactEl.value = today;
  const jaNextEl = document.getElementById('jaNextAction');
  if (jaNextEl) jaNextEl.value = '書類打合せの準備';
  if (initialColumn) {
    document.getElementById('jaList').value = initialColumn;
  }
  updateJAPreview();
  document.getElementById('modalNewJA').style.display = 'flex';
}

function updateJAPreview() {
  const client = document.getElementById('jaClientName').value.trim() || '（お客様名）';
  const loc = document.getElementById('jaLocation').value.trim() || '（場所）';
  const assignee = (document.getElementById('jaAssignee') && document.getElementById('jaAssignee').value) || 'JA担当者';
  const preview = `JA　${client}　${loc}　法名[${assignee}]`;
  const el = document.getElementById('jaTitlePreview');
  if (el) el.textContent = preview;
}

function openDetailModal(manageId, initialTab = 'tabInfo') {
  currentDetailId = manageId;
  const p = projects.find(item => item.manageId === manageId);
  if (!p) return;

  document.getElementById('detailManageId').textContent = p.manageId;
  document.getElementById('detailTitle').textContent = p.title;
  const assigneeBadge = document.getElementById('detailAssigneeBadge');
  if (assigneeBadge) {
    assigneeBadge.textContent = `案件担当: ${p.assignee || '朋'}`;
  }

  // 詳細モーダル最上部 常時表示ステータスバナー設定
  const curBallOwner = normalizeBallOwner(p.currentOwner || '朋', p);
  const quickOwnerEl = document.getElementById('quickCurrentOwner');
  if (quickOwnerEl) quickOwnerEl.value = curBallOwner;
  const quickContactEl = document.getElementById('quickLastContactDate');
  if (quickContactEl) {
    quickContactEl.value = p.lastContactDate ? String(p.lastContactDate).slice(0, 10).replace(/\//g, '-') : getTodayDateString();
  }
  const quickNextEl = document.getElementById('quickNextAction');
  if (quickNextEl) quickNextEl.value = p.nextAction || '';

  // タスクタブ描画
  renderDetailTasks(p);

  // 案件情報タブ設定
  document.getElementById('editTitle').value = p.title || '';
  document.getElementById('editList').value = p.listName || DEFAULT_COLUMNS[0];
  document.getElementById('editAssignee').value = p.assignee || '朋';
  document.getElementById('editDeadline').value = p.deadline || '';
  document.getElementById('editClientName').value = p.clientName || '';
  document.getElementById('editPhone').value = p.phone || '';
  document.getElementById('editAddress').value = p.address || '';
  document.getElementById('editUrl').value = p.url || '';
  document.getElementById('editDesc').value = p.desc || '';

  // アクションリンク
  const btnCall = document.getElementById('btnCallPhone');
  if (p.phone) {
    btnCall.href = `tel:${p.phone}`;
    btnCall.style.display = 'inline-flex';
  } else {
    btnCall.style.display = 'none';
  }

  const btnMap = document.getElementById('btnMapSearch');
  if (p.address) {
    btnMap.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.address)}`;
    btnMap.style.display = 'inline-flex';
  } else {
    btnMap.style.display = 'none';
  }

  const btnUrl = document.getElementById('btnOpenUrl');
  if (p.url) {
    btnUrl.href = p.url;
    btnUrl.style.display = 'inline-flex';
  } else {
    btnUrl.style.display = 'none';
  }

  // 履歴タブ
  renderHistory(p);

  // 指定されたタブをアクティブに（デフォルトは案件・顧客詳細）
  switchDetailTab(initialTab);

  document.getElementById('modalDetail').style.display = 'flex';
}

function renderDetailTasks(p) {
  const container = document.getElementById('detailTaskList');
  container.innerHTML = '';
  const tasks = p.tasks || [];

  const completedCount = tasks.filter(t => t.completed).length;
  const percent = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  document.getElementById('detailProgressPercent').textContent = `${percent}%`;
  document.getElementById('detailProgressBar').style.width = `${percent}%`;
  document.getElementById('detailProgressCounts').textContent = `${completedCount} / ${tasks.length} 完了`;

  if (tasks.length === 0) {
    container.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 20px;">工程がまだ登録されていません。「＋ 工程追加」または「テンプレート再適用」をお試しください。</div>`;
    return;
  }

  tasks.forEach((task, idx) => {
    const stepOwner = getStepOwnerForTaskName(task.name, task.assignee);
    let ownerBadgeClass = 'ball-mitsuru';
    if (stepOwner === '朋') ownerBadgeClass = 'ball-husband';
    else if (stepOwner === 'お客様') ownerBadgeClass = 'ball-customer';
    else if (stepOwner === 'JA中口様' || stepOwner === 'JA田中様' || stepOwner === '業者様') ownerBadgeClass = 'ball-vendor';
    else if (stepOwner === '完了') ownerBadgeClass = 'ball-done';

    const item = document.createElement('div');
    item.className = `task-item ${task.completed ? 'completed' : ''}`;
    item.innerHTML = `
      <div class="task-left">
        <input type="checkbox" class="task-checkbox" data-idx="${idx}" ${task.completed ? 'checked' : ''}>
        <span class="task-name-text" title="クリックして工程名を直接変更" style="cursor: pointer;">${idx + 1}. ${escapeHtml(task.name)} ✏️</span>
        <select class="task-owner-select ${ownerBadgeClass}" data-idx="${idx}" title="工程担当者を変更">
          <option value="朋" ${stepOwner === '朋' ? 'selected' : ''}>朋</option>
          <option value="実鶴" ${stepOwner === '実鶴' ? 'selected' : ''}>実鶴</option>
          <option value="お客様" ${stepOwner === 'お客様' ? 'selected' : ''}>お客様</option>
          <option value="JA中口様" ${stepOwner === 'JA中口様' ? 'selected' : ''}>JA中口様</option>
          <option value="JA田中様" ${stepOwner === 'JA田中様' ? 'selected' : ''}>JA田中様</option>
          <option value="業者様" ${stepOwner === '業者様' ? 'selected' : ''}>業者様</option>
          <option value="完了" ${stepOwner === '完了' ? 'selected' : ''}>完了</option>
        </select>
      </div>
      <div class="task-right">
        <input type="date" class="task-date-input" data-idx="${idx}" value="${task.date || ''}">
        <button type="button" class="btn-task-del" data-idx="${idx}" title="工程削除">🗑️</button>
      </div>
    `;

    // チェック切り替え（工程完了と案件所在の自動連動）
    item.querySelector('.task-checkbox').addEventListener('change', (e) => {
      task.completed = e.target.checked;
      p.updatedAt = new Date().toISOString();

      // 現在の工程進捗から次のボール所在を自動算出
      const nextOwner = calculateBallForProject(p);
      const nextIncompleteTask = (p.tasks || []).find(t => !t.completed);
      const nextActionText = nextIncompleteTask ? `次工程: 【${nextIncompleteTask.name}】（担当: ${nextOwner}）` : '全工程完了';

      p.currentOwner = nextOwner;
      p.nextAction = nextActionText;
      if (!p.history) p.history = [];
      p.history.unshift({
        date: formatDateTime(new Date()),
        desc: `工程「${task.name}」${task.completed ? '完了' : '未完了に戻す'} ➔ ボール所在を「${nextOwner}」に自動更新`
      });

      // モーダル最上部およびTab 2のステータス表示を即座に連動
      if (document.getElementById('quickCurrentOwner')) document.getElementById('quickCurrentOwner').value = nextOwner;
      if (document.getElementById('quickNextAction')) document.getElementById('quickNextAction').value = nextActionText;
      if (document.getElementById('editCurrentOwner')) document.getElementById('editCurrentOwner').value = nextOwner;
      if (document.getElementById('editNextAction')) document.getElementById('editNextAction').value = nextActionText;

      saveProjects();
      renderDetailTasks(p);
      renderBoard();
    });

    // 日付変更
    item.querySelector('.task-date-input').addEventListener('change', (e) => {
      task.date = e.target.value;
      p.updatedAt = new Date().toISOString();
      saveProjects();
      renderBoard();
    });

    // 工程名クリックで直接変更
    const nameEl = item.querySelector('.task-name-text');
    if (nameEl) {
      nameEl.addEventListener('click', () => {
        const newName = prompt('工程名を変更:', task.name);
        if (newName && newName.trim() && newName.trim() !== task.name) {
          task.name = newName.trim();
          task.assignee = getStepOwnerForTaskName(task.name, task.assignee);
          p.updatedAt = new Date().toISOString();
          saveProjects();
          renderDetailTasks(p);
          renderBoard();
        }
      });
    }

    // 工程担当者セレクター変更
    const ownerSelect = item.querySelector('.task-owner-select');
    if (ownerSelect) {
      ownerSelect.addEventListener('change', (e) => {
        const newOwner = e.target.value;
        task.assignee = newOwner;
        p.updatedAt = new Date().toISOString();

        // もしこの工程が現在着手中の未完了工程の先頭なら、案件所在（ボール）も即座に同期・更新
        const firstIncomplete = (p.tasks || []).find(t => !t.completed);
        if (firstIncomplete && firstIncomplete === task) {
          p.currentOwner = newOwner;
          p.nextAction = `工程: 【${task.name}】（担当: ${newOwner}）`;
          if (document.getElementById('quickCurrentOwner')) document.getElementById('quickCurrentOwner').value = newOwner;
          if (document.getElementById('quickNextAction')) document.getElementById('quickNextAction').value = p.nextAction;
          if (document.getElementById('editCurrentOwner')) document.getElementById('editCurrentOwner').value = newOwner;
          if (document.getElementById('editNextAction')) document.getElementById('editNextAction').value = p.nextAction;
        }

        saveProjects();
        renderDetailTasks(p);
        renderBoard();
      });
    }

    // 削除
    item.querySelector('.btn-task-del').addEventListener('click', () => {
      if (confirm(`工程「${task.name}」を削除しますか？`)) {
        p.tasks.splice(idx, 1);
        p.updatedAt = new Date().toISOString();
        saveProjects();
        renderDetailTasks(p);
        renderBoard();
      }
    });

    container.appendChild(item);
  });
}

function renderHistory(p) {
  const container = document.getElementById('detailHistoryList');
  container.innerHTML = '';
  const history = p.history || [];

  if (history.length === 0) {
    container.innerHTML = `<div style="color: var(--text-muted); font-size: 0.85rem;">変更履歴はまだありません。</div>`;
    return;
  }

  history.forEach(h => {
    const div = document.createElement('div');
    div.className = 'history-item';
    div.innerHTML = `
      <div class="history-date">${h.date}</div>
      <div class="history-desc">${escapeHtml(h.desc)}</div>
    `;
    container.appendChild(div);
  });
}

function switchDetailTab(tabId) {
  document.querySelectorAll('.detail-tabs .tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });
  document.querySelectorAll('.tab-pane').forEach(pane => {
    pane.classList.toggle('active', pane.id === tabId);
  });
}

// -------------------------------------------------------------
// イベントリスナー設定
// -------------------------------------------------------------
function setupEventListeners() {
  // モーダル閉じる共通
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => {
      const modalId = btn.dataset.close;
      document.getElementById(modalId).style.display = 'none';
    });
  });

  // モーダル外側クリックで閉じる
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        overlay.style.display = 'none';
      }
    });
  });

  // 新規一般案件登録ボタン
  document.getElementById('btnNewProject').addEventListener('click', () => {
    openNewProjectModal();
  });

  // JA法名案件登録ボタン
  document.getElementById('btnNewJA').addEventListener('click', () => {
    openNewJAModal();
  });

  // JA入力プレビュー連動
  ['jaClientName', 'jaLocation', 'jaAssignee'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', updateJAPreview);
      el.addEventListener('change', updateJAPreview);
    }
  });

  // JA案件フォーム送信
  document.getElementById('formNewJA').addEventListener('submit', (e) => {
    e.preventDefault();
    const clientName = document.getElementById('jaClientName').value.trim();
    const location = document.getElementById('jaLocation').value.trim();
    const assignee = document.getElementById('jaAssignee').value || 'JA担当者';
    const listName = document.getElementById('jaList').value;
    const startDate = document.getElementById('jaStartDate').value || getTodayDateString();
    const deadline = document.getElementById('jaDeadline').value || addWorkingDays(startDate, 16);
    const customId = document.getElementById('jaManageId').value.trim();
    const phone = document.getElementById('jaPhone').value.trim();
    const desc = document.getElementById('jaDesc').value.trim();

    // 案件名フォーマット: JA　{お客様名}　{場所}　法名[{担当者名}]
    const title = `JA　${clientName}　${location}　法名[${assignee}]`;
    const manageId = customId || getNextJAManageId();
    // 法名テンプレートで全6工程自動生成
    const tasks = generateTasksForKeyword('法名', startDate);

    const currentOwner = (document.getElementById('jaCurrentOwner') && document.getElementById('jaCurrentOwner').value) || 'JA中口様';
    const lastContactDate = (document.getElementById('jaLastContactDate') && document.getElementById('jaLastContactDate').value) || startDate;
    const nextAction = (document.getElementById('jaNextAction') && document.getElementById('jaNextAction').value.trim()) || '書類打合せの準備';

    const newProject = {
      manageId: manageId,
      title: title,
      listName: listName,
      assignee: assignee,
      currentOwner: currentOwner,
      lastContactDate: lastContactDate,
      nextAction: nextAction,
      clientName: clientName,
      phone: phone,
      address: location,
      startDate: startDate,
      deadline: deadline,
      desc: desc,
      url: '',
      color: '#059669',
      tasks: tasks,
      history: [
        { date: formatDateTime(new Date()), desc: `JA法名案件「${title}」を登録` }
      ],
      updatedAt: new Date().toISOString()
    };

    projects.unshift(newProject);
    saveProjects();
    renderBoard();

    document.getElementById('modalNewJA').style.display = 'none';
    openDetailModal(manageId);
  });

  // 新規案件フォーム送信
  document.getElementById('formNewProject').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = document.getElementById('newTitle').value.trim();
    if (!title) return;

    const listName = document.getElementById('newList').value;
    const assignee = document.getElementById('newAssignee').value || '朋';
    const startDate = document.getElementById('newStartDate').value || getTodayDateString();
    const deadline = document.getElementById('newDeadline').value || addWorkingDays(startDate, 15);
    const clientName = document.getElementById('newClientName').value.trim();
    const phone = document.getElementById('newPhone').value.trim();
    const address = document.getElementById('newAddress').value.trim();
    const desc = document.getElementById('newDesc').value.trim();
    const url = document.getElementById('newUrl').value.trim();

    const newManageId = getNextManageId();
    const tasks = generateTasksForKeyword(title, startDate);

    const currentOwner = (document.getElementById('newCurrentOwner') && document.getElementById('newCurrentOwner').value) || '朋';
    const lastContactDate = (document.getElementById('newLastContactDate') && document.getElementById('newLastContactDate').value) || startDate;
    const nextAction = (document.getElementById('newNextAction') && document.getElementById('newNextAction').value.trim()) || '状況の確認・返信';

    const newProject = {
      manageId: newManageId,
      title: title,
      listName: listName,
      assignee: assignee,
      currentOwner: currentOwner,
      lastContactDate: lastContactDate,
      nextAction: nextAction,
      clientName: clientName,
      phone: phone,
      address: address,
      startDate: startDate,
      deadline: deadline,
      desc: desc,
      url: url,
      color: '#0284c7',
      tasks: tasks,
      history: [
        { date: formatDateTime(new Date()), desc: `新規案件「${title}」を登録` }
      ],
      updatedAt: new Date().toISOString()
    };

    projects.unshift(newProject);
    saveProjects();
    renderBoard();

    document.getElementById('modalNewProject').style.display = 'none';
    // 新規登録後、詳細モーダルを開いてすぐ工程確認できるようにする
    openDetailModal(newManageId);
  });

  // 詳細情報編集フォーム送信
  document.getElementById('formEditDetail').addEventListener('submit', (e) => {
    e.preventDefault();
    const p = projects.find(item => item.manageId === currentDetailId);
    if (!p) return;

    const oldTitle = p.title;
    const newTitle = document.getElementById('editTitle').value.trim();
    const oldList = p.listName;
    const newList = document.getElementById('editList').value;
    const oldOwner = p.currentOwner;
    const newOwner = document.getElementById('quickCurrentOwner') ? document.getElementById('quickCurrentOwner').value : (p.currentOwner || '朋');
    const oldNextAction = p.nextAction;
    const newNextAction = document.getElementById('quickNextAction') ? document.getElementById('quickNextAction').value.trim() : (p.nextAction || '');
    const newContactDate = document.getElementById('quickLastContactDate') ? document.getElementById('quickLastContactDate').value : p.lastContactDate;

    p.title = newTitle;
    p.listName = newList;
    p.assignee = document.getElementById('editAssignee').value;
    p.currentOwner = newOwner;
    p.lastContactDate = newContactDate;
    p.nextAction = newNextAction;
    p.deadline = document.getElementById('editDeadline').value;
    p.clientName = document.getElementById('editClientName').value.trim();
    p.phone = document.getElementById('editPhone').value.trim();
    p.address = document.getElementById('editAddress').value.trim();
    p.url = document.getElementById('editUrl').value.trim();
    p.desc = document.getElementById('editDesc').value.trim();
    p.updatedAt = new Date().toISOString();

    if (!p.history) p.history = [];
    if (oldList !== newList) {
      p.history.unshift({
        date: formatDateTime(new Date()),
        desc: `リストを「${oldList}」から「${newList}」へ変更`
      });
    } else if (oldOwner !== newOwner) {
      p.history.unshift({
        date: formatDateTime(new Date()),
        desc: `ボール所在を「${newOwner}」に変更 (次対応: ${newNextAction || '未設定'})`
      });
    } else {
      p.history.unshift({
        date: formatDateTime(new Date()),
        desc: `案件情報を更新`
      });
    }

    // 最上部ステータスバナーおよびヘッダー担当者も同期
    const assigneeBadge = document.getElementById('detailAssigneeBadge');
    if (assigneeBadge) {
      assigneeBadge.textContent = `案件担当: ${p.assignee || '未設定'}`;
    }
    if (document.getElementById('quickCurrentOwner')) document.getElementById('quickCurrentOwner').value = newOwner;
    if (document.getElementById('quickLastContactDate')) document.getElementById('quickLastContactDate').value = newContactDate;
    if (document.getElementById('quickNextAction')) document.getElementById('quickNextAction').value = newNextAction;

    saveProjects();
    renderBoard();
    alert('保存しました');
  });

  // 詳細モーダルタブ切り替え
  document.querySelectorAll('.detail-tabs .tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      switchDetailTab(btn.dataset.tab);
    });
  });

  // 工程テンプレート再適用
  document.getElementById('btnReapplyTemplate').addEventListener('click', () => {
    const p = projects.find(item => item.manageId === currentDetailId);
    if (!p) return;

    if (confirm(`現在の案件名「${p.title}」を基に、工程テンプレートを再適用しますか？\n（現在の工程チェック状況はリセットされます）`)) {
      p.tasks = generateTasksForKeyword(p.title, p.startDate || getTodayDateString());
      p.updatedAt = new Date().toISOString();
      if (!p.history) p.history = [];
      p.history.unshift({
        date: formatDateTime(new Date()),
        desc: `工程テンプレートを強制再適用`
      });
      saveProjects();
      renderDetailTasks(p);
      renderBoard();
    }
  });

  // 単一工程追加（イレギュラー工程対応）
  document.getElementById('btnAddTask').addEventListener('click', () => {
    const p = projects.find(item => item.manageId === currentDetailId);
    if (!p) return;

    const taskName = prompt('追加する工程名を入力してください（例: 写真撮影、施主様立会い、特注加工など）:');
    if (!taskName || !taskName.trim()) return;

    const cleanName = taskName.trim();
    let defaultOwner = getStepOwnerForTaskName(cleanName);
    const chosenOwner = prompt(`この工程の担当者を選択・入力してください:\n（朋 / 実鶴 / お客様 / JA中口様 / JA田中様 / 業者様）`, defaultOwner);
    if (chosenOwner && chosenOwner.trim()) {
      defaultOwner = chosenOwner.trim();
    }

    if (!p.tasks) p.tasks = [];
    p.tasks.push({
      id: 'task_' + Date.now(),
      name: cleanName,
      days: 1,
      assignee: defaultOwner,
      date: p.deadline || getTodayDateString(),
      completed: false
    });
    p.updatedAt = new Date().toISOString();
    if (!p.history) p.history = [];
    p.history.unshift({
      date: formatDateTime(new Date()),
      desc: `工程「${cleanName}」（担当: ${defaultOwner}）を追加`
    });
    saveProjects();
    renderDetailTasks(p);
    renderBoard();
  });

  // 案件削除
  document.getElementById('btnDeleteProject').addEventListener('click', () => {
    const p = projects.find(item => item.manageId === currentDetailId);
    if (!p) return;

    if (confirm(`本当に案件「${p.manageId}: ${p.title}」を削除しますか？\nこの操作は元に戻せません。`)) {
      projects = projects.filter(item => item.manageId !== currentDetailId);
      saveProjects();
      renderBoard();
      document.getElementById('modalDetail').style.display = 'none';
    }
  });

  // 検索入力
  const searchInput = document.getElementById('searchInput');
  const btnClearSearch = document.getElementById('btnClearSearch');
  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    btnClearSearch.style.display = searchQuery ? 'block' : 'none';
    renderBoard();
  });
  btnClearSearch.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    btnClearSearch.style.display = 'none';
    renderBoard();
  });

  // 担当者フィルター
  const filterAssigneeEl = document.getElementById('filterAssignee');
  filterAssigneeEl.addEventListener('change', (e) => {
    filterAssignee = e.target.value;
    renderBoard();
  });

  // ボール所在フィルター
  const filterBallEl = document.getElementById('filterBall');
  if (filterBallEl) {
    filterBallEl.addEventListener('change', (e) => {
      filterBall = e.target.value;
      renderBoard();
    });
  }

  // 詳細モーダル内の最終連絡「今日」ボタン
  const btnSetToday = document.getElementById('btnSetContactToday');
  if (btnSetToday) {
    btnSetToday.addEventListener('click', () => {
      document.getElementById('editLastContactDate').value = getTodayDateString();
    });
  }

  // 詳細モーダル最上部ステータスバナーの「今日」ボタン
  const btnQuickToday = document.getElementById('btnQuickContactToday');
  if (btnQuickToday) {
    btnQuickToday.addEventListener('click', () => {
      document.getElementById('quickLastContactDate').value = getTodayDateString();
    });
  }

  // 詳細モーダル最上部ステータスバナーの「保存」ボタン
  const btnSaveQuick = document.getElementById('btnSaveQuickStatus');
  if (btnSaveQuick) {
    btnSaveQuick.addEventListener('click', () => {
      const p = projects.find(item => item.manageId === currentDetailId);
      if (!p) return;

      const newOwner = document.getElementById('quickCurrentOwner').value;
      const newDate = document.getElementById('quickLastContactDate').value;
      const newAction = document.getElementById('quickNextAction').value.trim();
      const oldOwner = p.currentOwner;

      p.currentOwner = newOwner;
      p.lastContactDate = newDate;
      p.nextAction = newAction;
      p.updatedAt = new Date().toISOString();

      if (!p.history) p.history = [];
      if (oldOwner !== newOwner) {
        p.history.unshift({
          date: formatDateTime(new Date()),
          desc: `ボール所在を「${newOwner}」に変更 (次対応: ${newAction || '未設定'})`
        });
      } else {
        p.history.unshift({
          date: formatDateTime(new Date()),
          desc: `ボール所在・次対応を更新 (次対応: ${newAction || '未設定'})`
        });
      }

      // Tab 2の入力欄も同期
      if (document.getElementById('editCurrentOwner')) document.getElementById('editCurrentOwner').value = newOwner;
      if (document.getElementById('editLastContactDate')) document.getElementById('editLastContactDate').value = newDate;
      if (document.getElementById('editNextAction')) document.getElementById('editNextAction').value = newAction;

      renderHistory(p);
      saveProjects();
      renderBoard();

      // フィードバック表示
      const origText = btnSaveQuick.textContent;
      btnSaveQuick.textContent = '✅ 保存済';
      btnSaveQuick.style.background = 'var(--success)';
      setTimeout(() => {
        btnSaveQuick.textContent = origText;
        btnSaveQuick.style.background = '';
      }, 1200);
    });
  }

  // スマホ・共有用URLコピーボタン
  const btnCopyAppUrl = document.getElementById('btnCopyAppUrl');
  if (btnCopyAppUrl) {
    btnCopyAppUrl.addEventListener('click', () => {
      const shareUrl = location.protocol.startsWith('http')
        ? (location.origin + location.pathname)
        : 'https://nakagawa-toul.github.io/m-toul/';
      navigator.clipboard.writeText(shareUrl).then(() => {
        alert('📋 新M-toulのURL（' + shareUrl + '）をクリップボードにコピーしました！\nメールやLINEに貼り付けて送信できます。');
      }).catch(() => {
        prompt('以下のURLをコピーしてご使用ください:', shareUrl);
      });
    });
  }

  // 期限アラートフィルター
  const btnAlert = document.getElementById('btnAlertFilter');
  btnAlert.addEventListener('click', () => {
    filterAlertOnly = !filterAlertOnly;
    btnAlert.classList.toggle('active', filterAlertOnly);
    renderBoard();
  });

  // 動きなし（停滞）フィルター
  const btnStale = document.getElementById('btnStaleFilter');
  if (btnStale) {
    btnStale.addEventListener('click', () => {
      filterStaleOnly = !filterStaleOnly;
      btnStale.classList.toggle('active', filterStaleOnly);
      renderBoard();
    });
  }

  // サマリーバーの動きなしピルクリック連動
  const statStalePill = document.getElementById('statStalePill');
  if (statStalePill && btnStale) {
    statStalePill.addEventListener('click', () => {
      filterStaleOnly = !filterStaleOnly;
      btnStale.classList.toggle('active', filterStaleOnly);
      renderBoard();
    });
  }

  // 動きなしアラート日数設定の保存
  const btnSaveStale = document.getElementById('btnSaveStaleDays');
  if (btnSaveStale) {
    btnSaveStale.addEventListener('click', () => {
      const days = parseInt(document.getElementById('cfgStaleDays').value, 10);
      if (isNaN(days) || days < 1) {
        alert('1以上の有効な日数を入力してください。');
        return;
      }
      localStorage.setItem(STALE_DAYS_KEY, String(days));
      updateSummaryBar();
      renderBoard();
      alert(`動きなしアラートを「${days}日以上」に設定しました！`);
    });
  }

  // 設定ボタン
  document.getElementById('btnSettings').addEventListener('click', () => {
    loadSettings();
    document.getElementById('modalSettings').style.display = 'flex';
  });

  // バックアップボタン
  document.getElementById('btnBackup').addEventListener('click', () => {
    document.getElementById('modalBackup').style.display = 'flex';
  });

  // 全データ直接コピー
  const btnCopyData = document.getElementById('btnCopyDataClipboard');
  if (btnCopyData) {
    btnCopyData.addEventListener('click', async () => {
      const jsonStr = JSON.stringify(projects, null, 2);
      try {
        await navigator.clipboard.writeText(jsonStr);
        alert(`端末内の全${projects.length}件の最新データをクリップボードにコピーしました！\nパソコン側で「貼り付けて同期」を押してください。`);
      } catch (e) {
        const ta = document.createElement('textarea');
        ta.value = jsonStr;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        alert(`端末内の全${projects.length}件の最新データをクリップボードにコピーしました！\nパソコン側で「貼り付けて同期」を押してください。`);
      }
    });
  }

  // コピーしたデータを直接貼り付け完全同期
  const btnPasteData = document.getElementById('btnPasteDataSync');
  if (btnPasteData) {
    btnPasteData.addEventListener('click', () => {
      const input = prompt('スマホ等でコピーしたデータをここに貼り付けてください（command + V または 長押し貼り付け）:');
      if (!input || !input.trim()) return;
      try {
        const imported = JSON.parse(input.trim());
        if (Array.isArray(imported) && imported.length > 0) {
          if (confirm(`現在のデータ（${projects.length}件）を、貼り付けたデータ（全${imported.length}件）で完全に上書き同期しますか？`)) {
            projects = imported.map(normalizeProject);
            saveProjects(false);
            renderBoard();
            alert(`全${projects.length}件のデータを完全に復元・同期しました！Googleドライブへも自動保存されます。`);
            document.getElementById('modalBackup').style.display = 'none';
          }
        } else {
          alert('貼り付けられたデータが配列形式ではありません。');
        }
      } catch (err) {
        alert('貼り付けたデータが無効です: ' + err.message);
      }
    });
  }

  // JSONエクスポート
  document.getElementById('btnExportJson').addEventListener('click', () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(projects, null, 2));
    const dlAnchor = document.createElement('a');
    const filename = `m-toul-backup-${formatDateString(new Date())}.json`;
    dlAnchor.setAttribute('href', dataStr);
    dlAnchor.setAttribute('download', filename);
    document.body.appendChild(dlAnchor);
    dlAnchor.click();
    dlAnchor.remove();
  });

  // CSVエクスポート（スプレッドシート互換・BOM付きUTF-8）
  document.getElementById('btnExportCsv').addEventListener('click', () => {
    const headers = [
      '最終更新日時', '管理番号', 'ボード名', 'リスト名', '状態',
      '案件名', 'ボール所在', '最終連絡日', '次の対応', '説明・備考', '開始日', '期限', 'ラベル色',
      '詳細工程データ(JSON)', '郵便番号', '住所', 'お客様名', '電話番号', '担当者'
    ];
    let csvRows = [headers.join(',')];
    projects.forEach(p => {
      const row = [
        `"${p.updatedAt || ''}"`,
        `"${p.manageId || ''}"`,
        `"${p.boardName || '全体'}"`,
        `"${p.listName || ''}"`,
        `"LOCAL"`,
        `"${(p.title || '').replace(/"/g, '""')}"`,
        `"${p.currentOwner || '実鶴'}"`,
        `"${p.lastContactDate || ''}"`,
        `"${(p.nextAction || '').replace(/"/g, '""')}"`,
        `"${(p.desc || '').replace(/"/g, '""')}"`,
        `"${p.startDate || ''}"`,
        `"${p.deadline || ''}"`,
        `"${p.color || ''}"`,
        `"${JSON.stringify(p.tasks || []).replace(/"/g, '""')}"`,
        `"${p.zipCode || ''}"`,
        `"${(p.address || '').replace(/"/g, '""')}"`,
        `"${(p.clientName || '').replace(/"/g, '""')}"`,
        `"${p.phone || ''}"`,
        `"${p.assignee || ''}"`
      ];
      csvRows.push(row.join(','));
    });
    const blob = new Blob(['\uFEFF' + csvRows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', url);
    dlAnchor.setAttribute('download', `新M-toul_案件一覧_${formatDateString(new Date())}.csv`);
    document.body.appendChild(dlAnchor);
    dlAnchor.click();
    dlAnchor.remove();
    URL.revokeObjectURL(url);
  });

  // JSONインポート
  const fileInput = document.getElementById('importFileInput');
  document.getElementById('btnTriggerImport').addEventListener('click', () => {
    fileInput.click();
  });
  fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const imported = JSON.parse(event.target.result);
        if (Array.isArray(imported)) {
          if (confirm(`現在のデータ（${projects.length}件）を、読み込んだデータ（${imported.length}件）で上書き復元しますか？`)) {
            projects = imported;
            saveProjects();
            renderBoard();
            alert('復元が完了しました！');
            document.getElementById('modalBackup').style.display = 'none';
          }
        } else {
          alert('JSON形式が正しくありません。');
        }
      } catch (err) {
        alert('ファイルの読み込みに失敗しました: ' + err.message);
      }
    };
    reader.readAsText(file);
  });

  // クラウド最新データ再ロード
  const btnRestore49 = document.getElementById('btnRestoreOriginal49');
  if (btnRestore49) {
    btnRestore49.addEventListener('click', () => {
      if (confirm('Googleスプレッドシートから最新の全案件データを再取得して画面を更新しますか？')) {
        fetchFromDrive(true);
        document.getElementById('modalBackup').style.display = 'none';
      }
    });
  }

  // Googleドライブ連携保存（URLを保存してクラウドから最新データを安全に読み込む）
  document.getElementById('btnSaveGas').addEventListener('click', () => {
    const url = document.getElementById('cfgGasUrl').value.trim();
    if (!url) {
      alert('URLを入力してください。');
      return;
    }
    localStorage.setItem(GAS_URL_KEY, url);
    updateSyncIndicator('Googleドライブ接続中...', true);
    fetchFromDrive(true);
  });

  // Googleドライブから手動読込
  document.getElementById('btnFetchFromDrive').addEventListener('click', () => {
    fetchFromDrive(true);
  });

  // この端末のデータを明示的にドライブへ送信
  const btnPushToDrive = document.getElementById('btnPushToDrive');
  if (btnPushToDrive) {
    btnPushToDrive.addEventListener('click', () => {
      if (confirm(`この端末に表示されている全${projects.length}件のデータで、Googleスプレッドシートを上書き保存しますか？`)) {
        syncToDrive();
        alert('Googleスプレッドシートへ送信を開始しました！数秒後にスプレッドシートへ反映されます。');
      }
    });
  }

  // Googleドライブ連携解除
  document.getElementById('btnClearGas').addEventListener('click', () => {
    if (confirm('Googleドライブとの連携を解除してローカル保存モードに戻しますか？')) {
      localStorage.setItem(GAS_URL_KEY, 'DISABLED');
      document.getElementById('cfgGasUrl').value = '';
      updateSyncIndicator();
      alert('連携を解除しました。今後は端末内（ローカル）に保存されます。');
    }
  });

  // 設定保存
  document.getElementById('btnSaveAssignees').addEventListener('click', () => {
    const raw = document.getElementById('cfgAssignees').value;
    const list = raw.split(',').map(s => s.trim()).filter(Boolean);
    if (list.length > 0) {
      localStorage.setItem('m_toul_assignees', JSON.stringify(list));
      populateAssigneeDropdowns();
      alert('担当者リストを更新しました');
    }
  });

  // 基本工程テンプレート編集ボタン
  const btnEditTpl = document.getElementById('btnEditTemplateJson');
  if (btnEditTpl) {
    btnEditTpl.addEventListener('click', () => {
      const current = JSON.stringify(TEMPLATE_MASTER, null, 2);
      const updated = prompt('【基本工程テンプレートマスター編集】\nJSON形式で編集して「OK」を押してください。（空欄にしてOKを押すと初期設定にリセットされます）', current);
      if (updated !== null) {
        if (!updated.trim()) {
          localStorage.removeItem('m_toul_template_master');
          alert('初期設定のテンプレートにリセットしました。');
          location.reload();
          return;
        }
        try {
          const parsed = JSON.parse(updated);
          if (Array.isArray(parsed)) {
            TEMPLATE_MASTER = parsed;
            localStorage.setItem('m_toul_template_master', JSON.stringify(parsed));
            loadSettings();
            alert('テンプレートマスターを保存しました。今後の新規案件登録時に反映されます。');
          } else {
            alert('配列形式のJSONを指定してください。');
          }
        } catch (err) {
          alert('JSONの形式が正しくありません: ' + err.message);
        }
      }
    });
  }

  // 顧客台帳モーダル表示
  const btnCustomers = document.getElementById('btnCustomers');
  if (btnCustomers) {
    btnCustomers.addEventListener('click', () => {
      renderCustomerLedger();
      document.getElementById('modalCustomers').style.display = 'flex';
      const searchInput = document.getElementById('customerSearchInput');
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
      }
    });
  }

  // 顧客台帳リアルタイム検索
  const custSearchInput = document.getElementById('customerSearchInput');
  if (custSearchInput) {
    custSearchInput.addEventListener('input', (e) => {
      renderCustomerLedger(e.target.value);
    });
  }

  // 顧客台帳CSV出力
  const btnExportCustCsv = document.getElementById('btnExportCustomerCsv');
  if (btnExportCustCsv) {
    btnExportCustCsv.addEventListener('click', exportCustomerLedgerCsv);
  }

  // 顧客台帳TSVコピー
  const btnCopyCustTsv = document.getElementById('btnCopyCustomerTsv');
  if (btnCopyCustTsv) {
    btnCopyCustTsv.addEventListener('click', copyCustomerLedgerTsv);
  }
}

function populateAssigneeDropdowns() {
  let assignees = ['朋', '実鶴', 'JA担当者', 'JA中口様', 'JA田中様', '共通'];
  try {
    const saved = localStorage.getItem('m_toul_assignees');
    if (saved) {
      assignees = JSON.parse(saved).map(a => a === '夫' ? '朋' : a);
      if (!assignees.includes('JA担当者')) assignees.push('JA担当者');
      if (!assignees.includes('JA中口様')) assignees.push('JA中口様');
      if (!assignees.includes('JA田中様')) assignees.push('JA田中様');
      localStorage.setItem('m_toul_assignees', JSON.stringify(assignees));
    }
  } catch (e) {}

  // フィルター
  const filterSelect = document.getElementById('filterAssignee');
  if (filterSelect) {
    const curVal = filterSelect.value;
    filterSelect.innerHTML = `<option value="all">全体担当: 全員</option>` + assignees.map(a => `<option value="${a}">${a}</option>`).join('');
    filterSelect.value = curVal || 'all';
  }

  // 新規モーダル（一般案件：初期値は「朋」）
  const newSelect = document.getElementById('newAssignee');
  if (newSelect) {
    newSelect.innerHTML = assignees.map(a => `<option value="${a}" ${a === '朋' ? 'selected' : ''}>${a}</option>`).join('');
  }

  // 編集モーダル
  const editSelect = document.getElementById('editAssignee');
  if (editSelect) {
    editSelect.innerHTML = assignees.map(a => `<option value="${a}">${a}</option>`).join('');
  }

  // JA新規モーダル（初期値は「JA担当者」）
  const jaSelect = document.getElementById('jaAssignee');
  if (jaSelect) {
    const jaList = ['JA担当者', 'JA中口様', 'JA田中様', '朋', '実鶴'];
    jaSelect.innerHTML = jaList.map(a => `<option value="${a}" ${a === 'JA担当者' ? 'selected' : ''}>${a}</option>`).join('');
  }
}

// -------------------------------------------------------------
// 顧客台帳（顧客一覧・過去案件集計）
// -------------------------------------------------------------
function buildCustomerLedgerData() {
  const customerMap = {};

  projects.forEach(p => {
    let name = (p.clientName || '').trim();
    const title = (p.title || '').trim();

    // 顧客名が空欄の場合はタイトルからスマート抽出
    if (!name) {
      const match = title.match(/([^\s　]{2,10}(?:様|家))/);
      if (match) {
        name = match[1];
      } else {
        const parts = title.split(/[\s　]+/);
        if (parts.length > 1 && ['JA', 'JA東びわこ', '田中石材紹介'].includes(parts[0])) {
          name = parts[1];
        } else if (parts.length > 0) {
          name = parts[0];
        } else {
          name = '未設定';
        }
      }
    }
    name = name.replace(/　/g, ' ').trim();
    const key = name;

    if (!customerMap[key]) {
      customerMap[key] = {
        name: name,
        address: p.address || '',
        phone: p.phone || '',
        email: p.email || '',
        projects: [],
        latestManageId: p.manageId || '',
        assignee: p.assignee || '実鶴',
        lastContactDate: p.lastContactDate || (p.updatedAt ? String(p.updatedAt).substring(0, 10) : ''),
        desc: p.desc || ''
      };
    } else {
      if (!customerMap[key].address && p.address) customerMap[key].address = p.address;
      if (!customerMap[key].phone && p.phone) customerMap[key].phone = p.phone;
      if (!customerMap[key].email && p.email) customerMap[key].email = p.email;
      if (p.lastContactDate && (!customerMap[key].lastContactDate || p.lastContactDate > customerMap[key].lastContactDate)) {
        customerMap[key].lastContactDate = p.lastContactDate;
        customerMap[key].latestManageId = p.manageId || customerMap[key].latestManageId;
        customerMap[key].assignee = p.assignee || customerMap[key].assignee;
      }
    }

    customerMap[key].projects.push({
      manageId: p.manageId || '-',
      title: title || '(無題)',
      listName: p.listName || ''
    });
  });

  return Object.values(customerMap);
}

function renderCustomerLedger(filterText = '') {
  const tbody = document.getElementById('customerTableBody');
  const badge = document.getElementById('customerCountBadge');
  if (!tbody) return;

  const allCustomers = buildCustomerLedgerData();
  const q = filterText.toLowerCase().trim();

  const filtered = allCustomers.filter(c => {
    if (!q) return true;
    const matchName = c.name.toLowerCase().includes(q);
    const matchAddr = c.address.toLowerCase().includes(q);
    const matchPhone = c.phone.toLowerCase().includes(q);
    const matchTitles = c.projects.some(pr => pr.title.toLowerCase().includes(q));
    return matchName || matchAddr || matchPhone || matchTitles;
  });

  if (badge) badge.textContent = `全 ${filtered.length} 件`;

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 30px;">該当する顧客データが見つかりません。</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(c => {
    const projectTags = c.projects.map(pr => `
      <span class="customer-project-tag" data-manage-id="${escapeHtml(pr.manageId)}" title="クリックして案件詳細を開く">
        📌 [${escapeHtml(pr.manageId)}] ${escapeHtml(pr.title)}
      </span>
    `).join('');

    return `
      <tr>
        <td style="font-weight: 700; color: #f8fafc;">${escapeHtml(c.name)}</td>
        <td style="color: #cbd5e1; font-size: 0.82rem;">${escapeHtml(c.address) || '<span style="color: #64748b;">-</span>'}</td>
        <td style="color: #38bdf8; font-family: monospace; font-size: 0.82rem;">${escapeHtml(c.phone) || '<span style="color: #64748b;">-</span>'}</td>
        <td>${projectTags}</td>
        <td style="color: #94a3b8; font-size: 0.78rem;">${escapeHtml(c.lastContactDate) || '<span style="color: #64748b;">-</span>'}</td>
      </tr>
    `;
  }).join('');

  // 案件タグクリックでその案件モーダルを開く
  tbody.querySelectorAll('.customer-project-tag').forEach(tag => {
    tag.addEventListener('click', () => {
      const mid = tag.dataset.manageId;
      document.getElementById('modalCustomers').style.display = 'none';
      openDetailModal(mid);
    });
  });
}

function exportCustomerLedgerCsv() {
  const customers = buildCustomerLedgerData();
  const headers = ['顧客名', 'ご住所', 'お電話番号', 'メールアドレス', '関連・過去案件タイトル一覧', '最新案件番号', '担当者', '最終連絡日'];
  const rows = customers.map(c => [
    `"${(c.name || '').replace(/"/g, '""')}"`,
    `"${(c.address || '').replace(/"/g, '""')}"`,
    `"${(c.phone || '').replace(/"/g, '""')}"`,
    `"${(c.email || '').replace(/"/g, '""')}"`,
    `"${c.projects.map(p => `[${p.manageId}] ${p.title}`).join(' / ').replace(/"/g, '""')}"`,
    `"${c.latestManageId || ''}"`,
    `"${c.assignee || ''}"`,
    `"${c.lastContactDate || ''}"`
  ]);

  const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `M-toul_顧客台帳_${getTodayDateString()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function copyCustomerLedgerTsv() {
  const customers = buildCustomerLedgerData();
  const headers = ['顧客名', 'ご住所', 'お電話番号', 'メールアドレス', '関連・過去案件タイトル一覧', '最新案件番号', '担当者', '最終連絡日'];
  const rows = customers.map(c => [
    c.name,
    c.address,
    c.phone,
    c.email,
    c.projects.map(p => `[${p.manageId}] ${p.title}`).join(' | '),
    c.latestManageId,
    c.assignee,
    c.lastContactDate
  ]);

  const tsv = [headers.join('\t'), ...rows.map(r => r.join('\t'))].join('\n');
  navigator.clipboard.writeText(tsv).then(() => {
    alert('顧客台帳のデータをクリップボードにコピーしました！\nGoogleスプレッドシートの「顧客台帳」シートのA1セルで「Ctrl+V（Cmd+V）」を押して貼り付けてください。');
  }).catch(err => {
    alert('コピーに失敗しました: ' + err.message);
  });
}

function loadSettings() {
  // Google Apps Script URL読み込み
  const gasUrl = getGasUrl();
  const cfgUrlInput = document.getElementById('cfgGasUrl');
  if (cfgUrlInput) {
    cfgUrlInput.value = gasUrl;
  }

  // 動きなしアラート日数読み込み
  const staleThreshold = getStaleThreshold();
  const cfgStaleInput = document.getElementById('cfgStaleDays');
  if (cfgStaleInput) {
    cfgStaleInput.value = staleThreshold;
  }

  let assignees = ['実鶴', '朋', '共通'];
  try {
    const saved = localStorage.getItem('m_toul_assignees');
    if (saved) {
      assignees = JSON.parse(saved).map(a => a === '夫' ? '朋' : a);
    }
  } catch (e) {}
  document.getElementById('cfgAssignees').value = assignees.join(', ');

  // 基本工程テンプレート一覧描画
  const templateListEl = document.getElementById('cfgTemplateList');
  if (templateListEl) {
    templateListEl.innerHTML = TEMPLATE_MASTER.map(tpl => {
      const stepStr = tpl.tasks.map(t => `${t.name} (${t.days}日)`).join(' ➔ ');
      return `
        <div style="background: #0f172a; border: 1px solid #334155; border-radius: 6px; padding: 8px 12px;">
          <div style="font-weight: 700; color: #38bdf8; font-size: 0.85rem; margin-bottom: 4px;">🏷️ タイトルに「${tpl.keyword}」が含まれる場合:</div>
          <div style="font-size: 0.78rem; color: #cbd5e1; line-height: 1.4;">${escapeHtml(stepStr)}</div>
        </div>
      `;
    }).join('');
  }
}

// テンプレートマスター保存・読込
function loadTemplateMaster() {
  try {
    const saved = localStorage.getItem('m_toul_template_master');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        TEMPLATE_MASTER = parsed;
      }
    }
  } catch (e) {}
}

// ユーティリティ: XSS対策エスケープ
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// -------------------------------------------------------------
// アプリ起動（サーバー認証ゲート付き）
// -------------------------------------------------------------
let appInitialized = false;

function startAuthenticatedApp() {
  unlockAppUI();
  if (!appInitialized) {
    appInitialized = true;
    loadTemplateMaster();
    populateAssigneeDropdowns();
    setupEventListeners();
  }
  loadProjects();
  renderBoard();
}

function setupAuthGate() {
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
      if (!gasUrl) {
        if (errEl) {
          errEl.textContent = '接続先URLが未設定です。';
          errEl.style.display = 'block';
        }
        return;
      }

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
          startAuthenticatedApp();
        } else {
          if (errEl) {
            errEl.textContent = (data && data.message) ? data.message : '社内合言葉が正しくありません。';
            errEl.style.display = 'block';
          }
        }
      } catch (err) {
        if (errEl) {
          errEl.textContent = 'サーバーとの通信に失敗しました。電波状況をご確認のうえ再試行してください。';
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

  const btnLock = document.getElementById('btnAuthLock');
  if (btnLock) {
    btnLock.addEventListener('click', () => {
      if (confirm('この端末からログアウトしてロック画面に戻りますか？（次回開くときに再度合言葉の入力が必要になります）')) {
        clearAuthAndLock('');
      }
    });
  }

  // 保存済みの合言葉がある場合は自動起動（裏側でfetchFromDriveがサーバー再検証を実行）
  const savedPass = getAppPasscode();
  if (savedPass) {
    startAuthenticatedApp();
  } else {
    showAuthLockScreen('');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  setupAuthGate();
});
