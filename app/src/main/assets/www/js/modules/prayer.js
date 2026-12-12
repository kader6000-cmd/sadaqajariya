window.PrayerModule = (() => {
  let coords = { lat: 30.0444, lng: 31.2357, city: 'القاهرة، مصر' }; // Default Cairo
  let timings = null;
  let qiblaAngle = 136.2; // Default Cairo Qibla bearing
  let locationSource = 'city'; // city | gps
  let compassAttached = false;
  let compassUsesAbsolute = false;
  let lastHeading = null;
  let magneticDeclination = 0; // درجات؛ الموجب شرقاً. يُقدَّر محلياً أدناه.

  // --- الأذان داخل التطبيق (جديد في v2.2) ---
  // يعمل فقط والتطبيق مفتوح؛ لا تنبيهات خلفية (لا خادم دفع).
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
  let currentReminder = null; // 'morning' | 'evening' | null

  // --- منطق خالص (قابل للاختبار دون DOM) ---
  function toMins(hhmm) {
    if (!hhmm || typeof hhmm !== 'string') return -1;
    const parts = hhmm.split(':').map(Number);
    if (parts.length < 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) return -1;
    return parts[0] * 60 + parts[1];
  }

  function dateKey(d) {
    const t = d || new Date();
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  }

  // أي تذكير أذكار يناسب هذا الوقت؟ بعد الفجر → الصباح، وبعد العصر → المساء
  function pickReminder(nowMins, t) {
    if (!t) return null;
    const fajr = toMins(t.Fajr), dhuhr = toMins(t.Dhuhr), asr = toMins(t.Asr), isha = toMins(t.Isha);
    if (fajr >= 0 && dhuhr >= 0 && nowMins >= fajr && nowMins < dhuhr) return 'morning';
    if (asr >= 0 && isha >= 0 && nowMins >= asr && nowMins < isha) return 'evening';
    return null;
  }

  // --- التاريخ الهجري وعدّاد رمضان (أم القرى عبر Intl) ---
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

  // أول يوم رمضان (1/9) للسنة الهجرية المطلوبة، بالبحث حول تقدير تقريبي.
  function ramadanStartUtc(hijriYear, fromDate) {
    const from = utcNoon(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
    const current = hijriParts(from);
    // تقدير بالأيام القمرية ثم تصحيح بالبحث المباشر في تقويم أم القرى.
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
    const hijriEl = document.getElementById('home-hijri-date');
    const gregEl = document.getElementById('home-gregorian-date');
    try {
      if (gregEl) {
        gregEl.textContent = new Intl.DateTimeFormat('ar-EG', {
          weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
        }).format(new Date()) + ' م';
      }
    } catch (e) {}
    const ramadanEl = document.getElementById('home-ramadan-countdown');
    try {
      if (hijriEl) {
        hijriEl.textContent = new Intl.DateTimeFormat('ar-EG-u-ca-islamic-umalqura', {
          weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
        }).format(new Date());
      }
      if (ramadanEl) {
        const c = ramadanCountdown(new Date());
        ramadanEl.textContent = c.inRamadan
          ? `🌙 رمضان مبارك ${c.hijriYear} هـ — تقبل الله منا ومنكم`
          : `🌙 باقي ${c.days} يوم على رمضان ${c.hijriYear} هـ`;
      }
    } catch (e) {
      if (ramadanEl) ramadanEl.textContent = '';
    }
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

  // تقدير تقريبي للانحراف المغناطيسي في مصر/الجزيرة والشام والمغرب.
  // القيم صغيرة أصلاً (نحو 0–5 درجات في منطقة الاستخدام)؛ هذا تصحيح
  // تقريبي لا ادعاء دقة مساحية، ويُعرض في الواجهة بوصفه تقريبياً.
  // خارج المنطقة نترك التصحيح صفراً بدل اختراع قيمة.
  function estimateDeclination(lat, lng) {
    if (!(lat >= 12 && lat <= 37 && lng >= -17 && lng <= 60)) return 0;
    // نقاط ارتكاز تقريبية للانحراف المغناطيسي (درجات، الموجب شرقاً)
    // واستيفاء بعكس مربع المسافة بينها. تصحيح تقريبي فقط؛ البوصلة
    // نفسها ومعايرتها أهم من كسر الدرجة هنا.
    const anchors = [
      [34.02, -6.84, -1.0], // الرباط
      [30.04, 31.24, 4.4],  // القاهرة
      [31.20, 29.92, 4.6],  // الإسكندرية
      [31.95, 35.93, 4.0],  // عمّان
      [31.77, 35.21, 4.2],  // القدس
      [21.42, 39.83, 3.0],  // مكة
      [24.47, 39.61, 3.2],  // المدينة
      [24.71, 46.68, 2.5],  // الرياض
      [29.38, 47.98, 2.8],  // الكويت
      [25.20, 55.27, 1.5]   // دبي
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

  // heading مغناطيسي من الحساس -> heading حقيقي بعد تصحيح الانحراف.
  function trueHeading(magneticHeading) {
    return normalizeHeading(magneticHeading + magneticDeclination);
  }

  async function fetchPrayerTimes() {
    qiblaAngle = calcQibla(coords.lat, coords.lng);
    magneticDeclination = estimateDeclination(coords.lat, coords.lng);
    updateQiblaUI(lastHeading || 0);
    updateCompassStatus();
    const locLabel = document.getElementById('prayer-city-label');
    if (locLabel) locLabel.textContent = coords.city;

    try {
      const today = new Date();
      const dd = String(today.getDate()).padStart(2, '0');
      const mm = String(today.getMonth() + 1).padStart(2, '0');
      const yyyy = today.getFullYear();
      const res = await fetch(`https://api.aladhan.com/v1/timings/${dd}-${mm}-${yyyy}?latitude=${coords.lat}&longitude=${coords.lng}&method=5`);
      const json = await res.json();
      timings = json.data.timings;
      const hijri = json.data.date.hijri;
      const hijriEl = document.getElementById('hijri-date-label');
      if (hijriEl && hijri) {
        hijriEl.textContent = `${hijri.weekday.ar}، ${hijri.day} ${hijri.month.ar} ${hijri.year} هـ`;
      }
      renderTimings();
    } catch (e) {
      // Fallback approximate Cairo timings
      timings = { Fajr: '05:05', Sunrise: '06:35', Dhuhr: '11:55', Asr: '14:40', Maghrib: '17:02', Isha: '18:25' };
      renderTimings();
    }
  }

  function renderTimings() {
    if (!timings) return;
    const listEl = document.getElementById('prayer-times-list');
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();

    let nextKey = 'Fajr';
    let minDiff = Infinity;

    const order = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
    order.forEach(k => {
      const [h, m] = timings[k].split(':').map(Number);
      const mins = h * 60 + m;
      if (mins > nowMins && (mins - nowMins) < minDiff) {
        minDiff = mins - nowMins;
        nextKey = k;
      }
    });

    if (listEl) {
      listEl.innerHTML = order.map(k => `
        <div class="prayer-row ${k === nextKey ? 'next' : ''}">
          <span>${PRAYER_NAMES[k]}</span>
          <span>${timings[k]}</span>
        </div>
      `).join('');
    }
    updateCountdown(nextKey);
  }


  function updateHomePrayerHero(nextKey, hh, mm, ss) {
    if (!timings) return;
    const nameEl = document.getElementById('hero-next-name');
    const timeEl = document.getElementById('hero-next-time');
    const cdEl = document.getElementById('hero-countdown');
    const cityEl = document.getElementById('hero-city-name');
    const stripEl = document.getElementById('hero-prayers-strip');

    if (nameEl) nameEl.textContent = PRAYER_NAMES[nextKey] || 'الفجر';
    if (timeEl) timeEl.textContent = timings[nextKey] || '--:--';
    if (cdEl) cdEl.textContent = `${hh}:${mm}:${ss}`;
    if (cityEl) cityEl.textContent = coords.city || 'القاهرة، مصر';
    if (stripEl) {
      const five = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
      stripEl.innerHTML = five.map(k => `
        <div class="hp-item ${k === nextKey ? 'active' : ''}">
          <span>${PRAYER_NAMES[k]}</span>
          <strong>${timings[k] || '--:--'}</strong>
        </div>
      `).join('');
    }
  }

  function updateCountdown(nextKey) {
    if (!timings || !timings[nextKey]) return;
    const now = new Date();
    const [h, m] = timings[nextKey].split(':').map(Number);
    const target = new Date();
    target.setHours(h, m, 0, 0);
    if (target <= now) target.setDate(target.getDate() + 1);
    const diff = Math.max(0, Math.floor((target - now) / 1000));
    const hh = String(Math.floor(diff / 3600)).padStart(2, '0');
    const mm = String(Math.floor((diff % 3600) / 60)).padStart(2, '0');
    const ss = String(diff % 60).padStart(2, '0');

    const pill = document.getElementById('home-countdown-text');
    if (pill) pill.textContent = `${PRAYER_NAMES[nextKey]} ${hh}:${mm}:${ss}`;
    updateHomePrayerHero(nextKey, hh, mm, ss);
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
    if (stopBtn) stopBtn.style.display = playing ? 'inline-block' : 'none';
    const fb = document.getElementById('adhan-play-fallback');
    if (fb && playing) fb.style.display = 'none';
  }

  function showAdhanFallback() {
    const fb = document.getElementById('adhan-play-fallback');
    if (fb) fb.style.display = 'block';
  }

  // تشغيل الأذان؛ إن منع المتصفح التشغيل التلقائي نعرض زراً يدوياً بدلاً من الفشل الصامت
  function playAdhan() {
    const audio = getAdhanAudio();
    const p = audio.play();
    if (p && p.catch) {
      p.catch(() => showAdhanFallback());
    }
    updateAdhanUI();
  }

  function playAdhanFromFallback() {
    playAdhan();
  }

  function stopAdhan() {
    if (adhanAudio) {
      adhanAudio.pause();
      adhanAudio.currentTime = 0;
    }
    updateAdhanUI();
  }

  function testAdhan() {
    playAdhan();
  }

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
        status.textContent = 'التنبيه مفعّل — سيُشغَّل صوت الأذان عند وقت الصلاة (إشعارات النظام مرفوضة من المتصفح).';
      } else {
        status.textContent = `التنبيه مفعّل ✓ — سيُشغَّل الأذان (${adhanVoiceById(adhanVoiceId).name}) مع إشعار عند دخول وقت الصلاة والتطبيق مفتوح.`;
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
  // بطاقة لطيفة داخل التطبيق فقط (لا دفع ولا تنبيه خلفي) — مرة واحدة لكل فترة في اليوم.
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
      setCompassStatus(`زاوية القبلة محسوبة ${locationSourceText()}. اضغط «تحديد موقعي وتفعيل البوصلة» لتدوير البوصلة مع الهاتف.`);
      return;
    }
    const kind = compassUsesAbsolute ? 'بوصلة مطلقة' : 'بوصلة الجهاز';
    const decl = magneticDeclination
      ? `، مع تصحيح تقريبي للانحراف المغناطيسي ${magneticDeclination.toFixed(1)}°`
      : '';
    setCompassStatus(`البوصلة مفعّلة (${kind}) والقبلة محسوبة ${locationSourceText()}${decl}.`);
  }

  function updateQiblaUI(deviceHeading = 0) {
    const dial = document.getElementById('compass-dial');
    const needle = document.getElementById('qibla-needle');
    const degEl = document.getElementById('qibla-degree-text');
    if (dial) dial.style.transform = `rotate(${-deviceHeading}deg)`;
    if (needle) needle.style.transform = `rotate(${qiblaAngle}deg)`;
    if (degEl) {
      degEl.textContent = `زاوية القبلة: ${qiblaAngle.toFixed(1)}° من الشمال الحقيقي — ${locationSourceText()}`;
    }
  }

  function headingFromEvent(e) {
    if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
      return e.webkitCompassHeading;
    }
    if (typeof e.alpha === 'number' && Number.isFinite(e.alpha)) {
      // alpha يقاس عكس اتجاه عقارب الساعة من الشمال؛ heading = 360 - alpha.
      // تعويض اتجاه الشاشة عند تدوير الهاتف.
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
    // نفضّل الحدث المطلق (مرجع أرضي ثابت) ونرجع للعادي عند غيابه.
    // بعض المتصفحات تعرّف الاسم دون إرسال أحداث؛ لذلك نسجل الاثنين
    // ونعطي الأولوية للمطلق عند وصوله، دون ازدواج مؤثر في التدوير.
    let absoluteSeen = false;
    window.addEventListener('deviceorientationabsolute', (e) => {
      absoluteSeen = true;
      compassUsesAbsolute = true;
      onOrientation(e);
    });
    window.addEventListener('deviceorientation', (e) => {
      if (absoluteSeen) return;
      // في iOS يكون webkitCompassHeading بوصلة حقيقية المرجع مغناطيسياً.
      compassUsesAbsolute = !!(e && e.absolute);
      onOrientation(e);
    });
    compassAttached = true;
    updateCompassStatus();
  }

  function requestCompass() {
    // طلب المستخدم: الموقع أولاً ثم البوصلة. نبدأ الاثنين من نفس الضغطة
    // حتى لا يضيع إذن حساسات iOS الذي يحتاج إيماءة مستخدم.
    detectGPS();
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().then(state => {
        if (state === 'granted') attachOrientation();
        else setCompassStatus('تم رفض إذن البوصلة — الزاوية المعروضة محسوبة من الموقع، ويمكنك الاتجاه بها يدوياً أو تفعيل الإذن من إعدادات المتصفح.');
      }).catch(() => {
        setCompassStatus('تعذّر تفعيل البوصلة على هذا الجهاز — الزاوية المعروضة محسوبة من الموقع ويمكنك الاتجاه بها يدوياً.');
      });
    } else if ('DeviceOrientationEvent' in window) {
      attachOrientation();
    } else {
      setCompassStatus('هذا الجهاز/المتصفح لا يوفر بوصلة — الزاوية المعروضة محسوبة من الموقع ويمكنك الاتجاه بها يدوياً.');
    }
  }

  function setGpsStatus(msg) {
    const el = document.getElementById('gps-status');
    if (el) el.textContent = msg;
  }

  function detectGPS() {
    if (!navigator.geolocation) {
      locationSource = 'city';
      setGpsStatus('المتصفح لا يدعم تحديد الموقع — القبلة والمواقيت محسوبة من المدينة المختارة، ويمكنك تغييرها من القائمة.');
      updateQiblaUI(lastHeading || 0);
      updateCompassStatus();
      return;
    }
    setGpsStatus('جاري تحديد موقعك لحساب المواقيت واتجاه القبلة…');
    navigator.geolocation.getCurrentPosition((pos) => {
      coords = { lat: pos.coords.latitude, lng: pos.coords.longitude, city: 'موقعك الحالي (GPS)' };
      locationSource = 'gps';
      const accuracy = pos.coords && Number.isFinite(pos.coords.accuracy)
        ? ` (دقة تقريبية ±${Math.round(pos.coords.accuracy)} متر)`
        : '';
      setGpsStatus(`تم تحديد موقعك ✓${accuracy} — المواقيت وزاوية القبلة الآن من موقعك الفعلي.`);
      fetchPrayerTimes();
    }, (err) => {
      locationSource = 'city';
      let msg = `تعذّر تحديد الموقع — القبلة والمواقيت محسوبة من المدينة المختارة (${coords.city}). تأكد من تفعيل خدمة الموقع والسماح للتطبيق، أو اختر مدينتك من القائمة.`;
      if (err && err.code === 1) msg = `تم رفض إذن الموقع — القبلة والمواقيت محسوبة من المدينة المختارة (${coords.city}). فعّل إذن الموقع للتطبيق من إعدادات الهاتف، أو اختر مدينتك من القائمة.`;
      else if (err && err.code === 3) msg = `انتهت مهلة تحديد الموقع — القبلة والمواقيت محسوبة من المدينة المختارة (${coords.city}). حاول مرة أخرى أو اختر مدينتك من القائمة.`;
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
    setGpsStatus(`المواقيت والقبلة محسوبة من المدينة المختارة (${coords.city}) — اضغط «موقعي» للحساب من GPS.`);
    fetchPrayerTimes();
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
    setInterval(() => {
      if (new Date().getSeconds() === 0) renderHomeDates();
      if (timings) {
        renderTimings();
        checkAdhan();
        maybeShowAzkarReminder();
      }
    }, 1000);
  }

  return { init, detectGPS, requestCompass, updateQiblaUI, toggleAdhan, testAdhan, stopAdhan, playAdhanFromFallback, setAdhanVoice, dismissAzkarReminder, openReminderAzkar, toMins, pickReminder, calcQibla, estimateDeclination, trueHeading, hijriParts, ramadanCountdown, renderHomeDates, adhanVoiceById, ADHAN_VOICES };
})();
