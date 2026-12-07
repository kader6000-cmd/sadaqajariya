// ============================================================
// ختمة القرآن (جديد في v2.2)
// مبنية على تتبّع الصفحات المقروءة الموجود أصلاً في QuranModule
// (localStorage: sj_read_pages). لا تغيّر نص القرآن ولا طريقة التتبّع.
// ============================================================
window.KhatmaModule = (() => {
  const TOTAL_PAGES = 604;
  const DEFAULT_GOAL = 20; // صفحة/يوم ≈ جزء في اليوم → ختمة في شهر تقريباً
  const GOAL_KEY = 'sj_khatma_goal_pages';
  const READ_KEY = 'sj_read_pages';

  // --- منطق خالص (قابل للاختبار دون DOM) ---
  function uniqueValidPages(pages) {
    const set = new Set();
    (pages || []).forEach(p => {
      const n = Number(p);
      if (Number.isInteger(n) && n >= 1 && n <= TOTAL_PAGES) set.add(n);
    });
    return Array.from(set).sort((a, b) => a - b);
  }

  // readCount: عدد الصفحات المقروءة، goal: صفحات/يوم، today: تاريخ اليوم
  function computeStats(readCount, goalPagesPerDay, today) {
    const read = Math.max(0, Math.min(TOTAL_PAGES, readCount || 0));
    const goal = Math.max(1, Math.floor(goalPagesPerDay) || DEFAULT_GOAL);
    const remaining = TOTAL_PAGES - read;
    const pct = Math.round((read / TOTAL_PAGES) * 1000) / 10;
    const daysLeft = remaining <= 0 ? 0 : Math.ceil(remaining / goal);
    const finish = new Date(today || new Date());
    finish.setDate(finish.getDate() + daysLeft);
    return { read, remaining, pct, daysLeft, finishDate: finish, goal, total: TOTAL_PAGES };
  }

  function nextUnreadPage(pages) {
    const read = new Set(uniqueValidPages(pages));
    for (let p = 1; p <= TOTAL_PAGES; p++) {
      if (!read.has(p)) return p;
    }
    return 1; // اكتملت الختمة — نبدأ من جديد
  }

  // --- تخزين ---
  function getReadPages() {
    try {
      return uniqueValidPages(JSON.parse(localStorage.getItem(READ_KEY) || '[]'));
    } catch (e) { return []; }
  }

  function getGoal() {
    const v = Number(localStorage.getItem(GOAL_KEY) || DEFAULT_GOAL);
    return Number.isFinite(v) && v >= 1 && v <= TOTAL_PAGES ? Math.floor(v) : DEFAULT_GOAL;
  }

  function setGoal(pagesPerDay) {
    const v = Math.max(1, Math.min(TOTAL_PAGES, Math.floor(Number(pagesPerDay)) || DEFAULT_GOAL));
    try { localStorage.setItem(GOAL_KEY, String(v)); } catch (e) {}
    render();
  }

  function resetKhatma() {
    if (!confirm('هل تريد بدء ختمة جديدة؟ سيتم مسح علامات الصفحات المقروءة.')) return;
    try { localStorage.setItem(READ_KEY, '[]'); } catch (e) {}
    render();
    if (window.QuranModule && window.QuranModule.reloadReadPages) window.QuranModule.reloadReadPages();
  }

  function arNum(n) {
    return n.toLocaleString('ar-EG');
  }

  // الجزء الحالي حسب أول صفحة لم تُقرأ بعد (بحدود الأجزاء الحقيقية)
  function currentJuz(pages) {
    const next = nextUnreadPage(pages);
    const list = window.JUZ_LIST || [];
    for (const j of list) {
      if (next >= j.start && next <= j.end) return j.juz;
    }
    return 30;
  }

  function fmtDate(d) {
    try {
      return d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    } catch (e) {
      return d.toLocaleDateString();
    }
  }

  // --- العرض ---
  function cardHtml(stats, opts) {
    const done = stats.remaining <= 0;
    const goalChips = [10, 20, 40].map(g => `
      <button class="goal-chip ${g === stats.goal ? 'active' : ''}" onclick="KhatmaModule.setGoal(${g})">${g === 20 ? 'جزء/يوم' : g + ' صفحة/يوم'}</button>
    `).join('');
    return `
      <div class="card khatma-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div style="font-weight:800;font-size:1.05rem;">📖 ختمة القرآن الكريم</div>
          <span class="fatwa-tag" style="margin-top:0;white-space:nowrap;">${done ? 'ختمة مباركة ✓' : 'الجزء ' + arNum(stats.juz) + ' من 30'}</span>
        </div>
        <div style="font-size:0.85rem;color:var(--text-secondary);margin-top:6px;">
          قرأت <strong style="color:var(--gold-dark);">${arNum(stats.read)}</strong> من ${arNum(TOTAL_PAGES)} صفحة (${arNum(stats.pct)}٪)
        </div>
        <div class="progress-track" style="margin:10px 0 6px;"><div class="progress-fill" style="width:${stats.pct}%;"></div></div>
        ${done
          ? `<div style="font-size:0.9rem;font-weight:800;color:var(--gold-dark);text-align:center;padding:6px 0;">تقبّل الله منك — أتممتَ الختمة! 🌙</div>`
          : `<div style="font-size:0.82rem;color:var(--text-secondary);line-height:1.8;">
              متبقٍّ <strong>${arNum(stats.remaining)} صفحة</strong> · بهدفك الحالي (${arNum(stats.goal)} صفحة/يوم) تنتهي خلال <strong>${arNum(stats.daysLeft)} يوم</strong> تقريباً
              <br/>📅 التاريخ المتوقع للختم: <strong>${fmtDate(stats.finishDate)}</strong>
            </div>`}
        ${opts.full ? `
          <div style="margin-top:12px;">
            <div style="font-size:0.85rem;font-weight:700;margin-bottom:6px;">🎯 هدفك اليومي</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              ${goalChips}
              <input id="khatma-goal-input" class="form-input" style="width:110px;margin:0;padding:6px 10px;" type="number" min="1" max="604" inputmode="numeric" value="${stats.goal}" title="صفحات في اليوم" onchange="KhatmaModule.setGoal(this.value)" />
              <span style="font-size:0.8rem;color:var(--text-secondary);">صفحة/يوم</span>
            </div>
          </div>
          <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">
            <button class="btn-primary" style="flex:1;" onclick="KhatmaModule.continueReading()">متابعة القراءة ←</button>
            <button class="btn-outline" onclick="KhatmaModule.resetKhatma()">ختمة جديدة ↺</button>
          </div>` : `
          <div style="display:flex;gap:8px;margin-top:12px;">
            <button class="btn-primary" style="flex:1;" onclick="KhatmaModule.continueReading()">متابعة القراءة ←</button>
            <button class="btn-outline" onclick="App.navigate('quran')">إعدادات الختمة</button>
          </div>`}
      </div>`;
  }

  function render() {
    const pages = getReadPages();
    const stats = computeStats(pages.length, getGoal(), new Date());
    stats.juz = currentJuz(pages);
    const home = document.getElementById('khatma-home');
    if (home) home.innerHTML = cardHtml(stats, { full: false });
    const full = document.getElementById('khatma-quran');
    if (full) full.innerHTML = cardHtml(stats, { full: true });
  }

  function continueReading() {
    const page = nextUnreadPage(getReadPages());
    if (window.QuranModule) {
      window.App.navigate('quran');
      window.QuranModule.openPage(page);
    }
  }

  function init() {
    render();
  }

  return { init, render, setGoal, getGoal, resetKhatma, continueReading, computeStats, nextUnreadPage, uniqueValidPages, TOTAL_PAGES };
})();
