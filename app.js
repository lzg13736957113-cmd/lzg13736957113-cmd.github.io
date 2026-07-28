/* ===================== 不睡的工作台 - 移动端单页应用 ===================== */

// ===================== 工具函数 =====================
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const fmtDate = (date) => {
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
};
const fmtWeekday = (date) => ['星期日','星期一','星期二','星期三','星期四','星期五','星期六'][date.getDay()];
const fmtMoney = (n) => '¥' + Number(n || 0).toFixed(2);
const debounce = (fn, t = 300) => { let timer; return (...a) => { clearTimeout(timer); timer = setTimeout(() => fn(...a), t); }; };

function showToast(msg) {
  const toast = $('#toast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2200);
}

// ===================== 云端同步（Supabase · 单人匿名模式） =====================
// 纯前端用 fetch 调用 Supabase REST API，无需任何外部库（规避 CDN/墙问题）。
// 单人匿名 = 所有设备读写同一个共享行（key='default'），无账号体系。
const SYNC_CONFIG = {
  url: 'https://hjdftftlsuxnthbktbro.supabase.co',            // 例：https://xxxx.supabase.co
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhqZGZ0ZnRsc3V4bnRoYmt0YnJvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODUyMjY4NjYsImV4cCI6MjEwMDgwMjg2Nn0.x1faNNVZFAavfliYI7QrWyfixF8ycvqjjVAwdJbeVuw',   // Supabase 项目 anon public key
  table: 'workbench_state',
  rowKey: 'default'
};
const SYNC_ENABLED = /^https?:\/\//.test(SYNC_CONFIG.url) && (SYNC_CONFIG.anonKey || '').length > 20;

function syncBaseUrl() {
  return `${SYNC_CONFIG.url.replace(/\/$/, '')}/rest/v1/${SYNC_CONFIG.table}`;
}
function syncHeaders(extra = {}) {
  return Object.assign({
    'apikey': SYNC_CONFIG.anonKey,
    'Authorization': `Bearer ${SYNC_CONFIG.anonKey}`,
    'Content-Type': 'application/json'
  }, extra);
}
function setSyncStatus(text) {
  const el = $('#syncStatus');
  if (el) el.textContent = text;
}
async function cloudLoad() {
  if (!SYNC_ENABLED) return false;
  try {
    const res = await fetch(`${syncBaseUrl()}?key=eq.${SYNC_CONFIG.rowKey}&select=value`, { headers: syncHeaders() });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const rows = await res.json();
    if (Array.isArray(rows) && rows[0] && rows[0].value && typeof rows[0].value === 'object') {
      state = Object.assign(Store.defaults(), rows[0].value);
      Store.set(state);
      setSyncStatus('☁️ 已连接云端');
      return true;
    }
    setSyncStatus('☁️ 云端为空，将以此设备为基准');
    return true;
  } catch (e) {
    console.warn('云端拉取失败，使用本地数据', e);
    setSyncStatus('⚠️ 云端连接失败，本地模式');
    return false;
  }
}
const cloudSaveDebounced = debounce(async () => {
  if (!SYNC_ENABLED) return;
  try {
    const res = await fetch(syncBaseUrl(), {
      method: 'POST',
      headers: syncHeaders({ 'Prefer': 'resolution=merge-duplicates' }),
      body: JSON.stringify([{ key: SYNC_CONFIG.rowKey, value: state }])
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    setSyncStatus('✅ 已同步 ' + new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }));
  } catch (e) {
    console.warn('云端保存失败', e);
    setSyncStatus('⚠️ 同步失败（本地已保存）');
  }
}, 800);
function cloudSave() {
  if (!SYNC_ENABLED) return;
  cloudSaveDebounced();
}
async function manualSync() {
  if (!SYNC_ENABLED) { showToast('尚未配置云端，请在 SYNC_CONFIG 填写 Supabase 凭据'); return; }
  setSyncStatus('同步中...');
  await cloudLoad();
  saveState();
  switchView(state.currentView || 'plan');
  showToast('已同步');
}

// ===================== 状态管理 =====================
const Store = {
  key: 'busui_workbench_v1',
  get() {
    try {
      const raw = localStorage.getItem(this.key);
      return raw ? JSON.parse(raw) : this.defaults();
    } catch (e) {
      return this.defaults();
    }
  },
  set(data) {
    localStorage.setItem(this.key, JSON.stringify(data));
  },
  defaults() {
    return {
      tasks: [],
      money: [],
      events: {},
      notes: [
        { id: uid(), title: '欢迎使用突发奇想', content: '这是一篇示例笔记，点击上方「关联笔记」可以链接到其他笔记。', tags: ['示例'], created: Date.now(), updated: Date.now() },
        { id: uid(), title: '关于双链笔记', content: '双链笔记让知识形成网络。试试在编辑器里点击「关联笔记」。', tags: ['双链'], created: Date.now(), updated: Date.now() }
      ],
      currentNoteId: null,
      currentView: 'plan',
      selectedDate: todayStr()
    };
  }
};

let state = Store.get();

function saveState() {
  Store.set(state);
  cloudSave();
}

// ===================== 导航与视图 =====================
function switchView(viewName) {
  state.currentView = viewName;
  saveState();

  $$('.view').forEach(v => v.classList.toggle('active', v.id === `view-${viewName}`));
  $$('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.view === viewName));
  $$('.bottom-item').forEach(b => b.classList.toggle('active', b.dataset.view === viewName));

  // 刷新各视图
  if (viewName === 'plan') renderPlan();
  if (viewName === 'money') renderMoney();
  if (viewName === 'calendar') renderCalendar();
  if (viewName === 'ideas') renderIdeas();
  if (viewName === 'graph') renderGraph();
  if (viewName === 'jp') { rollJpDay(); renderJp(); }

  closeDrawer();
}

// 抽屉
function openDrawer() { $('#drawer').classList.add('open'); }
function closeDrawer() { $('#drawer').classList.remove('open'); }

$('#menuBtn').addEventListener('click', openDrawer);
$('#drawerBackdrop').addEventListener('click', closeDrawer);
$$('.nav-item').forEach(n => n.addEventListener('click', () => switchView(n.dataset.view)));
$$('.bottom-item').forEach(b => b.addEventListener('click', () => switchView(b.dataset.view)));

// 日语口语模块按钮
$('#jpDoneBtn').addEventListener('click', completeJpToday);
$('#jpMissBtn').addEventListener('click', missJpToday);
$('#jpAddSectionBtn').addEventListener('click', addJpSection);

// ===================== 每日计划 =====================
// 任务状态: pending 待办 / done 完成 / abandoned 放弃
const PRIORITY_ORDER = ['high', 'medium', 'low'];
const PRIORITY_NAME = { high: '高', medium: '中', low: '低' };

function tasksForDate(dateStr) {
  return state.tasks.filter(t => t.date === dateStr);
}

function currentPlanDate() {
  return state.planDate || todayStr();
}

function addTask(text, priority) {
  state.tasks.push({ id: uid(), text, priority, status: 'pending', date: currentPlanDate() });
  saveState();
  renderPlan();
  renderCalendar();
}

function toggleTask(id) {
  const t = state.tasks.find(x => x.id === id);
  if (!t) return;
  if (t.status === 'abandoned') return showToast('任务已放弃，请先恢复');
  t.status = t.status === 'done' ? 'pending' : 'done';
  saveState();
  renderPlan();
  renderCalendar();
}

function abandonTask(id) {
  const t = state.tasks.find(x => x.id === id);
  if (!t) return;
  t.status = t.status === 'abandoned' ? 'pending' : 'abandoned';
  saveState();
  renderPlan();
  renderCalendar();
  showToast(t.status === 'abandoned' ? '已放弃该任务 🚫' : '任务已恢复 ↩️');
}

function cyclePriority(id) {
  const t = state.tasks.find(x => x.id === id);
  if (!t) return;
  t.priority = PRIORITY_ORDER[(PRIORITY_ORDER.indexOf(t.priority) + 1) % PRIORITY_ORDER.length];
  saveState();
  renderPlan();
  showToast('优先级 → ' + PRIORITY_NAME[t.priority]);
}

function deleteTask(id) {
  state.tasks = state.tasks.filter(x => x.id !== id);
  saveState();
  renderPlan();
  renderCalendar();
}

function editTask(id) {
  const t = state.tasks.find(x => x.id === id);
  if (!t) return;
  const newText = prompt('修改任务内容：', t.text);
  if (newText !== null && newText.trim()) {
    t.text = newText.trim();
    saveState();
    renderPlan();
  }
}

function renderPlan() {
  const planDate = currentPlanDate();
  const isToday = planDate === todayStr();

  // 同步日期选择器
  const picker = $('#planDatePicker');
  if (picker) picker.value = planDate;

  const list = tasksForDate(planDate);
  const done = list.filter(t => t.status === 'done').length;
  const abandoned = list.filter(t => t.status === 'abandoned').length;
  const active = list.length - abandoned;
  const pct = active ? Math.round((done / active) * 100) : 0;

  // 进度卡片标题随所选日期变化
  $('#planProgressLabel').textContent = isToday ? '今日完成率' : `${planDate} 完成率`;
  $('#planProgressText').textContent = pct + '%';
  $('#planDoneCount').textContent = done;
  $('#planTotalCount').textContent = active + (abandoned ? `（放弃${abandoned}）` : '');

  const circle = $('#planProgressCircle');
  const r = 42, c = 2 * Math.PI * r;
  circle.style.strokeDasharray = c;
  circle.style.strokeDashoffset = c * (1 - pct / 100);

  const container = $('#taskList');
  container.innerHTML = '';
  $('#taskEmptyState').style.display = list.length ? 'none' : 'block';
  $('#taskEmptyText').textContent = isToday ? '今日暂无任务，去添加一个吧' : `${planDate} 暂无任务，去添加一个吧`;

  // 排序：待办在前（按优先级），完成其次，放弃最后
  const statusRank = { pending: 0, done: 1, abandoned: 2 };
  const sorted = list.slice().sort((a, b) =>
    (statusRank[a.status] - statusRank[b.status]) ||
    (PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority))
  );

  sorted.forEach(t => {
    const el = document.createElement('div');
    el.className = `task-item ${t.status === 'done' ? 'done' : ''} ${t.status === 'abandoned' ? 'abandoned' : ''}`;
    el.innerHTML = `
      <div class="task-check" data-id="${t.id}">${t.status === 'done' ? '✓' : (t.status === 'abandoned' ? '✕' : '')}</div>
      <div class="task-content">
        <div class="task-text">${escapeHtml(t.text)}</div>
        <div class="task-meta">
          <button class="priority-badge priority-${t.priority} cycle-priority" data-id="${t.id}" title="点击切换优先级">${PRIORITY_NAME[t.priority]}优先级 ⇄</button>
          ${t.status === 'abandoned' ? '<span class="abandoned-badge">已放弃</span>' : ''}
          ${t.fromEvent ? '<span class="from-event-badge">来自日程</span>' : ''}
        </div>
      </div>
      <div class="task-actions">
        <button class="abandon-task" data-id="${t.id}" title="${t.status === 'abandoned' ? '恢复任务' : '放弃任务'}">${t.status === 'abandoned' ? '↩️' : '🚫'}</button>
        <button class="edit-task" data-id="${t.id}">✏️</button>
        <button class="delete-task" data-id="${t.id}">🗑️</button>
      </div>
    `;
    container.appendChild(el);
  });

  $$('.task-check').forEach(b => b.addEventListener('click', () => toggleTask(b.dataset.id)));
  $$('.cycle-priority').forEach(b => b.addEventListener('click', () => cyclePriority(b.dataset.id)));
  $$('.abandon-task').forEach(b => b.addEventListener('click', () => abandonTask(b.dataset.id)));
  $$('.delete-task').forEach(b => b.addEventListener('click', () => deleteTask(b.dataset.id)));
  $$('.edit-task').forEach(b => b.addEventListener('click', () => editTask(b.dataset.id)));
}

$('#planTodayBtn').addEventListener('click', () => {
  state.planDate = todayStr();
  saveState();
  renderPlan();
  showToast('已回到今天 📅');
});

$('#planDatePicker').addEventListener('change', e => {
  const v = e.target.value;
  if (!v) return;
  state.planDate = v;
  saveState();
  renderPlan();
  showToast(`已切换到 ${v} 的计划`);
});

$('#addTaskBtn').addEventListener('click', () => {
  const input = $('#newTaskInput');
  const text = input.value.trim();
  if (!text) return showToast('请输入任务内容');
  const priority = $('#newTaskPriority').value;
  addTask(text, priority);
  input.value = '';
});

$('#newTaskInput').addEventListener('keypress', e => { if (e.key === 'Enter') $('#addTaskBtn').click(); });

function escapeHtml(str) {
  return str.replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
}

// ===================== 每日记账 =====================
let moneyType = 'expense';

function moneyForToday() {
  return state.money.filter(m => m.date === todayStr());
}

function moneyStats() {
  const list = moneyForToday();
  let income = 0, expense = 0;
  list.forEach(m => {
    if (m.type === 'income') income += Number(m.amount);
    else expense += Number(m.amount);
  });
  return { income, expense, balance: income - expense };
}

function addMoney(type, amount, category, note) {
  state.money.push({ id: uid(), type, amount: Number(amount), category, note, date: todayStr() });
  saveState();
  renderMoney();
}

function deleteMoney(id) {
  state.money = state.money.filter(m => m.id !== id);
  saveState();
  renderMoney();
}

function editMoney(id) {
  const m = state.money.find(x => x.id === id);
  if (!m) return;
  const amt = prompt('金额：', m.amount);
  if (amt === null || isNaN(amt) || amt === '') return;
  const note = prompt('备注：', m.note || '');
  m.amount = Number(amt);
  m.note = note || '';
  saveState();
  renderMoney();
}

const categoryIcons = {
  '餐饮': '🍔', '交通': '🚗', '购物': '🛍️', '娱乐': '🎮',
  '学习': '📚', '日用': '🧴', '其他': '📦', '工资': '💼', '红包': '🧧'
};

const chartColors = ['#7FBCD2', '#81C784', '#FFD54F', '#F48FB1', '#CE93D8', '#FFCC80', '#90CAF9', '#A5D6A7'];

function renderMoney() {
  const list = moneyForToday();
  const stats = moneyStats();
  $('#moneyIn').textContent = fmtMoney(stats.income);
  $('#moneyOut').textContent = fmtMoney(stats.expense);
  $('#moneyBalance').textContent = fmtMoney(stats.balance);

  const catTotals = {};
  list.filter(m => m.type === 'expense').forEach(m => {
    catTotals[m.category] = (catTotals[m.category] || 0) + Number(m.amount);
  });

  const totalExpense = stats.expense || 1;
  const entries = Object.entries(catTotals).sort((a, b) => b[1] - a[1]);

  drawPieChart(entries, totalExpense);

  const legend = $('#moneyLegend');
  legend.innerHTML = '';
  entries.forEach(([cat, amt], i) => {
    const pct = Math.round((amt / totalExpense) * 100);
    const item = document.createElement('div');
    item.className = 'legend-item';
    item.innerHTML = `
      <span><span class="legend-dot" style="background:${chartColors[i % chartColors.length]}"></span>${cat}</span>
      <span>${pct}%</span>
    `;
    legend.appendChild(item);
  });

  const container = $('#moneyList');
  container.innerHTML = '';
  if (!list.length) {
    container.innerHTML = `<div class="empty-state"><div class="empty-emoji">💸</div><p>今天还没有记账哦</p></div>`;
    return;
  }

  list.slice().reverse().forEach(m => {
    const el = document.createElement('div');
    el.className = 'money-item';
    el.innerHTML = `
      <div class="money-icon" style="background:${m.type==='income'? '#FFEBEE' : '#E8F5E9'}">${categoryIcons[m.category] || '📦'}</div>
      <div class="money-info">
        <div class="money-category">${m.category}</div>
        <div class="money-note">${m.note ? escapeHtml(m.note) : (m.type==='income'?'收入':'支出')}</div>
      </div>
      <div class="money-amount-text ${m.type}">${m.type==='income'?'+':'-'}${fmtMoney(m.amount)}</div>
      <div class="money-item-actions">
        <button class="edit-money" data-id="${m.id}">✏️</button>
        <button class="delete-money" data-id="${m.id}">🗑️</button>
      </div>
    `;
    container.appendChild(el);
  });

  $$('.delete-money').forEach(b => b.addEventListener('click', () => deleteMoney(b.dataset.id)));
  $$('.edit-money').forEach(b => b.addEventListener('click', () => editMoney(b.dataset.id)));
}

function drawPieChart(entries, total) {
  const canvas = $('#moneyChart');
  const ctx = canvas.getContext('2d');
  const size = canvas.width;
  const center = size / 2;
  const radius = center - 10;
  ctx.clearRect(0, 0, size, size);

  if (!entries.length) {
    ctx.beginPath();
    ctx.arc(center, center, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#E2E8F0';
    ctx.fill();
    ctx.fillStyle = '#94A3B8';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('暂无数据', center, center + 4);
    return;
  }

  let start = -Math.PI / 2;
  entries.forEach(([cat, amt], i) => {
    const angle = (amt / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(center, center);
    ctx.arc(center, center, radius, start, start + angle);
    ctx.closePath();
    ctx.fillStyle = chartColors[i % chartColors.length];
    ctx.fill();
    start += angle;
  });

  ctx.beginPath();
  ctx.arc(center, center, radius * 0.55, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
}

function setMoneyType(type) {
  moneyType = type;
  $('#expenseToggle').classList.toggle('active', type === 'expense');
  $('#incomeToggle').classList.toggle('active', type === 'income');
}

$('#expenseToggle').addEventListener('click', () => setMoneyType('expense'));
$('#incomeToggle').addEventListener('click', () => setMoneyType('income'));

$('#addMoneyBtn').addEventListener('click', () => {
  const amount = $('#moneyAmount').value;
  if (!amount || isNaN(amount) || Number(amount) <= 0) return showToast('请输入有效金额');
  const category = $('#moneyCategory').value;
  const note = $('#moneyNote').value.trim();
  addMoney(moneyType, amount, category, note);
  $('#moneyAmount').value = '';
  $('#moneyNote').value = '';
});

// ===================== 日历 =====================
let calendarCurrent = new Date();

function getEvents(dateStr) {
  return state.events[dateStr] || [];
}

function addEvent(dateStr, text) {
  if (!state.events[dateStr]) state.events[dateStr] = [];
  state.events[dateStr].push({ id: uid(), text });
  saveState();
  renderCalendar();
}

function deleteEvent(dateStr, id) {
  if (!state.events[dateStr]) return;
  state.events[dateStr] = state.events[dateStr].filter(e => e.id !== id);
  if (!state.events[dateStr].length) delete state.events[dateStr];
  saveState();
  renderCalendar();
}

// 每日结算：green=全部完成 / red=未全部完成 / yellow=存在放弃任务
function computeDayStatusRaw(dateStr) {
  const tasks = tasksForDate(dateStr);
  if (!tasks.length) return null;
  if (tasks.some(t => t.status === 'abandoned')) return 'yellow';
  if (tasks.every(t => t.status === 'done')) return 'green';
  return 'red';
}

// 展示状态：过去的日期实时展示结算色；今天仅当 23:59 结算过（finalized）才显示
function displayDayStatus(dateStr) {
  if (state.finalized && state.finalized[dateStr]) return state.finalized[dateStr];
  if (dateStr < todayStr()) return computeDayStatusRaw(dateStr);
  return null;
}

// 23:59 自动结算当日
function finalizeToday() {
  const t = todayStr();
  const status = computeDayStatusRaw(t);
  if (status) {
    if (!state.finalized) state.finalized = {};
    state.finalized[t] = status;
    saveState();
    renderCalendar();
    const nameMap = { green: '全部完成 ✅', red: '未全部完成 ❌', yellow: '存在放弃任务 ⚠️' };
    showToast('23:59 已结算今日计划：' + nameMap[status]);
  }
}

function renderCalendar() {
  const y = calendarCurrent.getFullYear();
  const m = calendarCurrent.getMonth();
  $('#calendarMonth').textContent = `${y}年${m + 1}月`;

  const firstDay = new Date(y, m, 1);
  const lastDay = new Date(y, m + 1, 0);
  const startDay = firstDay.getDay();
  const daysInMonth = lastDay.getDate();

  const container = $('#calendarDays');
  container.innerHTML = '';

  const prevLast = new Date(y, m, 0).getDate();
  for (let i = startDay - 1; i >= 0; i--) {
    const day = document.createElement('button');
    day.className = 'calendar-day other-month';
    day.textContent = prevLast - i;
    container.appendChild(day);
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const isToday = dateStr === todayStr();
    const isSelected = dateStr === state.selectedDate;
    const hasEvent = getEvents(dateStr).length > 0;
    const dayStatus = displayDayStatus(dateStr);

    const day = document.createElement('button');
    day.className = 'calendar-day';
    if (isToday) day.classList.add('today');
    if (isSelected) day.classList.add('selected');
    if (hasEvent) day.classList.add('has-event');
    if (dayStatus) day.classList.add('day-' + dayStatus);
    day.textContent = d;
    day.addEventListener('click', () => {
      state.selectedDate = dateStr;
      saveState();
      renderCalendar();
      openDaySheet(dateStr);
    });
    container.appendChild(day);
  }

  const nextDays = 42 - (startDay + daysInMonth);
  for (let d = 1; d <= nextDays; d++) {
    const day = document.createElement('button');
    day.className = 'calendar-day other-month';
    day.textContent = d;
    container.appendChild(day);
  }

  renderSelectedEvents();
}

function renderSelectedEvents() {
  const events = getEvents(state.selectedDate);
  const container = $('#eventList');
  container.innerHTML = '';

  if (!events.length) {
    container.innerHTML = `<div class="empty-state"><div class="empty-emoji">📌</div><p>选择日期查看或添加日程</p></div>`;
    return;
  }

  events.forEach(e => {
    const el = document.createElement('div');
    el.className = 'event-item';
    el.innerHTML = `
      <span class="event-dot"></span>
      <span class="event-text">${escapeHtml(e.text)}</span>
      <button class="event-delete" data-id="${e.id}">🗑️</button>
    `;
    container.appendChild(el);
  });

  $$('#eventList .event-delete').forEach(b => b.addEventListener('click', () => deleteEvent(state.selectedDate, b.dataset.id)));
}

let sheetDate = null;

// 完成情况三态信息（用于底部卡片徽章）
function dayStatusInfo(dateStr) {
  const tasks = tasksForDate(dateStr);
  if (!tasks.length) return { key: 'none', text: '尚无计划', cls: 'sheet-status-none' };
  if (tasks.some(t => t.status === 'abandoned')) return { key: 'yellow', text: '有放弃任务', cls: 'sheet-status-yellow' };
  if (tasks.every(t => t.status === 'done')) return { key: 'green', text: '全部完成', cls: 'sheet-status-green' };
  return { key: 'red', text: '未完成', cls: 'sheet-status-red' };
}

// 点击日期 → 从下往上弹出卡片（不直接跳转）
function openDaySheet(dateStr) {
  sheetDate = dateStr;
  $('#sheetDate').textContent = dateStr;
  const isFuture = dateStr > todayStr();
  const tasks = tasksForDate(dateStr);
  const status = dayStatusInfo(dateStr);

  // 完成情况徽章（未来日期不展示）
  const sb = $('#sheetStatus');
  if (isFuture) {
    sb.style.display = 'none';
  } else {
    const done = tasks.filter(t => t.status === 'done').length;
    const abandoned = tasks.filter(t => t.status === 'abandoned').length;
    const active = tasks.length - abandoned;
    const pct = active ? Math.round((done / active) * 100) : 0;
    sb.style.display = 'flex';
    sb.className = 'sheet-status ' + status.cls;
    sb.innerHTML = `<span class="sheet-status-dot"></span>${status.text} · 完成率 ${pct}%`;
  }

  // 计划区域（过去 / 今天）
  const planBlock = $('#sheetPlanBlock');
  const planList = $('#sheetPlanList');
  if (isFuture) {
    planBlock.style.display = 'none';
  } else {
    planBlock.style.display = 'block';
    planList.innerHTML = '';
    if (!tasks.length) {
      planList.innerHTML = '<p style="color:var(--text-light);font-size:13px;text-align:center;padding:12px;">当天还没有计划</p>';
    } else {
      tasks.forEach(t => {
        const item = document.createElement('div');
        item.className = `sheet-plan-item ${t.status}`;
        const checkCls = t.status === 'done' ? 'done' : (t.status === 'abandoned' ? 'abandoned' : 'pending');
        const icon = t.status === 'done' ? '✓' : (t.status === 'abandoned' ? '✕' : '');
        item.innerHTML = `
          <div class="sheet-plan-check ${checkCls}">${icon}</div>
          <div class="sheet-plan-text">${escapeHtml(t.text)}</div>
          <span class="priority-badge priority-${t.priority}">${PRIORITY_NAME[t.priority]}</span>
        `;
        planList.appendChild(item);
      });
    }
  }

  // 日程区域（未来）+ 跳转按钮
  const schedArea = $('#sheetScheduleArea');
  const jumpBtn = $('#sheetJumpBtn');
  if (isFuture) {
    schedArea.style.display = 'block';
    jumpBtn.style.display = 'none';
    const events = getEvents(dateStr);
    const ec = $('#sheetEvents');
    ec.innerHTML = '';
    if (!events.length) {
      ec.innerHTML = '<p style="color:var(--text-light);font-size:13px;text-align:center;padding:12px;">当天还没有日程</p>';
    } else {
      events.forEach(e => {
        const el = document.createElement('div');
        el.className = 'event-item';
        el.innerHTML = `
          <span class="event-dot"></span>
          <span class="event-text">${escapeHtml(e.text)}${e.imported ? ' <span class="from-event-badge">已入计划</span>' : ''}</span>
          <button class="event-delete" data-id="${e.id}">🗑️</button>
        `;
        ec.appendChild(el);
      });
      $$('#sheetEvents .event-delete').forEach(b => b.addEventListener('click', () => {
        deleteEvent(dateStr, b.dataset.id);
        openDaySheet(dateStr);
      }));
    }
    $('#sheetEventInput').value = '';
  } else {
    schedArea.style.display = 'none';
    jumpBtn.style.display = 'block';
  }

  $('#daySheet').classList.add('open');
}

function closeDaySheet() { $('#daySheet').classList.remove('open'); }

$('#closeDaySheet').addEventListener('click', closeDaySheet);
$('#daySheet').addEventListener('click', e => { if (e.target === $('#daySheet')) closeDaySheet(); });
$('#sheetJumpBtn').addEventListener('click', () => {
  if (!sheetDate) return;
  state.planDate = sheetDate;
  saveState();
  closeDaySheet();
  switchView('plan');
});
$('#sheetAddEventBtn').addEventListener('click', () => {
  const text = $('#sheetEventInput').value.trim();
  if (!text) return showToast('请输入日程内容');
  if (!sheetDate) return;
  addEvent(sheetDate, text);
  showToast('日程已添加，当天将自动加入今日计划 ✨');
  openDaySheet(sheetDate);
});
$('#sheetEventInput').addEventListener('keypress', e => { if (e.key === 'Enter') $('#sheetAddEventBtn').click(); });

$('#prevMonth').addEventListener('click', () => {
  calendarCurrent.setMonth(calendarCurrent.getMonth() - 1);
  renderCalendar();
});

$('#nextMonth').addEventListener('click', () => {
  calendarCurrent.setMonth(calendarCurrent.getMonth() + 1);
  renderCalendar();
});

$('#addEventBtn').addEventListener('click', () => {
  const input = $('#eventInput');
  const text = input.value.trim();
  if (!text) return showToast('请输入日程内容');
  addEvent(state.selectedDate, text);
  input.value = '';
});

$('#eventInput').addEventListener('keypress', e => { if (e.key === 'Enter') $('#addEventBtn').click(); });

// ===================== 突发奇想 =====================
let currentIdeaId = state.currentNoteId;

function getNote(id) {
  return state.notes.find(n => n.id === id);
}

function getNoteLinks(contentHtml) {
  // 从HTML中提取所有note-link的data-id
  const div = document.createElement('div');
  div.innerHTML = contentHtml;
  return $$('a.note-link', div).map(a => a.dataset.id);
}

function ensureCurrentNote() {
  if (!currentIdeaId || !getNote(currentIdeaId)) {
    currentIdeaId = state.notes.length ? state.notes[0].id : null;
  }
  state.currentNoteId = currentIdeaId;
}

function createNote() {
  const note = { id: uid(), title: '无标题笔记', content: '', tags: [], created: Date.now(), updated: Date.now() };
  state.notes.push(note);
  currentIdeaId = note.id;
  state.currentNoteId = note.id;
  saveState();
  renderIdeas();
  showToast('已创建新笔记');
}

function deleteNote(id) {
  if (!confirm('确定删除这篇笔记吗？')) return;
  state.notes = state.notes.filter(n => n.id !== id);
  // 清理笔记内容中的链接指向已删除笔记？保留即可
  if (currentIdeaId === id) {
    currentIdeaId = state.notes.length ? state.notes[0].id : null;
  }
  state.currentNoteId = currentIdeaId;
  saveState();
  renderIdeas();
  showToast('笔记已删除');
}

function renameNote(id, title) {
  const note = getNote(id);
  if (note) { note.title = title; note.updated = Date.now(); saveState(); renderIdeas(); }
}

function updateNoteContent(id, content) {
  const note = getNote(id);
  if (note) { note.content = content; note.updated = Date.now(); saveState(); }
}

function updateNoteTags(id, tagsStr) {
  const note = getNote(id);
  if (note) {
    note.tags = tagsStr.split(/\s+/).filter(t => t.startsWith('#')).map(t => t.slice(1));
    note.updated = Date.now();
    saveState();
    renderIdeas();
  }
}

function getBacklinks(noteId) {
  // 返回所有引用该笔记的笔记
  return state.notes.filter(n => n.id !== noteId && getNoteLinks(n.content).includes(noteId));
}

function allTags() {
  const set = new Set();
  state.notes.forEach(n => n.tags.forEach(t => set.add(t)));
  return Array.from(set);
}

function renderIdeas() {
  ensureCurrentNote();
  const search = $('#ideaSearch').value.trim().toLowerCase();
  const filtered = state.notes.filter(n => {
    const text = (n.title + ' ' + n.tags.map(t => '#' + t).join(' ')).toLowerCase();
    return !search || text.includes(search);
  });

  // 列表
  const list = $('#ideasList');
  list.innerHTML = '';
  if (!filtered.length) {
    list.innerHTML = '<div class="empty-state"><div class="empty-emoji">📝</div><p>没有匹配的笔记</p></div>';
  }
  filtered.forEach(n => {
    const item = document.createElement('div');
    item.className = `idea-item ${n.id === currentIdeaId ? 'active' : ''}`;
    item.innerHTML = `
      <div class="idea-item-title">${escapeHtml(n.title)}</div>
      <div class="idea-item-meta">${n.tags.map(t => '#' + escapeHtml(t)).join(' ') || '无标签'}</div>
    `;
    item.addEventListener('click', () => {
      currentIdeaId = n.id;
      state.currentNoteId = n.id;
      saveState();
      renderIdeas();
    });
    list.appendChild(item);
  });

  // 编辑器
  const note = currentIdeaId ? getNote(currentIdeaId) : null;
  const editorPanel = $('#ideasEditorPanel');
  if (!note) {
    editorPanel.style.display = 'none';
    return;
  }
  editorPanel.style.display = 'block';

  $('#ideaTitle').value = note.title;
  $('#ideaTags').value = note.tags.map(t => '#' + t).join(' ');
  $('#ideaEditor').innerHTML = note.content || '';

  // 反向链接
  const backlinks = getBacklinks(note.id);
  const blContainer = $('#backlinksList');
  blContainer.innerHTML = '';
  if (!backlinks.length) {
    blContainer.innerHTML = '<p style="color:var(--text-light);font-size:13px;">暂无笔记引用本篇</p>';
  } else {
    backlinks.forEach(n => {
      const el = document.createElement('div');
      el.className = 'backlink-item';
      el.textContent = '← ' + n.title;
      el.addEventListener('click', () => {
        currentIdeaId = n.id;
        state.currentNoteId = n.id;
        saveState();
        renderIdeas();
      });
      blContainer.appendChild(el);
    });
  }
}

// 编辑器事件
$('#newIdeaBtn').addEventListener('click', createNote);
$('#deleteIdeaBtn').addEventListener('click', () => {
  if (currentIdeaId) deleteNote(currentIdeaId);
});

$('#ideaTitle').addEventListener('input', debounce(() => {
  if (currentIdeaId) renameNote(currentIdeaId, $('#ideaTitle').value);
}));

$('#ideaTags').addEventListener('input', debounce(() => {
  if (currentIdeaId) updateNoteTags(currentIdeaId, $('#ideaTags').value);
}));

$('#ideaEditor').addEventListener('input', debounce(() => {
  if (currentIdeaId) updateNoteContent(currentIdeaId, $('#ideaEditor').innerHTML);
}, 600));

// 编辑器内链接点击
$('#ideaEditor').addEventListener('click', (e) => {
  const a = e.target.closest('a.note-link');
  if (a) {
    e.preventDefault();
    const id = a.dataset.id;
    if (id && getNote(id)) {
      currentIdeaId = id;
      state.currentNoteId = id;
      saveState();
      renderIdeas();
    } else {
      showToast('目标笔记不存在');
    }
  }
});

$('#ideaSearch').addEventListener('input', debounce(renderIdeas, 200));

// 关联笔记选择器
function openLinkModal() {
  const note = currentIdeaId ? getNote(currentIdeaId) : null;
  if (!note) return;
  const container = $('#linkList');
  container.innerHTML = '';

  state.notes.filter(n => n.id !== note.id).forEach(n => {
    const btn = document.createElement('button');
    btn.className = 'link-option';
    btn.textContent = n.title;
    btn.addEventListener('click', () => {
      insertNoteLink(n.id, n.title);
      $('#linkModal').classList.remove('open');
    });
    container.appendChild(btn);
  });

  if (!state.notes.filter(n => n.id !== note.id).length) {
    container.innerHTML = '<p style="color:var(--text-light);text-align:center;padding:20px;">没有其他笔记可关联</p>';
  }

  $('#linkModal').classList.add('open');
}

function insertNoteLink(id, title) {
  if (!currentIdeaId) return;
  const editor = $('#ideaEditor');
  editor.focus();

  const linkHtml = `<a href="#" class="note-link" data-id="${id}">🔗 ${escapeHtml(title)}</a>&nbsp;`;

  const sel = window.getSelection();
  if (sel.rangeCount > 0) {
    const range = sel.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) {
      range.deleteContents();
      const frag = range.createContextualFragment(linkHtml);
      range.insertNode(frag);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      editor.innerHTML += linkHtml;
    }
  } else {
    editor.innerHTML += linkHtml;
  }

  updateNoteContent(currentIdeaId, editor.innerHTML);
  showToast('已插入关联笔记');
}

$('#linkNoteBtn').addEventListener('click', openLinkModal);
$('#closeLinkModal').addEventListener('click', () => $('#linkModal').classList.remove('open'));

// ===================== 思绪万千 =====================
let graphState = {
  nodes: [],
  links: [],
  transform: { x: 0, y: 0, k: 1 },
  dragging: null,
  selected: null,
  lastDist: 0,
  simulation: null
};

function buildGraphData() {
  const tagFilter = $('#graphTagFilter').value;
  const hideIsolated = $('#hideIsolated').checked;

  let nodes = state.notes.map(n => ({
    id: n.id,
    title: n.title,
    tags: n.tags,
    x: Math.random() * 300 - 150,
    y: Math.random() * 300 - 150,
    vx: 0, vy: 0
  }));

  // 标签过滤
  if (tagFilter) {
    nodes = nodes.filter(n => n.tags.includes(tagFilter));
  }

  const nodeSet = new Set(nodes.map(n => n.id));
  const links = [];

  state.notes.forEach(n => {
    getNoteLinks(n.content).forEach(targetId => {
      if (nodeSet.has(n.id) && nodeSet.has(targetId) && n.id !== targetId) {
        links.push({ source: n.id, target: targetId });
      }
    });
  });

  // 隐藏孤立节点
  if (hideIsolated) {
    const connected = new Set();
    links.forEach(l => { connected.add(l.source); connected.add(l.target); });
    nodes = nodes.filter(n => connected.has(n.id));
  }

  return { nodes, links };
}

function initGraph() {
  const canvas = $('#graphCanvas');
  const ctx = canvas.getContext('2d');
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * Math.min(window.devicePixelRatio, 2);
  canvas.height = rect.height * Math.min(window.devicePixelRatio, 2);

  // 初始居中
  graphState.transform.x = canvas.width / 2;
  graphState.transform.y = canvas.height / 2;

  renderGraph();
  startGraphLoop();
}

function startGraphLoop() {
  const canvas = $('#graphCanvas');
  const ctx = canvas.getContext('2d');

  function step() {
    if (state.currentView !== 'graph') {
      requestAnimationFrame(step);
      return;
    }

    const data = buildGraphData();
    // 如果笔记数量变化大，重置nodes
    if (graphState.nodes.length !== data.nodes.length || !graphState.nodes.every(n => data.nodes.find(d => d.id === n.id))) {
      graphState.nodes = data.nodes.map(d => ({ ...d }));
      graphState.links = data.links;
    } else {
      graphState.links = data.links;
    }

    simulate();
    drawGraph(ctx, canvas);
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function simulate() {
  const nodes = graphState.nodes;
  const links = graphState.links;
  const width = $('#graphCanvas').width;
  const height = $('#graphCanvas').height;

  // 斥力
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      let dx = a.x - b.x, dy = a.y - b.y;
      let dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const force = 8000 / (dist * dist);
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      a.vx += fx; a.vy += fy;
      b.vx -= fx; b.vy -= fy;
    }
  }

  // 引力（边）
  links.forEach(l => {
    const a = nodes.find(n => n.id === l.source);
    const b = nodes.find(n => n.id === l.target);
    if (!a || !b) return;
    let dx = b.x - a.x, dy = b.y - a.y;
    let dist = Math.sqrt(dx * dx + dy * dy) || 1;
    const force = (dist - 90) * 0.005;
    const fx = (dx / dist) * force;
    const fy = (dy / dist) * force;
    a.vx += fx; a.vy += fy;
    b.vx -= fx; b.vy -= fy;
  });

  // 中心引力
  nodes.forEach(n => {
    n.vx -= n.x * 0.0005;
    n.vy -= n.y * 0.0005;
  });

  // 更新位置
  nodes.forEach(n => {
    if (graphState.dragging === n) return;
    n.vx *= 0.85;
    n.vy *= 0.85;
    n.x += n.vx;
    n.y += n.vy;
    // 边界限制
    const limit = 400;
    n.x = Math.max(-limit, Math.min(limit, n.x));
    n.y = Math.max(-limit, Math.min(limit, n.y));
  });
}

function drawGraph(ctx, canvas) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const t = graphState.transform;
  ctx.save();
  ctx.translate(t.x, t.y);
  ctx.scale(t.k, t.k);

  const nodes = graphState.nodes;
  const links = graphState.links;
  const selected = graphState.selected;
  const selectedNode = nodes.find(n => n.id === selected);
  const highlighted = new Set();
  if (selectedNode) {
    highlighted.add(selectedNode.id);
    links.forEach(l => {
      if (l.source === selectedNode.id) highlighted.add(l.target);
      if (l.target === selectedNode.id) highlighted.add(l.source);
    });
  }

  // 边
  links.forEach(l => {
    const a = nodes.find(n => n.id === l.source);
    const b = nodes.find(n => n.id === l.target);
    if (!a || !b) return;
    const isDim = selected && !((selected === a.id || selected === b.id));
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = isDim ? 'rgba(160,180,200,0.2)' : 'rgba(127,188,210,0.5)';
    ctx.lineWidth = isDim ? 1 : 2;
    ctx.stroke();
  });

  // 节点
  nodes.forEach(n => {
    const isDim = selected && !highlighted.has(n.id);
    const r = 18;
    ctx.beginPath();
    ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
    ctx.fillStyle = isDim ? 'rgba(203,213,225,0.4)' : 'rgba(129,199,132,0.9)';
    ctx.fill();
    ctx.strokeStyle = selected === n.id ? '#5A9EB8' : '#fff';
    ctx.lineWidth = selected === n.id ? 4 : 2;
    ctx.stroke();

    // 文字
    ctx.fillStyle = isDim ? 'rgba(100,116,139,0.4)' : '#334155';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(n.title.length > 6 ? n.title.slice(0, 5) + '…' : n.title, n.x, n.y + r + 16);
  });

  ctx.restore();

  // 统计
  $('#graphStats').textContent = `节点 ${nodes.length} · 关联 ${links.length}`;
}

function screenToGraph(sx, sy) {
  const t = graphState.transform;
  return { x: (sx - t.x) / t.k, y: (sy - t.y) / t.k };
}

function getNodeAt(x, y) {
  const pos = screenToGraph(x, y);
  return graphState.nodes.find(n => {
    const dx = n.x - pos.x, dy = n.y - pos.y;
    return Math.sqrt(dx * dx + dy * dy) < 24;
  });
}

function setupGraphEvents() {
  const canvas = $('#graphCanvas');
  let isPanning = false;
  let startPan = { x: 0, y: 0 };

  canvas.addEventListener('touchstart', e => {
    e.preventDefault();
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      graphState.lastDist = Math.sqrt(dx * dx + dy * dy);
    } else if (e.touches.length === 1) {
      const touch = e.touches[0];
      const rect = canvas.getBoundingClientRect();
      const x = touch.clientX - rect.left;
      const y = touch.clientY - rect.top;
      const node = getNodeAt(x, y);
      if (node) {
        graphState.dragging = node;
        graphState.selected = node.id;
      } else {
        isPanning = true;
        startPan = { x, y };
      }
    }
  }, { passive: false });

  canvas.addEventListener('touchmove', e => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();

    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (graphState.lastDist > 0) {
        const scale = dist / graphState.lastDist;
        graphState.transform.k = Math.max(0.3, Math.min(3, graphState.transform.k * scale));
      }
      graphState.lastDist = dist;
    } else if (e.touches.length === 1) {
      const touch = e.touches[0];
      const x = touch.clientX - rect.left;
      const y = touch.clientY - rect.top;

      if (graphState.dragging) {
        const pos = screenToGraph(x, y);
        graphState.dragging.x = pos.x;
        graphState.dragging.y = pos.y;
        graphState.dragging.vx = 0;
        graphState.dragging.vy = 0;
      } else if (isPanning) {
        graphState.transform.x += x - startPan.x;
        graphState.transform.y += y - startPan.y;
        startPan = { x, y };
      }
    }
  }, { passive: false });

  canvas.addEventListener('touchend', e => {
    e.preventDefault();
    if (e.touches.length < 2) graphState.lastDist = 0;
    if (graphState.dragging) {
      // 检测是点击还是拖拽
      graphState.dragging = null;
    }
    isPanning = false;
  });

  canvas.addEventListener('click', e => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const node = getNodeAt(x, y);
    if (node) {
      switchView('ideas');
      currentIdeaId = node.id;
      state.currentNoteId = node.id;
      saveState();
      renderIdeas();
    } else {
      graphState.selected = null;
    }
  });
}

