/* ============================================================================
   KHARCHA MANAGER — Luxury Editorial & 3D Digital Financial Journal Logic
   "Every Rupee Has a Story."

   Preserves 100% backward-compatibility with existing data key:
     kharcha_manager_data_v1 (never overwritten or lost!)
   New separate keys for optional local Vault accounts:
     kharcha_manager_users_v1 / kharcha_manager_session_v1
   ============================================================================ */

'use strict';

/* ----------------------------------------------------------------------------
   1. CONFIGURATION & CONSTANTS
   ---------------------------------------------------------------------------- */
const STORAGE_KEY = 'kharcha_manager_data_v1';
const USERS_KEY = 'kharcha_manager_users_v1';
const SESSION_KEY = 'kharcha_manager_session_v1';

const CATEGORIES = [
  { id: 'Food',          icon: '🍜', color: '#FF7135' },
  { id: 'Travel',        icon: '🧭', color: '#8274E8' },
  { id: 'Shopping',      icon: '🛍️', color: '#f59e0b' },
  { id: 'Education',     icon: '📚', color: '#39B982' },
  { id: 'Entertainment', icon: '🎬', color: '#ec4899' },
  { id: 'Bills',         icon: '⚡', color: '#38bdf8' },
  { id: 'Health',        icon: '💊', color: '#22c55e' },
  { id: 'Other',         icon: '📌', color: '#94a3b8' },
];

const INCOME_EXTRA_CATEGORIES = [
  { id: 'Salary',    icon: '💼', color: '#39B982' },
  { id: 'Freelance', icon: '✨', color: '#8274E8' },
];

const CURRENCY_META = {
  INR: { symbol: '₹', locale: 'en-IN' },
  USD: { symbol: '$', locale: 'en-US' },
  EUR: { symbol: '€', locale: 'de-DE' },
  GBP: { symbol: '£', locale: 'en-GB' },
};

const BOOK_TOTAL_PAGES = 5;

/* ----------------------------------------------------------------------------
   2. APPLICATION STATE & LOCALSTORAGE PERSISTENCE
   ---------------------------------------------------------------------------- */
function createEmptyState() {
  return {
    transactions: [],
    budgets: { monthly: 0, categories: {} },
    savingsGoals: [],
    journalEntries: [],
    noSpendChallenge: { active: false, targetDays: 7, startDate: null, checkedDates: [] },
    settings: { currency: 'INR', userName: 'Explorer', reducedMotion: false },
  };
}

let state = createEmptyState();
let currentPage = 'home';
let currentBookPage = 0; // 0..4 (number of flipped leaves)
let analyticsRange = '6';
let calendarCursor = new Date();
let selectedCalendarDate = getTodayISO();
let confirmCallback = null;
let authMode = 'login'; // 'login' | 'signup'
const chartInstances = {};

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) { state = createEmptyState(); return state; }
    const parsed = JSON.parse(raw);
    const defaults = createEmptyState();
    state = {
      ...defaults,
      ...parsed,
      budgets: {
        ...defaults.budgets,
        ...(parsed.budgets || {}),
        categories: { ...((parsed.budgets && parsed.budgets.categories) || {}) },
      },
      noSpendChallenge: {
        ...defaults.noSpendChallenge,
        ...(parsed.noSpendChallenge || {}),
        checkedDates: Array.isArray(parsed.noSpendChallenge?.checkedDates)
          ? parsed.noSpendChallenge.checkedDates
          : [],
      },
      settings: { ...defaults.settings, ...(parsed.settings || {}) },
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      savingsGoals: Array.isArray(parsed.savingsGoals) ? parsed.savingsGoals : [],
      journalEntries: Array.isArray(parsed.journalEntries) ? parsed.journalEntries : [],
    };
  } catch (err) {
    console.warn('Could not load saved data:', err);
    state = createEmptyState();
  }
  return state;
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Failed to save data:', err);
    showToast('Could not save data (storage may be full).', 'error');
  }
}

/* ----------------------------------------------------------------------------
   3. HELPER UTILITIES
   ---------------------------------------------------------------------------- */
function generateId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function getTodayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getCurrentMonthISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getDateOffsetISO(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getCurrencyInfo() {
  return CURRENCY_META[state.settings.currency] || CURRENCY_META.INR;
}

function formatCurrency(value, showDecimals = false) {
  const { symbol, locale } = getCurrencyInfo();
  const num = Number(value) || 0;
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString(locale, {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : (Number.isInteger(abs) ? 0 : 2),
  });
  return `${num < 0 ? '-' : ''}${symbol}${formatted}`;
}

function formatDatePretty(isoDate) {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatMonthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, 1);
  return dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

function getCategoryMeta(catName) {
  return (
    CATEGORIES.find((c) => c.id === catName) ||
    INCOME_EXTRA_CATEGORIES.find((c) => c.id === catName) ||
    CATEGORIES[CATEGORIES.length - 1]
  );
}

function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, type = 'info') {
  const stack = document.getElementById('toastStack');
  if (!stack) return;
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  stack.appendChild(toast);
  setTimeout(() => {
    toast.style.transition = 'opacity 0.3s, transform 0.3s';
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    setTimeout(() => toast.remove(), 320);
  }, 2900);
}

function animateCounter(el, targetValue) {
  if (!el) return;
  if (state.settings.reducedMotion) {
    el.textContent = formatCurrency(targetValue);
    return;
  }
  const startValue = Number(el.dataset.value || 0);
  const endValue = Number(targetValue) || 0;
  el.dataset.value = String(endValue);
  if (Math.abs(endValue - startValue) < 0.01) {
    el.textContent = formatCurrency(endValue);
    return;
  }
  const duration = 640;
  const startTime = performance.now();
  function frame(now) {
    const p = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - p, 4);
    el.textContent = formatCurrency(startValue + (endValue - startValue) * eased);
    if (p < 1) requestAnimationFrame(frame);
    else el.textContent = formatCurrency(endValue);
  }
  requestAnimationFrame(frame);
}

function openConfirmDialog(titleHtml, message, okLabel, onConfirm) {
  document.getElementById('confirmTitle').innerHTML = titleHtml;
  document.getElementById('confirmMessage').textContent = message;
  document.getElementById('confirmOkBtn').textContent = okLabel || 'Yes, Continue';
  confirmCallback = onConfirm;
  document.getElementById('confirmModal').hidden = false;
}

/* ----------------------------------------------------------------------------
   4. LUXURY 3D AUTHENTICATION VAULT (Local SHA-256 Auth + Guest Mode)
   ---------------------------------------------------------------------------- */
async function hashPasscode(text) {
  if (window.crypto && window.crypto.subtle) {
    const data = new TextEncoder().encode(`kharcha_salt_v1:${text}`);
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Simple fallback for insecure file:// contexts where SubtleCrypto may be disabled
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fb_${(h >>> 0).toString(16)}`;
}

function loadUsers() {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY) || '[]');
  } catch { return []; }
}

function saveUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function getSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
  } catch { return null; }
}

function setSession(session) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
  updateVaultHeaderBadge();
}

function updateVaultHeaderBadge() {
  const label = document.getElementById('headerVaultLabel');
  if (!label) return;
  const sess = getSession();
  if (sess && sess.mode === 'account') {
    label.textContent = sess.name.split(' ')[0];
  } else {
    label.textContent = 'Vault';
  }
}

function setAuthMode(mode) {
  authMode = mode;
  const tabs = document.querySelector('.auth-tabs');
  tabs?.classList.toggle('signup-mode', mode === 'signup');
  document.querySelectorAll('[data-auth-mode]').forEach((btn) => {
    const active = btn.dataset.authMode === mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.getElementById('authNameWrap').hidden = mode !== 'signup';
  document.getElementById('authCardTitle').innerHTML = mode === 'signup' ? 'Create your <em>vault</em>' : 'Welcome <em>back</em>';
  document.getElementById('authSubmitBtn').textContent = mode === 'signup' ? 'Create Vault & Enter →' : 'Unlock Journal →';
  document.getElementById('authError').hidden = true;
}

function openAuthVault() {
  const vault = document.getElementById('authVault');
  if (!vault) return;
  vault.hidden = false;
  document.body.classList.add('vault-open');
  if (window.KharchaAuthScene) window.KharchaAuthScene.start('authThreeCanvas');
}

function closeAuthVault() {
  const vault = document.getElementById('authVault');
  if (!vault) return;
  vault.hidden = true;
  document.body.classList.remove('vault-open');
  if (window.KharchaAuthScene) window.KharchaAuthScene.stop();
}

function setupAuthVault() {
  document.querySelectorAll('[data-auth-mode]').forEach((btn) => {
    btn.addEventListener('click', () => setAuthMode(btn.dataset.authMode));
  });

  document.getElementById('authGuestBtn').addEventListener('click', () => {
    setSession({ mode: 'guest', name: state.settings.userName || 'Explorer', at: Date.now() });
    closeAuthVault();
    showToast('Welcome to Kharcha Manager!', 'success');
  });

  document.getElementById('headerVaultBtn').addEventListener('click', openAuthVault);
  document.getElementById('settingsOpenVaultBtn')?.addEventListener('click', openAuthVault);
  document.getElementById('authCloseBtn')?.addEventListener('click', () => {
    if (!getSession()) setSession({ mode: 'guest', name: state.settings.userName || 'Explorer', at: Date.now() });
    closeAuthVault();
  });

  document.getElementById('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('authError');
    const name = document.getElementById('authName').value.trim();
    const email = document.getElementById('authEmail').value.trim().toLowerCase();
    const password = document.getElementById('authPassword').value;

    if (!email || !email.includes('@')) {
      err.textContent = 'Please enter a valid email address.';
      err.hidden = false;
      return;
    }
    if (password.length < 6) {
      err.textContent = 'Passcode must be at least 6 characters.';
      err.hidden = false;
      return;
    }

    const users = loadUsers();
    const hash = await hashPasscode(password);

    if (authMode === 'signup') {
      if (!name) {
        err.textContent = 'Please enter your name for the ledger cover.';
        err.hidden = false;
        return;
      }
      if (users.some((u) => u.email === email)) {
        err.textContent = 'An account with this email already exists. Switch to Sign In.';
        err.hidden = false;
        return;
      }
      users.push({ id: generateId('usr'), name, email, hash, createdAt: Date.now() });
      saveUsers(users);
      state.settings.userName = name;
      saveData();
      setSession({ mode: 'account', name, email, at: Date.now() });
      closeAuthVault();
      updateDashboard();
      showToast(`Vault created! Welcome, ${name}.`, 'success');
    } else {
      const user = users.find((u) => u.email === email);
      if (!user || user.hash !== hash) {
        err.textContent = 'Incorrect email or passcode. Create an account or continue as guest.';
        err.hidden = false;
        return;
      }
      state.settings.userName = user.name;
      saveData();
      setSession({ mode: 'account', name: user.name, email: user.email, at: Date.now() });
      closeAuthVault();
      updateDashboard();
      showToast(`Welcome back, ${user.name}!`, 'success');
    }
    e.target.reset();
    err.hidden = true;
  });

  updateVaultHeaderBadge();
}

/* ----------------------------------------------------------------------------
   5. FINANCIAL CALCULATION ENGINE (100% Real Data)
   ---------------------------------------------------------------------------- */
function calculateIncome(list = state.transactions) {
  return list.filter((t) => t.type === 'income').reduce((sum, t) => sum + Number(t.amount || 0), 0);
}

function calculateExpenses(list = state.transactions) {
  return list.filter((t) => t.type === 'expense').reduce((sum, t) => sum + Number(t.amount || 0), 0);
}

function calculateBalance(list = state.transactions) {
  return calculateIncome(list) - calculateExpenses(list);
}

function calculateSavings() {
  return Math.max(0, calculateBalance());
}

function getTransactionsForMonth(ym) {
  return state.transactions.filter((t) => t.date && t.date.startsWith(ym));
}

function getCategoryTotals(list, type = 'expense') {
  const map = {};
  list.filter((t) => t.type === type).forEach((t) => {
    map[t.category] = (map[t.category] || 0) + Number(t.amount || 0);
  });
  return map;
}

function getPreviousMonthISO(ym) {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y, m - 2, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

function calculateInsights() {
  const expenses = state.transactions.filter((t) => t.type === 'expense');
  const incomeTotal = calculateIncome();
  const expenseTotal = calculateExpenses();
  if (state.transactions.length === 0) return { hasData: false };

  const catTotals = getCategoryTotals(state.transactions, 'expense');
  const catEntries = Object.entries(catTotals).sort((a, b) => b[1] - a[1]);
  const highestCat = catEntries[0] || null;
  const lowestCat = catEntries.length > 1 ? catEntries[catEntries.length - 1] : catEntries[0] || null;

  const uniqueDays = new Set(expenses.map((e) => e.date)).size;
  const dailyAvg = uniqueDays > 0 ? expenseTotal / uniqueDays : 0;
  const uniqueMonths = new Set(state.transactions.map((t) => (t.date || '').slice(0, 7)).filter(Boolean)).size;
  const monthlyAvg = uniqueMonths > 0 ? expenseTotal / uniqueMonths : 0;

  const thisMonth = getCurrentMonthISO();
  const prevMonth = getPreviousMonthISO(thisMonth);
  const thisMonthTx = getTransactionsForMonth(thisMonth);
  const prevMonthTx = getTransactionsForMonth(prevMonth);
  const thisExp = calculateExpenses(thisMonthTx);
  const prevExp = calculateExpenses(prevMonthTx);

  let comparisonText = 'Add entries next month to unlock month-over-month comparisons.';
  if (prevExp > 0) {
    const diffPct = Math.round(((thisExp - prevExp) / prevExp) * 100);
    comparisonText = diffPct > 0
      ? `Overall spending is up ${diffPct}% compared to last month.`
      : diffPct < 0
      ? `Nice discipline! Overall spending decreased by ${Math.abs(diffPct)}% compared to last month.`
      : 'Your spending matches last month almost to the rupee.';

    const curCats = getCategoryTotals(thisMonthTx, 'expense');
    const prevCats = getCategoryTotals(prevMonthTx, 'expense');
    let bestShift = null;
    Object.keys({ ...curCats, ...prevCats }).forEach((cat) => {
      const p = prevCats[cat] || 0;
      const c = curCats[cat] || 0;
      if (p > 0 && c !== p) {
        const pct = Math.round(((c - p) / p) * 100);
        if (!bestShift || Math.abs(pct) > Math.abs(bestShift.pct)) bestShift = { cat, pct, cur: c, prev: p };
      }
    });
    if (bestShift) {
      if (bestShift.cur === 0 && bestShift.prev > 0) {
        comparisonText = `No ${bestShift.cat} spending yet this month (was ${formatCurrency(bestShift.prev)} last month).`;
      } else if (bestShift.pct > 0) {
        comparisonText = `You spent ${bestShift.pct}% more on ${bestShift.cat} this month compared to last month.`;
      } else {
        comparisonText = `Your ${bestShift.cat} expenses decreased by ${Math.abs(bestShift.pct)}% compared to last month.`;
      }
    }
  } else if (thisExp > 0) {
    comparisonText = `You've spent ${formatCurrency(thisExp)} so far this month across ${thisMonthTx.filter((t) => t.type === 'expense').length} expense entries.`;
  }

  return {
    hasData: true,
    highestCat,
    lowestCat,
    dailyAvg,
    monthlyAvg,
    comparisonText,
    pctSpent: incomeTotal > 0 ? Math.round((expenseTotal / incomeTotal) * 100) : null,
    savingsRate: incomeTotal > 0 ? Math.round(((incomeTotal - expenseTotal) / incomeTotal) * 100) : 0,
  };
}

