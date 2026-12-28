window.QuranModule = (() => {
  let currentMode = 'hafs'; // 'hafs' | 'tajweed' | 'warsh'
  let currentSurahNum = 67;
  let currentTafsirEdition = 'ar.muyassar';
  let loadedAyahs = [];
  let loadedTafsir = [];
  let selectedIdx = 0;
  let lastSelectedEl = null;
  let loadGeneration = 0;
  let searchIndex = null;
  let focusMode = false;

  let readPages = [];
  try { readPages = JSON.parse(localStorage.getItem('sj_read_pages') || '[]'); } catch (e) { readPages = []; }
  let fontSizeRem = Number(localStorage.getItem('sj_quran_font_size')) || 1.55;
  if (!isFinite(fontSizeRem)) fontSizeRem = 1.55;
  let bookmarks = [];
  try { bookmarks = JSON.parse(localStorage.getItem('sj_bookmarks') || '[]'); } catch (e) { bookmarks = []; }
  let pendingAyahIdx = null;

  function parseTajweed(raw) {
    if (!raw) return '';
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
    const q = normalizeSearchArabic(filter.trim());
    const qRaw = filter.trim().toLowerCase();
    const list = window.SURAHS.filter(s =>
      !q ||
      normalizeSearchArabic(s.name).includes(q) ||
      s.englishName.toLowerCase().includes(qRaw) ||
      String(s.number) === qRaw
    );
    if (!list.length) {
      container.innerHTML = '<div class="card" style="text-align:center;color:var(--text-secondary);">لم يتم العثور على سورة مطابقة.</div>';
      return;
    }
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
    const readSet = new Set(readPages);
    container.innerHTML = window.JUZ_LIST.map(j => {
      let chips = '';
      for (let p = j.start; p <= j.end; p++) {
        const cls = readSet.has(p) ? 'page-chip read' : 'page-chip';
        chips += `<button class="${cls}" onclick="QuranModule.openPage(${p})">${p}</button>`;
      }
      return `
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div>
              <div style="font-weight:700;font-size:0.98rem;">الجزء ${j.juz} · ${j.name}</div>
              <div style="font-size:0.78rem;color:var(--text-secondary);">${j.desc}</div>
            </div>
            <span style="font-size:0.76rem;color:var(--gold-dark);font-weight:700;">${j.end - j.start + 1} صفحة</span>
          </div>
          <div class="juz-pages-grid">${chips}</div>
        </div>
      `;
    }).join('');
  }

  function switchCatalogTab(tab) {
    ['surahs', 'juz', 'search', 'bookmarks'].forEach(t => {
      const btn = document.getElementById(`cat-btn-${t}`);
      if (btn) btn.classList.toggle('active', tab === t);
    });
    const map = {
      surahs: 'surah-catalog-wrap',
      juz: 'juz-list-container',
      search: 'ayah-search-wrap',
      bookmarks: 'bookmarks-list-container'
    };
    Object.entries(map).forEach(([k, id]) => {
      const el = document.getElementById(id);
      if (el) el.style.display = tab === k ? 'block' : 'none';
    });
    if (tab === 'juz') renderJuzGrid();
    if (tab === 'bookmarks') renderBookmarks();
  }

  function applyFontSize() {
    const flow = document.getElementById('mushaf-ayahs');
    if (flow) flow.style.fontSize = `${fontSizeRem.toFixed(2)}rem`;
  }

  function adjustFontSize(delta) {
    fontSizeRem = Math.max(1.15, Math.min(2.5, fontSizeRem + delta));
    try { localStorage.setItem('sj_quran_font_size', fontSizeRem.toFixed(2)); } catch (e) {}
    applyFontSize();
  }

  function toggleFocusMode() {
    focusMode = !focusMode;
    const reader = document.getElementById('quran-reader-view');
    const btn = document.getElementById('focus-mode-btn');
    if (reader) reader.classList.toggle('mushaf-focus-mode', focusMode);
    if (btn) btn.title = focusMode ? 'إظهار الأدوات' : 'وضع القراءة الهادئة';
    if (window.App && window.App.showToast) {
      window.App.showToast(focusMode ? 'تم تفعيل وضع القراءة الهادئة' : 'تم إظهار أدوات القراءة');
    }
  }

  function saveLastRead(surahNum, ayahIdx) {
    const meta = window.SURAHS.find(s => s.number === surahNum);
    if (!meta) return;
    const rec = { surah: surahNum, ayahIdx, ayahNum: ayahIdx + 1, name: meta.name };
    try { localStorage.setItem('sj_last_read', JSON.stringify(rec)); } catch (e) {}
    renderLastReadHome();
    if (window.CacheModule) window.CacheModule.logDailyActivity('quran');
  }

  function renderLastReadHome() {
    const el = document.getElementById('last-read-home');
    const quickSub = document.getElementById('quick-quran-sub');
    let rec = null;
    try { rec = JSON.parse(localStorage.getItem('sj_last_read') || 'null'); } catch (e) {}
    if (quickSub) {
      quickSub.textContent = (rec && rec.name) ? `سورة ${rec.name}` : 'ورد اليوم';
    }
    if (!el) return;
    if (!rec || !rec.surah) {
      el.innerHTML = '';
      return;
    }
    el.innerHTML = `
      <div class="card last-read-card" onclick="QuranModule.continueLastRead()" style="cursor:pointer;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <div>
            <div style="font-size:0.76rem;color:var(--gold-dark);font-weight:700;">🔖 متابعة القراءة من حيث توقفت</div>
            <div style="font-weight:700;font-size:0.98rem;margin-top:2px;">سورة ${String(rec.name).replace(/[<>&]/g, '')} — الآية ${Number(rec.ayahNum) || 1}</div>
          </div>
          <span class="btn-primary" style="padding:7px 12px;font-size:0.8rem;">متابعة ←</span>
        </div>
      </div>`;
  }

  function continueLastRead() {
    let rec = null;
    try { rec = JSON.parse(localStorage.getItem('sj_last_read') || 'null'); } catch (e) {}
    if (rec && rec.surah) {
      window.App.navigate('quran');
      openSurah(rec.surah, rec.ayahIdx || 0);
    }
  }

  function toggleBookmark() {
    const ayah = loadedAyahs[selectedIdx];
    const meta = window.SURAHS.find(s => s.number === currentSurahNum);
    if (!ayah || !meta) return;
    const key = `${currentSurahNum}:${selectedIdx}`;
    const existing = bookmarks.findIndex(b => `${b.surah}:${b.ayahIdx}` === key);
    if (existing >= 0) {
      bookmarks.splice(existing, 1);
    } else {
      const preview = stripMarkup(ayah.text).slice(0, 70);
      bookmarks.unshift({ surah: currentSurahNum, ayahIdx: selectedIdx, ayahNum: ayah.numberInSurah, name: meta.name, preview });
    }
    try { localStorage.setItem('sj_bookmarks', JSON.stringify(bookmarks)); } catch (e) {}
    updateBookmarkBtn();
  }

  function updateBookmarkBtn() {
    const btn = document.getElementById('bookmark-ayah-btn');
    if (!btn) return;
    const saved = bookmarks.some(b => b.surah === currentSurahNum && b.ayahIdx === selectedIdx);
    btn.textContent = saved ? '🔖 محفوظة ✓' : '🔖 حفظ علامة';
  }

  function removeBookmark(idx) {
    bookmarks.splice(idx, 1);
    try { localStorage.setItem('sj_bookmarks', JSON.stringify(bookmarks)); } catch (e) {}
    renderBookmarks();
  }

  function renderBookmarks() {
    const el = document.getElementById('bookmarks-list-container');
    if (!el) return;
    if (!bookmarks.length) {
      el.innerHTML = '<div class="card" style="text-align:center;color:var(--text-secondary);">لا توجد علامات مرجعية بعد — اضغط «حفظ علامة» أثناء قراءة أي آية.</div>';
      return;
    }
    el.innerHTML = bookmarks.map((b, i) => `
      <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <div style="flex:1;cursor:pointer;" onclick="QuranModule.openSurah(${b.surah}, ${b.ayahIdx})">
          <div style="font-weight:700;font-size:0.94rem;color:var(--gold-dark);">🔖 سورة ${b.name} — الآية ${b.ayahNum}</div>
          <div class="quran-font" style="font-size:1.05rem;margin-top:4px;">${b.preview}…</div>
        </div>
        <button class="icon-btn" style="width:34px;height:34px;font-size:0.9rem;" onclick="QuranModule.removeBookmark(${i})" title="حذف">✕</button>
      </div>
    `).join('');
  }

  // --- فهرس بحث فائق السرعة (يُبنى مرة واحدة فقط في الذاكرة) ---
  function normalizeSearchArabic(s) {
    return normalizeArabic(String(s || ''))
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه');
  }

  function buildSearchIndex() {
    if (searchIndex) return searchIndex;
    const data = window.QURAN_TEXT_HAFS || {};
    const flat = [];
    for (let s = 1; s <= 114; s++) {
      const arr = data[s];
      if (!arr) continue;
      const meta = window.SURAHS[s - 1];
      const name = meta ? meta.name : '';
      for (let i = 0; i < arr.length; i++) {
        flat.push({
          surah: s,
          name,
          ayahIdx: i,
          ayahNum: i + 1,
          text: arr[i],
          norm: normalizeSearchArabic(arr[i])
        });
      }
    }
    searchIndex = flat;
    return searchIndex;
  }

  async function searchAyahs(rawQuery) {
    const resultsEl = document.getElementById('ayah-search-results');
    if (!resultsEl) return;
    const q = normalizeSearchArabic(String(rawQuery || '').trim());
    if (q.length < 2) {
      resultsEl.innerHTML = '<div class="card" style="text-align:center;color:var(--text-secondary);">اكتب كلمتين أو أكثر للبحث في جميع آيات القرآن الكريم (أوفلاين).</div>';
      return;
    }
    if (!window.QURAN_TEXT_HAFS) {
      resultsEl.innerHTML = '<div class="card" style="text-align:center;color:var(--text-secondary);">جاري تجهيز فهرس البحث...</div>';
    }
    await ensureQuranText('hafs');
    const idx = buildSearchIndex();
    const hits = [];
    for (let i = 0; i < idx.length && hits.length < 50; i++) {
      if (idx[i].norm.includes(q)) hits.push(idx[i]);
    }
    if (!hits.length) {
      resultsEl.innerHTML = '<div class="card" style="text-align:center;color:var(--text-secondary);">لم يتم العثور على آية مطابقة.</div>';
      return;
    }
    resultsEl.innerHTML = `<div style="font-size:0.82rem;color:var(--gold-dark);font-weight:700;margin-bottom:8px;">النتائج: ${hits.length}${hits.length === 50 ? '+' : ''} آية</div>` +
      hits.map(h => `
        <div class="card" style="cursor:pointer;" onclick="QuranModule.openSurah(${h.surah}, ${h.ayahIdx})">
          <div style="font-weight:700;font-size:0.84rem;color:var(--gold-dark);">سورة ${h.name} · الآية ${h.ayahNum}</div>
          <div class="quran-font" style="font-size:1.25rem;line-height:1.95;margin-top:4px;">${h.text}</div>
        </div>
      `).join('');
  }

  function surahPageRange(surahNum) {
    const idx = window.SURAHS.findIndex(s => s.number === surahNum);
    if (idx < 0) return [1, 1];
    const start = window.SURAHS[idx].page;
    const next = window.SURAHS[idx + 1];
    const end = next ? Math.max(start, next.page - (next.page > start ? 1 : 0)) : 604;
    return [start, end];
  }

  function markCurrentSurahRead() {
    const [start, end] = surahPageRange(currentSurahNum);
    const set = new Set(readPages);
    for (let p = start; p <= end; p++) set.add(p);
    readPages = Array.from(set).sort((a, b) => a - b);
    try { localStorage.setItem('sj_read_pages', JSON.stringify(readPages)); } catch (e) {}
    if (window.KhatmaModule) window.KhatmaModule.render();
    if (window.CacheModule) window.CacheModule.logDailyActivity('quran');
    updateMarkReadBtn();
    const meta = window.SURAHS.find(s => s.number === currentSurahNum);
    if (window.App && window.App.showToast) {
      window.App.showToast(`تقبّل الله! تم تسجيل قراءة سورة ${meta ? meta.name : ''} ✓`);
    }
  }

  function updateMarkReadBtn() {
    const btn = document.getElementById('mark-page-read-btn');
    if (!btn) return;
    const [start, end] = surahPageRange(currentSurahNum);
    const set = new Set(readPages);
    let allRead = true;
    for (let p = start; p <= end; p++) {
      if (!set.has(p)) { allRead = false; break; }
    }
    btn.textContent = allRead ? '✓ مقروءة في الختمة' : '✓ أتممت القراءة';
  }

  function goAdjacentSurah(delta) {
    const next = currentSurahNum + delta;
    if (next >= 1 && next <= 114) {
      openSurah(next, 0);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function updateSurahNavButtons() {
    const prevBtn = document.getElementById('surah-prev-btn');
    const nextBtn = document.getElementById('surah-next-btn');
    if (prevBtn) prevBtn.disabled = currentSurahNum <= 1;
    if (nextBtn) nextBtn.disabled = currentSurahNum >= 114;
    updateMarkReadBtn();
  }

  function openPage(pageNum) {
    let target = window.SURAHS[0];
    for (const s of window.SURAHS) {
      if (s.page <= pageNum) target = s;
      else break;
    }
    if (!readPages.includes(pageNum)) {
      readPages.push(pageNum);
      try { localStorage.setItem('sj_read_pages', JSON.stringify(readPages)); } catch (e) {}
      if (window.KhatmaModule) window.KhatmaModule.render();
    }
    openSurah(target.number);
  }

  async function openSurah(num, targetAyahIdx = 0) {
    pendingAyahIdx = targetAyahIdx;
    if (num !== currentSurahNum && window.RadioModule) window.RadioModule.stopSurahAudio();
    currentSurahNum = num;
    const surahMeta = window.SURAHS.find(s => s.number === num) || window.SURAHS[0];
    document.getElementById('quran-catalog-view').style.display = 'none';
    document.getElementById('quran-reader-view').style.display = 'block';
    document.getElementById('reader-surah-title').textContent = `سورة ${surahMeta.name}`;
    document.getElementById('reader-surah-sub').textContent = `${surahMeta.type} · ${surahMeta.ayahs} آية · صفحة ${surahMeta.page}`;
    document.getElementById('mushaf-ayahs').innerHTML = '<div style="text-align:center;padding:40px 0;color:var(--text-secondary);">جاري تحميل السورة والتفسير...</div>';
    document.getElementById('tafsir-text').textContent = 'اضغط على أي آية لعرض تفسيرها هنا.';
    renderReciterPicker();
    updateSurahAudioUI();
    updateSurahNavButtons();
    refreshDownloadBtn();
    if (window.CacheModule) window.CacheModule.logDailyActivity('quran');
    await loadSurahContent();
  }

  function closeReader() {
    stopSurahAudio();
    document.getElementById('quran-reader-view').style.display = 'none';
    document.getElementById('quran-catalog-view').style.display = 'block';
  }

  const TEXT_FILES = { hafs: 'QURAN_TEXT_HAFS', tajweed: 'QURAN_TEXT_TAJWEED', warsh: 'QURAN_TEXT_WARSH' };
  const loadingScripts = {};
  async function ensureQuranText(mode) {
    const key = TEXT_FILES[mode] || TEXT_FILES.hafs;
    if (window[key]) return;
    if (loadingScripts[mode]) return loadingScripts[mode];
    loadingScripts[mode] = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = `./js/data/quran_text_${mode}.js`;
      s.onload = resolve;
      s.onerror = resolve;
      document.head.appendChild(s);
    });
    return loadingScripts[mode];
  }

  async function setMode(mode) {
    currentMode = mode;
    document.getElementById('mode-hafs').classList.toggle('active', mode === 'hafs');
    document.getElementById('mode-tajweed').classList.toggle('active', mode === 'tajweed');
    document.getElementById('mode-warsh').classList.toggle('active', mode === 'warsh');
    await ensureQuranText(mode);
    document.getElementById('tajweed-legend').style.display = mode === 'tajweed' ? 'flex' : 'none';
    await loadSurahContent();
  }

  async function changeTafsirEdition(edition) {
    currentTafsirEdition = edition;
    await loadSurahContent();
  }

  function stripMarkup(s) {
    return s.replace(/\[[a-zA-Z](?::\d+)?\[/g, '').replace(/\]/g, '');
  }
  function normalizeArabic(s) {
    return s.replace(/\u0671/g, 'ا').replace(/[\u064B-\u0652\u0640\u0670\u06D6-\u06ED]/g, '');
  }
  function stripLeadingBismillah(text) {
    const parts = text.split(' ');
    if (parts.length < 5) return text;
    const norm = parts.slice(0, 4).map(p => normalizeArabic(stripMarkup(p)));
    if (norm.join(' ') === 'بسم الله الرحمن الرحيم') return parts.slice(4).join(' ');
    return text;
  }

  async function loadSurahContent() {
    const gen = ++loadGeneration;
    const surahNum = currentSurahNum;
    const edition = currentTafsirEdition;

    const bismillahEl = document.getElementById('mushaf-bismillah');
    bismillahEl.style.display = (surahNum === 1 || surahNum === 9) ? 'none' : 'block';

    await ensureQuranText(currentMode);
    if (gen !== loadGeneration) return;

    const localData = currentMode === 'tajweed'
      ? window.QURAN_TEXT_TAJWEED
      : (currentMode === 'warsh' ? window.QURAN_TEXT_WARSH : window.QURAN_TEXT_HAFS);
    const localAyahs = localData && localData[surahNum];
    let usedFallback = false;
    if (localAyahs && localAyahs.length) {
      loadedAyahs = localAyahs.map((t, i) => ({ numberInSurah: i + 1, text: t }));
      loadedTafsir = [];
      renderAyahs();
      document.getElementById('tafsir-text').textContent = 'جاري تحميل التفسير...';
    } else {
      usedFallback = true;
      const fb = window.OFFLINE_SURAH_FALLBACK[String(surahNum)] || window.OFFLINE_SURAH_FALLBACK['1'];
      loadedAyahs = fb.ayahs.map(a => ({ numberInSurah: a.numberInSurah, text: a.text }));
      loadedTafsir = fb.ayahs.map(a => ({ numberInSurah: a.numberInSurah, text: a.tafsir }));
      renderAyahs();
    }

    // 2) التفسير: من IndexedDB أولاً (أوفلاين فوري داخل WebView)، ثم الشبكة
    const tafsirKey = `tafsir_${edition}_${surahNum}`;
    try {
      const cachedTafsir = window.CacheModule ? await window.CacheModule.idbGet(tafsirKey) : null;
      if (gen !== loadGeneration) return;
      if (Array.isArray(cachedTafsir) && cachedTafsir.length) {
        loadedTafsir = cachedTafsir;
        selectAyah(selectedIdx, false);
        return;
      }

      const tRes = await fetch(`https://api.alquran.cloud/v1/surah/${surahNum}/${edition}`);
      if (!tRes.ok) throw new Error('tafsir fetch failed');
      const tJson = await tRes.json();
      if (gen !== loadGeneration) return;
      loadedTafsir = (tJson.data && tJson.data.ayahs) || [];
      if (loadedTafsir.length && window.CacheModule) {
        window.CacheModule.idbSet(tafsirKey, loadedTafsir);
      }
      selectAyah(selectedIdx, false);
    } catch (err) {
      if (gen !== loadGeneration) return;
      if (usedFallback) {
        document.getElementById('tafsir-text').textContent = 'أنت غير متصل بالإنترنت — يتم عرض النسخة المحفوظة محلياً.';
      } else {
        loadedTafsir = [];
        document.getElementById('tafsir-text').textContent = 'التفسير يحتاج إنترنت لأول مرة — نص الآيات متاح دائماً دون إنترنت.';
      }
    }
  }

  function renderAyahs() {
    const container = document.getElementById('mushaf-ayahs');
    lastSelectedEl = null;
    const html = loadedAyahs.map((a, idx) => {
      let text = a.text;
      if (currentSurahNum !== 1 && idx === 0) {
        text = stripLeadingBismillah(text);
      }
      const rendered = currentMode === 'tajweed' ? parseTajweed(text) : text;
      return `<span class="ayah-span" id="ayah-${idx}" onclick="QuranModule.selectAyah(${idx}, true)">${rendered}<span class="ayah-marker">${a.numberInSurah}</span></span> `;
    }).join('');
    container.innerHTML = html;
    applyFontSize();
    if (loadedAyahs.length > 0) {
      const idx = (pendingAyahIdx != null && pendingAyahIdx < loadedAyahs.length) ? pendingAyahIdx : 0;
      pendingAyahIdx = null;
      selectAyah(idx, false);
      if (idx > 0) {
        setTimeout(() => {
          const el = document.getElementById(`ayah-${idx}`);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 120);
      }
    }
  }

  function selectAyah(idx, save) {
    selectedIdx = idx;
    if (lastSelectedEl) lastSelectedEl.classList.remove('selected');
    const el = document.getElementById(`ayah-${idx}`);
    if (el) {
      el.classList.add('selected');
      lastSelectedEl = el;
    }
    const ayah = loadedAyahs[idx];
    const tafsir = loadedTafsir[idx];
    const surahMeta = window.SURAHS.find(s => s.number === currentSurahNum);
    document.getElementById('tafsir-ayah-ref').textContent = `تفسير آية ${ayah ? ayah.numberInSurah : idx + 1} — سورة ${surahMeta ? surahMeta.name : ''}`;
    document.getElementById('tafsir-text').textContent = tafsir ? tafsir.text : 'التفسير غير متوفر لهذه الآية حالياً.';
    if (save) saveLastRead(currentSurahNum, idx);
    updateBookmarkBtn();
  }

  function playCurrentSurah() { toggleSurahAudio(); }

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
    if (wasPlayingThisSurah) {
      window.RadioModule.stopSurahAudio();
      window.RadioModule.playSurah(currentSurahNum, id);
    } else {
      updateSurahAudioUI();
    }
    refreshDownloadBtn();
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
      btn.innerHTML = '<span class="surah-play-icon">▶</span><span class="surah-play-label">تشغيل القرآن</span>';
      btn.setAttribute('aria-label', 'تشغيل السورة');
      statusEl.classList.remove('error');
      statusEl.textContent = `اضغط تشغيل لسماع السورة كاملة بصوت الشيخ ${rec.name}`;
      return;
    }
    const state = window.RadioModule.getState();
    if (state.status === 'playing') {
      btn.innerHTML = '<span class="surah-play-icon">⏸</span><span class="surah-play-label">إيقاف مؤقت</span>';
      btn.setAttribute('aria-label', 'إيقاف مؤقت');
      statusEl.classList.remove('error');
      statusEl.textContent = `يعمل الآن — الشيخ ${rec.name} · تشغيل مستمر تلقائياً`;
    } else if (state.status === 'loading') {
      btn.innerHTML = '<span class="surah-play-icon">…</span><span class="surah-play-label">جاري الاتصال</span>';
      statusEl.classList.remove('error');
      statusEl.textContent = 'جاري الاتصال بالتلاوة…';
    } else if (state.status === 'error') {
      btn.innerHTML = '<span class="surah-play-icon">↻</span><span class="surah-play-label">إعادة المحاولة</span>';
      btn.setAttribute('aria-label', 'إعادة محاولة تشغيل السورة');
      statusEl.classList.add('error');
      statusEl.textContent = state.statusMessage || 'تعذّر تشغيل التلاوة — تحقق من الاتصال وحاول مرة أخرى';
    } else {
      btn.innerHTML = '<span class="surah-play-icon">▶</span><span class="surah-play-label">تشغيل القرآن</span>';
      btn.setAttribute('aria-label', 'استئناف السورة');
      statusEl.classList.remove('error');
      statusEl.textContent = `متوقف مؤقتاً — الشيخ ${rec.name} · اضغط للاستئناف`;
    }
  }

  async function toggleSurahDownload() {
    const btn = document.getElementById('surah-download-btn');
    if (!window.RadioModule || !RadioModule.toggleOfflineSurah) return;
    btn.disabled = true;
    btn.textContent = 'جاري التنزيل...';
    try {
      const state = await RadioModule.toggleOfflineSurah(currentSurahNum, window.RadioModule.getMushafReciterId());
      btn.textContent = state === 'saved' ? '✓ محفوظة بدون إنترنت — اضغط للحذف' : '⬇ تنزيل السورة للاستماع بدون إنترنت';
    } catch (e) {
      btn.textContent = 'تعذر التنزيل — تحقق من الإنترنت وحاول مرة أخرى';
    }
    btn.disabled = false;
  }

  async function refreshDownloadBtn() {
    const btn = document.getElementById('surah-download-btn');
    if (!btn || !window.RadioModule || !RadioModule.isSurahOffline) return;
    try {
      const saved = await RadioModule.isSurahOffline(currentSurahNum, window.RadioModule.getMushafReciterId());
      btn.textContent = saved ? '✓ محفوظة بدون إنترنت — اضغط للحذف' : '⬇ تنزيل السورة للاستماع بدون إنترنت';
    } catch (e) {}
  }

  function shareAyah() {
    const ayah = loadedAyahs[selectedIdx];
    if (!ayah) return;
    const surahMeta = window.SURAHS.find(s => s.number === currentSurahNum) || window.SURAHS[0];
    let text = stripMarkup(ayah.text);
    if (currentSurahNum !== 1 && selectedIdx === 0) text = stripLeadingBismillah(text);
    if (window.ShareCardModule) {
      window.ShareCardModule.open(`﴿ ${text} ﴾`, `سورة ${surahMeta.name} — الآية ${ayah.numberInSurah}`, '📖 آية من القرآن الكريم');
      return;
    }
    const full = `${text}\n— سورة ${surahMeta.name}، آية ${ayah.numberInSurah} · من تطبيق صدقة جارية`;
    if (navigator.share) {
      navigator.share({ title: `سورة ${surahMeta.name} — آية ${ayah.numberInSurah}`, text: full }).catch(() => {});
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(full).then(() => {
        if (window.App && window.App.showToast) window.App.showToast('تم نسخ الآية ✓');
      }).catch(() => {});
    }
  }

  function reloadReadPages() {
    try { readPages = JSON.parse(localStorage.getItem('sj_read_pages') || '[]'); } catch (e) { readPages = []; }
    renderJuzGrid();
  }

  function init() {
    renderSurahList();
    renderLastReadHome();
    const deb = window.CacheModule ? window.CacheModule.debounce : (fn => fn);
    const ayahSearch = document.getElementById('ayah-search-input');
    if (ayahSearch) ayahSearch.addEventListener('input', deb((e) => searchAyahs(e.target.value), 180));
    renderReciterPicker();
    window.addEventListener('sj-audio-state', updateSurahAudioUI);
    window.addEventListener('sj-surah-advanced', (e) => {
      const num = e.detail && e.detail.surahNum;
      const reader = document.getElementById('quran-reader-view');
      if (!num || !reader || reader.style.display === 'none') return;
      currentSurahNum = num;
      openSurah(num);
    });
    const searchInput = document.getElementById('surah-search');
    if (searchInput) {
      searchInput.addEventListener('input', deb((e) => renderSurahList(e.target.value), 120));
    }
  }

  return {
    init, openSurah, adjustFontSize, continueLastRead, toggleBookmark, removeBookmark,
    searchAyahs, openPage, closeReader, setMode, changeTafsirEdition, selectAyah,
    switchCatalogTab, playCurrentSurah, toggleSurahAudio, stopSurahAudio,
    toggleSurahDownload, setReciter, updateSurahAudioUI, shareAyah, reloadReadPages,
    goAdjacentSurah, markCurrentSurahRead, toggleFocusMode
  };
})();