function updateGraphTagFilter() {
  const select = $('#graphTagFilter');
  const current = select.value;
  select.innerHTML = '<option value="">全部标签</option>';
  allTags().forEach(tag => {
    const opt = document.createElement('option');
    opt.value = tag;
    opt.textContent = '#' + tag;
    select.appendChild(opt);
  });
  select.value = current;
}

function renderGraph() {
  updateGraphTagFilter();
  graphState.nodes = buildGraphData().nodes;
  graphState.links = buildGraphData().links;
}

$('#graphTagFilter').addEventListener('change', renderGraph);
$('#hideIsolated').addEventListener('change', renderGraph);

// ===================== 数据迁移 / 日程自动导入 / 定时结算 =====================
function migrateData() {
  // 旧版 done 布尔值 → status 三态
  state.tasks.forEach(t => {
    if (!t.status) t.status = t.done ? 'done' : 'pending';
    delete t.done;
  });
  if (!state.finalized) state.finalized = {};
  // 每次启动回到今天的计划
  state.planDate = todayStr();
  saveState();
}

// 当天到来时，把当天的日程自动填入每日计划
function importTodayEvents() {
  const t = todayStr();
  const events = state.events[t] || [];
  let count = 0;
  events.forEach(e => {
    if (!e.imported) {
      state.tasks.push({ id: uid(), text: e.text, priority: 'medium', status: 'pending', date: t, fromEvent: e.id });
      e.imported = true;
      count++;
    }
  });
  if (count) {
    saveState();
    showToast(`📌 已将 ${count} 条今日日程自动加入每日计划`);
  }
  return count;
}