function calculateWeeklyRecap() {
  const startISO = getDateOffsetISO(6);
  const endISO = getTodayISO();
  const weekTx = state.transactions.filter((t) => t.date >= startISO && t.date <= endISO);
  const income = calculateIncome(weekTx);
  const expenses = calculateExpenses(weekTx);
  const expList = weekTx.filter((t) => t.type === 'expense');
  const biggest = expList.length > 0 ? expList.reduce((m, t) => (Number(t.amount) > Number(m.amount) ? t : m), expList[0]) : null;
  const catCounts = {};
  const catAmounts = {};
  // Prefer expense categories so "Most-Used Category" highlights spending habits instead of Salary
  const catSource = expList.length > 0 ? expList : weekTx;
  catSource.forEach((t) => {
    catCounts[t.category] = (catCounts[t.category] || 0) + 1;
    catAmounts[t.category] = (catAmounts[t.category] || 0) + Number(t.amount || 0);
  });
  const topUsed = Object.entries(catCounts).sort((a, b) => b[1] - a[1] || (catAmounts[b[0]] || 0) - (catAmounts[a[0]] || 0))[0] || null;
  return { startISO, endISO, income, expenses, savings: income - expenses, biggest, topUsed, count: weekTx.length };
}

function calculateSpendingPersonality() {
  const income = calculateIncome();
  const totalExp = calculateExpenses();
  if (state.transactions.length < 2) {
    return {
      emoji: '🌱',
      title: 'Story Just Beginning',
      desc: 'Log a few income and expense entries to unlock your fun spending personality badge!',
    };
  }
  const savingsRate = income > 0 ? ((income - totalExp) / income) * 100 : 0;
  const topEntry = Object.entries(getCategoryTotals(state.transactions, 'expense')).sort((a, b) => b[1] - a[1])[0];
  if (savingsRate >= 45 && income > 0) {
    return {
      emoji: '🦉',
      title: 'Smart Saver',
      desc: `You keep roughly ${Math.round(savingsRate)}% of your income unspent. Calm, intentional, and future-ready!`,
    };
  }
  if (topEntry) {
    const [topCat, topAmt] = topEntry;
    const share = totalExp > 0 ? Math.round((topAmt / totalExp) * 100) : 0;
    if (topCat === 'Food' && share >= 28) return { emoji: '🍜', title: 'Food Lover', desc: `${share}% of your spending fuels delicious meals and chai breaks.` };
    if (topCat === 'Travel' && share >= 24) return { emoji: '🧭', title: 'Travel Enthusiast', desc: `${share}% of your expenses go toward journeys and making memories.` };
    if (topCat === 'Shopping' && share >= 26) return { emoji: '🛍️', title: 'Curated Shopper', desc: `${share}% of your spending goes into essentials and curated finds.` };
    if (topCat === 'Education' && share >= 22) return { emoji: '📚', title: 'Knowledge Investor', desc: `${share}% of your outflow goes straight into books and growth.` };
  }
  return { emoji: '⚖️', title: 'Balanced Spender', desc: 'Your spending spreads evenly across categories—no single habit dominates your ledger.' };
}

/* ----------------------------------------------------------------------------
   6. CRUD FUNCTIONS
   ---------------------------------------------------------------------------- */
function addTransaction(data) {
  const tx = {
    id: generateId('tx'),
    title: data.title.trim(),
    amount: Number(data.amount),
    type: data.type === 'income' ? 'income' : 'expense',
    category: data.category || 'Other',
    date: data.date || getTodayISO(),
    description: (data.description || '').trim(),
    paymentMethod: data.paymentMethod || 'UPI',
    createdAt: Date.now(),
  };
  state.transactions.unshift(tx);
  saveData();
  updateDashboard();
  return tx;
}

function editTransaction(id, updates) {
  const idx = state.transactions.findIndex((t) => t.id === id);
  if (idx === -1) return null;
  state.transactions[idx] = {
    ...state.transactions[idx],
    ...updates,
    amount: Number(updates.amount),
    title: updates.title.trim(),
    description: (updates.description || '').trim(),
  };
  saveData();
  updateDashboard();
  return state.transactions[idx];
}

function deleteTransaction(id) {
  const target = state.transactions.find((t) => t.id === id);
  if (!target) return;
  openConfirmDialog(
    'Delete <em>Transaction?</em>',
    `Remove "${target.title}" (${formatCurrency(target.amount)}) from your ledger? This cannot be undone.`,
    'Delete Entry',
    () => {
      state.transactions = state.transactions.filter((t) => t.id !== id);
      saveData();
      updateDashboard();
      showToast('Transaction removed.', 'info');
    }
  );
}

function saveMonthlyBudget(amount) {
  state.budgets.monthly = Math.max(0, Number(amount) || 0);
  saveData();
  renderBudgetPage();
  renderBookPages();
  showToast('Monthly budget updated!', 'success');
}

function saveCategoryBudget(category, limit) {
  state.budgets.categories[category] = Number(limit);
  saveData();
  renderBudgetPage();
  showToast(`${category} budget saved!`, 'success');
}

function deleteCategoryBudget(category) {
  delete state.budgets.categories[category];
  saveData();
  renderBudgetPage();
  showToast(`${category} budget removed.`, 'info');
}

function addSavingsGoal(data) {
  const goal = {
    id: generateId('goal'),
    name: data.name.trim(),
    targetAmount: Number(data.targetAmount),
    savedAmount: Math.max(0, Number(data.savedAmount) || 0),
    deadline: data.deadline || '',
    note: (data.note || '').trim(),
    createdAt: Date.now(),
  };
  state.savingsGoals.unshift(goal);
  saveData();
  updateDashboard();
  return goal;
}

function updateSavingsGoal(id, updates) {
  const idx = state.savingsGoals.findIndex((g) => g.id === id);
  if (idx === -1) return;
  state.savingsGoals[idx] = { ...state.savingsGoals[idx], ...updates };
  saveData();
  updateDashboard();
}

function updateGoalContribution(id, delta) {
  const goal = state.savingsGoals.find((g) => g.id === id);
  if (!goal) return;
  const current = Number(goal.savedAmount) || 0;
  const next = Math.max(0, current + Number(delta));
  const clampedWithdraw = delta < 0 && current + Number(delta) < 0;
  goal.savedAmount = next;
  saveData();
  updateDashboard();
  if (clampedWithdraw) {
    showToast(`Withdrew ${formatCurrency(current)} (balance reached ${formatCurrency(0)}).`, 'info');
  } else {
    showToast(
      goal.savedAmount >= goal.targetAmount && delta > 0
        ? `🎉 Milestone reached for "${goal.name}"!`
        : delta > 0 ? 'Savings contribution added!' : 'Amount withdrawn from goal.',
      'success'
    );
  }
}

function deleteSavingsGoal(id) {
  const goal = state.savingsGoals.find((g) => g.id === id);
  if (!goal) return;
  openConfirmDialog(
    'Delete <em>Savings Goal?</em>',
    `Remove "${goal.name}" from your savings chapter?`,
    'Delete Goal',
    () => {
      state.savingsGoals = state.savingsGoals.filter((g) => g.id !== id);
      saveData();
      updateDashboard();
      showToast('Savings goal deleted.', 'info');
    }
  );
}

/* ----------------------------------------------------------------------------
   7. REBUILT MULTI-LEAF 3D DIGITAL FINANCIAL BOOK
   Each physical leaf has a real FRONT & BACK printed face and turns in 3D!
   ---------------------------------------------------------------------------- */
function isBookOpen() {
  return document.getElementById('book3d')?.dataset.state === 'open';
}

function openBook() {
  const book = document.getElementById('book3d');
  const scene = document.getElementById('bookScene');
  if (!book || isBookOpen()) return;
  book.dataset.state = 'open';
  scene.classList.add('is-open');
  document.getElementById('bookControls').hidden = false;
  document.getElementById('bookHint').hidden = true;
  document.getElementById('heroToggleBookBtn').textContent = 'Close Financial Book';
  renderBookPages();
  syncBookLeafStates();
  // Gently ensure the open spread & page controls sit cleanly below the sticky navbar
  const wrapper = document.querySelector('.book-stage-wrapper');
  if (wrapper) {
    const rect = wrapper.getBoundingClientRect();
    if (rect.top < 84) {
      const targetY = Math.max(0, window.scrollY + rect.top - 96);
      window.scrollTo({ top: targetY, behavior: 'smooth' });
    }
  }
}

function closeBook() {
  const book = document.getElementById('book3d');
  const scene = document.getElementById('bookScene');
  if (!book || !isBookOpen()) return;
  book.dataset.state = 'closed';
  scene.classList.remove('is-open');
  document.getElementById('bookControls').hidden = true;
  document.getElementById('bookHint').hidden = false;
  document.getElementById('heroToggleBookBtn').textContent = 'Open Financial Book';
  // Fold all turned leaves cleanly back inside the closed cover
  currentBookPage = 0;
  syncBookLeafStates();
}

function goToBookPage(nextIndex) {
  const clamped = Math.max(0, Math.min(BOOK_TOTAL_PAGES - 1, nextIndex));
  if (clamped === currentBookPage && isBookOpen()) return;
  currentBookPage = clamped;
  syncBookLeafStates();
  updateBookControlsUI();
}

/**
 * Updates `.is-flipped` and 3D `z-index` on all 5 real stacked leaves so
 * flipping pages behaves just like turning thick physical paper!
 */
function syncBookLeafStates() {
  const open = isBookOpen();
  const frontCover = document.getElementById('bookFrontCover');
  const leaves = document.querySelectorAll('.book-leaf');

  if (frontCover) {
    // Behind flipped leaves when open, solidly in front of all leaves when closed
    frontCover.style.zIndex = open ? '1' : '60';
  }

  leaves.forEach((leaf, idx) => {
    const flipped = idx < currentBookPage;
    leaf.classList.toggle('is-flipped', flipped);
    leaf.classList.toggle('is-active-right', open && idx === currentBookPage);
    leaf.classList.toggle('is-active-left', open && idx === currentBookPage - 1);
    // Flipped leaves stack highest-index-on-top on the LEFT (above cover at 1);
    // Unflipped leaves stack lowest-index-on-top on the RIGHT (below cover at 60 when closed)
    leaf.style.zIndex = flipped ? String(10 + idx) : String(40 - idx);
  });
  updateBookControlsUI();
}

function updateBookControlsUI() {
  const indicator = document.getElementById('bookPageIndicator');
  const prevBtn = document.getElementById('bookPrevBtn');
  const nextBtn = document.getElementById('bookNextBtn');
  if (indicator) indicator.textContent = `0${currentBookPage + 1} / 0${BOOK_TOTAL_PAGES}`;
  if (prevBtn) prevBtn.disabled = currentBookPage === 0;
  if (nextBtn) nextBtn.disabled = currentBookPage === BOOK_TOTAL_PAGES - 1;
  document.querySelectorAll('.book-tab').forEach((tab) => {
    tab.classList.toggle('active', Number(tab.dataset.bookPage) === currentBookPage);
  });
}

