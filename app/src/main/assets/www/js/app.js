// رابط تحميل تطبيق أندرويد — مكان واحد فقط لتحديثه.
const APK_DOWNLOAD_URL = 'https://github.com/kader6000-cmd/sadaqajariya/releases/latest/download/sadaqa-jariya.apk';
window.APK_DOWNLOAD_URL = APK_DOWNLOAD_URL;
const WEB_APP_URL = 'https://kader6000-cmd.github.io/sadaqa-jariya/';
window.WEB_APP_URL = WEB_APP_URL;

window.App = (() => {
  let currentStoryKey = 'sleep';
  let currentStoryIdx = 0;
  let currentTapCount = 0;
  let storyCompleted = false;
  let swipeStart = null;
  let suppressClickUntil = 0;

  let currentView = 'home';
  function navigate(viewId, fromHistory) {
    if (!fromHistory && viewId !== currentView) {
      try { history.pushState({ view: viewId }, '', '#' + viewId); } catch (e) {}
    }
    currentView = viewId;
    if (viewId !== 'quran' && window.QuranModule) window.QuranModule.stopSurahAudio();
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const target = document.getElementById(`view-${viewId}`);
    if (target) target.classList.add('active');
    if (viewId === 'stories') renderStories();

    document.querySelectorAll('.nav-item').forEach(b => {
      b.classList.toggle('active', b.dataset.view === viewId);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  window.addEventListener('popstate', (e) => {
    const modal = document.querySelector('.story-modal.open, .book-modal.open');
    if (modal) { modal.classList.remove('open'); return; }
    const view = (e.state && e.state.view) || 'home';
    navigate(view, true);
  });
  try { history.replaceState({ view: 'home' }, '', '#home'); } catch (e) {}

  function openLocationSettings() {
    navigate('prayer');
    setTimeout(() => {
      const el = document.getElementById('city-select');
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.focus(); }
    }, 150);
  }

  function openNativeSettings() {
    if (window.AndroidBridge && typeof window.AndroidBridge.openSettings === 'function') {
      window.AndroidBridge.openSettings();
    }
  }

  function openTimeAzkar() {
    const h = new Date().getHours();
    openAzkar((h >= 15 || h < 4) ? 'evening' : 'morning');
  }

  // قصص الأنبياء
  function renderStories() {
    const list = document.getElementById('stories-list');
    if (!list || !window.PROPHET_STORIES || list.dataset.rendered) return;
    list.dataset.rendered = '1';
    list.innerHTML = window.PROPHET_STORIES.map((s, i) => `
      <div class="card" style="margin-bottom:10px;cursor:pointer;" onclick="App.openStory(${i})">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div style="font-weight:700;">${s.name}</div><span style="color:var(--gold-dark);">‹</span>
        </div>
        <div class="card-sub">${s.ref}</div>
      </div>`).join('');
  }
  function openStory(i) {
    const s = window.PROPHET_STORIES[i];
    if (!s) return;
    document.getElementById('story-detail-name').textContent = s.name;
    document.getElementById('story-detail-ref').textContent = 'مواضع القصة: ' + s.ref;
    document.getElementById('story-detail-text').textContent = s.text;
    document.getElementById('stories-list').style.display = 'none';
    document.getElementById('story-detail').style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function closeStory() {
    document.getElementById('story-detail').style.display = 'none';
    document.getElementById('stories-list').style.display = 'block';
  }

  function openQibla() {
    navigate('prayer');
    setTimeout(() => {
      const el = document.getElementById('qibla-section');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
  }

  // نافذة الأذكار والأدعية
  function openAzkar(key) {
    currentStoryKey = key;
    currentStoryIdx = 0;
    currentTapCount = 0;
    storyCompleted = false;
    const data = window.AZKAR_DATA[key];
    if (!data) return;
    const modal = document.getElementById('story-modal');
    modal.className = `story-modal open theme-${data.theme}`;
    renderStorySlide();
  }

  function renderStorySlide(direction) {
    const data = window.AZKAR_DATA[currentStoryKey];
    const storyText = document.getElementById('story-text');
    const tapBtn = document.getElementById('story-tap-btn');
    const noteEl = document.getElementById('story-note');
    document.getElementById('story-title').textContent = data.title;

    if (storyCompleted) {
      storyText.innerHTML = `<div class="story-done-box">
        <div style="font-size:2.4rem;margin-bottom:10px;">🤲</div>
        <div style="font-size:1.55rem;font-weight:700;margin-bottom:8px;">تقبّل الله منك</div>
        <div style="font-family:'IBM Plex Sans Arabic',sans-serif;font-size:0.98rem;opacity:0.86;line-height:1.8;">أتممتَ ${escapeHtml(data.title)} بحمد الله</div>
        <button class="btn-primary" style="margin-top:20px;font-family:'IBM Plex Sans Arabic',sans-serif;" onclick="App.closeAzkar()">إغلاق ✓</button>
      </div>`;
      noteEl.textContent = 'اللهم اجعله في ميزان حسناتك';
      tapBtn.textContent = '✓';
      return;
    }

    const item = data.items[currentStoryIdx];
    storyText.textContent = item.text;
    storyText.classList.remove('slide-next', 'slide-prev');
    if (direction) {
      void storyText.offsetWidth;
      storyText.classList.add(direction > 0 ? 'slide-next' : 'slide-prev');
    }
    noteEl.textContent = item.note;
    tapBtn.textContent = `${currentTapCount}/${item.count}`;

    const prog = document.getElementById('story-progress');
    prog.innerHTML = data.items.map((_, i) =>
      `<div class="story-seg ${i <= currentStoryIdx ? 'done' : ''}"></div>`
    ).join('');
  }

  function tapStoryCount() {
    if (storyCompleted) {
      closeAzkar();
      return;
    }
    const data = window.AZKAR_DATA[currentStoryKey];
    const item = data.items[currentStoryIdx];
    currentTapCount++;
    if (navigator.vibrate) navigator.vibrate(15);
    if (currentTapCount >= item.count) {
      if (currentStoryIdx < data.items.length - 1) {
        currentStoryIdx++;
        currentTapCount = 0;
        renderStorySlide(1);
        return;
      } else {
        storyCompleted = true;
        if (navigator.vibrate) navigator.vibrate([40, 40, 80]);
        if (window.CacheModule) window.CacheModule.logDailyActivity('azkar');
        renderStorySlide();
        return;
      }
    }
    renderStorySlide();
  }

  function nextStory(delta) {
    if (storyCompleted && delta < 0) {
      storyCompleted = false;
      renderStorySlide(-1);
      return true;
    }
    const data = window.AZKAR_DATA[currentStoryKey];
    const next = currentStoryIdx + delta;
    if (next >= 0 && next < data.items.length) {
      currentStoryIdx = next;
      currentTapCount = 0;
      storyCompleted = false;
      renderStorySlide(delta);
      return true;
    }
    return false;
  }

  function swipeDirection(dx, dy) {
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
    return dx > 0 ? 1 : -1;
  }

  function attachAzkarSwipe() {
    const modal = document.getElementById('story-modal');
    if (!modal || modal.dataset.swipeReady) return;
    modal.dataset.swipeReady = '1';

    modal.addEventListener('touchstart', (e) => {
      if (!modal.classList.contains('open') || e.touches.length !== 1) {
        swipeStart = null;
        return;
      }
      const t = e.touches[0];
      swipeStart = { x: t.clientX, y: t.clientY, time: Date.now() };
    }, { passive: true });

    modal.addEventListener('touchend', (e) => {
      if (!swipeStart || !e.changedTouches.length) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - swipeStart.x;
      const dy = t.clientY - swipeStart.y;
      const elapsed = Date.now() - swipeStart.time;
      swipeStart = null;
      const direction = elapsed <= 900 ? swipeDirection(dx, dy) : 0;
      if (!direction) return;
      suppressClickUntil = Date.now() + 450;
      nextStory(direction);
    }, { passive: true });

    modal.addEventListener('touchcancel', () => { swipeStart = null; }, { passive: true });

    modal.addEventListener('click', (e) => {
      if (Date.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }

  function shareCurrentZikr() {
    const data = window.AZKAR_DATA[currentStoryKey];
    const item = data.items[currentStoryIdx];
    const text = `${item.text}\n— من تطبيق صدقة جارية`;
    if (navigator.share) {
      navigator.share({ title: data.title, text }).catch(() => {});
    } else {
      copyShareText(text).then(() => showToast('تم نسخ الذكر ✓')).catch(() => {});
    }
  }

  function getDedicationName() {
    try { return (localStorage.getItem('sj_dedication_name') || '').trim(); } catch (e) { return ''; }
  }

  function editDedication() {
    const current = getDedicationName();
    const val = prompt('اكتب اسم شخص متوفى أو عزيز لإهداء ثواب التطبيق صدقة جارية عنه (اتركه فارغاً للإلغاء):', current);
    if (val === null) return;
    try { localStorage.setItem('sj_dedication_name', val.trim()); } catch (e) {}
    renderDedication();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function renderDedication() {
    const el = document.getElementById('dedication-home');
    if (!el) return;
    const name = getDedicationName();
    if (name) {
      el.innerHTML = `
        <div class="card dedication-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <div>
              <div style="font-size:0.76rem;color:var(--gold-dark);font-weight:700;">🤲 صدقة جارية عن</div>
              <div style="font-weight:700;font-size:1.02rem;margin-top:2px;">${escapeHtml(name)}</div>
              <div style="font-size:0.79rem;color:var(--text-secondary);margin-top:3px;">اللهم اغفر له وارحمه واجعل هذا العمل في ميزان حسناته</div>
            </div>
            <button class="btn-outline" style="padding:6px 10px;font-size:0.78rem;" onclick="App.editDedication()">تعديل</button>
          </div>
        </div>`;
    } else {
      el.innerHTML = `
        <div class="card dedication-card" style="cursor:pointer;" onclick="App.editDedication()">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <div>
              <div style="font-weight:700;font-size:0.92rem;">🤲 إهداء ثواب «صدقة جارية عن...»</div>
              <div style="font-size:0.79rem;color:var(--text-secondary);margin-top:2px;">اضغط لكتابة اسم متوفى أو عزيز ليظهر الدعاء له عند الفتح والمشاركة</div>
            </div>
            <span style="color:var(--gold-dark);font-weight:700;white-space:nowrap;">+ إضافة</span>
          </div>
        </div>`;
    }
  }

  function shareAppText() {
    return [
      '🌙 تطبيق صدقة جارية — القرآن الكريم والأذكار ومواقيت الصلاة والأحاديث والكتب الإسلامية',
      getDedicationName() ? `صدقة جارية عن: ${getDedicationName()} — اللهم اغفر له وارحمه` : 'صدقة جارية ابتغاء مرضاة الله',
      `🌐 نسخة الويب: ${WEB_APP_URL}`,
      `📱 تطبيق أندرويد: ${APK_DOWNLOAD_URL}`,
      'شاركه مع من تحب، فالدال على الخير كفاعله.'
    ].join('\n');
  }

  let shareToastTimer = null;
  function showToast(message) {
    const toast = document.getElementById('share-toast');
    if (toast) {
      toast.textContent = message;
      toast.classList.add('visible');
      if (shareToastTimer) clearTimeout(shareToastTimer);
      shareToastTimer = setTimeout(() => toast.classList.remove('visible'), 3000);
    }
  }

  function showShareConfirmation(message) {
    const status = document.getElementById('share-status');
    if (status) status.textContent = message;
    showToast(message);
  }

  async function copyShareText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      if (!document.execCommand('copy')) throw new Error('copy failed');
    } finally {
      document.body.removeChild(ta);
    }
  }

  async function shareApp() {
    const text = shareAppText();
    if (window.AndroidBridge && typeof window.AndroidBridge.shareText === 'function') {
      window.AndroidBridge.shareText('تطبيق صدقة جارية', text);
      showShareConfirmation('جزاك الله خيراً على المشاركة 🤲');
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: 'تطبيق صدقة جارية', text });
        showShareConfirmation('جزاك الله خيراً على المشاركة 🤲');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      await copyShareText(text);
      showShareConfirmation('تم نسخ نص المشاركة ✓ الصقه في أي مكان');
    } catch (e) {
      showShareConfirmation('تعذّر النسخ تلقائياً — انسخ رابط الويب من شريط العنوان');
    }
  }

  function closeAzkar() {
    document.getElementById('story-modal').classList.remove('open');
  }

  // أسماء الله الحسنى
  function renderAsma() {
    const dayIdx = new Date().getDate() % window.ASMA_ALLAH.length;
    const todayName = window.ASMA_ALLAH[dayIdx];
    document.getElementById('asma-today-name').textContent = todayName.name;
    document.getElementById('asma-today-meaning').textContent = todayName.meaning;

    const grid = document.getElementById('asma-grid');
    grid.innerHTML = window.ASMA_ALLAH.map((a, i) => `
      <div class="asma-card" onclick="App.openAsma(${i})">
        <span class="asma-num">${a.num}</span>
        <div class="asma-name quran-font">${a.name}</div>
      </div>
    `).join('');
  }

  let asmaIdx = 0;
  function renderAsmaModal() {
    const a = window.ASMA_ALLAH[asmaIdx];
    document.getElementById('asma-modal-num').textContent = 'الاسم ' + a.num + ' من 99';
    document.getElementById('asma-modal-name').textContent = a.name;
    document.getElementById('asma-modal-meaning').textContent = a.meaning;
    const refsEl = document.getElementById('asma-modal-refs');
    const pos = window.ASMA_POSITIONS && window.ASMA_POSITIONS[a.num];
    if (refsEl) {
      if (pos && pos.refs.length) {
        refsEl.innerHTML = '<div style="font-size:0.85rem;opacity:0.85;margin-bottom:8px;">من مواضع وروده في المصحف — اضغط للفتح:</div>' +
          pos.refs.map(r => {
            const s = window.SURAHS.find(x => x.number === r.s);
            return `<button class="btn-outline" style="margin:3px;padding:5px 12px;font-size:0.82rem;" onclick="App.openAsmaRef(${r.s},${r.a})">${s ? s.name : r.s} ${r.a}</button>`;
          }).join('');
      } else refsEl.innerHTML = '';
    }
    document.getElementById('asma-modal-counter').textContent = (asmaIdx + 1) + '/99';
    document.getElementById('asma-modal-progress').style.width = ((asmaIdx + 1) / 99 * 100) + '%';
  }
  function openAsma(i) {
    asmaIdx = i;
    renderAsmaModal();
    document.getElementById('asma-modal').classList.add('open');
  }
  function nextAsma(dir) {
    asmaIdx = (asmaIdx + dir + window.ASMA_ALLAH.length) % window.ASMA_ALLAH.length;
    renderAsmaModal();
  }
  function openAsmaRef(surah, ayah) {
    closeAsma();
    navigate('quran');
    if (window.QuranModule) window.QuranModule.openSurah(surah, ayah - 1);
  }
  function closeAsma() {
    document.getElementById('asma-modal').classList.remove('open');
  }
  document.addEventListener('DOMContentLoaded', () => {
    const body = document.getElementById('asma-modal-body');
    if (!body) return;
    let startX = null;
    body.addEventListener('touchstart', e => { startX = e.changedTouches[0].clientX; }, { passive: true });
    body.addEventListener('touchend', e => {
      if (startX === null) return;
      const dx = e.changedTouches[0].clientX - startX;
      startX = null;
      if (Math.abs(dx) < 45) return;
      nextAsma(dx < 0 ? 1 : -1);
    }, { passive: true });
  });

  // الوضع الليلي ومزامنته مع شريط حالة أندرويد
  function applyTheme(theme) {
    const dark = theme === 'dark';
    document.documentElement.classList.toggle('dark', dark);
    const btn = document.getElementById('theme-toggle');
    if (btn) btn.textContent = dark ? '☀️' : '🌙';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', dark ? '#0F1629' : '#FAF4E8');
    try { localStorage.setItem('sj_theme', theme); } catch (e) {}
    if (window.AndroidBridge && typeof window.AndroidBridge.setTheme === 'function') {
      try { window.AndroidBridge.setTheme(dark); } catch (e) {}
    }
  }

  function toggleTheme() {
    applyTheme(document.documentElement.classList.contains('dark') ? 'light' : 'dark');
  }

  function init() {
    if (window.location.protocol === 'file:' || /; wv\)/.test(navigator.userAgent || '')) {
      document.body.classList.add('native-app');
    }
    if (window.AndroidBridge) {
      const nativeBtn = document.getElementById('native-adhan-settings-btn');
      if (nativeBtn) nativeBtn.style.display = 'inline-flex';
    }

    let saved = null;
    try { saved = localStorage.getItem('sj_theme'); } catch (e) {}
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(saved || (prefersDark ? 'dark' : 'light'));

    window.QuranModule.init();
    window.KhatmaModule.init();
    window.BookReaderModule.init();
    window.TasbihModule.init();
    window.PrayerModule.init();
    window.RadioModule.init();
    window.FatwasModule.init();
    window.HadithModule.init();
    window.BooksModule.init();
    window.ZakatModule.init();
    renderAsma();
    renderDedication();
    if (window.CacheModule) window.CacheModule.renderStreakCard();
    attachAzkarSwipe();

    try {
      const azkar = new URLSearchParams(window.location.search).get('azkar');
      if (azkar === 'morning' || azkar === 'evening') openAzkar(azkar);
    } catch (e) {}

    const apkBtn = document.getElementById('apk-download-btn');
    if (apkBtn) apkBtn.href = APK_DOWNLOAD_URL;

    if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  return {
    init, navigate, openQibla, editDedication, renderDedication,
    openAzkar, openTimeAzkar, closeAzkar, tapStoryCount, nextStory, shareCurrentZikr,
    shareApp, shareAppText, showToast, openAsma, nextAsma, closeAsma, openAsmaRef,
    openLocationSettings, openNativeSettings, openStory, closeStory, toggleTheme, swipeDirection
  };
})();

document.addEventListener('DOMContentLoaded', () => window.App.init());