// 定时器：跨天检测 + 23:59 结算
let lastKnownDay = todayStr();
function startDailyTimers() {
  setInterval(() => {
    const now = new Date();
    const t = todayStr();

    // 跨天：导入新一天的日程，计划视图回到今天
    if (t !== lastKnownDay) {
      lastKnownDay = t;
      state.planDate = t;
      importTodayEvents();
      renderPlan();
      renderCalendar();
    }

    // 23:59 自动结算当日
    const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (hm === '23:59' && !state.finalized[t]) {
      finalizeToday();
    }

    // 日语口语：每日 6:00 自动更新今日任务（未完成则延续）
    rollJpDay();
  }, 20000);
}

// ===================== 日语口语（每日6:00自动化 + 艾宾浩斯复习） =====================
const EBBINGHAUS = [1, 2, 4, 7, 15, 30]; // 完成后按遗忘曲线在第 N 天提醒复习

// 教材跟读视频合集（用户提供）：每个分 P 对应教材一个 section
const JP_VIDEO_BV = 'BV1gM41127K6';
const JP_VIDEO_BASE = `https://www.bilibili.com/video/${JP_VIDEO_BV}/`;

function defaultJpSections() {
  // 真实结构来自 B 站合集 BV1gM41127K6（16 个分 P，每 P 对应教材一个 section）
  const raw = [
    { unit: 1, p: 1,  label: 'Unit 1 · Section 1' },
    { unit: 1, p: 2,  label: 'Unit 1 · Section 2' },
    { unit: 2, p: 3,  label: 'Unit 2 · Section 1' },
    { unit: 2, p: 4,  label: 'Unit 2 · Section 2' },
    { unit: 3, p: 5,  label: 'Unit 3 · Section 1' },
    { unit: 3, p: 6,  label: 'Unit 3 · Section 2' },
    { unit: 4, p: 7,  label: 'Unit 4 · Section 1' },
    { unit: 4, p: 8,  label: 'Unit 4 · Section 2' },
    { unit: 5, p: 9,  label: 'Unit 5 · Section 1' },
    { unit: 5, p: 10, label: 'Unit 5 · Section 2' },
    { unit: 6, p: 11, label: 'Unit 6 · Section 1' },
    { unit: 6, p: 12, label: 'Unit 6 · Section 2' },
    { unit: 7, p: 13, label: 'Unit 7 · Section 1' },
    { unit: 7, p: 14, label: 'Unit 7 · Section 2' },
    { unit: 8, p: 15, label: 'Unit 8 · Section 1-5' },
    { unit: 8, p: 16, label: 'Unit 8 · Section 6-10' }
  ];
  return raw.map(r => ({
    id: uid(),
    unit: r.unit,
    p: r.p,
    label: r.label,
    note: '',
    video: JP_VIDEO_BASE + '?p=' + r.p
  }));
}