function buildEditorialBackFace(chapterNum, titleHtml, note, quote, entriesCount) {
  return `
    <div class="paper-sheet paper-left">
      <div>
        <div class="paper-head">
          <span class="paper-chapter">${chapterNum}</span>
          <span class="paper-num">LEFT FOLIO</span>
        </div>
        <h3 class="paper-title" style="font-size:1.9rem; margin-top:16px;">${titleHtml}</h3>
        <p class="paper-sub" style="font-size:0.86rem; line-height:1.58; margin-top:10px;">${note}</p>
        <div class="paper-stat" style="margin-top:20px; border-left:3px solid #FF7135;">
          <span>Journal Keeper</span>
          <strong style="font-family:var(--font-serif); font-size:1.15rem;">${escapeHTML(state.settings.userName || 'Explorer')}</strong>
        </div>
        <p class="paper-quote">${quote}</p>
      </div>
      <div class="paper-foot">
        <span>KHARCHA MANAGER</span>
        <span>${entriesCount} ENTRIES</span>
      </div>
    </div>`;
}

/**
 * renderBookPages(): Generates & updates ALL 5 physical 3D leaves with real
 * front (interactive data) and back (editorial chapter title) printed faces!
 */
function renderBookPages() {
  const stack = document.getElementById('bookLeavesStack');
  if (!stack) return;

  const owner = state.settings.userName || 'Explorer';
  const coverStamp = document.getElementById('coverOwnerStamp');
  const bookplateOwner = document.getElementById('bookplateOwner');
  if (coverStamp) coverStamp.textContent = owner.toUpperCase().slice(0, 18);
  if (bookplateOwner) bookplateOwner.textContent = owner;

  const income = calculateIncome();
  const expenses = calculateExpenses();
  const balance = calculateBalance();
  const savings = calculateSavings();
  const savRate = income > 0 ? Math.round(((income - expenses) / income) * 100) : 0;
  const thisMonth = getCurrentMonthISO();
  const monthTx = getTransactionsForMonth(thisMonth);
  const mInc = calculateIncome(monthTx);
  const mExp = calculateExpenses(monthTx);
  const totalCount = state.transactions.length;

  // Leaf 0 Front: Chapter 01 — Financial Overview
  const p1Front = `
    <div class="paper-sheet paper-right">
      <div>
        <div class="paper-head">
          <span class="paper-chapter">Chapter I • Overview</span>
          <span class="paper-num">01 / 05</span>
        </div>
        <h3 class="paper-title">Live <em>Totals</em></h3>
        <div class="paper-stat-grid">
          <div class="paper-stat"><span>Total Balance</span><strong>${formatCurrency(balance)}</strong></div>
          <div class="paper-stat pos"><span>Total Income</span><strong>${formatCurrency(income)}</strong></div>
          <div class="paper-stat neg"><span>Total Expenses</span><strong>${formatCurrency(expenses)}</strong></div>
          <div class="paper-stat purp"><span>Total Savings</span><strong>${formatCurrency(savings)}</strong></div>
        </div>
        <div class="paper-stat">
          <div style="display:flex; justify-content:space-between; font-size:0.72rem; font-weight:700;">
            <span>Savings Rate</span><span>${Math.max(0, savRate)}%</span>
          </div>
          <div class="paper-mini-bar"><span style="width:${Math.max(0, Math.min(100, savRate))}%; background:#39B982;"></span></div>
        </div>
        <button type="button" class="btn btn-accent btn-sm" style="width:100%; margin-top:14px;" data-book-action="addTx">+ Write New Transaction</button>
      </div>
      <div class="paper-foot">
        <span>Updated live</span>
        <button type="button" class="link-btn-dark" style="font-size:0.65rem;" data-book-turn="1">Turn Leaf →</button>
      </div>
    </div>`;

  // Leaf 1 Front: Chapter 02 — Daily Expenses
  const recentExp = [...state.transactions]
    .filter((t) => t.type === 'expense')
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .slice(0, 4);
  const p2Front = `
    <div class="paper-sheet paper-right">
      <div>
        <div class="paper-head">
          <span class="paper-chapter">Chapter II • Daily Log</span>
          <span class="paper-num">02 / 05</span>
        </div>
        <h3 class="paper-title">Daily <em>Expenses</em></h3>
        ${
          recentExp.length === 0
            ? `<div class="paper-empty">No expenses written yet. Jot one right below!</div>`
            : `<div class="paper-list">${recentExp
                .map(
                  (t) => `
                  <div class="paper-row">
                    <div>
                      <strong>${getCategoryMeta(t.category).icon} ${escapeHTML(t.title)}</strong>
                      <small>${formatDatePretty(t.date)} • ${escapeHTML(t.paymentMethod)}</small>
                    </div>
                    <span class="amt amt-expense">-${formatCurrency(t.amount)}</span>
                  </div>`
                )
                .join('')}</div>`
        }
        <form class="paper-inline-form" id="bookQuickExpForm">
          <input type="text" id="bqeTitle" placeholder="Quick expense..." required maxlength="50" />
          <input type="number" id="bqeAmount" placeholder="₹" min="1" step="0.01" required />
          <button type="submit" class="btn btn-accent btn-sm" style="padding:7px 11px;">+</button>
        </form>
      </div>
      <div class="paper-foot">
        <button type="button" class="link-btn-dark" style="font-size:0.65rem;" data-book-turn="0">← Overview</button>
        <button type="button" class="link-btn-dark" style="font-size:0.65rem;" data-book-turn="2">Monthly →</button>
      </div>
    </div>`;

  // Leaf 2 Front: Chapter 03 — Monthly Report
  const pctSpent = mInc > 0 ? Math.min(100, Math.round((mExp / mInc) * 100)) : 0;
  const mBudget = state.budgets.monthly;
  const budgetPct = mBudget > 0 ? Math.min(100, Math.round((mExp / mBudget) * 100)) : 0;
  const p3Front = `
    <div class="paper-sheet paper-right">
      <div>
        <div class="paper-head">
          <span class="paper-chapter">Chapter III • Report</span>
          <span class="paper-num">03 / 05</span>
        </div>
        <h3 class="paper-title">${formatMonthLabel(thisMonth)} <em>Summary</em></h3>
        <div class="paper-stat-grid">
          <div class="paper-stat pos"><span>Month Income</span><strong>${formatCurrency(mInc)}</strong></div>
          <div class="paper-stat neg"><span>Month Expenses</span><strong>${formatCurrency(mExp)}</strong></div>
        </div>
        <div class="paper-stat" style="margin-bottom:8px;">
          <span>Net This Month</span>
          <strong style="color:${mInc - mExp >= 0 ? '#168657' : '#d64e18'};">${formatCurrency(mInc - mExp)}</strong>
        </div>
        <div class="paper-stat">
          <div style="display:flex; justify-content:space-between; font-size:0.72rem; font-weight:700;">
            <span>Income Spent</span><span>${mInc > 0 ? pctSpent + '%' : 'No income yet'}</span>
          </div>
          <div class="paper-mini-bar"><span style="width:${pctSpent}%; background:#FF7135;"></span></div>
        </div>
        ${
          mBudget > 0
            ? `<div class="paper-stat" style="margin-top:8px;">
                <div style="display:flex; justify-content:space-between; font-size:0.72rem; font-weight:700;">
                  <span>Monthly Budget</span><span>${budgetPct}% of ${formatCurrency(mBudget)}</span>
                </div>
                <div class="paper-mini-bar"><span style="width:${budgetPct}%; background:${budgetPct >= 100 ? '#dc2626' : '#8274E8'};"></span></div>
              </div>`
            : ''
        }
      </div>
      <div class="paper-foot">
        <button type="button" class="link-btn-dark" style="font-size:0.65rem;" data-book-turn="1">← Daily Log</button>
        <button type="button" class="link-btn-dark" style="font-size:0.65rem;" data-book-turn="3">Savings →</button>
      </div>
    </div>`;

  // Leaf 3 Front: Chapter 04 — Savings Journal
  const goals = state.savingsGoals.slice(0, 3);
  const totalGoalSaved = state.savingsGoals.reduce((s, g) => s + Number(g.savedAmount || 0), 0);
  const p4Front = `
    <div class="paper-sheet paper-right">
      <div>
        <div class="paper-head">
          <span class="paper-chapter">Chapter IV • Savings</span>
          <span class="paper-num">04 / 05</span>
        </div>
        <h3 class="paper-title">Active <em>Goals</em></h3>
        <p class="paper-sub">Set aside across goals: <strong>${formatCurrency(totalGoalSaved)}</strong></p>
        ${
          goals.length === 0
            ? `<div class="paper-empty">No savings goals created yet. Start dreaming big!</div>`
            : `<div class="paper-list">${goals
                .map((g) => {
                  const pct = g.targetAmount > 0 ? Math.min(100, Math.round((g.savedAmount / g.targetAmount) * 100)) : 0;
                  return `
                    <div class="paper-row" style="flex-direction:column; align-items:stretch; gap:4px;">
                      <div style="display:flex; justify-content:space-between;">
                        <strong>${escapeHTML(g.name)}</strong>
                        <span class="amt" style="color:#5b4cc4;">${pct}%</span>
                      </div>
                      <small>${formatCurrency(g.savedAmount)} of ${formatCurrency(g.targetAmount)}</small>
                      <div class="paper-mini-bar"><span style="width:${pct}%; background:${pct >= 100 ? '#39B982' : '#8274E8'};"></span></div>
                    </div>`;
                })
                .join('')}</div>`
        }
        <button type="button" class="btn btn-accent btn-sm" style="width:100%; margin-top:12px;" data-nav="savings">Manage Savings →</button>
      </div>
      <div class="paper-foot">
        <button type="button" class="link-btn-dark" style="font-size:0.65rem;" data-book-turn="2">← Monthly</button>
        <button type="button" class="link-btn-dark" style="font-size:0.65rem;" data-book-turn="4">Categories →</button>
      </div>
    </div>`;

  // Leaf 4 Front: Chapter 05 — Spending Categories
  const catTotals = getCategoryTotals(state.transactions, 'expense');
  const maxVal = Math.max(...Object.values(catTotals), 1);
  const catItems = CATEGORIES.map((c) => ({ ...c, amount: catTotals[c.id] || 0 }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6);
  const p5Front = `
    <div class="paper-sheet paper-right">
      <div>
        <div class="paper-head">
          <span class="paper-chapter">Chapter V • Categories</span>
          <span class="paper-num">05 / 05</span>
        </div>
        <h3 class="paper-title">Where It <em>Went</em></h3>
        <div class="paper-list" style="gap:6px;">
          ${catItems
            .map(
              (c) => `
              <button type="button" class="paper-cat-btn" data-jump-category="${c.id}">
                <div class="paper-cat-top">
                  <span>${c.icon} ${c.id}</span>
                  <span style="font-family:var(--font-mono);">${formatCurrency(c.amount)}</span>
                </div>
                <div class="paper-mini-bar" style="height:5px;">
                  <span style="width:${Math.round((c.amount / maxVal) * 100)}%; background:${c.color};"></span>
                </div>
              </button>`
            )
            .join('')}
        </div>
      </div>
      <div class="paper-foot">
        <button type="button" class="link-btn-dark" style="font-size:0.65rem;" data-book-turn="3">← Savings</button>
        <button type="button" class="link-btn-dark" style="font-size:0.65rem;" data-nav="transactions">Full Ledger →</button>
      </div>
    </div>`;

  const leafDefs = [
    {
      front: p1Front,
      back: buildEditorialBackFace('Chapter II', 'Daily <em>Expenses</em>', 'Every small coffee, commute, and meal recorded honestly builds financial awareness.', '“Beware of little expenses; a small leak will sink a great ship.”', totalCount),
    },
    {
      front: p2Front,
      back: buildEditorialBackFace('Chapter III', 'Monthly <em>Report</em>', `A quiet reflection on ${formatMonthLabel(thisMonth)}—comparing your inflow, outflow, and budget ceiling.`, 'Numbers tell richer stories when you give them a page to breathe.', totalCount),
    },
    {
      front: p3Front,
      back: buildEditorialBackFace('Chapter IV', 'Savings <em>Journal</em>', 'Personal milestones turning deliberate choices into future freedom and creative tools.', 'Every saved rupee is a promise kept to your future self.', totalCount),
    },
    {
      front: p4Front,
      back: buildEditorialBackFace('Chapter V', 'Spending <em>Categories</em>', 'Tap any category bar on the right leaf to filter those exact entries inside your full ledger.', 'Where your rupees gather shows what your days are truly made of.', totalCount),
    },
    {
      front: p5Front,
      back: buildEditorialBackFace('Epilogue', 'Keep <em>Writing.</em>', 'Your digital folio stays synced inside LocalStorage—private, calm, and ready every morning.', 'Every rupee has a story worth remembering.', totalCount),
    },
  ];

  stack.innerHTML = leafDefs
    .map(
      (leaf, i) => `
      <div class="book-leaf" style="--leaf-idx:${i};" data-leaf="${i}">
        <div class="leaf-face leaf-front">${leaf.front}</div>
        <div class="leaf-face leaf-back">${leaf.back}</div>
      </div>`
    )
    .join('');

  // Bind controls inside generated leaves
  stack.querySelectorAll('[data-book-action="addTx"]').forEach((btn) => {
    btn.addEventListener('click', () => openTxModal());
  });
  stack.querySelectorAll('[data-book-turn]').forEach((btn) => {
    btn.addEventListener('click', () => goToBookPage(Number(btn.dataset.bookTurn)));
  });
  stack.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => navigateTo(el.dataset.nav));
  });
  stack.querySelectorAll('[data-jump-category]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = btn.dataset.jumpCategory;
      navigateTo('transactions');
      document.getElementById('txFilterCategory').value = cat;
      document.getElementById('txFilterType').value = 'expense';
      renderTransactionsPage();
    });
  });

  const bqForm = stack.querySelector('#bookQuickExpForm');
  if (bqForm) {
    bqForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = stack.querySelector('#bqeTitle').value.trim();
      const amount = Number(stack.querySelector('#bqeAmount').value);
      if (!title || !(amount > 0)) {
        showToast('Enter a title and valid amount.', 'error');
        return;
      }
      addTransaction({ title, amount, type: 'expense', category: 'Other', date: getTodayISO() });
      showToast('Logged directly inside your folio!', 'success');
    });
  }

  syncBookLeafStates();
}

