// ============================================================
// صدقة جارية — وحدة التخزين المؤقت (أوفلاين) وتتبع الورد اليومي (v4.0)
// تعمل على كلٍّ من file:// (WebView أندرويد) والويب HTTPS
// ============================================================
window.CacheModule = (() => {
  const DB_NAME = 'sj_offline_cache_v1';
  const STORE_NAME = 'kv';
  const STREAK_KEY = 'sj_daily_activity_v1';
  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
    return dbPromise;
  }

  async function idbGet(key) {
    try {
      const db = await openDb();
      if (!db) return null;
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
      });
    } catch (e) {
      return null;
    }
  }

  async function idbSet(key, value) {
    try {
      const db = await openDb();
      if (!db) return false;
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(value, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch (e) {
      return false;
    }
  }

  function lsGet(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed._exp && Date.now() > parsed._exp) {
        localStorage.removeItem(key);
        return null;
      }
      return parsed && typeof parsed === 'object' && '_val' in parsed ? parsed._val : parsed;
    } catch (e) {
      return null;
    }
  }

  function lsSet(key, val, ttlMs) {
    try {
      const payload = ttlMs ? { _val: val, _exp: Date.now() + ttlMs } : { _val: val };
      localStorage.setItem(key, JSON.stringify(payload));
      return true;
    } catch (e) {
      return false;
    }
  }

  function debounce(fn, delay) {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  function todayKey(d) {
    const t = d || new Date();
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  }

  // --- تتبع الورد والعبادة اليومية الحقيقي ---
  function getActivityMap() {
    try {
      const obj = JSON.parse(localStorage.getItem(STREAK_KEY) || '{}');
      return obj && typeof obj === 'object' ? obj : {};
    } catch (e) {
      return {};
    }
  }

  function logDailyActivity(kind) {
    const map = getActivityMap();
    const k = todayKey();
    if (!map[k]) map[k] = { quran: 0, azkar: 0, tasbih: 0 };
    if (kind === 'quran') map[k].quran = (map[k].quran || 0) + 1;
    else if (kind === 'azkar') map[k].azkar = (map[k].azkar || 0) + 1;
    else if (kind === 'tasbih') map[k].tasbih = (map[k].tasbih || 0) + 1;
    else map[k].done = true;

    // الاحتفاظ بآخر 45 يوماً فقط حتى لا يكبر التخزين
    const keys = Object.keys(map).sort();
    while (keys.length > 45) {
      delete map[keys.shift()];
    }
    try { localStorage.setItem(STREAK_KEY, JSON.stringify(map)); } catch (e) {}
    renderStreakCard();
  }

  function isDayActive(rec) {
    if (!rec) return false;
    return !!(rec.done || rec.quran > 0 || rec.azkar > 0 || rec.tasbih > 0);
  }

  function computeStreak(map) {
    let streak = 0;
    const d = new Date();
    // إذا لم يُسجّل اليوم بعد، نتحقق من الأمس لحساب السلسلة الجارية
    if (!isDayActive(map[todayKey(d)])) {
      d.setDate(d.getDate() - 1);
    }
    for (let i = 0; i < 45; i++) {
      if (isDayActive(map[todayKey(d)])) {
        streak++;
        d.setDate(d.getDate() - 1);
      } else {
        break;
      }
    }
    return streak;
  }

  function renderStreakCard() {
    const el = document.getElementById('streak-home');
    if (!el) return;
    const map = getActivityMap();
    const now = new Date();
    const todayStr = todayKey(now);
    const todayRec = map[todayStr] || { quran: 0, azkar: 0, tasbih: 0 };

    // الأسبوع العربي: يبدأ بالسبت (getDay(): 6=سبت, 0=أحد, ..., 5=جمعة)
    const arLabels = ['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'];
    const satOffset = (now.getDay() + 1) % 7; // 0 لو اليوم سبت
    const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - satOffset);

    let weekDoneCount = 0;
    const dotsHtml = arLabels.map((lbl, idx) => {
      const dayDate = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + idx);
      const key = todayKey(dayDate);
      const active = isDayActive(map[key]);
      if (active) weekDoneCount++;
      const isToday = key === todayStr;
      const cls = `day-circle${active ? ' done' : ''}${isToday ? ' today' : ''}`;
      return `<div class="day-dot"><span>${lbl}</span><div class="${cls}">${active ? '✓' : '•'}</div></div>`;
    }).join('');

    const streak = computeStreak(map);
    const todayScore = Math.min(3, (todayRec.quran > 0 ? 1 : 0) + (todayRec.azkar > 0 ? 1 : 0) + (todayRec.tasbih > 0 ? 1 : 0));
    const pct = Math.round((todayScore / 3) * 100);
    const badgeText = streak > 0
      ? `🔥 ${streak.toLocaleString('ar-EG')} ${streak === 1 ? 'يوم متواصل' : streak === 2 ? 'يومان متواصلان' : streak <= 10 ? 'أيام متواصلة' : 'يوماً متواصلاً'}`
      : 'ابدأ ورد اليوم';
    const subText = todayScore === 3
      ? 'ما شاء الله! أتممت ورد القرآن والأذكار والتسبيح اليوم'
      : 'القرآن · الأذكار · التسبيح — يُسجَّل تقدمك تلقائياً';

    el.innerHTML = `
      <div class="streak-card">
        <div class="streak-top">
          <div>
            <div style="font-weight:700;font-size:0.98rem;">وردك اليومي ومتابعة الأسبوع</div>
            <div style="font-size:0.82rem;color:var(--text-secondary);margin-top:2px;">${subText}</div>
          </div>
          <span class="streak-badge">${badgeText}</span>
        </div>
        <div class="streak-days">${dotsHtml}</div>
        <div class="progress-row">
          <span>إنجاز اليوم</span>
          <div class="progress-track"><div class="progress-fill" style="width:${pct}%;"></div></div>
          <span style="color:var(--gold-dark);">${todayScore.toLocaleString('ar-EG')}/٣ مهام</span>
        </div>
      </div>`;
  }

  return { idbGet, idbSet, lsGet, lsSet, debounce, todayKey, logDailyActivity, renderStreakCard };
})();
