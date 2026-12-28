window.PrayerModule = (() => {
  let coords = { lat: 30.0444, lng: 31.2357, city: 'القاهرة، مصر' }; // Default Cairo
  let timings = null;
  let qiblaAngle = 136.2; // Default Cairo Qibla bearing
  let locationSource = 'city'; // city | gps
  let compassAttached = false;
  let compassUsesAbsolute = false;
  let lastHeading = null;
  let wasQiblaAligned = false;
  let magneticDeclination = 0;

  // Performance state — prevents DOM thrashing every second
  let lastRenderedNextKey = null;
  let lastRenderedSig = '';
  let lastCheckedMinute = -1;
  let lastDateKey = '';

  // --- الأذان داخل التطبيق ---
  let adhanEnabled = false;
  try { adhanEnabled = localStorage.getItem('sj_adhan_enabled') === '1'; } catch (e) {}
  let adhanAudio = null;
  let adhanAudioVoiceId = null;
  const ADHAN_VOICES = [
    { id: 'rifaat', name: 'الشيخ محمد رفعت — القاهرة', src: './assets/audio/adhan-rifaat.mp3' },
    { id: 'makkah', name: 'أذان مكة المكرمة — علي أحمد ملا', src: './assets/audio/adhan-makkah.mp3' },
    { id: 'madinah', name: 'أذان المدينة المنورة — المسجد النبوي', src: './assets/audio/adhan-madinah.mp3' }
  ];
  let adhanVoiceId = 'rifaat';
  try {
    const savedVoice = localStorage.getItem('sj_adhan_voice');
    if (ADHAN_VOICES.some(v => v.id === savedVoice)) adhanVoiceId = savedVoice;
  } catch (e) {}
  function adhanVoiceById(id) {
    return ADHAN_VOICES.find(v => v.id === id) || ADHAN_VOICES[0];
  }
  let rung = {};
  try { rung = JSON.parse(localStorage.getItem('sj_adhan_rung') || '{}'); } catch (e) {}
  let currentReminder = null;

  // --- منطق خالص ---
  function toMins(hhmm) {
    if (!hhmm || typeof hhmm !== 'string') return -1;
    const clean = hhmm.split(' ')[0];
    const parts = clean.split(':').map(Number);
    if (parts.length < 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) return -1;
    return parts[0] * 60 + parts[1];
  }

  function cleanTime(hhmm) {
    return String(hhmm || '--:--').split(' ')[0];
  }

  function dateKey(d) {
    const t = d || new Date();
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  }

  function pickReminder(nowMins, t) {
    if (!t) return null;
    const fajr = toMins(t.Fajr), dhuhr = toMins(t.Dhuhr), asr = toMins(t.Asr), isha = toMins(t.Isha);
    if (fajr >= 0 && dhuhr >= 0 && nowMins >= fajr && nowMins < dhuhr) return 'morning';
    if (asr >= 0 && isha >= 0 && nowMins >= asr && nowMins < isha) return 'evening';
    return null;
  }

  // --- التاريخ الهجري وعدّاد رمضان ---
  function hijriParts(date) {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC'
    }).formatToParts(date);
    const out = {};
    parts.forEach(part => {
      if (part.type === 'day' || part.type === 'month' || part.type === 'year') {
        out[part.type] = Number(part.value);
      }
    });
    return out;
  }

  function utcNoon(year, monthIndex, day) {
    return new Date(Date.UTC(year, monthIndex, day, 12, 0, 0));
  }

  function ramadanStartUtc(hijriYear, fromDate) {
    const from = utcNoon(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
    const current = hijriParts(from);
    let estimateDays = Math.round(((hijriYear - current.year) * 354.37) +
      ((9 - current.month) * 29.53) - (current.day - 1));
    let candidate = new Date(from.getTime() + estimateDays * 86400000);
    for (let i = 0; i < 90; i++) {
      const h = hijriParts(candidate);
      if (h.year === hijriYear && h.month === 9 && h.day === 1) return candidate;
      const candidateSerial = (h.year * 372) + (h.month * 31) + h.day;
      const targetSerial = (hijriYear * 372) + (9 * 31) + 1;
      candidate = new Date(candidate.getTime() + (candidateSerial < targetSerial ? 86400000 : -86400000));
    }
    return candidate;
  }

  function ramadanCountdown(now) {
    const today = now || new Date();
    const todayUtc = utcNoon(today.getFullYear(), today.getMonth(), today.getDate());
    const current = hijriParts(todayUtc);
    if (current.month === 9) {
      return { days: 0, hijriYear: current.year, inRamadan: true, date: todayUtc };
    }
    const targetYear = current.month < 9 ? current.year : current.year + 1;
    const start = ramadanStartUtc(targetYear, today);
    const days = Math.max(0, Math.round((start - todayUtc) / 86400000));
    return { days, hijriYear: targetYear, inRamadan: false, date: start };
  }

  function renderHomeDates() {
    const now = new Date();
    const hijriEl = document.getElementById('home-hijri-date');
    const gregEl = document.getElementById('home-gregorian-date');
    try {
      if (gregEl) {
        gregEl.textContent = new Intl.DateTimeFormat('ar-EG', {
          weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
        }).format(now) + ' م';
      }
    } catch (e) {}
    const ramadanEl = document.getElementById('home-ramadan-countdown');
    try {
      if (hijriEl) {
        hijriEl.textContent = new Intl.DateTimeFormat('ar-EG-u-ca-islamic-umalqura', {
          weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
        }).format(now);
      }
      if (ramadanEl) {
        const c = ramadanCountdown(now);
        ramadanEl.textContent = c.inRamadan
          ? `🌙 رمضان مبارك ${c.hijriYear} هـ`
          : `🌙 باقي ${c.days} يوم على رمضان ${c.hijriYear} هـ`;
      }
    } catch (e) {
      if (ramadanEl) ramadanEl.textContent = '';
    }
    updateQuickAzkarLabel(now);
  }

  function updateQuickAzkarLabel(now) {
    const lbl = document.getElementById('quick-azkar-label');
    if (!lbl) return;
    const h = (now || new Date()).getHours();
    lbl.textContent = (h >= 15 || h < 4) ? 'أذكار المساء' : 'أذكار الصباح';
  }

  const CITIES = [
    { city: 'القاهرة، مصر', lat: 30.0444, lng: 31.2357 },
    { city: 'الإسكندرية، مصر', lat: 31.2001, lng: 29.9187 },
    { city: 'مكة المكرمة، السعودية', lat: 21.4225, lng: 39.8262 },
    { city: 'المدينة المنورة، السعودية', lat: 24.4672, lng: 39.6111 },
    { city: 'الرياض، السعودية', lat: 24.7136, lng: 46.6753 },
    { city: 'دبي، الإمارات', lat: 25.2048, lng: 55.2708 },
    { city: 'الكويت', lat: 29.3759, lng: 47.9774 },
    { city: 'عمّان، الأردن', lat: 31.9454, lng: 35.9284 },
    { city: 'القدس، فلسطين', lat: 31.7683, lng: 35.2137 },
    { city: 'الرباط، المغرب', lat: 34.0209, lng: -6.8416 }
  ];

  const PRAYER_NAMES = {
    Fajr: 'الفجر',
    Sunrise: 'الشروق',
    Dhuhr: 'الظهر',
    Asr: 'العصر',
    Maghrib: 'المغرب',
    Isha: 'العشاء'
  };

  function calcQibla(lat, lng) {
    const kaabaLat = 21.4225 * Math.PI / 180;
    const kaabaLng = 39.8262 * Math.PI / 180;
    const uLat = lat * Math.PI / 180;
    const uLng = lng * Math.PI / 180;
    const dLng = kaabaLng - uLng;
    const y = Math.sin(dLng);
    const x = Math.cos(uLat) * Math.tan(kaabaLat) - Math.sin(uLat) * Math.cos(dLng);
    let brng = Math.atan2(y, x) * 180 / Math.PI;
    return (brng + 360) % 360;
  }

  function estimateDeclination(lat, lng) {
    if (!(lat >= 12 && lat <= 37 && lng >= -17 && lng <= 60)) return 0;
    const anchors = [
      [34.02, -6.84, -1.0], [30.04, 31.24, 4.4], [31.20, 29.92, 4.6],
      [31.95, 35.93, 4.0], [31.77, 35.21, 4.2], [21.42, 39.83, 3.0],
      [24.47, 39.61, 3.2], [24.71, 46.68, 2.5], [29.38, 47.98, 2.8],
      [25.20, 55.27, 1.5]
    ];
    let weightSum = 0;
    let valueSum = 0;
    anchors.forEach(([aLat, aLng, value]) => {
      const d2 = (lat - aLat) ** 2 + (lng - aLng) ** 2;
      if (d2 < 0.0001) {
        weightSum = 1;
        valueSum = value;
        return;
      }
      const w = 1 / d2;
      weightSum += w;
      valueSum += w * value;
    });
    return Math.max(-3, Math.min(6, valueSum / weightSum));
  }

  function normalizeHeading(deg) {
    return ((deg % 360) + 360) % 360;
  }

  function trueHeading(magneticHeading) {
    return normalizeHeading(magneticHeading + magneticDeclination);
  }

  function prayerCacheKey(d, lat, lng) {
    return `sj_prayer_${dateKey(d)}_${lat.toFixed(2)}_${lng.toFixed(2)}`;
  }

  function applyHijriLabel(hijri) {
    const hijriEl = document.getElementById('hijri-date-label');
    if (hijriEl && hijri) {
      hijriEl.textContent = `${hijri.weekday.ar}، ${hijri.day} ${hijri.month.ar} ${hijri.year} هـ`;
    }
  }

  async function fetchPrayerTimes() {
    qiblaAngle = calcQibla(coords.lat, coords.lng);
    magneticDeclination = estimateDeclination(coords.lat, coords.lng);
    updateQiblaUI(lastHeading || 0);
    updateCompassStatus();
    const locLabel = document.getElementById('prayer-city-label');
    if (locLabel) locLabel.textContent = coords.city;
    const cityHero = document.getElementById('hero-city-name');
    if (cityHero) cityHero.textContent = `${coords.city} ▾`;

    const today = new Date();
    lastDateKey = dateKey(today);
    const cacheKey = prayerCacheKey(today, coords.lat, coords.lng);

    // 1) عرض فوري من الكاش المحلي إن وُجد (أوفلاين وبلا وميض في WebView)
    const cached = window.CacheModule && window.CacheModule.lsGet(cacheKey);
    if (cached && cached.timings) {
      timings = cached.timings;
      if (cached.hijri) applyHijriLabel(cached.hijri);
      renderTimings(true);
    }

    // 2) تحديث صامت من Aladhan API
    try {
      const dd = String(today.getDate()).padStart(2, '0');
      const mm = String(today.getMonth() + 1).padStart(2, '0');
      const yyyy = today.getFullYear();
      const res = await fetch(`https://api.aladhan.com/v1/timings/${dd}-${mm}-${yyyy}?latitude=${coords.lat}&longitude=${coords.lng}&method=5`);
      if (!res.ok) throw new Error('aladhan failed');
      const json = await res.json();
      timings = json.data.timings;
      const hijri = json.data.date && json.data.date.hijri;
      if (hijri) applyHijriLabel(hijri);
      if (window.CacheModule) {
        window.CacheModule.lsSet(cacheKey, { timings, hijri }, 36 * 3600 * 1000);
      }
      renderTimings(true);
      maybeShowAzkarReminder();
    } catch (e) {
      if (!timings) {
        timings = { Fajr: '05:05', Sunrise: '06:35', Dhuhr: '11:55', Asr: '14:40', Maghrib: '17:02', Isha: '18:25' };
        renderTimings(true);
      }
    }
  }

  function findNextAndPrev(now) {
    const order = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
    const nowSecs = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    let nextIdx = 0;
    let found = false;
    for (let i = 0; i < order.length; i++) {
      const mins = toMins(timings[order[i]]);
      if (mins >= 0 && mins * 60 > nowSecs) {
        nextIdx = i;
        found = true;
        break;
      }
    }
    const nextKey = order[nextIdx];
    const prevIdx = (nextIdx - 1 + order.length) % order.length;
    const prevKey = order[prevIdx];
    return { nextKey, prevKey, isTomorrow: !found };
  }

  function renderTimings(force) {
    if (!timings) return;
    const now = new Date();
    const { nextKey, prevKey, isTomorrow } = findNextAndPrev(now);
    const sig = `${coords.city}|${cleanTime(timings.Fajr)}|${cleanTime(timings.Dhuhr)}|${cleanTime(timings.Asr)}|${cleanTime(timings.Maghrib)}|${cleanTime(timings.Isha)}`;

    // إعادة بناء DOM للقوائم فقط عند تغير الصلاة القادمة أو المواقيت
    if (force || nextKey !== lastRenderedNextKey || sig !== lastRenderedSig) {
      lastRenderedNextKey = nextKey;
      lastRenderedSig = sig;

      const listEl = document.getElementById('prayer-times-list');
      const order = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
      if (listEl) {
        listEl.innerHTML = order.map(k => `
          <div class="prayer-row ${k === nextKey ? 'next' : ''}">
            <span>${PRAYER_NAMES[k]}</span>
            <span>${cleanTime(timings[k])}</span>
          </div>
        `).join('');
      }

      const nameEl = document.getElementById('hero-next-name');
      const timeEl = document.getElementById('hero-next-time');
      const cityEl = document.getElementById('hero-city-name');
      const stripEl = document.getElementById('hero-prayers-strip');

      if (nameEl) nameEl.textContent = PRAYER_NAMES[nextKey] || 'الفجر';
      if (timeEl) timeEl.textContent = cleanTime(timings[nextKey]);
      if (cityEl) cityEl.textContent = `${coords.city || 'القاهرة، مصر'} ▾`;
      if (stripEl) {
        const five = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
        stripEl.innerHTML = five.map(k => `
          <div class="hp-item ${k === nextKey ? 'active' : ''}">
            <span>${PRAYER_NAMES[k]}</span>
            <strong>${cleanTime(timings[k])}</strong>
          </div>
        `).join('');
      }
    }

    updateCountdownOnly(now, nextKey, prevKey, isTomorrow);
  }

  function updateCountdownOnly(now, nextKey, prevKey, isTomorrow) {
    if (!timings || !timings[nextKey]) return;
    const nextMins = toMins(timings[nextKey]);
    if (nextMins < 0) return;

    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(nextMins / 60), nextMins % 60, 0, 0);
    if (isTomorrow || target <= now) target.setDate(target.getDate() + 1);

    const diff = Math.max(0, Math.floor((target - now) / 1000));
    const hh = String(Math.floor(diff / 3600)).padStart(2, '0');
    const mm = String(Math.floor((diff % 3600) / 60)).padStart(2, '0');
    const ss = String(diff % 60).padStart(2, '0');

    const cdEl = document.getElementById('hero-countdown');
    if (cdEl) cdEl.textContent = `${hh}:${mm}:${ss}`;
    const pill = document.getElementById('home-countdown-text');
    if (pill) pill.textContent = `${PRAYER_NAMES[nextKey]} ${hh}:${mm}:${ss}`;

    // شريط التقدم بين الصلاة السابقة والقادمة
    const progEl = document.getElementById('hero-prayer-progress');
    if (progEl && timings[prevKey]) {
      const prevMins = toMins(timings[prevKey]);
      if (prevMins >= 0) {
        const prevDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(prevMins / 60), prevMins % 60, 0, 0);
        if (prevDate > now) prevDate.setDate(prevDate.getDate() - 1);
        const totalSpan = Math.max(60, (target - prevDate) / 1000);
        const elapsed = Math.max(0, (now - prevDate) / 1000);
        const pct = Math.min(100, Math.max(2, (elapsed / totalSpan) * 100));
        progEl.style.width = `${pct.toFixed(1)}%`;
      }
    }
  }

  // ================= الأذان =================
  function getAdhanAudio() {
    const voice = adhanVoiceById(adhanVoiceId);
    if (!adhanAudio || adhanAudioVoiceId !== voice.id) {
      if (adhanAudio) {
        adhanAudio.pause();
        adhanAudio.removeAttribute('src');
        adhanAudio.load();
      }
      adhanAudio = new Audio(voice.src);
      adhanAudioVoiceId = voice.id;
      adhanAudio.addEventListener('ended', updateAdhanUI);
      adhanAudio.addEventListener('pause', updateAdhanUI);
      adhanAudio.addEventListener('play', updateAdhanUI);
      adhanAudio.addEventListener('error', () => {
        const status = document.getElementById('adhan-status');
        if (status) status.textContent = 'تعذّر تحميل ملف الأذان المختار — جرّب صوتاً آخر.';
        updateAdhanUI();
      });
    }
    return adhanAudio;
  }

  function renderAdhanVoicePicker() {
    const sel = document.getElementById('adhan-voice-select');
    if (!sel) return;
    sel.innerHTML = ADHAN_VOICES.map(v => `<option value="${v.id}">${v.name}</option>`).join('');
    sel.value = adhanVoiceId;
  }

  function setAdhanVoice(id) {
    adhanVoiceId = adhanVoiceById(id).id;
    try { localStorage.setItem('sj_adhan_voice', adhanVoiceId); } catch (e) {}
    stopAdhan();
    adhanAudio = null;
    adhanAudioVoiceId = null;
    renderAdhanVoicePicker();
    updateAdhanSettingsUI();
  }

  function updateAdhanUI() {
    const playing = adhanAudio && !adhanAudio.paused && !adhanAudio.ended;
    const stopBtn = document.getElementById('adhan-stop-btn');
    if (stopBtn) stopBtn.style.display = playing ? 'inline-flex' : 'none';
    const fb = document.getElementById('adhan-play-fallback');
    if (fb && playing) fb.style.display = 'none';
  }

  function showAdhanFallback() {
    const fb = document.getElementById('adhan-play-fallback');
    if (fb) fb.style.display = 'block';
  }

  function playAdhan() {
    const audio = getAdhanAudio();
    const p = audio.play();
    if (p && p.catch) {
      p.catch(() => showAdhanFallback());
    }
    updateAdhanUI();
  }

  function playAdhanFromFallback() { playAdhan(); }

  function stopAdhan() {
    if (adhanAudio) {
      adhanAudio.pause();
      adhanAudio.currentTime = 0;
    }
    updateAdhanUI();
  }

  function testAdhan() { playAdhan(); }

  function notifyPrayer(key) {
    if (!('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    try {
      new Notification(`حان وقت صلاة ${PRAYER_NAMES[key]}`, {
        body: 'تقبّل الله منا ومنكم — الأذان يُشغَّل الآن داخل التطبيق',
        icon: './assets/icons/icon-192.png'
      });
    } catch (e) {}
  }

  function checkAdhan() {
    if (document.body.classList.contains('native-app')) return;
    if (!adhanEnabled || !timings) return;
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const dk = dateKey(now);
    ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].forEach(k => {
      if (!timings[k]) return;
      if (toMins(timings[k]) === nowMins) {
        const rk = dk + '_' + k;
        if (!rung[rk]) {
          rung[rk] = 1;
          try { localStorage.setItem('sj_adhan_rung', JSON.stringify(rung)); } catch (e) {}
          notifyPrayer(k);
          playAdhan();
        }
      }
    });
  }

  function updateAdhanSettingsUI() {
    const toggle = document.getElementById('adhan-toggle');
    if (toggle) toggle.checked = adhanEnabled;
    const status = document.getElementById('adhan-status');
    if (status) {
      if (!adhanEnabled) {
        status.textContent = 'التنبيه متوقف — فعّله ليُشغَّل الأذان تلقائياً عند دخول وقت الصلاة والتطبيق مفتوح.';
      } else if ('Notification' in window && Notification.permission === 'denied') {
        status.textContent = 'التنبيه مفعّل — سيُشغَّل صوت الأذان عند وقت الصلاة (إشعارات النظام مرفوضة).';
      } else {
        status.textContent = `التنبيه مفعّل ✓ — (${adhanVoiceById(adhanVoiceId).name}).`;
      }
    }
  }

  function toggleAdhan(on) {
    adhanEnabled = !!on;
    try { localStorage.setItem('sj_adhan_enabled', adhanEnabled ? '1' : '0'); } catch (e) {}
    if (adhanEnabled && 'Notification' in window && Notification.permission === 'default') {
      try { Notification.requestPermission().then(() => updateAdhanSettingsUI()).catch(() => {}); } catch (e) {}
    }
    updateAdhanSettingsUI();
  }

  // ================= تذكير أذكار الصباح والمساء =================
  function maybeShowAzkarReminder() {
    const card = document.getElementById('azkar-reminder');
    if (!card || !timings) return;
    const now = new Date();
    const kind = pickReminder(now.getHours() * 60 + now.getMinutes(), timings);
    if (!kind) {
      card.style.display = 'none';
      currentReminder = null;
      return;
    }
    const key = 'sj_reminder_' + dateKey(now) + '_' + kind;
    try { if (localStorage.getItem(key)) { card.style.display = 'none'; return; } } catch (e) {}
    currentReminder = kind;
    const txt = document.getElementById('azkar-reminder-text');
    if (txt) {
      txt.textContent = kind === 'morning'
        ? '☀️ حان وقت أذكار الصباح — ابدأ يومك بحصن المسلم'
        : '🌆 حان وقت أذكار المساء — سكينة وحفظ حتى الصباح';
    }
    card.style.display = 'block';
  }

  function dismissAzkarReminder() {
    if (currentReminder) {
      try { localStorage.setItem('sj_reminder_' + dateKey() + '_' + currentReminder, '1'); } catch (e) {}
    }
    const card = document.getElementById('azkar-reminder');
    if (card) card.style.display = 'none';
    currentReminder = null;
  }

  function openReminderAzkar() {
    const kind = currentReminder;
    dismissAzkarReminder();
    if (kind && window.App) window.App.openAzkar(kind);
  }

  function locationSourceText() {
    return locationSource === 'gps'
      ? 'من موقعك الفعلي (GPS)'
      : `من المدينة المختارة (${coords.city})`;
  }

  function setCompassStatus(msg) {
    const el = document.getElementById('compass-status');
    if (el) el.textContent = msg;
  }

  function updateCompassStatus() {
    if (!compassAttached) {
      setCompassStatus(`زاوية القبلة محسوبة ${locationSourceText()}. اضغط «تفعيل البوصلة» لتدوير البوصلة مع الهاتف.`);
      return;
    }
    const kind = compassUsesAbsolute ? 'بوصلة مطلقة' : 'بوصلة الجهاز';
    const decl = magneticDeclination
      ? `، بتصحيح انحراف ${magneticDeclination.toFixed(1)}°`
      : '';
    setCompassStatus(`البوصلة مفعّلة (${kind}) والقبلة محسوبة ${locationSourceText()}${decl}.`);
  }

  function updateQiblaUI(deviceHeading = 0) {
    const dial = document.getElementById('compass-dial');
    const needle = document.getElementById('qibla-needle');
    const degEl = document.getElementById('qibla-degree-text');
    const badgeEl = document.getElementById('qibla-aligned-badge');
    if (dial) dial.style.transform = `rotate(${-deviceHeading}deg)`;
    if (needle) needle.style.transform = `rotate(${qiblaAngle}deg)`;
    if (degEl) {
      degEl.textContent = `زاوية القبلة: ${qiblaAngle.toFixed(1)}° من الشمال — ${locationSourceText()}`;
    }

    // تنبيه بصري واهتزاز لطيف عند التطابق مع اتجاه القبلة (±6 درجات)
    if (compassAttached && lastHeading !== null) {
      const diff = Math.abs((((qiblaAngle - deviceHeading) + 540) % 360) - 180);
      const aligned = diff <= 6;
      if (dial) dial.classList.toggle('qibla-aligned', aligned);
      if (badgeEl) badgeEl.classList.toggle('visible', aligned);
      if (aligned && !wasQiblaAligned && navigator.vibrate) {
        navigator.vibrate(25);
      }
      wasQiblaAligned = aligned;
    }
  }

  function headingFromEvent(e) {
    if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
      return e.webkitCompassHeading;
    }
    if (typeof e.alpha === 'number' && Number.isFinite(e.alpha)) {
      const screenAngle = (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number')
        ? window.screen.orientation.angle
        : (typeof window.orientation === 'number' ? window.orientation : 0);
      return normalizeHeading(360 - e.alpha + screenAngle);
    }
    return null;
  }

  function onOrientation(e) {
    const magnetic = headingFromEvent(e);
    if (magnetic === null) return;
    lastHeading = trueHeading(magnetic);
    updateQiblaUI(lastHeading);
  }

  function attachOrientation() {
    if (compassAttached) {
      updateCompassStatus();
      return;
    }
    let absoluteSeen = false;
    window.addEventListener('deviceorientationabsolute', (e) => {
      absoluteSeen = true;
      compassUsesAbsolute = true;
      onOrientation(e);
    });
    window.addEventListener('deviceorientation', (e) => {
      if (absoluteSeen) return;
      compassUsesAbsolute = !!(e && e.absolute);
      onOrientation(e);
    });
    compassAttached = true;
    updateCompassStatus();
  }

  function requestCompass() {
    detectGPS();
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().then(state => {
        if (state === 'granted') attachOrientation();
        else setCompassStatus('تم رفض إذن البوصلة — الزاوية المعروضة محسوبة من الموقع.');
      }).catch(() => {
        setCompassStatus('تعذّر تفعيل البوصلة على هذا الجهاز — الزاوية المعروضة محسوبة من الموقع.');
      });
    } else if ('DeviceOrientationEvent' in window) {
      attachOrientation();
    } else {
      setCompassStatus('هذا الجهاز لا يوفر حساس بوصلة — الزاوية المعروضة محسوبة من الموقع.');
    }
  }

  function setGpsStatus(msg) {
    const el = document.getElementById('gps-status');
    if (el) el.textContent = msg;
  }

  function detectGPS() {
    if (!navigator.geolocation) {
      locationSource = 'city';
      setGpsStatus('المتصفح لا يدعم تحديد الموقع — المواقيت محسوبة من المدينة المختارة.');
      updateQiblaUI(lastHeading || 0);
      updateCompassStatus();
      return;
    }
    setGpsStatus('جاري تحديد موقعك لحساب المواقيت واتجاه القبلة…');
    navigator.geolocation.getCurrentPosition((pos) => {
      coords = { lat: pos.coords.latitude, lng: pos.coords.longitude, city: 'موقعك الحالي (GPS)' };
      locationSource = 'gps';
      const accuracy = pos.coords && Number.isFinite(pos.coords.accuracy)
        ? ` (دقة ±${Math.round(pos.coords.accuracy)}م)`
        : '';
      setGpsStatus(`تم تحديد موقعك ✓${accuracy} — المواقيت وزاوية القبلة الآن من موقعك الفعلي.`);
      fetchPrayerTimes();
    }, (err) => {
      locationSource = 'city';
      let msg = `تعذّر تحديد الموقع — المواقيت محسوبة من المدينة المختارة (${coords.city}).`;
      if (err && err.code === 1) msg = `تم رفض إذن الموقع — المواقيت محسوبة من المدينة المختارة (${coords.city}).`;
      else if (err && err.code === 3) msg = `انتهت مهلة تحديد الموقع — المواقيت محسوبة من المدينة المختارة (${coords.city}).`;
      setGpsStatus(msg);
      qiblaAngle = calcQibla(coords.lat, coords.lng);
      magneticDeclination = estimateDeclination(coords.lat, coords.lng);
      updateQiblaUI(lastHeading || 0);
      updateCompassStatus();
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }

  function selectCity(idx) {
    coords = CITIES[Number(idx)] || CITIES[0];
    locationSource = 'city';
    try { localStorage.setItem('sj_city_index', String(Number(idx) || 0)); } catch (e) {}
    setGpsStatus(`المواقيت والقبلة محسوبة من المدينة المختارة (${coords.city}).`);
    fetchPrayerTimes();
  }

  function tick() {
    if (document.hidden || !timings) return;
    const now = new Date();
    const curDate = dateKey(now);
    if (lastDateKey && curDate !== lastDateKey) {
      renderHomeDates();
      fetchPrayerTimes();
      return;
    }
    renderTimings(false);
    const curMin = now.getHours() * 60 + now.getMinutes();
    if (curMin !== lastCheckedMinute) {
      lastCheckedMinute = curMin;
      renderHomeDates();
      checkAdhan();
      maybeShowAzkarReminder();
    }
  }

  function init() {
    const sel = document.getElementById('city-select');
    let savedCity = 0;
    try { savedCity = Number(localStorage.getItem('sj_city_index')) || 0; } catch (e) {}
    if (CITIES[savedCity]) coords = CITIES[savedCity];
    if (sel) {
      sel.innerHTML = CITIES.map((c, i) => `<option value="${i}">${c.city}</option>`).join('');
      sel.value = String(CITIES[savedCity] ? savedCity : 0);
      sel.addEventListener('change', (e) => selectCity(e.target.value));
    }
    const adhanToggle = document.getElementById('adhan-toggle');
    if (adhanToggle) adhanToggle.addEventListener('change', (e) => toggleAdhan(e.target.checked));
    renderAdhanVoicePicker();
    updateAdhanSettingsUI();
    renderHomeDates();
    fetchPrayerTimes();

    setInterval(tick, 1000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) tick();
    });
  }

  return { init, detectGPS, requestCompass, updateQiblaUI, toggleAdhan, testAdhan, stopAdhan, playAdhanFromFallback, setAdhanVoice, dismissAzkarReminder, openReminderAzkar, toMins, pickReminder, calcQibla, estimateDeclination, trueHeading, hijriParts, ramadanCountdown, renderHomeDates, adhanVoiceById, ADHAN_VOICES };
})();