function setupBookInteractions() {
  const scene = document.getElementById('bookScene');
  const frontCover = document.getElementById('bookFrontCover');
  const heroToggleBtn = document.getElementById('heroToggleBookBtn');

  frontCover.addEventListener('click', () => { if (!isBookOpen()) openBook(); });
  frontCover.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && !isBookOpen()) { e.preventDefault(); openBook(); }
  });
  heroToggleBtn.addEventListener('click', () => (isBookOpen() ? closeBook() : openBook()));

  document.getElementById('bookCloseBtn').addEventListener('click', closeBook);
  document.getElementById('bookPrevBtn').addEventListener('click', () => goToBookPage(currentBookPage - 1));
  document.getElementById('bookNextBtn').addEventListener('click', () => goToBookPage(currentBookPage + 1));
  document.getElementById('bookplateNextBtn')?.addEventListener('click', () => goToBookPage(1));
  document.getElementById('endpaperAddBtn')?.addEventListener('click', () => openTxModal());

  document.querySelectorAll('.book-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      if (!isBookOpen()) openBook();
      goToBookPage(Number(tab.dataset.bookPage));
    });
  });

  // Cursor-driven subtle 3D tilt over the book stage
  scene.addEventListener('mouseleave', () => {
    scene.style.setProperty('--tilt-y', '0deg');
    scene.style.setProperty('--tilt-x', '0deg');
  });
  scene.addEventListener('mousemove', (e) => {
    if (state.settings.reducedMotion || window.innerWidth < 760) return;
    const rect = scene.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    scene.style.setProperty('--tilt-y', `${(x * 16).toFixed(2)}deg`);
    scene.style.setProperty('--tilt-x', `${(-y * 10).toFixed(2)}deg`);
  });

  document.addEventListener('keydown', (e) => {
    if (currentPage !== 'home' || !isBookOpen()) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'ArrowRight') goToBookPage(currentBookPage + 1);
    if (e.key === 'ArrowLeft') goToBookPage(currentBookPage - 1);
  });
}

/* ----------------------------------------------------------------------------
   8. EDITORIAL MICRO-INTERACTIONS (Custom Cursor, Magnetics, Scroll Reveals)
   ---------------------------------------------------------------------------- */
function setupMicroInteractions() {
  const isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

  // 1. Scroll-triggered reveals (generous margin + immediate check so content is NEVER stuck hidden)
  const revealEls = document.querySelectorAll('[data-reveal]');
  const checkVisibleNow = () => {
    const vh = window.innerHeight || 800;
    revealEls.forEach((el) => {
      if (el.classList.contains('is-visible')) return;
      const rect = el.getBoundingClientRect();
      if (rect.top < vh + 120) el.classList.add('is-visible');
    });
  };
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.01, rootMargin: '120px 0px 120px 0px' }
    );
    revealEls.forEach((el) => observer.observe(el));
    window.addEventListener('scroll', checkVisibleNow, { passive: true });
    checkVisibleNow();
  } else {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  }

  // 2. Subtle hero scroll parallax
  window.addEventListener(
    'scroll',
    () => {
      if (state.settings.reducedMotion || currentPage !== 'home') return;
      const y = window.scrollY;
      document.querySelectorAll('[data-parallax]').forEach((el) => {
        const factor = Number(el.dataset.parallax) || 0.03;
        el.style.transform = `translate3d(0, ${Math.min(70, y * factor).toFixed(1)}px, 0)`;
      });
    },
    { passive: true }
  );

  if (isTouch) return;

  // 3. Magnetic buttons (keeps crisp native cursor with zero lag)
  document.querySelectorAll('[data-magnetic]').forEach((btn) => {
    btn.addEventListener('mousemove', (e) => {
      if (state.settings.reducedMotion) return;
      const rect = btn.getBoundingClientRect();
      const dx = (e.clientX - (rect.left + rect.width / 2)) * 0.22;
      const dy = (e.clientY - (rect.top + rect.height / 2)) * 0.28;
      btn.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    });
    btn.addEventListener('mouseleave', () => {
      btn.style.transform = '';
    });
  });
}

/* ----------------------------------------------------------------------------
   9. VIEW RENDERERS (All 7 Views)
   ---------------------------------------------------------------------------- */
function updateDashboard() {
  document.body.classList.toggle('reduced-motion', Boolean(state.settings.reducedMotion));
  const { symbol } = getCurrencyInfo();
  document.querySelectorAll('.currency-symbol').forEach((el) => (el.textContent = symbol));

  const welcomeBanner = document.getElementById('emptyWelcomeBanner');
  if (welcomeBanner) welcomeBanner.hidden = state.transactions.length > 0;

  const income = calculateIncome();
  const expenses = calculateExpenses();
  const balance = calculateBalance();
  const savings = calculateSavings();
  const incCount = state.transactions.filter((t) => t.type === 'income').length;
  const expCount = state.transactions.filter((t) => t.type === 'expense').length;
  const savRate = income > 0 ? Math.max(0, Math.round(((income - expenses) / income) * 100)) : 0;

  animateCounter(document.getElementById('kpiBalance'), balance);
  animateCounter(document.getElementById('kpiIncome'), income);
  animateCounter(document.getElementById('kpiExpenses'), expenses);
  animateCounter(document.getElementById('kpiSavings'), savings);

  document.getElementById('kpiBalanceMeta').textContent = balance >= 0 ? 'Available net balance' : 'Spending exceeds income';
  document.getElementById('kpiIncomeMeta').textContent = `${incCount} income ${incCount === 1 ? 'entry' : 'entries'}`;
  document.getElementById('kpiExpensesMeta').textContent = `${expCount} expense ${expCount === 1 ? 'entry' : 'entries'}`;
  document.getElementById('kpiSavingsMeta').textContent = `Savings rate: ${savRate}%`;

  const badge = document.getElementById('kpiSavingsRateBadge');
  const bar = document.getElementById('kpiSavingsRateBar');
  if (badge) badge.textContent = `${savRate}%`;
  if (bar) bar.style.width = `${Math.min(100, savRate)}%`;

  renderBookPages();
  renderHomeRecent();
  renderHomeInsights();
  renderHomeWeeklyRecap();
  renderHomeActivityChart();

  if (currentPage === 'transactions') renderTransactionsPage();
  if (currentPage === 'budget') renderBudgetPage();
  if (currentPage === 'analytics') renderAnalyticsPage();
  if (currentPage === 'savings') renderSavingsPage();
  if (currentPage === 'journal') renderJournalPage();
  if (currentPage === 'settings') renderSettingsPage();
}

function renderHomeRecent() {
  const container = document.getElementById('homeRecentList');
  if (!container) return;
  const latest = [...state.transactions].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, 5);
  if (latest.length === 0) {
    container.innerHTML = `
      <div class="empty-state dark">
        <h4>No entries yet</h4>
        <p>Use Quick Entry or open the 3D folio to write your first rupee story.</p>
        <button type="button" class="btn btn-accent btn-sm" id="emptyRecentAddBtn">+ Add Entry</button>
      </div>`;
    document.getElementById('emptyRecentAddBtn')?.addEventListener('click', () => openTxModal());
    return;
  }
  container.innerHTML = latest
    .map((t) => {
      const meta = getCategoryMeta(t.category);
      const isInc = t.type === 'income';
      return `
        <div class="recent-item">
          <div class="recent-left">
            <div class="cat-badge" style="background:${meta.color}24; color:${meta.color};">${meta.icon}</div>
            <div class="recent-info">
              <strong>${escapeHTML(t.title)}</strong>
              <small>${escapeHTML(t.category)} • ${formatDatePretty(t.date)}</small>
            </div>
          </div>
          <span class="recent-amt ${isInc ? 'amt-income' : 'amt-expense'}">${isInc ? '+' : '-'}${formatCurrency(t.amount)}</span>
        </div>`;
    })
    .join('');
}

function renderHomeInsights() {
  const grid = document.getElementById('homeInsightsGrid');
  if (!grid) return;
  const ins = calculateInsights();
  if (!ins.hasData) {
    grid.innerHTML = `
      <div class="insight-tile highlight">
        <span class="insight-label">Smart Analysis Waiting</span>
        <div class="insight-val">Log a few transactions to unlock real spending insights.</div>
        <div class="insight-note">Every insight is calculated strictly from your actual ledger entries.</div>
      </div>`;
    return;
  }
  grid.innerHTML = `
    <div class="insight-tile highlight">
      <span class="insight-label">Monthly Comparison</span>
      <div class="insight-val">${escapeHTML(ins.comparisonText)}</div>
    </div>
    <div class="insight-tile">
      <span class="insight-label">Highest Spending</span>
      <div class="insight-val">${ins.highestCat ? `${getCategoryMeta(ins.highestCat[0]).icon} ${ins.highestCat[0]}` : '—'}</div>
      <div class="insight-note">${ins.highestCat ? formatCurrency(ins.highestCat[1]) : 'No expenses yet'}</div>
    </div>
    <div class="insight-tile">
      <span class="insight-label">Lowest Spending</span>
      <div class="insight-val">${ins.lowestCat ? `${getCategoryMeta(ins.lowestCat[0]).icon} ${ins.lowestCat[0]}` : '—'}</div>
      <div class="insight-note">${ins.lowestCat ? formatCurrency(ins.lowestCat[1]) : 'No expenses yet'}</div>
    </div>
    <div class="insight-tile">
      <span class="insight-label">Daily / Monthly Avg</span>
      <div class="insight-val">${formatCurrency(ins.dailyAvg)}</div>
      <div class="insight-note">${formatCurrency(ins.monthlyAvg)} per active month</div>
    </div>
    <div class="insight-tile">
      <span class="insight-label">Income Spent</span>
      <div class="insight-val">${ins.pctSpent !== null ? `${ins.pctSpent}% spent` : 'No income yet'}</div>
      <div class="insight-note">Savings rate: ${ins.savingsRate}%</div>
    </div>`;
}

function renderHomeWeeklyRecap() {
  const container = document.getElementById('homeWeeklyRecap');
  const rangeEl = document.getElementById('weeklyDateRange');
  if (!container) return;
  const r = calculateWeeklyRecap();
  rangeEl.textContent = `${r.startISO.slice(5)} → ${r.endISO.slice(5)}`;
  if (r.count === 0) {
    container.innerHTML = `<div class="empty-state"><h4>Quiet Week So Far</h4><p>No entries recorded in the last 7 days.</p></div>`;
    return;
  }
  container.innerHTML = `
    <div class="recap-metrics">
      <div class="recap-box"><span>Weekly Income</span><strong class="amt-income-light">${formatCurrency(r.income)}</strong></div>
      <div class="recap-box"><span>Weekly Expense</span><strong class="amt-expense-light">${formatCurrency(r.expenses)}</strong></div>
      <div class="recap-box"><span>Weekly Savings</span><strong style="color:${r.savings >= 0 ? '#67dca9' : '#ff9c9c'};">${formatCurrency(r.savings)}</strong></div>
    </div>
    <div class="recap-detail-row"><span>Biggest Expense</span><strong>${r.biggest ? `${escapeHTML(r.biggest.title)} (${formatCurrency(r.biggest.amount)})` : 'None this week'}</strong></div>
    <div class="recap-detail-row"><span>Most-Used Category</span><strong>${r.topUsed ? `${getCategoryMeta(r.topUsed[0]).icon} ${r.topUsed[0]} (${r.topUsed[1]}×)` : '—'}</strong></div>
    <div class="recap-detail-row"><span>Entries Logged (7d)</span><strong>${r.count} transaction${r.count === 1 ? '' : 's'}</strong></div>`;
}

