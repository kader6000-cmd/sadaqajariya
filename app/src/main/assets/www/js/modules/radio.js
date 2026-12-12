window.RadioModule = (() => {
  const audio = new Audio();
  audio.preload = 'none';

  let currentId = null;
  let currentTitle = '';
  let currentSub = '';
  // idle | loading | playing | paused | error — لا نعرض «يعمل» قبل حدث playing فعلي.
  let status = 'idle';
  let statusMessage = '';
  let urlQueue = [];
  let attemptGeneration = 0;
  let loadingTimer = null;
  let selectedReciter = window.QURAN_RECITERS[0];
  // قارئ المصحف: أربعة قراء مختارون، والاختيار محفوظ بين الجلسات.
  const MUSHAF_RECITER_IDS = ['husary', 'minshawi', 'abdulbasit', 'afasy'];
  let mushafReciterId = 'husary';
  try {
    const saved = localStorage.getItem('sj_reciter_id');
    if (MUSHAF_RECITER_IDS.includes(saved)) mushafReciterId = saved;
  } catch (e) {}

  function mushafReciters() {
    return MUSHAF_RECITER_IDS
      .map(id => window.QURAN_RECITERS.find(r => r.id === id))
      .filter(Boolean);
  }
  function reciterById(id) {
    return mushafReciters().find(r => r.id === id) || mushafReciters()[0];
  }
  function surahUrl(reciter, surahNum) {
    return `${reciter.server}${String(surahNum).padStart(3, '0')}.mp3`;
  }
  function surahStreamId(reciterId, surahNum) {
    return `rec_${reciterId}_${String(surahNum).padStart(3, '0')}`;
  }
  function getMushafReciterId() { return mushafReciterId; }
  function setMushafReciterId(id) {
    if (!MUSHAF_RECITER_IDS.includes(id)) return mushafReciterId;
    mushafReciterId = id;
    try { localStorage.setItem('sj_reciter_id', id); } catch (e) {}
    return mushafReciterId;
  }

  function isPlaying() {
    return status === 'playing';
  }

  function clearLoadingTimer() {
    if (loadingTimer) clearTimeout(loadingTimer);
    loadingTimer = null;
  }

  function statusText() {
    if (status === 'loading') return 'جاري الاتصال بالبث…';
    if (status === 'playing') return 'يعمل الآن';
    if (status === 'paused') return 'متوقف مؤقتاً';
    if (status === 'error') return statusMessage || 'تعذّر تشغيل البث — حاول مرة أخرى';
    return currentSub;
  }

  function updateMiniPlayer() {
    const bar = document.getElementById('mini-player');
    const titleEl = document.getElementById('mini-title');
    const subEl = document.getElementById('mini-sub');
    const btn = document.getElementById('mini-play-btn');
    if (!bar) return;

    if (currentId) {
      bar.classList.add('visible');
      document.body.classList.add('mini-player-open');
      titleEl.textContent = currentTitle;
      subEl.textContent = status === 'idle' ? currentSub : statusText();
      btn.textContent = status === 'playing' ? '⏸' : (status === 'loading' ? '…' : '▶');
      btn.setAttribute('aria-label', status === 'playing' ? 'إيقاف مؤقت' : 'تشغيل');
    } else {
      bar.classList.remove('visible');
      document.body.classList.remove('mini-player-open');
    }
  }

  function refreshUI() {
    updateMiniPlayer();
    renderRadios();
    // واجهة المصحف تعكس حالة تشغيل السورة الحالية بصدق.
    try {
      window.dispatchEvent(new CustomEvent('sj-audio-state', {
        detail: { currentId, status, statusMessage }
      }));
    } catch (e) {}
  }

  function setStatus(next, message) {
    status = next;
    statusMessage = message || '';
    refreshUI();
  }

  function failCurrentAttempt(generation, message) {
    if (generation !== attemptGeneration || !currentId) return;
    clearLoadingTimer();
    if (urlQueue.length) {
      startNextUrl(generation);
      return;
    }
    audio.pause();
    setStatus('error', message || 'تعذّر تشغيل البث — تحقق من الاتصال وحاول مرة أخرى');
  }

  function startNextUrl(generation) {
    const url = urlQueue.shift();
    if (!url) {
      failCurrentAttempt(generation);
      return;
    }

    status = 'loading';
    statusMessage = '';
    refreshUI();

    clearLoadingTimer();
    loadingTimer = setTimeout(() => {
      // مهلة سخية لبدء HLS على اتصال بطيء، لكنها لا تترك واجهة «يعمل» كاذبة.
      failCurrentAttempt(generation, 'انتهت مهلة الاتصال بالبث — حاول مرة أخرى');
    }, 20000);

    try {
      audio.pause();
      audio.src = url;
      audio.load();
      const promise = audio.play();
      if (promise && promise.catch) {
        promise.catch((err) => {
          // AbortError يحدث عند تبديل المحطة/الإيقاف أثناء بدء التشغيل؛ ليس فشل بث.
          if (err && err.name === 'AbortError') return;
          failCurrentAttempt(generation);
        });
      }
    } catch (e) {
      failCurrentAttempt(generation);
    }
  }

  function orderedUrls(url, fallbackUrl) {
    const urls = [url, fallbackUrl].filter(Boolean);
    // داخل تطبيق أندرويد (file://) نفضّل MP3 الخفيف؛ إذاعة القاهرة/الرياض
    // تحوّل Radiojar إلى HTTP، والتطبيق يسمح بهذا النطاق فقط عبر إعدادات الشبكة.
    // على الويب HTTPS نبدأ ببث HLS حتى لا يحجبه المتصفح كمحتوى مختلط.
    if (window.location.protocol === 'file:' && urls.length > 1) urls.reverse();
    return [...new Set(urls)];
  }

  function playStream(id, url, title, sub, fallbackUrl) {
    if (currentId === id && status === 'playing') {
      attemptGeneration++;
      clearLoadingTimer();
      audio.pause();
      setStatus('paused');
      return;
    }
    if (currentId === id && status === 'loading') return;
    if (currentId === id && status === 'paused' && audio.src && !audio.ended) {
      // استئناف السورة من مكانها بدل إعادة تحميلها من الأول.
      const generation = ++attemptGeneration;
      status = 'loading';
      statusMessage = '';
      refreshUI();
      clearLoadingTimer();
      loadingTimer = setTimeout(() => {
        failCurrentAttempt(generation, 'انتهت مهلة الاتصال بالتلاوة — حاول مرة أخرى');
      }, 20000);
      const promise = audio.play();
      if (promise && promise.catch) {
        promise.catch((err) => {
          if (err && err.name === 'AbortError') return;
          failCurrentAttempt(generation);
        });
      }
      return;
    }

    currentId = id;
    currentTitle = title;
    currentSub = sub;
    urlQueue = orderedUrls(url, fallbackUrl);
    const generation = ++attemptGeneration;
    startNextUrl(generation);
  }

  function playRadio(id) {
    const station = window.QURAN_RADIOS.find(r => r.id === id);
    if (!station) return;
    playStream(
      station.id,
      station.url,
      station.name,
      `إذاعة مباشرة — ${station.country}`,
      station.fallbackUrl
    );
  }

  function togglePlay() {
    if (!currentId) return;
    if (status === 'playing' || status === 'loading') {
      attemptGeneration++;
      clearLoadingTimer();
      audio.pause();
      setStatus('paused');
      return;
    }

    if (status === 'paused' && currentId.startsWith('rec_') && audio.src && !audio.ended) {
      const generation = ++attemptGeneration;
      status = 'loading';
      statusMessage = '';
      refreshUI();
      clearLoadingTimer();
      loadingTimer = setTimeout(() => {
        failCurrentAttempt(generation, 'انتهت مهلة الاتصال بالتلاوة — حاول مرة أخرى');
      }, 20000);
      const promise = audio.play();
      if (promise && promise.catch) {
        promise.catch((err) => {
          if (err && err.name === 'AbortError') return;
          failCurrentAttempt(generation);
        });
      }
      return;
    }

    // إعادة المحاولة بعد خطأ/إيقاف تبدأ من قائمة روابط المحطة الحالية إن كانت إذاعة.
    const station = window.QURAN_RADIOS.find(r => r.id === currentId);
    if (station) {
      playRadio(station.id);
      return;
    }
    const generation = ++attemptGeneration;
    urlQueue = audio.src ? [audio.src] : [];
    startNextUrl(generation);
  }

  function closePlayer() {
    attemptGeneration++;
    clearLoadingTimer();
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    currentId = null;
    currentTitle = '';
    currentSub = '';
    status = 'idle';
    statusMessage = '';
    urlQueue = [];
    refreshUI();
  }

  function renderRadios() {
    const el = document.getElementById('radios-list');
    if (!el) return;
    el.innerHTML = window.QURAN_RADIOS.map(r => {
      const isCurrent = currentId === r.id;
      const active = isCurrent && status === 'playing';
      const loading = isCurrent && status === 'loading';
      const error = isCurrent && status === 'error';
      const icon = active ? '⏸' : (loading ? '…' : (error ? '↻' : '▶'));
      const note = isCurrent && status !== 'idle'
        ? `<div class="radio-status ${error ? 'error' : ''}">${statusText()}</div>`
        : '';
      return `
        <div class="audio-card ${active ? 'playing' : ''} ${loading ? 'loading' : ''} ${error ? 'error' : ''}">
          <div>
            <div style="font-weight:800;font-size:0.95rem;">${r.name}</div>
            <div style="font-size:0.78rem;color:var(--text-secondary);">${r.country} · <span style="color:var(--gold-dark);font-weight:700;">${r.badge}</span></div>
            ${note}
          </div>
          <button class="play-circle" aria-label="${active ? 'إيقاف' : 'تشغيل'} ${r.name}" onclick="RadioModule.playRadio('${r.id}')">${icon}</button>
        </div>
      `;
    }).join('');
  }

  function renderReciters() {
    const el = document.getElementById('reciters-list');
    if (!el) return;
    el.innerHTML = window.QURAN_RECITERS.map((rec, idx) => `
      <div class="audio-card" onclick="RadioModule.openReciter(${idx})" style="cursor:pointer;">
        <div>
          <div style="font-weight:800;font-size:0.96rem;">الشيخ ${rec.name}</div>
          <div style="font-size:0.78rem;color:var(--text-secondary);">${rec.riwayah} · ${rec.country}</div>
        </div>
        <span style="font-size:0.82rem;font-weight:700;color:var(--gold-dark);">114 سورة ←</span>
      </div>
    `).join('');
  }

  function openReciter(idx) {
    selectedReciter = window.QURAN_RECITERS[idx];
    document.getElementById('reciters-list').style.display = 'none';
    const wrap = document.getElementById('reciter-surahs-wrap');
    wrap.style.display = 'block';
    document.getElementById('selected-reciter-name').textContent = `الشيخ ${selectedReciter.name}`;
    document.getElementById('reciter-surahs-list').innerHTML = window.SURAHS.map(s => {
      const padded = String(s.number).padStart(3, '0');
      const url = `${selectedReciter.server}${padded}.mp3`;
      const sid = `rec_${selectedReciter.id}_${padded}`;
      return `
        <div class="audio-card">
          <div>
            <div style="font-weight:800;font-size:0.92rem;">${s.number}. سورة ${s.name}</div>
            <div style="font-size:0.75rem;color:var(--text-secondary);">${s.type} · ${s.ayahs} آية</div>
          </div>
          <button class="play-circle" onclick="RadioModule.playStream('${sid}','${url}','سورة ${s.name}','الشيخ ${selectedReciter.name}')">▶</button>
        </div>
      `;
    }).join('');
  }

  function backToReciters() {
    document.getElementById('reciter-surahs-wrap').style.display = 'none';
    document.getElementById('reciters-list').style.display = 'block';
  }

  // --- الاستماع بدون إنترنت: حفظ السور في Cache Storage ---
  const OFFLINE_CACHE = 'sj-audio-offline-v1';
  async function offlineUrl(rec, surahNum) {
    try {
      if (!window.caches) return null;
      const cache = await caches.open(OFFLINE_CACHE);
      const res = await cache.match(surahUrl(rec, surahNum));
      if (!res) return null;
      const blob = await res.blob();
      return URL.createObjectURL(blob);
    } catch (e) { return null; }
  }
  async function isSurahOffline(surahNum, reciterId) {
    try {
      if (!window.caches) return false;
      const rec = reciterById(reciterId || mushafReciterId);
      const cache = await caches.open(OFFLINE_CACHE);
      return !!(await cache.match(surahUrl(rec, surahNum)));
    } catch (e) { return false; }
  }
  async function toggleOfflineSurah(surahNum, reciterId) {
    const rec = reciterById(reciterId || mushafReciterId);
    const url = surahUrl(rec, surahNum);
    const cache = await caches.open(OFFLINE_CACHE);
    if (await cache.match(url)) { await cache.delete(url); return 'removed'; }
    const res = await fetch(url);
    if (!res.ok) throw new Error('download failed');
    await cache.put(url, res);
    return 'saved';
  }

  function playSurah(surahNum, reciterId) {
    const rec = reciterById(reciterId || mushafReciterId);
    const s = window.SURAHS.find(x => x.number === surahNum) || window.SURAHS[0];
    const id = surahStreamId(rec.id, s.number);
    // لو السورة محفوظة على الجهاز نشغّلها من الذاكرة حتى بدون إنترنت.
    if (!(currentId === id && (status === 'playing' || status === 'paused'))) {
      offlineUrl(rec, s.number).then(local => {
        playStream(id, local || surahUrl(rec, s.number), `سورة ${s.name}`, `الشيخ ${rec.name}`);
      });
      return;
    }
    playStream(id, surahUrl(rec, s.number), `سورة ${s.name}`, `الشيخ ${rec.name}`);
  }

  function playSurahWithDefaultReciter(surahNum) {
    playSurah(surahNum, mushafReciterId);
  }

  // إيقاف تلاوة السورة فقط (الإذاعة المباشرة لا تتأثر عند مغادرة المصحف).
  function stopSurahAudio() {
    if (currentId && currentId.startsWith('rec_')) closePlayer();
  }

  function switchAudioTab(tab) {
    document.getElementById('aud-btn-radios').classList.toggle('active', tab === 'radios');
    document.getElementById('aud-btn-reciters').classList.toggle('active', tab === 'reciters');
    document.getElementById('radios-list').style.display = tab === 'radios' ? 'block' : 'none';
    document.getElementById('reciters-section').style.display = tab === 'reciters' ? 'block' : 'none';
  }

  function init() {
    renderRadios();
    renderReciters();

    audio.addEventListener('playing', () => {
      clearLoadingTimer();
      if (currentId) setStatus('playing');
    });
    audio.addEventListener('waiting', () => {
      if (currentId && status === 'playing') setStatus('loading');
    });
    audio.addEventListener('error', () => {
      if (!currentId || status === 'paused' || status === 'idle') return;
      failCurrentAttempt(attemptGeneration);
    });
    audio.addEventListener('ended', () => {
      clearLoadingTimer();
      // تشغيل مستمر: بعد انتهاء السورة تنتقل التلاوة للسورة التالية تلقائياً
      // (وبعد الناس ترجع للفاتحة) دون توقف.
      const m = currentId && currentId.match(/^rec_(.+)_(\d{3})$/);
      if (m) {
        const next = (parseInt(m[2], 10) % 114) + 1;
        playSurah(next, m[1]);
        try {
          window.dispatchEvent(new CustomEvent('sj-surah-advanced', { detail: { surahNum: next } }));
        } catch (e) {}
        return;
      }
      if (currentId) setStatus('paused');
    });
  }

  return {
    init,
    playStream,
    playRadio,
    togglePlay,
    closePlayer,
    openReciter,
    backToReciters,
    switchAudioTab,
    playSurahWithDefaultReciter,
    playSurah,
    isSurahOffline,
    toggleOfflineSurah,
    stopSurahAudio,
    mushafReciters,
    reciterById,
    surahUrl,
    surahStreamId,
    getMushafReciterId,
    setMushafReciterId,
    getState: () => ({ currentId, status, statusMessage }),
    // للاختبارات فقط: ترتيب الروابط وحالة المشغل دون كشف عنصر الصوت.
    _orderedUrls: orderedUrls,
    _status: () => status
  };
})();
