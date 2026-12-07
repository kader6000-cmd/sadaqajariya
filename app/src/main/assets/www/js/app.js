// رابط تحميل تطبيق أندرويد — مكان واحد فقط لتحديثه.
// يشير إلى أحدث إصدار على GitHub Releases؛ يعمل فور إنشاء أول إصدار.
const APK_DOWNLOAD_URL = 'https://github.com/kader6000-cmd/sadaqajariya/releases/latest/download/sadaqa-jariya.apk';
window.APK_DOWNLOAD_URL = APK_DOWNLOAD_URL;

window.App = (() => {
  let currentStoryKey = 'sleep';
  let currentStoryIdx = 0;
  let currentTapCount = 0;

  function navigate(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const target = document.getElementById(`view-${viewId}`);
    if (target) target.classList.add('active');

    document.querySelectorAll('.nav-item').forEach(b => {
      b.classList.toggle('active', b.dataset.view === viewId);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Story-style Azkar & Duas Modal (Images 7 & 8)
  function openAzkar(key) {
    currentStoryKey = key;
    currentStoryIdx = 0;
    currentTapCount = 0;
    const data = window.AZKAR_DATA[key];
    if (!data) return;
    const modal = document.getElementById('story-modal');
    modal.className = `story-modal open theme-${data.theme}`;
    renderStorySlide();
  }

  function renderStorySlide() {
    const data = window.AZKAR_DATA[currentStoryKey];
    const item = data.items[currentStoryIdx];
    document.getElementById('story-title').textContent = data.title;
    document.getElementById('story-text').textContent = item.text;
    document.getElementById('story-note').textContent = item.note;
    document.getElementById('story-tap-btn').textContent = `${currentTapCount}/${item.count}`;

    const prog = document.getElementById('story-progress');
    prog.innerHTML = data.items.map((_, i) =>
      `<div class="story-seg ${i <= currentStoryIdx ? 'done' : ''}"></div>`
    ).join('');
  }

  function tapStoryCount() {
    const data = window.AZKAR_DATA[currentStoryKey];
    const item = data.items[currentStoryIdx];
    currentTapCount++;
    if (navigator.vibrate) navigator.vibrate(15);
    if (currentTapCount >= item.count) {
      if (currentStoryIdx < data.items.length - 1) {
        currentStoryIdx++;
        currentTapCount = 0;
      } else {
        closeAzkar();
        return;
      }
    }
    renderStorySlide();
  }

  function nextStory(delta) {
    const data = window.AZKAR_DATA[currentStoryKey];
    const next = currentStoryIdx + delta;
    if (next >= 0 && next < data.items.length) {
      currentStoryIdx = next;
      currentTapCount = 0;
      renderStorySlide();
    }
  }

  function shareCurrentZikr() {
    const data = window.AZKAR_DATA[currentStoryKey];
    const item = data.items[currentStoryIdx];
    const text = `${item.text}\n— من تطبيق صدقة جارية`;
    if (navigator.share) {
      navigator.share({ title: data.title, text }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      alert('تم نسخ الذكر لمشاركته.');
    }
  }

  function closeAzkar() {
    document.getElementById('story-modal').classList.remove('open');
  }

  // Asma Allah Al-Husna (Image 9)
  function renderAsma() {
    const dayIdx = new Date().getDate() % window.ASMA_ALLAH.length;
    const todayName = window.ASMA_ALLAH[dayIdx];
    document.getElementById('asma-today-name').textContent = todayName.name;
    document.getElementById('asma-today-meaning').textContent = todayName.meaning;

    const grid = document.getElementById('asma-grid');
    grid.innerHTML = window.ASMA_ALLAH.map(a => `
      <div class="asma-card" onclick="App.showAsmaMeaning('${a.name}','${a.meaning}')">
        <span class="asma-num">${a.num}</span>
        <div class="asma-name quran-font">${a.name}</div>
      </div>
    `).join('');
  }

  function showAsmaMeaning(name, meaning) {
    document.getElementById('asma-today-name').textContent = name;
    document.getElementById('asma-today-meaning').textContent = meaning;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Night mode (v2.1) — persisted, defaults to system preference
  function applyTheme(theme) {
    const dark = theme === 'dark';
    document.documentElement.classList.toggle('dark', dark);
    const btn = document.getElementById('theme-toggle');
    if (btn) btn.textContent = dark ? '☀️' : '🌙';
    try { localStorage.setItem('sj_theme', theme); } catch (e) {}
  }

  function toggleTheme() {
    applyTheme(document.documentElement.classList.contains('dark') ? 'light' : 'dark');
  }

  function init() {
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

    // زر تحميل تطبيق أندرويد (بطاقة الرئيسية) — الرابط من ثابت واحد
    const apkBtn = document.getElementById('apk-download-btn');
    if (apkBtn) apkBtn.href = APK_DOWNLOAD_URL;

    // Register Service Worker for PWA
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  return { init, navigate, openAzkar, closeAzkar, tapStoryCount, nextStory, shareCurrentZikr, showAsmaMeaning, toggleTheme };
})();

document.addEventListener('DOMContentLoaded', () => window.App.init());