function renderJournalPage() {
  const pCard = document.getElementById('personalityCard');
  const p = calculateSpendingPersonality();
  pCard.innerHTML = `
    <span class="section-kicker">Pattern Analysis</span>
    <div class="personality-emoji">${p.emoji}</div>
    <h3 class="personality-title">${escapeHTML(p.title)}</h3>
    <p class="personality-desc">${escapeHTML(p.desc)}</p>
    <span class="disclaimer-note">For fun &amp; reflection only — not financial advice.</span>`;
  renderNoSpendCard();
  renderCalendar();

  const list = document.getElementById('journalEntriesList');
  const tag = document.getElementById('journalCountTag');
  const entries = [...state.journalEntries].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  tag.textContent = `${entries.length} ${entries.length === 1 ? 'Entry' : 'Entries'}`;
  if (entries.length === 0) {
    list.innerHTML = `<div class="empty-state"><h4>Your diary awaits its first thought.</h4><p>Write a reflection behind today's spending.</p><button type="button" class="btn btn-accent btn-sm" id="emptyDiaryBtn">+ Write First Note</button></div>`;
    document.getElementById('emptyDiaryBtn')?.addEventListener('click', () => openJournalModal());
    return;
  }
  list.innerHTML = entries
    .map(
      (entry) => `
      <article class="journal-entry-card">
        <div class="journal-entry-top">
          <div class="journal-meta"><span>${formatDatePretty(entry.date)}</span><span>•</span><span>${escapeHTML(entry.mood || '📝 Note')}</span></div>
          <div class="mini-actions">
            <button type="button" class="mini-btn" data-edit-journal="${entry.id}">Edit</button>
            <button type="button" class="mini-btn del" data-del-journal="${entry.id}">Delete</button>
          </div>
        </div>
        <p>${escapeHTML(entry.text)}</p>
      </article>`
    )
    .join('');

  list.querySelectorAll('[data-edit-journal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const entry = state.journalEntries.find((j) => j.id === btn.dataset.editJournal);
      if (entry) openJournalModal(entry);
    });
  });
  list.querySelectorAll('[data-del-journal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.delJournal;
      openConfirmDialog('Delete <em>Journal Note?</em>', 'Remove this diary entry permanently?', 'Delete Note', () => {
        state.journalEntries = state.journalEntries.filter((j) => j.id !== id);
        saveData();
        renderJournalPage();
        showToast('Journal note deleted.', 'info');
      });
    });
  });
}

function renderNoSpendCard() {
  const card = document.getElementById('noSpendCard');
  const ch = state.noSpendChallenge;
  if (!ch.active) {
    card.innerHTML = `
      <div class="panel-head" style="margin-bottom:8px;">
        <div><span class="panel-kicker">Habit Builder</span><h3 class="panel-title">No-Spend <em>Challenge</em></h3></div>
        <span class="tag-pill tag-green">Ready</span>
      </div>
      <p style="color:var(--text-muted); font-size:0.9rem;">Pick a streak length and challenge yourself to skip non-essential spending.</p>
      <div class="nospend-controls">
        <button type="button" class="btn btn-accent btn-sm" data-start-challenge="7">Start 7-Day</button>
        <button type="button" class="btn btn-secondary btn-sm" data-start-challenge="14">14-Day</button>
        <button type="button" class="btn btn-secondary btn-sm" data-start-challenge="21">21-Day</button>
        <button type="button" class="btn btn-secondary btn-sm" data-start-challenge="30">30-Day</button>
      </div>`;
    card.querySelectorAll('[data-start-challenge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.noSpendChallenge = { active: true, targetDays: Number(btn.dataset.startChallenge), startDate: getTodayISO(), checkedDates: [] };
        saveData();
        renderNoSpendCard();
        showToast(`${btn.dataset.startChallenge}-day No-Spend Challenge started!`, 'success');
      });
    });
    return;
  }
  const completed = ch.checkedDates.length;
  const pct = Math.min(100, Math.round((completed / ch.targetDays) * 100));
  const [sy, sm, sd] = (ch.startDate || getTodayISO()).split('-').map(Number);
  const chips = Array.from({ length: ch.targetDays }, (_, i) => {
    const dt = new Date(sy, sm - 1, sd + i);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    return `<button type="button" class="day-chip ${ch.checkedDates.includes(iso) ? 'checked' : ''}" data-toggle-day="${iso}">D${i + 1}</button>`;
  }).join('');
  card.innerHTML = `
    <div class="panel-head" style="margin-bottom:6px;">
      <div><span class="panel-kicker">Active Streak</span><h3 class="panel-title">No-Spend <em>Challenge</em></h3></div>
      <span class="tag-pill tag-green">${completed} / ${ch.targetDays} Days</span>
    </div>
    <div class="nospend-progress-bar"><span style="width:${pct}%;"></span></div>
    <p style="font-size:0.8rem; color:var(--text-muted);">Tap a day chip to mark a successful no-spend day (${pct}% complete).</p>
    <div class="nospend-days">${chips}</div>
    <div class="nospend-controls"><button type="button" class="btn btn-ghost btn-sm" id="resetChallengeBtn">End / Reset Challenge</button></div>`;
  card.querySelectorAll('[data-toggle-day]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const iso = chip.dataset.toggleDay;
      ch.checkedDates = ch.checkedDates.includes(iso) ? ch.checkedDates.filter((d) => d !== iso) : [...ch.checkedDates, iso];
      saveData();
      renderNoSpendCard();
    });
  });
  document.getElementById('resetChallengeBtn')?.addEventListener('click', () => {
    state.noSpendChallenge = { active: false, targetDays: 7, startDate: null, checkedDates: [] };
    saveData();
    renderNoSpendCard();
  });
}

function renderCalendar() {
  const grid = document.getElementById('calendarGrid');
  const label = document.getElementById('calMonthLabel');
  if (!grid || !label) return;
  const year = calendarCursor.getFullYear();
  const month = calendarCursor.getMonth();
  label.textContent = calendarCursor.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayISO = getTodayISO();

  const txByDate = {};
  state.transactions.forEach((t) => {
    if (!txByDate[t.date]) txByDate[t.date] = { inc: false, exp: false, items: [] };
    if (t.type === 'income') txByDate[t.date].inc = true;
    else txByDate[t.date].exp = true;
    txByDate[t.date].items.push(t);
  });

  let html = '';
  for (let i = 0; i < firstDay; i++) html += `<div class="cal-cell empty"></div>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const info = txByDate[iso];
    html += `<button type="button" class="cal-cell ${iso === todayISO ? 'today' : ''} ${iso === selectedCalendarDate ? 'selected' : ''}" data-cal-date="${iso}">
      <span>${d}</span>${info ? `<span class="cal-dots">${info.inc ? '<span class="cal-dot inc"></span>' : ''}${info.exp ? '<span class="cal-dot exp"></span>' : ''}</span>` : ''}
    </button>`;
  }
  grid.innerHTML = html;
  grid.querySelectorAll('[data-cal-date]').forEach((cell) => {
    cell.addEventListener('click', () => { selectedCalendarDate = cell.dataset.calDate; renderCalendar(); });
  });

  const detail = document.getElementById('calendarDayDetail');
  const dayItems = txByDate[selectedCalendarDate]?.items || [];
  detail.innerHTML = dayItems.length === 0
    ? `<p class="muted-dark"><strong>${formatDatePretty(selectedCalendarDate)}:</strong> No transactions recorded on this day.</p>`
    : `<p class="muted-dark" style="margin-bottom:8px;"><strong>${formatDatePretty(selectedCalendarDate)}</strong> — ${dayItems.length} entr${dayItems.length === 1 ? 'y' : 'ies'}</p>
       <div class="paper-list">${dayItems.map((t) => `<div class="paper-row"><div><strong>${getCategoryMeta(t.category).icon} ${escapeHTML(t.title)}</strong><small>${escapeHTML(t.category)} • ${escapeHTML(t.paymentMethod)}</small></div><span class="amt ${t.type === 'income' ? 'amt-income' : 'amt-expense'}">${t.type === 'income' ? '+' : '-'}${formatCurrency(t.amount)}</span></div>`).join('')}</div>`;
}

function getFilteredTransactions() {
  const q = (document.getElementById('txSearchInput')?.value || '').trim().toLowerCase();
  const type = document.getElementById('txFilterType')?.value || 'all';
  const cat = document.getElementById('txFilterCategory')?.value || 'all';
  const from = document.getElementById('txFilterFrom')?.value || '';
  const to = document.getElementById('txFilterTo')?.value || '';
  const sort = document.getElementById('txSortBy')?.value || 'date-desc';

  return state.transactions
    .filter((t) => {
      if (type !== 'all' && t.type !== type) return false;
      if (cat !== 'all' && t.category !== cat) return false;
      if (from && t.date < from) return false;
      if (to && t.date > to) return false;
      if (q && !`${t.title} ${t.description} ${t.category} ${t.paymentMethod}`.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => {
      if (sort === 'date-asc') return a.date.localeCompare(b.date) || a.createdAt - b.createdAt;
      if (sort === 'amount-desc') return Number(b.amount) - Number(a.amount);
      if (sort === 'amount-asc') return Number(a.amount) - Number(b.amount);
      return b.date.localeCompare(a.date) || b.createdAt - a.createdAt;
    });
}

function renderTransactionsPage() {
  const listEl = document.getElementById('transactionsLedgerList');
  const summaryEl = document.getElementById('txSummaryStrip');
  if (!listEl) return;
  const filtered = getFilteredTransactions();
  const inc = calculateIncome(filtered);
  const exp = calculateExpenses(filtered);
  summaryEl.innerHTML = `
    <span class="summary-chip">Showing <strong>${filtered.length}</strong> entries</span>
    <span class="summary-chip">Income <strong class="amt-income-light">${formatCurrency(inc)}</strong></span>
    <span class="summary-chip">Expenses <strong class="amt-expense-light">${formatCurrency(exp)}</strong></span>
    <span class="summary-chip">Net <strong style="color:${inc - exp >= 0 ? '#67dca9' : '#ff9c9c'};">${formatCurrency(inc - exp)}</strong></span>`;
  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="empty-state dark"><h4>No matching transactions</h4><p>${state.transactions.length === 0 ? 'Add your first transaction to begin!' : 'Try clearing your search filters.'}</p><button type="button" class="btn btn-accent btn-sm" id="txEmptyAddBtn">+ Add Transaction</button></div>`;
    document.getElementById('txEmptyAddBtn')?.addEventListener('click', () => openTxModal());
    return;
  }
  listEl.innerHTML = filtered
    .map((t) => {
      const meta = getCategoryMeta(t.category);
      const isInc = t.type === 'income';
      return `
        <div class="ledger-row">
          <div class="cat-badge" style="background:${meta.color}24; color:${meta.color};">${meta.icon}</div>
          <div class="ledger-title"><strong>${escapeHTML(t.title)}</strong><small>${escapeHTML(t.paymentMethod)}${t.description ? ` • ${escapeHTML(t.description)}` : ''}</small></div>
          <div class="ledger-cat"><span class="ledger-pill">${escapeHTML(t.category)}</span></div>
          <div class="ledger-date">${formatDatePretty(t.date)}</div>
          <div class="ledger-amount ${isInc ? 'amt-income' : 'amt-expense'}">${isInc ? '+' : '-'}${formatCurrency(t.amount)}</div>
          <div class="mini-actions">
            <button type="button" class="mini-btn mini-btn-dark" data-edit-tx="${t.id}">Edit</button>
            <button type="button" class="mini-btn mini-btn-dark del" data-del-tx="${t.id}">Delete</button>
          </div>
        </div>`;
    })
    .join('');
  listEl.querySelectorAll('[data-edit-tx]').forEach((btn) => {
    btn.addEventListener('click', () => { const tx = state.transactions.find((t) => t.id === btn.dataset.editTx); if (tx) openTxModal(tx); });
  });
  listEl.querySelectorAll('[data-del-tx]').forEach((btn) => {
    btn.addEventListener('click', () => deleteTransaction(btn.dataset.delTx));
  });
}

function exportTransactionsCSV() {
  if (state.transactions.length === 0) { showToast('No transactions to export yet.', 'error'); return; }
  const header = ['Date', 'Title', 'Type', 'Category', 'Amount', 'Payment Method', 'Description'];
  const rows = state.transactions.map((t) => [
    t.date, `"${(t.title || '').replace(/"/g, '""')}"`, t.type, t.category, t.amount,
    `"${(t.paymentMethod || '').replace(/"/g, '""')}"`, `"${(t.description || '').replace(/"/g, '""')}"`,
  ]);
  downloadFile([header.join(','), ...rows.map((r) => r.join(','))].join('\n'), `kharcha-manager-${getTodayISO()}.csv`, 'text/csv');
  showToast('CSV ledger exported!', 'success');
}