function ensureJp() {
  if (!state.jp) {
    const secs = defaultJpSections();
    state.jp = {
      sections: secs,
      done: {},
      reviews: {},
      assignedDay: null,
      currentTaskId: secs[0] ? secs[0].id : null
    };
    saveState();
  } else {
    // 迁移：旧占位数据（section 无 video 字段）→ 升级为真实 B 站分 P 结构
    if (state.jp.sections.length && !state.jp.sections[0].video) {
      const fresh = defaultJpSections();
      state.jp.sections = fresh;
      state.jp.done = {};
      state.jp.reviews = {};
      state.jp.misses = {};
      state.jp.currentTaskId = fresh[0].id;
      state.jp.assignedDay = null;
      saveState();
    }
  }
}

function jpOrderedSections() {
  return (state.jp.sections || []).slice().sort((a, b) => (a.unit - b.unit) || (a.id < b.id ? -1 : 1));
}

function dateAfter(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  const p = x => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const prevDayStr = ds => dateAfter(ds, -1);

function getTodayJpTask() {
  ensureJp();
  if (!state.jp.currentTaskId) return null;
  return state.jp.sections.find(s => s.id === state.jp.currentTaskId) || null;
}

// 每天 6:00 更新今日任务：前一天未完成→延续同一章节；已完成→推进下一章节
function rollJpDay() {
  ensureJp();
  const now = new Date();
  const today = todayStr();
  const mins = now.getHours() * 60 + now.getMinutes();
  const effDay = (state.jp.assignedDay === null) ? today : (mins >= 6 * 60 ? today : prevDayStr(today));
  if (state.jp.assignedDay === effDay) return; // 同日不重复处理

  const prevTask = state.jp.currentTaskId;
  const prevDone = prevTask && state.jp.done[prevTask];
  if (prevDone) {
    // 前一天已完成 → 推进到下一个未完成章节
    const next = jpOrderedSections().find(s => !state.jp.done[s.id] && s.id !== prevTask);
    state.jp.currentTaskId = next ? next.id : null;
  }
  // 未完成则 currentTaskId 保持不变 → 自动延续到新的一天
  state.jp.assignedDay = effDay;
  saveState();
  if (state.currentView === 'jp') renderJp();
  const t = getTodayJpTask();
  if (t) showToast('🗣️ 今日日语任务已更新：' + t.label);
  else showToast('🎉 全部章节已完成！');
}

function completeJpToday() {
  const task = getTodayJpTask();
  if (!task) return showToast('当前没有进行中的任务');
  const today = todayStr();
  state.jp.done[task.id] = { completedDate: today };
  // 生成艾宾浩斯复习计划
  state.jp.reviews[task.id] = EBBINGHAUS.map(d => ({ due: dateAfter(today, d), done: false }));
  saveState();
  renderJp();
  const next = jpOrderedSections().find(s => !state.jp.done[s.id] && s.id !== task.id);
  showToast(next ? `✅ 今日章节已完成，明日 6:00 进入：${next.label}` : '✅ 今日章节已完成，全部学完啦！');
}

function missJpToday() {
  const task = getTodayJpTask();
  if (!task) return showToast('当前没有进行中的任务');
  showToast(`❌ 未完成任务将延续到明天：${task.label}`);
  if (!state.jp.misses) state.jp.misses = {};
  state.jp.misses[task.id] = (state.jp.misses[task.id] || 0) + 1;
  saveState();
  renderJp();
}

function getDueJpReviews(today) {
  ensureJp();
  const out = [];
  jpOrderedSections().forEach(s => {
    const revs = state.jp.reviews[s.id];
    if (!revs) return;
    revs.forEach((r, i) => {
      if (!r.done && r.due === today) out.push({ sec: s, idx: i });
    });
  });
  return out;
}

function completeJpReview(secId, idx) {
  if (state.jp.reviews[secId] && state.jp.reviews[secId][idx]) {
    state.jp.reviews[secId][idx].done = true;
    saveState();
    renderJp();
    showToast('🔁 复习完成，已记录');
  }
}

function editJpSection(id) {
  const s = state.jp.sections.find(x => x.id === id);
  if (!s) return;
  const v = prompt('修改章节名（建议保留 "Unit X · Section Y" 以便排序）：', s.label);
  if (v && v.trim()) { s.label = v.trim(); saveState(); renderJp(); }
}

function editJpVideo(id) {
  const s = state.jp.sections.find(x => x.id === id);
  if (!s) return;
  const v = prompt('修改该章节的 B 站视频链接（可用 ?p= 指定分 P）：', s.video || '');
  if (v !== null) {
    s.video = v.trim();
    if (!s.video) delete s.video;
    saveState();
    renderJp();
  }
}

function deleteJpSection(id) {
  if (!confirm('确定删除该章节？')) return;
  state.jp.sections = state.jp.sections.filter(x => x.id !== id);
  delete state.jp.done[id];
  delete state.jp.reviews[id];
  if (state.jp.currentTaskId === id) {
    const nxt = jpOrderedSections().find(s => !state.jp.done[s.id]);
    state.jp.currentTaskId = nxt ? nxt.id : null;
  }
  saveState();
  renderJp();
}

function addJpSection() {
  const unit = prompt('属于第几个 Unit？（数字 1-8）', '1');
  if (!unit || !/^\d+$/.test(unit.trim())) return;
  const label = prompt('章节名称：', `Unit ${unit.trim()} · Section 新`);
  if (!label || !label.trim()) return;
  state.jp.sections.push({ id: uid(), unit: Number(unit.trim()), label: label.trim(), note: '', video: JP_VIDEO_BASE });
  saveState();
  renderJp();
}

function renderJp() {
  ensureJp();
  const task = getTodayJpTask();
  const today = todayStr();
  const todayDone = task && state.jp.done[task.id];

  const body = $('#jpTodayBody'), empty = $('#jpTodayEmpty');
  if (!task) {
    body.style.display = 'none';
    empty.style.display = 'block';
  } else {
    empty.style.display = 'none';
    body.style.display = 'block';
    $('#jpTaskUnit').textContent = 'Unit ' + task.unit;
    $('#jpTaskTitle').textContent = task.label.replace(/^Unit \d+ · /, '');
    $('#jpTaskNote').textContent = task.note || '';
    const vbtn = $('#jpVideoBtn');
    if (task.video) {
      vbtn.href = task.video;
      vbtn.style.display = 'block';
    } else {
      vbtn.style.display = 'none';
    }
    if (todayDone) {
      body.classList.add('completed');
      $('#jpDoneBtn').disabled = true;
      $('#jpMissBtn').disabled = true;
      $('#jpTaskStatus').textContent = '✅ 今日已完成，明日 6:00 更新下一章节';
    } else {
      body.classList.remove('completed');
      $('#jpDoneBtn').disabled = false;
      $('#jpMissBtn').disabled = false;
      $('#jpTaskStatus').textContent = '';
    }
  }

  // 今日复习
  const reviews = getDueJpReviews(today);
  const rList = $('#jpReviewList'), rEmpty = $('#jpReviewEmpty');
  rList.innerHTML = '';
  if (!reviews.length) {
    rEmpty.style.display = 'block';
  } else {
    rEmpty.style.display = 'none';
    reviews.forEach(r => {
      const el = document.createElement('div');
      el.className = 'jp-review-item';
      const vlink = r.sec.video ? ` <a class="jp-review-video" href="${r.sec.video}" target="_blank" rel="noopener" title="观看视频">📺</a>` : '';
      el.innerHTML = `<div class="jp-review-info"><span class="jp-review-unit">U${r.sec.unit}</span> ${escapeHtml(r.sec.label)}${vlink}</div>
        <button class="btn-secondary jp-review-done" data-id="${r.sec.id}" data-idx="${r.idx}">复习完成</button>`;
      rList.appendChild(el);
    });
    $$('#jpReviewList .jp-review-done').forEach(b => b.addEventListener('click', () => completeJpReview(b.dataset.id, Number(b.dataset.idx))));
  }

  // 进度
  const total = state.jp.sections.length;
  const doneCount = Object.keys(state.jp.done).length;
  $('#jpProgress').textContent = total
    ? `进度：${doneCount} / ${total} 个章节已完成（${Math.round(doneCount / total * 100)}%）`
    : '暂无章节，请在下方添加';

  // 章节管理列表
  const sl = $('#jpSectionList');
  sl.innerHTML = '';
  jpOrderedSections().forEach(s => {
    const isCur = s.id === state.jp.currentTaskId;
    const isDone = !!state.jp.done[s.id];
    const el = document.createElement('div');
    el.className = 'jp-sec-item' + (isCur ? ' current' : '') + (isDone ? ' done' : '');
    el.innerHTML = `<div class="jp-sec-info"><span class="jp-sec-unit">U${s.unit}</span> <span class="jp-sec-label">${escapeHtml(s.label)}</span> ${s.video ? `<a class="jp-sec-video" href="${s.video}" target="_blank" rel="noopener" title="打开视频">🔗</a>` : ''} ${isDone ? '<span class="jp-sec-badge">✓</span>' : (isCur ? '<span class="jp-sec-badge cur">当前</span>' : '')}</div>
      <div class="jp-sec-actions">
        <button class="jp-sec-edit" data-id="${s.id}">改名</button>
        <button class="jp-sec-link" data-id="${s.id}">链接</button>
        <button class="jp-sec-del" data-id="${s.id}">删</button>
      </div>`;
    sl.appendChild(el);
  });
  $$('#jpSectionList .jp-sec-edit').forEach(b => b.addEventListener('click', () => editJpSection(b.dataset.id)));
  $$('#jpSectionList .jp-sec-link').forEach(b => b.addEventListener('click', () => editJpVideo(b.dataset.id)));
  $$('#jpSectionList .jp-sec-del').forEach(b => b.addEventListener('click', () => deleteJpSection(b.dataset.id)));
}

// ===================== 演示数据（首次注入，模拟运行新功能） =====================
function offsetDateStr(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function seedDemoData() {
  if (state.demoSeeded) return;

  const d3 = offsetDateStr(-3), d2 = offsetDateStr(-2), d1 = offsetDateStr(-1);
  const tomorrow = offsetDateStr(1), today = todayStr();

  // 3天前：全部完成 → 淡绿色
  state.tasks.push(
    { id: uid(), text: '写周报（演示）', priority: 'high', status: 'done', date: d3 },
    { id: uid(), text: '健身 45 分钟（演示）', priority: 'medium', status: 'done', date: d3 }
  );
  // 2天前：存在放弃任务 → 黄色
  state.tasks.push(
    { id: uid(), text: '整理房间（演示）', priority: 'medium', status: 'done', date: d2 },
    { id: uid(), text: '读书 30 页（演示）', priority: 'low', status: 'abandoned', date: d2 }
  );
  // 昨天：未全部完成 → 淡红色
  state.tasks.push(
    { id: uid(), text: '背 50 个单词（演示）', priority: 'high', status: 'done', date: d1 },
    { id: uid(), text: '剪辑视频（演示）', priority: 'medium', status: 'pending', date: d1 }
  );

  // 今日日程：将被自动导入每日计划
  if (!state.events[today]) state.events[today] = [];
  state.events[today].push({ id: uid(), text: '晨跑 30 分钟（演示日程）' });

  // 明日日程：演示未来日期"新增日程"，明天到来时自动进入计划
  if (!state.events[tomorrow]) state.events[tomorrow] = [];
  state.events[tomorrow].push({ id: uid(), text: '项目复盘会（演示日程）' });

  state.demoSeeded = true;
  saveState();
}

// ===================== 初始化 =====================
function updateHeaderDate() {
  const now = new Date();
  $('#headerDate').textContent = fmtDate(now);
  $('#headerWeekday').textContent = fmtWeekday(now);
  $('#moneyDate').textContent = `${now.getMonth() + 1}月${now.getDate()}日 今日`;
}

async function init() {
  updateHeaderDate();
  setInterval(updateHeaderDate, 60000);

  // 启动先从云端拉取共享数据（单人匿名）
  await cloudLoad();

  migrateData();
  ensureJp();
  seedDemoData();
  importTodayEvents();
  startDailyTimers();

  // 确保示例关系：第一篇笔记链接到第二篇
  const welcome = state.notes.find(n => n.title === '欢迎使用突发奇想');
  const about = state.notes.find(n => n.title === '关于双链笔记');
  if (welcome && about && !getNoteLinks(welcome.content).includes(about.id)) {
    welcome.content = `这是一篇示例笔记，点击上方「关联笔记」可以链接到其他笔记。<a href="#" class="note-link" data-id="${about.id}">🔗 ${escapeHtml(about.title)}</a>`;
    saveState();
  }

  initGraph();
  setupGraphEvents();
  switchView(state.currentView || 'plan');

  const sb = $('#syncBtn');
  if (sb) sb.addEventListener('click', manualSync);
}

// 窗口大小变化时重绘
window.addEventListener('resize', () => {
  if (state.currentView === 'graph') {
    const canvas = $('#graphCanvas');
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * Math.min(window.devicePixelRatio, 2);
    canvas.height = rect.height * Math.min(window.devicePixelRatio, 2);
  }
});

// 防止移动端双击缩放
let lastTouchEnd = 0;
document.addEventListener('touchend', e => {
  const now = Date.now();
  if (now - lastTouchEnd <= 300) e.preventDefault();
  lastTouchEnd = now;
}, false);

init().catch(e => console.error('init error', e));





