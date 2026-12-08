window.QuranModule = (() => {
  let currentMode = 'hafs'; // 'hafs' | 'tajweed'
  let currentSurahNum = 67; // Start with Al-Mulk (like screenshot) or Fatihah
  let currentTafsirEdition = 'ar.muyassar';
  let loadedAyahs = [];
  let loadedTafsir = [];
  let selectedIdx = 0;
  let readPages = JSON.parse(localStorage.getItem('sj_read_pages') || '[1, 562]');

  // Parse AlQuran.cloud tajweed bracket notation into colored HTML spans
  function parseTajweed(raw) {
    if (!raw) return '';
    // Map tajweed rule codes to CSS classes
    const mapClass = (code) => {
      if (!code) return '';
      const c = code.toLowerCase();
      if (c === 'q') return 'tj-qalqalah';
      if (c === 'f' || c === 'c' || c === 'w') return 'tj-ikhfa';
      if (c === 'a' || c === 'u' || c === 'i' || c === 'd' || c === 'b') return 'tj-idgham';
      if (c === 'g') return 'tj-ghunnah';
      if (c === 'm' || c === 'o' || c === 'p' || c === 'n') return 'tj-madd';
      if (c === 'h' || c === 'l' || c === 's') return 'tj-hamza';
      return '';
    };
    return raw.replace(/\[([a-zA-Z])(?::\d+)?\[([^\]]+)\]/g, (_, code, text) => {
      const cls = mapClass(code);
      return cls ? `<span class="${cls}">${text}</span>` : text;
    });
  }

  function renderSurahList(filter = '') {
    const container = document.getElementById('surah-list-container');
    if (!container) return;
    const q = filter.trim();
    const list = window.SURAHS.filter(s =>
      !q || s.name.includes(q) || s.englishName.toLowerCase().includes(q.toLowerCase()) || String(s.number) === q
    );
    container.innerHTML = list.map(s => `
      <div class="surah-item" onclick="QuranModule.openSurah(${s.number})">
        <div class="surah-num">${s.number}</div>
        <div class="surah-meta">
          <div class="surah-name">سورة ${s.name}</div>
          <div class="surah-info">${s.type} · ${s.ayahs} آية · صفحة ${s.page}</div>
        </div>
        <div class="quran-font" style="font-size:1.25rem;color:var(--gold-dark);">${s.name}</div>
      </div>
    `).join('');
  }

  function renderJuzGrid() {
    const container = document.getElementById('juz-list-container');
    if (!container) return;
    container.innerHTML = window.JUZ_LIST.map(j => {
      let chips = '';
      for (let p = j.start; p <= j.end; p++) {
        const isRead = readPages.includes(p);
        const cls = isRead ? 'page-chip read' : 'page-chip';
        chips += `<button class="${cls}" onclick="QuranModule.openPage(${p})">${p}</button>`;
      }
      return `
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div>
              <div style="font-weight:800;font-size:1rem;">الجزء ${j.juz} · ${j.name}</div>
              <div style="font-size:0.78rem;color:var(--text-secondary);">${j.desc}</div>
            </div>
            <span style="font-size:0.75rem;color:var(--gold-dark);font-weight:700;">${j.end - j.start + 1} صفحة</span>
          </div>
          <div class="juz-pages-grid">${chips}</div>
        </div>
      `;
    }).join('');
  }

  function switchCatalogTab(tab) {
    document.getElementById('cat-btn-surahs').classList.toggle('active', tab === 'surahs');
    document.getElementById('cat-btn-juz').classList.toggle('active', tab === 'juz');
    document.getElementById('surah-catalog-wrap').style.display = tab === 'surahs' ? 'block' : 'none';
    document.getElementById('juz-list-container').style.display = tab === 'juz' ? 'block' : 'none';
    if (tab === 'juz') renderJuzGrid();
  }

  function openPage(pageNum) {
    // Find surah closest to this page
    let target = window.SURAHS[0];
    for (const s of window.SURAHS) {
      if (s.page <= pageNum) target = s;
      else break;
    }
    if (!readPages.includes(pageNum)) {
      readPages.push(pageNum);
      localStorage.setItem('sj_read_pages', JSON.stringify(readPages));
      if (window.KhatmaModule) window.KhatmaModule.render();
    }
    openSurah(target.number);
  }

  async function openSurah(num) {
    // الانتقال لسورة أخرى يوقف تلاوة السورة السابقة.
    if (num !== currentSurahNum && window.RadioModule) window.RadioModule.stopSurahAudio();
    currentSurahNum = num;
    const surahMeta = window.SURAHS.find(s => s.number === num) || window.SURAHS[0];
    document.getElementById('quran-catalog-view').style.display = 'none';
    document.getElementById('quran-reader-view').style.display = 'block';
    document.getElementById('reader-surah-title').textContent = `سورة ${surahMeta.name}`;
    document.getElementById('reader-surah-sub').textContent = `${surahMeta.englishName} · ${surahMeta.ayahs} آية · صفحة ${surahMeta.page}`;
    document.getElementById('mushaf-ayahs').innerHTML = '<div style="text-align:center;padding:40px 0;color:var(--text-secondary);">جاري تحميل السورة والتفسير...</div>';
    document.getElementById('tafsir-text').textContent = 'اضغط على أي آية لعرض تفسيرها هنا.';
    renderReciterPicker();
    updateSurahAudioUI();
    await loadSurahContent();
  }

  function closeReader() {
    stopSurahAudio();
    document.getElementById('quran-reader-view').style.display = 'none';
    document.getElementById('quran-catalog-view').style.display = 'block';
  }

  async function setMode(mode) {
    currentMode = mode;
    document.getElementById('mode-hafs').classList.toggle('active', mode === 'hafs');
    document.getElementById('mode-tajweed').classList.toggle('active', mode === 'tajweed');
    document.getElementById('tajweed-legend').style.display = mode === 'tajweed' ? 'flex' : 'none';
    await loadSurahContent();
  }

  async function changeTafsirEdition(edition) {
    currentTafsirEdition = edition;
    await loadSurahContent();
  }

  // --- Diacritic-insensitive helpers (Uthmani text puts shadda BEFORE fatha,
  // and uses alef-wasla ٱ U+0671 / superscript alef ٰ U+0670) ---
  function stripMarkup(s) {
    return s.replace(/\[[a-zA-Z](?::\d+)?\[/g, '').replace(/\]/g, '');
  }
  function normalizeArabic(s) {
    return s.replace(/\u0671/g, 'ا').replace(/[\u064B-\u0652\u0640\u0670]/g, '');
  }
  // Remove the bismillah prepended to ayah 1 of every surah except 1 and 9.
  // Works for both hafs (plain text) and tajweed (bracket markup) by checking
  // the first four words after stripping markup + diacritics.
  function stripLeadingBismillah(text) {
    const parts = text.split(' ');
    if (parts.length < 5) return text;
    const norm = parts.slice(0, 4).map(p => normalizeArabic(stripMarkup(p)));
    if (norm.join(' ') === 'بسم الله الرحمن الرحيم') return parts.slice(4).join(' ');
    return text;
  }

  async function loadSurahContent() {
    const bismillahEl = document.getElementById('mushaf-bismillah');
    bismillahEl.style.display = (currentSurahNum === 1 || currentSurahNum === 9) ? 'none' : 'block';

    // 1) Ayahs from the LOCAL bundled text first — no network needed, works offline.
    const localData = currentMode === 'tajweed' ? window.QURAN_TEXT_TAJWEED : window.QURAN_TEXT_HAFS;
    const localAyahs = localData && localData[currentSurahNum];
    let usedFallback = false;
    if (localAyahs && localAyahs.length) {
      loadedAyahs = localAyahs.map((t, i) => ({ numberInSurah: i + 1, text: t }));
      loadedTafsir = [];
      renderAyahs();
      document.getElementById('tafsir-text').textContent = 'جاري تحميل التفسير...';
    } else {
      // Safety net only (data file missing): offline fallback (Fatiha + Ikhlas).
      usedFallback = true;
      const fb = window.OFFLINE_SURAH_FALLBACK[String(currentSurahNum)] || window.OFFLINE_SURAH_FALLBACK['1'];
      loadedAyahs = fb.ayahs.map(a => ({ numberInSurah: a.numberInSurah, text: a.text }));
      loadedTafsir = fb.ayahs.map(a => ({ numberInSurah: a.numberInSurah, text: a.tafsir }));
      renderAyahs();
    }

    // 2) Tafsir live (needs internet). On failure, say so honestly — the ayah
    // text above is already shown from the local bundle.
    try {
      const tRes = await fetch(`https://api.alquran.cloud/v1/surah/${currentSurahNum}/${currentTafsirEdition}`);
      if (!tRes.ok) throw new Error('tafsir fetch failed');
      const tJson = await tRes.json();
      loadedTafsir = tJson.data.ayahs || [];
      selectAyah(selectedIdx);
    } catch (err) {
      if (usedFallback) {
        document.getElementById('tafsir-text').textContent = 'أنت غير متصل بالإنترنت — يتم عرض النسخة المحفوظة محلياً.';
      } else {
        loadedTafsir = [];
        document.getElementById('tafsir-text').textContent = 'التفسير يحتاج إنترنت — نص الآيات متاح دون إنترنت.';
      }
    }
  }

  function renderAyahs() {
    const container = document.getElementById('mushaf-ayahs');
    const html = loadedAyahs.map((a, idx) => {
      let text = a.text;
      // Strip leading bismillah on ayah 1 for non-fatihah surahs (both modes)
      if (currentSurahNum !== 1 && idx === 0) {
        text = stripLeadingBismillah(text);
      }
      const rendered = currentMode === 'tajweed' ? parseTajweed(text) : text;
      return `<span class="ayah-span" id="ayah-${idx}" onclick="QuranModule.selectAyah(${idx})">${rendered}<span class="ayah-marker">${a.numberInSurah}</span></span> `;
    }).join('');
    container.innerHTML = html;
    if (loadedAyahs.length > 0) selectAyah(0);
  }

  function selectAyah(idx) {
    selectedIdx = idx;
    document.querySelectorAll('.ayah-span.selected').forEach(el => el.classList.remove('selected'));
    const el = document.getElementById(`ayah-${idx}`);
    if (el) el.classList.add('selected');
    const ayah = loadedAyahs[idx];
    const tafsir = loadedTafsir[idx];
    const surahMeta = window.SURAHS.find(s => s.number === currentSurahNum);
    document.getElementById('tafsir-ayah-ref').textContent = `تفسير آية ${ayah ? ayah.numberInSurah : idx + 1} — سورة ${surahMeta ? surahMeta.name : ''}`;
    document.getElementById('tafsir-text').textContent = tafsir ? tafsir.text : 'التفسير غير متوفر لهذه الآية حالياً.';
  }

  function playCurrentSurah() {
    toggleSurahAudio();
  }

  function renderReciterPicker() {
    const sel = document.getElementById('reciter-select');
    if (!sel || !window.RadioModule) return;
    const current = window.RadioModule.getMushafReciterId();
    sel.innerHTML = window.RadioModule.mushafReciters().map(r =>
      `<option value="${r.id}">الشيخ ${r.name} — ${r.riwayah}</option>`
    ).join('');
    sel.value = current;
  }

  function setReciter(id) {
    if (!window.RadioModule) return;
    const wasPlayingThisSurah = isCurrentSurahStream();
    window.RadioModule.setMushafReciterId(id);
    renderReciterPicker();
    // تغيير القارئ أثناء سماع السورة يبدّل التلاوة فوراً للقارئ الجديد.
    if (wasPlayingThisSurah) {
      window.RadioModule.stopSurahAudio();
      window.RadioModule.playSurah(currentSurahNum, id);
    } else {
      updateSurahAudioUI();
    }
  }

  function isCurrentSurahStream() {
    if (!window.RadioModule) return false;
    const state = window.RadioModule.getState();
    const reciterId = window.RadioModule.getMushafReciterId();
    return state.currentId === window.RadioModule.surahStreamId(reciterId, currentSurahNum);
  }

  function toggleSurahAudio() {
    if (!window.RadioModule) return;
    window.RadioModule.playSurah(currentSurahNum, window.RadioModule.getMushafReciterId());
    updateSurahAudioUI();
  }

  function stopSurahAudio() {
    if (window.RadioModule) window.RadioModule.stopSurahAudio();
    updateSurahAudioUI();
  }

  function updateSurahAudioUI() {
    const btn = document.getElementById('surah-audio-btn');
    const statusEl = document.getElementById('surah-audio-status');
    if (!btn || !statusEl || !window.RadioModule) return;
    const rec = window.RadioModule.reciterById(window.RadioModule.getMushafReciterId());
    if (!isCurrentSurahStream()) {
      btn.textContent = '▶';
      btn.setAttribute('aria-label', 'تشغيل السورة');
      statusEl.classList.remove('error');
      statusEl.textContent = `اضغط تشغيل لسماع السورة كاملة بصوت الشيخ ${rec.name}`;
      return;
    }
    const state = window.RadioModule.getState();
    if (state.status === 'playing') {
      btn.textContent = '⏸';
      btn.setAttribute('aria-label', 'إيقاف مؤقت');
      statusEl.classList.remove('error');
      statusEl.textContent = `يعمل الآن — الشيخ ${rec.name} · اضغط للإيقاف المؤقت`;
    } else if (state.status === 'loading') {
      btn.textContent = '…';
      statusEl.classList.remove('error');
      statusEl.textContent = 'جاري الاتصال بالتلاوة…';
    } else if (state.status === 'error') {
      btn.textContent = '↻';
      btn.setAttribute('aria-label', 'إعادة محاولة تشغيل السورة');
      statusEl.classList.add('error');
      statusEl.textContent = state.statusMessage || 'تعذّر تشغيل التلاوة — تحقق من الاتصال واضغط لإعادة المحاولة';
    } else {
      btn.textContent = '▶';
      btn.setAttribute('aria-label', 'استئناف السورة');
      statusEl.classList.remove('error');
      statusEl.textContent = `متوقف مؤقتاً — الشيخ ${rec.name} · اضغط للاستئناف`;
    }
  }

  // مشاركة/نسخ الآية المحددة (جديد في v2.2) — نص الآية فقط، دون تعديل.
  function shareAyah() {
    const ayah = loadedAyahs[selectedIdx];
    if (!ayah) return;
    const surahMeta = window.SURAHS.find(s => s.number === currentSurahNum) || window.SURAHS[0];
    let text = stripMarkup(ayah.text);
    if (currentSurahNum !== 1 && selectedIdx === 0) text = stripLeadingBismillah(text);
    const full = `${text}\n— سورة ${surahMeta.name}، آية ${ayah.numberInSurah} · من تطبيق صدقة جارية`;
    if (navigator.share) {
      navigator.share({ title: `سورة ${surahMeta.name} — آية ${ayah.numberInSurah}`, text: full }).catch(() => {});
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(full).then(() => alert('تم نسخ الآية لمشاركتها.')).catch(() => fallbackCopy(full));
    } else {
      fallbackCopy(full);
    }
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    alert('تم نسخ الآية لمشاركتها.');
  }

  // إعادة قراءة الصفحات المقروءة من التخزين (بعد «ختمة جديدة» مثلاً)
  function reloadReadPages() {
    try { readPages = JSON.parse(localStorage.getItem('sj_read_pages') || '[]'); } catch (e) { readPages = []; }
    renderJuzGrid();
  }

  function init() {
    renderSurahList();
    renderReciterPicker();
    window.addEventListener('sj-audio-state', updateSurahAudioUI);
    const searchInput = document.getElementById('surah-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => renderSurahList(e.target.value));
    }
  }

  return { init, openSurah, openPage, closeReader, setMode, changeTafsirEdition, selectAyah, switchCatalogTab, playCurrentSurah, toggleSurahAudio, stopSurahAudio, setReciter, updateSurahAudioUI, shareAyah, reloadReadPages };
})();