function renderBudgetPage() {
  const monthInput = document.getElementById('budgetMonthInput');
  if (!monthInput.value) monthInput.value = getCurrentMonthISO();
  const ym = monthInput.value;
  const monthTx = getTransactionsForMonth(ym);
  const monthSpent = calculateExpenses(monthTx);
  const catSpent = getCategoryTotals(monthTx, 'expense');
  const monthlyLimit = state.budgets.monthly || 0;
  const master = document.getElementById('monthlyBudgetCard');
  const mPct = monthlyLimit > 0 ? Math.round((monthSpent / monthlyLimit) * 100) : 0;
  const mBarClass = mPct >= 100 ? 'bar-over' : mPct >= 80 ? 'bar-warn' : 'bar-ok';
  const remaining = monthlyLimit - monthSpent;

  master.innerHTML = `
    <div class="budget-master-top">
      <div>
        <span class="panel-kicker">Master Ceiling • ${formatMonthLabel(ym)}</span>
        <h3 class="panel-title">Monthly Budget Overview</h3>
        <p style="font-size:0.86rem; color:var(--text-dark-muted); margin-top:4px;">
          ${monthlyLimit > 0 ? `Spent <strong>${formatCurrency(monthSpent)}</strong> of <strong>${formatCurrency(monthlyLimit)}</strong> (${mPct}%) • ${remaining >= 0 ? `${formatCurrency(remaining)} remaining` : `${formatCurrency(Math.abs(remaining))} over limit!`}` : 'Set a monthly spending limit to track your overall pace.'}
        </p>
      </div>
      <form id="monthlyBudgetForm" class="budget-master-form" novalidate>
        <input type="number" id="monthlyBudgetInput" min="0" step="100" value="${monthlyLimit || ''}" placeholder="e.g., 20000" />
        <button type="submit" class="btn btn-accent btn-sm">Save Ceiling</button>
      </form>
    </div>
    ${monthlyLimit > 0 ? `<div class="budget-big-bar"><span class="${mBarClass}" style="width:${Math.min(100, mPct)}%;"></span></div>
      <div style="font-size:0.82rem; font-weight:700; color:${mPct >= 100 ? '#b91c1c' : mPct >= 80 ? '#c2410c' : '#166534'};">
        ${mPct >= 100 ? '⚠️ Monthly budget exceeded!' : mPct >= 80 ? '⏳ Approaching your monthly limit.' : '✅ Comfortably within budget.'}
      </div>` : ''}`;
  document.getElementById('monthlyBudgetForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = Number(document.getElementById('monthlyBudgetInput').value);
    if (val < 0 || Number.isNaN(val)) { showToast('Enter a valid non-negative budget.', 'error'); return; }
    saveMonthlyBudget(val);
  });

  const grid = document.getElementById('categoryBudgetsGrid');
  const entries = Object.entries(state.budgets.categories);
  if (entries.length === 0) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1 / -1;"><h4>No category budgets set yet</h4><p>Pick a category above to set a monthly limit.</p></div>`;
    return;
  }
  grid.innerHTML = entries
    .map(([cat, limit]) => {
      const meta = getCategoryMeta(cat);
      const spent = catSpent[cat] || 0;
      const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
      const status = pct >= 100 ? 'over' : pct >= 80 ? 'warn' : 'ok';
      const rem = limit - spent;
      return `
        <article class="budget-card ${status}">
          <div class="budget-card-head">
            <div class="budget-cat-name"><span class="cat-badge" style="background:${meta.color}24; color:${meta.color};">${meta.icon}</span><span>${escapeHTML(cat)}</span></div>
            <div class="mini-actions">
              <button type="button" class="mini-btn" data-edit-cb="${cat}">Edit</button>
              <button type="button" class="mini-btn del" data-del-cb="${cat}">Delete</button>
            </div>
          </div>
          <div class="budget-track"><span class="bar-${status}" style="width:${Math.min(100, pct)}%;"></span></div>
          <div class="budget-meta"><span>Spent: ${formatCurrency(spent)}</span><span>Limit: ${formatCurrency(limit)}</span></div>
          <div class="budget-alert ${status}">${status === 'over' ? `Exceeded by ${formatCurrency(Math.abs(rem))} (${pct}%)` : status === 'warn' ? `Approaching limit • ${formatCurrency(rem)} left (${pct}%)` : `On track • ${formatCurrency(rem)} left (${pct}%)`}</div>
        </article>`;
    })
    .join('');
  grid.querySelectorAll('[data-edit-cb]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('cbCategory').value = btn.dataset.editCb;
      document.getElementById('cbLimit').value = state.budgets.categories[btn.dataset.editCb];
      document.getElementById('cbLimit').focus();
    });
  });
  grid.querySelectorAll('[data-del-cb]').forEach((btn) => {
    btn.addEventListener('click', () => deleteCategoryBudget(btn.dataset.delCb));
  });
}

function getTransactionsInRange(range) {
  if (range === 'all') return [...state.transactions];
  const months = Number(range);
  const start = new Date();
  start.setDate(1);
  start.setMonth(start.getMonth() - (months - 1));
  const startISO = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-01`;
  return state.transactions.filter((t) => t.date >= startISO);
}

function renderAnalyticsPage() {
  const list = getTransactionsInRange(analyticsRange);
  const ins = calculateInsights();
  const inc = calculateIncome(list);
  const exp = calculateExpenses(list);
  const net = inc - exp;
  document.getElementById('analyticsInsightsStrip').innerHTML = `
    <div class="insight-tile"><span class="insight-label">Range Income</span><div class="insight-val amt-income-light">${formatCurrency(inc)}</div></div>
    <div class="insight-tile"><span class="insight-label">Range Expenses</span><div class="insight-val amt-expense-light">${formatCurrency(exp)}</div></div>
    <div class="insight-tile"><span class="insight-label">Net Savings</span><div class="insight-val" style="color:${net >= 0 ? '#67dca9' : '#ff9c9c'};">${formatCurrency(net)}</div></div>
    <div class="insight-tile"><span class="insight-label">Top Category</span><div class="insight-val">${ins.highestCat ? `${getCategoryMeta(ins.highestCat[0]).icon} ${ins.highestCat[0]}` : '—'}</div></div>`;
  renderAllAnalyticsCharts(list);
}

function renderSavingsPage() {
  const sumRow = document.getElementById('savingsSummaryRow');
  const grid = document.getElementById('savingsGoalsGrid');
  const totalTarget = state.savingsGoals.reduce((s, g) => s + Number(g.targetAmount || 0), 0);
  const totalSaved = state.savingsGoals.reduce((s, g) => s + Number(g.savedAmount || 0), 0);
  const overallPct = totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;

  sumRow.innerHTML = `
    <div class="kpi-card kpi-savings"><span class="kpi-label">Active Goals</span><div class="kpi-value">${state.savingsGoals.length}</div><div class="kpi-foot">${state.savingsGoals.filter((g) => g.savedAmount >= g.targetAmount).length} completed</div></div>
    <div class="kpi-card kpi-income"><span class="kpi-label">Total Saved in Goals</span><div class="kpi-value">${formatCurrency(totalSaved)}</div><div class="kpi-foot">Across all active chapters</div></div>
    <div class="kpi-card kpi-expense"><span class="kpi-label">Combined Target</span><div class="kpi-value">${formatCurrency(totalTarget)}</div><div class="kpi-foot">Overall progress: ${overallPct}%</div></div>`;
  if (state.savingsGoals.length === 0) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1 / -1;"><h4>No savings goals yet</h4><p>Create your first target and watch the ink ring fill up.</p><button type="button" class="btn btn-accent btn-sm" id="emptyGoalBtn">+ Create Savings Goal</button></div>`;
    document.getElementById('emptyGoalBtn')?.addEventListener('click', () => openGoalModal());
    return;
  }
  const r = 34;
  const circ = 2 * Math.PI * r;
  grid.innerHTML = state.savingsGoals
    .map((g) => {
      const pct = g.targetAmount > 0 ? Math.min(100, Math.round((g.savedAmount / g.targetAmount) * 100)) : 0;
      return `
        <article class="goal-card ${pct >= 100 ? 'done' : ''}">
          <div class="goal-card-top">
            <div class="goal-ring">
              <svg viewBox="0 0 82 82"><circle class="ring-bg" cx="41" cy="41" r="${r}"></circle><circle class="ring-fg" cx="41" cy="41" r="${r}" stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - pct / 100)}"></circle></svg>
              <div class="goal-ring-pct">${pct}%</div>
            </div>
            <div class="goal-info"><h3>${escapeHTML(g.name)}</h3><p>${pct >= 100 ? '🎉 Goal achieved!' : g.deadline ? `Target: ${formatDatePretty(g.deadline)}` : 'Keep building steadily!'}</p>${g.note ? `<p style="font-style:italic; margin-top:4px;">“${escapeHTML(g.note)}”</p>` : ''}</div>
          </div>
          <div class="goal-stats"><span>Saved: <strong>${formatCurrency(g.savedAmount)}</strong></span><span>Target: <strong>${formatCurrency(g.targetAmount)}</strong></span></div>
          <div class="goal-actions">
            <button type="button" class="btn btn-accent btn-sm" data-contrib-goal="${g.id}">± Update</button>
            <div class="mini-actions">
              <button type="button" class="mini-btn mini-btn-dark" data-edit-goal="${g.id}">Edit</button>
              <button type="button" class="mini-btn mini-btn-dark del" data-del-goal="${g.id}">Delete</button>
            </div>
          </div>
        </article>`;
    })
    .join('');
  grid.querySelectorAll('[data-contrib-goal]').forEach((btn) => btn.addEventListener('click', () => openContribModal(btn.dataset.contribGoal)));
  grid.querySelectorAll('[data-edit-goal]').forEach((btn) => btn.addEventListener('click', () => { const g = state.savingsGoals.find((x) => x.id === btn.dataset.editGoal); if (g) openGoalModal(g); }));
  grid.querySelectorAll('[data-del-goal]').forEach((btn) => btn.addEventListener('click', () => deleteSavingsGoal(btn.dataset.delGoal)));
}

function renderSettingsPage() {
  document.getElementById('settingUserName').value = state.settings.userName || '';
  document.getElementById('settingCurrency').value = state.settings.currency || 'INR';
  document.getElementById('settingReducedMotion').checked = Boolean(state.settings.reducedMotion);
  const bytes = new Blob([localStorage.getItem(STORAGE_KEY) || '']).size;
  document.getElementById('storageMeta').textContent =
    `LocalStorage usage: ${(bytes / 1024).toFixed(2)} KB • ${state.transactions.length} transactions • ${state.savingsGoals.length} goals • ${state.journalEntries.length} diary notes`;
}

/* ----------------------------------------------------------------------------
   10. REFINED EDITORIAL CHART.JS MANAGER
   ---------------------------------------------------------------------------- */
function getMonthlyBuckets(list) {
  const map = {};
  list.forEach((t) => {
    const ym = (t.date || '').slice(0, 7);
    if (!ym) return;
    if (!map[ym]) map[ym] = { income: 0, expense: 0 };
    if (t.type === 'income') map[ym].income += Number(t.amount || 0);
    else map[ym].expense += Number(t.amount || 0);
  });
  const keys = Object.keys(map).sort();
  return {
    labels: keys.map(formatMonthLabel),
    income: keys.map((k) => map[k].income),
    expense: keys.map((k) => map[k].expense),
    savings: keys.reduce((acc, k) => {
      acc.push((acc.length > 0 ? acc[acc.length - 1] : 0) + (map[k].income - map[k].expense));
      return acc;
    }, []),
  };
}

function makeVerticalGradient(canvasId, topColor, bottomColor) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return topColor;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 300);
  g.addColorStop(0, topColor);
  g.addColorStop(1, bottomColor);
  return g;
}

function buildChart(canvasId, config) {
  if (typeof Chart === 'undefined') return;
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  if (chartInstances[canvasId]) chartInstances[canvasId].destroy();
  chartInstances[canvasId] = new Chart(canvas, config);
}

