window.RadioModule = (() => {
  const audio = new Audio();
  let currentId = null;
  let currentTitle = '';
  let currentSub = '';
  let isPlaying = false;
  let selectedReciter = window.QURAN_RECITERS[0];

  function updateMiniPlayer() {
    const bar = document.getElementById('mini-player');
    const titleEl = document.getElementById('mini-title');
    const subEl = document.getElementById('mini-sub');
    const btn = document.getElementById('mini-play-btn');
    if (!bar) return;

    if (currentId) {
      bar.classList.add('visible');
      titleEl.textContent = currentTitle;
      subEl.textContent = currentSub;
      btn.textContent = isPlaying ? '⏸' : '▶';
    } else {
      bar.classList.remove('visible');
    }
  }

  function playStream(id, url, title, sub) {
    if (currentId === id && isPlaying) {
      audio.pause();
      isPlaying = false;
    } else {
      if (currentId !== id) {
        audio.src = url;
      }
      audio.play().catch(() => {});
      currentId = id;
      currentTitle = title;
      currentSub = sub;
      isPlaying = true;
    }
    updateMiniPlayer();
    renderRadios();
  }

  function togglePlay() {
    if (!currentId) return;
    if (isPlaying) {
      audio.pause();
      isPlaying = false;
    } else {
      audio.play().catch(() => {});
      isPlaying = true;
    }
    updateMiniPlayer();
    renderRadios();
  }

  function closePlayer() {
    audio.pause();
    audio.src = '';
    currentId = null;
    isPlaying = false;
    updateMiniPlayer();
    renderRadios();
  }

  function renderRadios() {
    const el = document.getElementById('radios-list');
    if (!el) return;
    el.innerHTML = window.QURAN_RADIOS.map(r => {
      const active = currentId === r.id && isPlaying;
      return `
        <div class="audio-card ${active ? 'playing' : ''}">
          <div>
            <div style="font-weight:800;font-size:0.95rem;">${r.name}</div>
            <div style="font-size:0.78rem;color:var(--text-secondary);">${r.country} · <span style="color:var(--gold-dark);font-weight:700;">${r.badge}</span></div>
          </div>
          <button class="play-circle" onclick="RadioModule.playStream('${r.id}','${r.url}','${r.name}','إذاعة مباشرة — ${r.country}')">${active ? '⏸' : '▶'}</button>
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

  function playSurahWithDefaultReciter(surahNum) {
    const rec = window.QURAN_RECITERS[0];
    const s = window.SURAHS.find(x => x.number === surahNum) || window.SURAHS[0];
    const padded = String(s.number).padStart(3, '0');
    const url = `${rec.server}${padded}.mp3`;
    playStream(`rec_${rec.id}_${padded}`, url, `سورة ${s.name}`, `الشيخ ${rec.name}`);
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
    audio.addEventListener('ended', () => {
      isPlaying = false;
      updateMiniPlayer();
    });
  }

  return { init, playStream, togglePlay, closePlayer, openReciter, backToReciters, switchAudioTab, playSurahWithDefaultReciter };
})();