function baseChartOptions(darkBg = true) {
  const textColor = darkBg ? 'rgba(245, 238, 220, 0.72)' : '#101629';
  const gridColor = darkBg ? 'rgba(230, 185, 122, 0.08)' : 'rgba(16, 22, 41, 0.08)';
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: state.settings.reducedMotion ? 0 : 850, easing: 'easeOutQuart' },
    plugins: {
      legend: { labels: { color: textColor, font: { family: 'Plus Jakarta Sans', size: 12, weight: '600' }, usePointStyle: true, boxWidth: 8 } },
      tooltip: {
        backgroundColor: '#0c1224',
        titleColor: '#E6B97A',
        bodyColor: '#F5EEDC',
        borderColor: '#FF7135',
        borderWidth: 1,
        padding: 12,
        cornerRadius: 10,
        callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${formatCurrency(ctx.parsed.y)}` },
      },
    },
    scales: {
      x: { ticks: { color: textColor, font: { family: 'JetBrains Mono', size: 11 } }, grid: { color: 'transparent' } },
      y: {
        beginAtZero: true,
        ticks: { color: textColor, font: { family: 'JetBrains Mono', size: 11 }, callback: (val) => formatCurrency(val) },
        grid: { color: gridColor, borderDash: [4, 6] },
      },
    },
  };
}

function renderHomeActivityChart() {
  const emptyEl = document.getElementById('homeChartEmpty');
  const buckets = getMonthlyBuckets(state.transactions);
  const hasData = buckets.labels.length > 0;
  if (emptyEl) emptyEl.hidden = hasData;
  if (!hasData || typeof Chart === 'undefined') {
    if (chartInstances.homeActivityChart) { chartInstances.homeActivityChart.destroy(); delete chartInstances.homeActivityChart; }
    return;
  }
  buildChart('homeActivityChart', {
    type: 'bar',
    data: {
      labels: buckets.labels,
      datasets: [
        { label: 'Income', data: buckets.income, backgroundColor: makeVerticalGradient('homeActivityChart', '#39B982', 'rgba(57,185,130,0.45)'), borderRadius: 10, maxBarThickness: 38 },
        { label: 'Expenses', data: buckets.expense, backgroundColor: makeVerticalGradient('homeActivityChart', '#FF7135', 'rgba(255,113,53,0.45)'), borderRadius: 10, maxBarThickness: 38 },
      ],
    },
    options: baseChartOptions(true),
  });
}

function renderAllAnalyticsCharts(list) {
  const buckets = getMonthlyBuckets(list);
  const hasBuckets = buckets.labels.length > 0;
  const hasIncome = hasBuckets && buckets.income.some((v) => v > 0);
  const hasExpense = hasBuckets && buckets.expense.some((v) => v > 0);
  const catTotals = getCategoryTotals(list, 'expense');
  const catLabels = Object.keys(catTotals);
  const catValues = catLabels.map((k) => catTotals[k]);
  const catColors = catLabels.map((k) => getCategoryMeta(k).color);

  document.getElementById('emptyCompareChart').hidden = hasBuckets;
  document.getElementById('emptySavingsChart').hidden = hasBuckets;
  document.getElementById('emptyIncomeChart').hidden = hasIncome;
  document.getElementById('emptyExpenseChart').hidden = hasExpense;
  document.getElementById('emptyCategoryChart').hidden = catLabels.length > 0;

  if (typeof Chart === 'undefined') return;

  if (hasBuckets) {
    buildChart('analyticsCompareChart', {
      type: 'bar',
      data: {
        labels: buckets.labels,
        datasets: [
          { label: 'Income', data: buckets.income, backgroundColor: makeVerticalGradient('analyticsCompareChart', '#39B982', 'rgba(57,185,130,0.35)'), borderRadius: 9 },
          { label: 'Expenses', data: buckets.expense, backgroundColor: makeVerticalGradient('analyticsCompareChart', '#FF7135', 'rgba(255,113,53,0.35)'), borderRadius: 9 },
        ],
      },
      options: baseChartOptions(true),
    });
    buildChart('analyticsSavingsChart', {
      type: 'line',
      data: {
        labels: buckets.labels,
        datasets: [{
          label: 'Cumulative Savings', data: buckets.savings, borderColor: '#8274E8',
          backgroundColor: makeVerticalGradient('analyticsSavingsChart', 'rgba(130,116,232,0.38)', 'rgba(130,116,232,0)'),
          fill: true, tension: 0.36, borderWidth: 3, pointRadius: 5, pointBackgroundColor: '#F5EEDC', pointBorderColor: '#8274E8',
        }],
      },
      options: baseChartOptions(true),
    });
    if (hasIncome) {
      buildChart('analyticsIncomeChart', {
        type: 'line',
        data: {
          labels: buckets.labels,
          datasets: [{
            label: 'Income', data: buckets.income, borderColor: '#39B982',
            backgroundColor: makeVerticalGradient('analyticsIncomeChart', 'rgba(57,185,130,0.3)', 'rgba(57,185,130,0)'),
            fill: true, tension: 0.34, borderWidth: 2.6,
          }],
        },
        options: baseChartOptions(true),
      });
    } else if (chartInstances.analyticsIncomeChart) {
      chartInstances.analyticsIncomeChart.destroy(); delete chartInstances.analyticsIncomeChart;
    }
    if (hasExpense) {
      buildChart('analyticsExpenseChart', {
        type: 'bar',
        data: {
          labels: buckets.labels,
          datasets: [{ label: 'Expenses', data: buckets.expense, backgroundColor: makeVerticalGradient('analyticsExpenseChart', '#FF7135', 'rgba(255,113,53,0.35)'), borderRadius: 8 }],
        },
        options: baseChartOptions(true),
      });
    } else if (chartInstances.analyticsExpenseChart) {
      chartInstances.analyticsExpenseChart.destroy(); delete chartInstances.analyticsExpenseChart;
    }
  } else {
    ['analyticsCompareChart', 'analyticsSavingsChart', 'analyticsIncomeChart', 'analyticsExpenseChart'].forEach((id) => {
      if (chartInstances[id]) { chartInstances[id].destroy(); delete chartInstances[id]; }
    });
  }

  if (catLabels.length > 0) {
    buildChart('analyticsCategoryChart', {
      type: 'doughnut',
      data: {
        labels: catLabels,
        datasets: [{ data: catValues, backgroundColor: catColors, borderColor: '#F5EEDC', borderWidth: 3, hoverOffset: 9 }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '64%',
        animation: { duration: state.settings.reducedMotion ? 0 : 800 },
        plugins: {
          legend: { position: 'bottom', labels: { color: '#101629', font: { family: 'Plus Jakarta Sans', size: 11, weight: '600' }, usePointStyle: true, padding: 12 } },
          tooltip: { callbacks: { label: (ctx) => ` ${ctx.label}: ${formatCurrency(ctx.parsed)}` } },
        },
      },
    });
  } else if (chartInstances.analyticsCategoryChart) {
    chartInstances.analyticsCategoryChart.destroy(); delete chartInstances.analyticsCategoryChart;
  }
}

/* ----------------------------------------------------------------------------
   11. MODALS, NAVIGATION, SAMPLE DATA & STARTUP
   ---------------------------------------------------------------------------- */
function populateCategorySelects() {
  const allOpts = CATEGORIES.map((c) => `<option value="${c.id}">${c.icon} ${c.id}</option>`).join('');
  document.getElementById('qaCategory').innerHTML = allOpts;
  document.getElementById('cbCategory').innerHTML = allOpts;
  document.getElementById('txFilterCategory').innerHTML =
    `<option value="all">All Categories</option>` +
    CATEGORIES.map((c) => `<option value="${c.id}">${c.id}</option>`).join('') +
    INCOME_EXTRA_CATEGORIES.map((c) => `<option value="${c.id}">${c.id}</option>`).join('');
}

function populateTxModalCategories(type, selected = '') {
  const select = document.getElementById('txCategory');
  const list = type === 'income' ? [...INCOME_EXTRA_CATEGORIES, ...CATEGORIES] : CATEGORIES;
  select.innerHTML = list.map((c) => `<option value="${c.id}">${c.icon} ${c.id}</option>`).join('');
  if (selected && list.some((c) => c.id === selected)) select.value = selected;
}

function setTxModalType(type) {
  document.getElementById('txType').value = type;
  document.querySelectorAll('.type-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.type === type));
  populateTxModalCategories(type, document.getElementById('txCategory').value);
}

function openTxModal(existing = null) {
  document.getElementById('txFormError').hidden = true;
  if (existing) {
    document.getElementById('txModalTitle').innerHTML = 'Edit <em>Transaction</em>';
    document.getElementById('txSubmitBtn').textContent = 'Update Entry';
    document.getElementById('txId').value = existing.id;
    document.getElementById('txTitle').value = existing.title;
    document.getElementById('txAmount').value = existing.amount;
    document.getElementById('txDate').value = existing.date;
    document.getElementById('txPayment').value = existing.paymentMethod || 'UPI';
    document.getElementById('txDescription').value = existing.description || '';
    setTxModalType(existing.type);
    populateTxModalCategories(existing.type, existing.category);
  } else {
    document.getElementById('txModalTitle').innerHTML = 'Record a <em>Transaction</em>';
    document.getElementById('txSubmitBtn').textContent = 'Save to Ledger';
    document.getElementById('txId').value = '';
    document.getElementById('txForm').reset();
    document.getElementById('txDate').value = getTodayISO();
    setTxModalType('expense');
  }
  document.getElementById('txModal').hidden = false;
  setTimeout(() => document.getElementById('txTitle').focus(), 50);
}

function openGoalModal(existing = null) {
  document.getElementById('goalFormError').hidden = true;
  if (existing) {
    document.getElementById('goalModalTitle').innerHTML = 'Edit <em>Savings Goal</em>';
    document.getElementById('goalId').value = existing.id;
    document.getElementById('goalName').value = existing.name;
    document.getElementById('goalTarget').value = existing.targetAmount;
    document.getElementById('goalSaved').value = existing.savedAmount;
    document.getElementById('goalDeadline').value = existing.deadline || '';
    document.getElementById('goalNote').value = existing.note || '';
  } else {
    document.getElementById('goalModalTitle').innerHTML = 'Create a <em>Savings Goal</em>';
    document.getElementById('goalId').value = '';
    document.getElementById('goalForm').reset();
    document.getElementById('goalSaved').value = '0';
  }
  document.getElementById('goalModal').hidden = false;
}

function openContribModal(goalId) {
  const goal = state.savingsGoals.find((g) => g.id === goalId);
  if (!goal) return;
  document.getElementById('contribFormError').hidden = true;
  document.getElementById('contribGoalId').value = goal.id;
  document.getElementById('contribGoalLabel').textContent = `${goal.name} — Currently ${formatCurrency(goal.savedAmount)} of ${formatCurrency(goal.targetAmount)}`;
  document.getElementById('contribAmount').value = '';
  document.getElementById('contribModal').hidden = false;
}

function openJournalModal(existing = null) {
  document.getElementById('journalFormError').hidden = true;
  if (existing) {
    document.getElementById('journalModalTitle').innerHTML = 'Edit <em>Reflection</em>';
    document.getElementById('journalId').value = existing.id;
    document.getElementById('journalDate').value = existing.date;
    document.getElementById('journalMood').value = existing.mood || '😊 Proud';
    document.getElementById('journalText').value = existing.text;
  } else {
    document.getElementById('journalModalTitle').innerHTML = 'Write a <em>Reflection</em>';
    document.getElementById('journalId').value = '';
    document.getElementById('journalForm').reset();
    document.getElementById('journalDate').value = getTodayISO();
  }
  document.getElementById('journalModal').hidden = false;
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.hidden = true;
}

function navigateTo(pageName) {
  currentPage = pageName;
  document.querySelectorAll('.page-view').forEach((v) => v.classList.toggle('active', v.dataset.page === pageName));
  document.querySelectorAll('.nav-item, .mobile-nav-item').forEach((b) => b.classList.toggle('active', b.dataset.nav === pageName));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (pageName === 'home') updateDashboard();
  if (pageName === 'journal') renderJournalPage();
  if (pageName === 'transactions') renderTransactionsPage();
  if (pageName === 'budget') renderBudgetPage();
  if (pageName === 'analytics') renderAnalyticsPage();
  if (pageName === 'savings') renderSavingsPage();
  if (pageName === 'settings') renderSettingsPage();
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function loadSampleJournal() {
  const today = new Date();
  const daysAgo = (n) => {
    const d = new Date(today);
    d.setDate(d.getDate() - n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  state.transactions = [
    { id: generateId('tx'), title: 'Monthly Stipend / Salary', amount: 35000, type: 'income', category: 'Salary', date: daysAgo(2), description: 'Credited to savings account', paymentMethod: 'Bank Transfer', createdAt: Date.now() - 1000 },
    { id: generateId('tx'), title: 'South Indian Lunch & Chai', amount: 185, type: 'expense', category: 'Food', date: daysAgo(0), description: 'Masala dosa with friends', paymentMethod: 'UPI', createdAt: Date.now() - 900 },
    { id: generateId('tx'), title: 'Metro & Auto Commute', amount: 240, type: 'expense', category: 'Travel', date: daysAgo(1), description: 'City travel', paymentMethod: 'UPI', createdAt: Date.now() - 800 },
    { id: generateId('tx'), title: 'Design Systems Book', amount: 899, type: 'expense', category: 'Education', date: daysAgo(3), description: 'Reading upgrade', paymentMethod: 'Card', createdAt: Date.now() - 700 },
    { id: generateId('tx'), title: 'Electricity & Wi-Fi Bill', amount: 1650, type: 'expense', category: 'Bills', date: daysAgo(5), description: 'Monthly utilities', paymentMethod: 'UPI', createdAt: Date.now() - 600 },
    { id: generateId('tx'), title: 'Weekend Movie Night', amount: 520, type: 'expense', category: 'Entertainment', date: daysAgo(6), description: 'Tickets + popcorn', paymentMethod: 'Card', createdAt: Date.now() - 500 },
    { id: generateId('tx'), title: 'Freelance Landing Page', amount: 8500, type: 'income', category: 'Freelance', date: daysAgo(12), description: 'UI design gig', paymentMethod: 'Bank Transfer', createdAt: Date.now() - 400 },
    { id: generateId('tx'), title: 'Grocery Run', amount: 1420, type: 'expense', category: 'Food', date: daysAgo(10), description: 'Weekly vegetables & snacks', paymentMethod: 'UPI', createdAt: Date.now() - 300 },
    { id: generateId('tx'), title: 'Previous Month Salary', amount: 32000, type: 'income', category: 'Salary', date: daysAgo(34), description: 'Monthly income', paymentMethod: 'Bank Transfer', createdAt: Date.now() - 250 },
    { id: generateId('tx'), title: 'Previous Month Rent & Bills', amount: 9500, type: 'expense', category: 'Bills', date: daysAgo(33), description: 'Home expenses', paymentMethod: 'Bank Transfer', createdAt: Date.now() - 200 },
    { id: generateId('tx'), title: 'Sneakers Purchase', amount: 2499, type: 'expense', category: 'Shopping', date: daysAgo(36), description: 'Running shoes', paymentMethod: 'Card', createdAt: Date.now() - 180 },
    { id: generateId('tx'), title: 'Cafe Hopping', amount: 980, type: 'expense', category: 'Food', date: daysAgo(38), description: 'Cold coffee & sandwiches', paymentMethod: 'UPI', createdAt: Date.now() - 160 },
    { id: generateId('tx'), title: 'Pharmacy Checkup', amount: 640, type: 'expense', category: 'Health', date: daysAgo(40), description: 'Vitamins & medicines', paymentMethod: 'Cash', createdAt: Date.now() - 140 },
    { id: generateId('tx'), title: 'Freelance Logo Pack', amount: 6000, type: 'income', category: 'Freelance', date: daysAgo(64), description: 'Brand identity', paymentMethod: 'Bank Transfer', createdAt: Date.now() - 120 },
    { id: generateId('tx'), title: 'Train Ticket Home', amount: 1850, type: 'expense', category: 'Travel', date: daysAgo(62), description: 'Round trip', paymentMethod: 'UPI', createdAt: Date.now() - 100 },
  ];
  state.budgets = { monthly: 18000, categories: { Food: 4000, Travel: 2500, Shopping: 3000, Bills: 3500 } };
  state.savingsGoals = [
    { id: generateId('goal'), name: 'Buy a Laptop', targetAmount: 60000, savedAmount: 15000, deadline: daysAgo(-150), note: 'For coding & creative projects', createdAt: Date.now() },
    { id: generateId('goal'), name: 'Emergency Buffer', targetAmount: 25000, savedAmount: 18500, deadline: '', note: 'Peace of mind fund', createdAt: Date.now() },
    { id: generateId('goal'), name: 'Weekend Mountain Trip', targetAmount: 12000, savedAmount: 6000, deadline: daysAgo(-60), note: 'Refresh & explore', createdAt: Date.now() },
  ];
  state.journalEntries = [
    { id: generateId('jr'), date: daysAgo(0), mood: '😊 Proud', text: 'Today I spent ₹185 on lunch and skipped ordering expensive evening coffee. Small wins add up fast!', createdAt: Date.now() },
    { id: generateId('jr'), date: daysAgo(3), mood: '🎯 Focused', text: 'Bought a design book instead of scrolling sale apps. Spending on skills always feels worthwhile.', createdAt: Date.now() - 1000 },
  ];
  saveData();
  updateDashboard();
  showToast('Sample journal loaded! Clear anytime in Settings.', 'success');
}

function attachEventListeners() {
  document.querySelectorAll('[data-nav]').forEach((el) => el.addEventListener('click', () => navigateTo(el.dataset.nav)));
  window.addEventListener('scroll', () => document.getElementById('siteHeader')?.classList.toggle('scrolled', window.scrollY > 24), { passive: true });
  document.querySelectorAll('[data-open-modal="txModal"]').forEach((btn) => btn.addEventListener('click', () => openTxModal()));
  document.querySelectorAll('[data-close-modal]').forEach((btn) => btn.addEventListener('click', () => closeModal(btn.dataset.closeModal)));
  document.querySelectorAll('.modal-backdrop').forEach((bd) => bd.addEventListener('click', (e) => { if (e.target === bd) bd.hidden = true; }));

  document.getElementById('headerAddBtn').addEventListener('click', () => openTxModal());
  document.getElementById('heroAddTxBtn').addEventListener('click', () => openTxModal());
  document.getElementById('fabAddBtn').addEventListener('click', () => openTxModal());
  document.getElementById('newGoalBtn').addEventListener('click', () => openGoalModal());
  document.getElementById('newJournalEntryBtn').addEventListener('click', () => openJournalModal());
  document.getElementById('loadSampleBtnHero').addEventListener('click', loadSampleJournal);
  document.getElementById('loadSampleBtnBanner').addEventListener('click', loadSampleJournal);
  document.getElementById('settingsLoadSampleBtn').addEventListener('click', loadSampleJournal);

  document.getElementById('confirmCancelBtn').addEventListener('click', () => { closeModal('confirmModal'); confirmCallback = null; });
  document.getElementById('confirmOkBtn').addEventListener('click', () => { const fn = confirmCallback; closeModal('confirmModal'); confirmCallback = null; if (fn) fn(); });

  document.getElementById('quickAddForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = document.getElementById('qaTitle').value.trim();
    const amount = Number(document.getElementById('qaAmount').value);
    const type = document.getElementById('qaType').value;
    const category = document.getElementById('qaCategory').value;
    if (!title) { showToast('Please enter a transaction title.', 'error'); return; }
    if (!(amount > 0)) { showToast('Please enter an amount greater than 0.', 'error'); return; }
    addTransaction({ title, amount, type, category, date: getTodayISO() });
    e.target.reset();
    // Reset category dropdown back to expense categories after e.target.reset() sets type to "expense"
    document.getElementById('qaCategory').innerHTML = CATEGORIES.map((c) => `<option value="${c.id}">${c.icon} ${c.id}</option>`).join('');
    showToast(`${type === 'income' ? 'Income' : 'Expense'} added to your journal!`, 'success');
  });

  document.getElementById('qaType').addEventListener('change', (e) => {
    const list = e.target.value === 'income' ? [...INCOME_EXTRA_CATEGORIES, ...CATEGORIES] : CATEGORIES;
    document.getElementById('qaCategory').innerHTML = list.map((c) => `<option value="${c.id}">${c.icon} ${c.id}</option>`).join('');
  });

  document.querySelectorAll('.type-btn').forEach((btn) => btn.addEventListener('click', () => setTxModalType(btn.dataset.type)));

  document.getElementById('txForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const err = document.getElementById('txFormError');
    const id = document.getElementById('txId').value;
    const title = document.getElementById('txTitle').value.trim();
    const amount = Number(document.getElementById('txAmount').value);
    const type = document.getElementById('txType').value;
    const category = document.getElementById('txCategory').value;
    const date = document.getElementById('txDate').value;
    const paymentMethod = document.getElementById('txPayment').value;
    const description = document.getElementById('txDescription').value.trim();
    if (!title) { err.textContent = 'Please enter a title.'; err.hidden = false; return; }
    if (!(amount > 0)) { err.textContent = 'Amount must be greater than 0.'; err.hidden = false; return; }
    if (!date) { err.textContent = 'Please pick a valid date.'; err.hidden = false; return; }
    err.hidden = true;
    if (id) { editTransaction(id, { title, amount, type, category, date, paymentMethod, description }); showToast('Transaction updated!', 'success'); }
    else { addTransaction({ title, amount, type, category, date, paymentMethod, description }); showToast('Transaction saved!', 'success'); }
    closeModal('txModal');
  });

  ['txSearchInput', 'txFilterType', 'txFilterCategory', 'txFilterFrom', 'txFilterTo', 'txSortBy'].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderTransactionsPage);
    document.getElementById(id).addEventListener('change', renderTransactionsPage);
  });
  document.getElementById('txClearFiltersBtn').addEventListener('click', () => {
    ['txSearchInput', 'txFilterFrom', 'txFilterTo'].forEach((id) => (document.getElementById(id).value = ''));
    document.getElementById('txFilterType').value = 'all';
    document.getElementById('txFilterCategory').value = 'all';
    document.getElementById('txSortBy').value = 'date-desc';
    renderTransactionsPage();
  });
  document.getElementById('exportCsvBtn').addEventListener('click', exportTransactionsCSV);

  document.getElementById('budgetMonthInput').addEventListener('change', renderBudgetPage);
  document.getElementById('categoryBudgetForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const cat = document.getElementById('cbCategory').value;
    const limit = Number(document.getElementById('cbLimit').value);
    if (!(limit > 0)) { showToast('Enter a valid positive budget limit.', 'error'); return; }
    saveCategoryBudget(cat, limit);
    document.getElementById('cbLimit').value = '';
  });

  document.querySelectorAll('.range-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.range-pill').forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      analyticsRange = pill.dataset.range;
      renderAnalyticsPage();
    });
  });

  document.getElementById('goalForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const err = document.getElementById('goalFormError');
    const id = document.getElementById('goalId').value;
    const name = document.getElementById('goalName').value.trim();
    const targetAmount = Number(document.getElementById('goalTarget').value);
    const savedAmount = Number(document.getElementById('goalSaved').value || 0);
    const deadline = document.getElementById('goalDeadline').value;
    const note = document.getElementById('goalNote').value.trim();
    if (!name || !(targetAmount > 0) || savedAmount < 0) { err.textContent = 'Check goal name and amounts.'; err.hidden = false; return; }
    err.hidden = true;
    if (id) { updateSavingsGoal(id, { name, targetAmount, savedAmount, deadline, note }); showToast('Savings goal updated!', 'success'); }
    else { addSavingsGoal({ name, targetAmount, savedAmount, deadline, note }); showToast('Savings goal created!', 'success'); }
    closeModal('goalModal');
  });

  document.getElementById('contribForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const err = document.getElementById('contribFormError');
    const amt = Number(document.getElementById('contribAmount').value);
    if (!(amt > 0)) { err.textContent = 'Enter an amount greater than 0.'; err.hidden = false; return; }
    err.hidden = true;
    updateGoalContribution(document.getElementById('contribGoalId').value, amt);
    closeModal('contribModal');
  });
  document.getElementById('contribWithdrawBtn').addEventListener('click', () => {
    const err = document.getElementById('contribFormError');
    const amt = Number(document.getElementById('contribAmount').value);
    if (!(amt > 0)) { err.textContent = 'Enter an amount greater than 0.'; err.hidden = false; return; }
    err.hidden = true;
    updateGoalContribution(document.getElementById('contribGoalId').value, -amt);
    closeModal('contribModal');
  });

  document.getElementById('journalForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const err = document.getElementById('journalFormError');
    const id = document.getElementById('journalId').value;
    const date = document.getElementById('journalDate').value;
    const mood = document.getElementById('journalMood').value;
    const text = document.getElementById('journalText').value.trim();
    if (!date || !text) { err.textContent = 'Select a date and write your reflection.'; err.hidden = false; return; }
    err.hidden = true;
    if (id) {
      const idx = state.journalEntries.findIndex((j) => j.id === id);
      if (idx !== -1) state.journalEntries[idx] = { ...state.journalEntries[idx], date, mood, text };
      showToast('Diary entry updated!', 'success');
    } else {
      state.journalEntries.unshift({ id: generateId('jr'), date, mood, text, createdAt: Date.now() });
      showToast('Diary note saved!', 'success');
    }
    saveData();
    closeModal('journalModal');
    renderJournalPage();
  });

  document.getElementById('calPrevBtn').addEventListener('click', () => { calendarCursor.setMonth(calendarCursor.getMonth() - 1); renderCalendar(); });
  document.getElementById('calNextBtn').addEventListener('click', () => { calendarCursor.setMonth(calendarCursor.getMonth() + 1); renderCalendar(); });

  document.getElementById('settingsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.settings.userName = document.getElementById('settingUserName').value.trim() || 'Explorer';
    state.settings.currency = document.getElementById('settingCurrency').value;
    state.settings.reducedMotion = document.getElementById('settingReducedMotion').checked;
    const sess = getSession();
    if (sess && sess.mode === 'account') {
      setSession({ ...sess, name: state.settings.userName });
    }
    saveData();
    updateDashboard();
    showToast('Preferences saved!', 'success');
  });

  document.getElementById('settingsExportJsonBtn').addEventListener('click', () => {
    downloadFile(JSON.stringify(state, null, 2), `kharcha-manager-backup-${getTodayISO()}.json`, 'application/json');
    showToast('JSON backup downloaded!', 'success');
  });
  document.getElementById('settingsImportJsonInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(reader.result);
        if (!imported || !Array.isArray(imported.transactions)) throw new Error('Invalid backup');
        localStorage.setItem(STORAGE_KEY, JSON.stringify(imported));
        loadData();
        updateDashboard();
        showToast('Backup restored!', 'success');
      } catch { showToast('Invalid JSON backup file.', 'error'); }
      e.target.value = '';
    };
    reader.readAsText(file);
  });
  document.getElementById('settingsResetBtn').addEventListener('click', () => {
    openConfirmDialog(
      'Reset Entire <em>Journal?</em>',
      'This permanently clears all transactions, budgets, goals, and diary notes stored in this browser.',
      'Clear Everything',
      () => { localStorage.removeItem(STORAGE_KEY); state = createEmptyState(); updateDashboard(); showToast('Journal reset.', 'info'); }
    );
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const vault = document.getElementById('authVault');
      if (vault && !vault.hidden) {
        if (!getSession()) setSession({ mode: 'guest', name: state.settings.userName || 'Explorer', at: Date.now() });
        closeAuthVault();
        return;
      }
      document.querySelectorAll('.modal-backdrop').forEach((m) => (m.hidden = true));
      return;
    }
    if (!document.getElementById('authVault')?.hidden) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openTxModal(); }
  });
}

function initApp() {
  loadData();
  populateCategorySelects();
  setupAuthVault();
  setupBookInteractions();
  attachEventListeners();
  setupMicroInteractions();
  document.getElementById('budgetMonthInput').value = getCurrentMonthISO();
  updateDashboard();

  // Gently hide the editorial stamp loader
  setTimeout(() => {
    document.getElementById('loader')?.classList.add('hide');
    // Show the 3D Auth Vault gently on first visit (never blocks existing data!)
    if (!getSession()) {
      openAuthVault();
    }
  }, 640);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initApp);
else initApp();
