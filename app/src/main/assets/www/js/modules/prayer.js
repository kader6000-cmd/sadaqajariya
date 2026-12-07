window.PrayerModule = (() => {
  let coords = { lat: 30.0444, lng: 31.2357, city: 'القاهرة، مصر' }; // Default Cairo
  let timings = null;
  let qiblaAngle = 136.2; // Default Cairo Qibla bearing

  // --- الأذان داخل التطبيق (جديد في v2.2) ---
  // يعمل فقط والتطبيق مفتوح؛ لا تنبيهات خلفية (لا خادم دفع).
  let adhanEnabled = false;
  try { adhanEnabled = localStorage.getItem('sj_adhan_enabled') === '1'; } catch (e) {}
  let adhanAudio = null;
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

  async function fetchPrayerTimes() {
    qiblaAngle = calcQibla(coords.lat, coords.lng);
    updateQiblaUI(0);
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
  }

  // ================= الأذان =================
  function getAdhanAudio() {
    if (!adhanAudio) {
      adhanAudio = new Audio('./assets/audio/adhan-rifaat.mp3');
      adhanAudio.addEventListener('ended', updateAdhanUI);
      adhanAudio.addEventListener('pause', updateAdhanUI);
      adhanAudio.addEventListener('play', updateAdhanUI);
    }
    return adhanAudio;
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
        status.textContent = 'التنبيه مفعّل ✓ — سيُشغَّل الأذان مع إشعار عند دخول وقت الصلاة والتطبيق مفتوح.';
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

  function updateQiblaUI(deviceHeading = 0) {
    const dial = document.getElementById('compass-dial');
    const needle = document.getElementById('qibla-needle');
    const degEl = document.getElementById('qibla-degree-text');
    if (dial) dial.style.transform = `rotate(${-deviceHeading}deg)`;
    if (needle) needle.style.transform = `rotate(${qiblaAngle}deg)`;
    if (degEl) degEl.textContent = `زاوية القبلة: ${qiblaAngle.toFixed(1)}° من الشمال`;
  }

  function requestCompass() {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().then(state => {
        if (state === 'granted') attachOrientation();
      }).catch(() => {});
    } else {
      attachOrientation();
    }
  }

  function attachOrientation() {
    window.addEventListener('deviceorientation', (e) => {
      const heading = e.webkitCompassHeading || (e.alpha ? 360 - e.alpha : 0);
      updateQiblaUI(heading);
    });
  }

  function setGpsStatus(msg) {
    const el = document.getElementById('gps-status');
    if (el) el.textContent = msg;
  }

  function detectGPS() {
    if (!navigator.geolocation) {
      setGpsStatus('المتصفح لا يدعم تحديد الموقع — اختر مدينتك من القائمة.');
      return;
    }
    setGpsStatus('جاري تحديد موقعك...');
    navigator.geolocation.getCurrentPosition((pos) => {
      coords = { lat: pos.coords.latitude, lng: pos.coords.longitude, city: 'موقعك الحالي (GPS)' };
      setGpsStatus('تم تحديد موقعك ✓ — مواقيت الصلاة الآن حسب موقعك الحالي.');
      fetchPrayerTimes();
    }, (err) => {
      let msg = 'تعذّر تحديد الموقع — تأكد من تفعيل خدمة الموقع في الهاتف والسماح للمتصفح، أو اختر مدينتك من القائمة.';
      if (err && err.code === 1) msg = 'تم رفض إذن الموقع — فعّل الإذن من إعدادات المتصفح لهذا الموقع، أو اختر مدينتك من القائمة.';
      else if (err && err.code === 3) msg = 'انتهت مهلة تحديد الموقع — حاول مرة أخرى أو اختر مدينتك من القائمة.';
      setGpsStatus(msg);
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
  }

  function selectCity(idx) {
    coords = CITIES[Number(idx)] || CITIES[0];
    fetchPrayerTimes();
  }

  function init() {
    const sel = document.getElementById('city-select');
    if (sel) {
      sel.innerHTML = CITIES.map((c, i) => `<option value="${i}">${c.city}</option>`).join('');
      sel.addEventListener('change', (e) => selectCity(e.target.value));
    }
    const adhanToggle = document.getElementById('adhan-toggle');
    if (adhanToggle) adhanToggle.addEventListener('change', (e) => toggleAdhan(e.target.checked));
    updateAdhanSettingsUI();
    fetchPrayerTimes();
    setInterval(() => {
      if (timings) {
        renderTimings();
        checkAdhan();
        maybeShowAzkarReminder();
      }
    }, 1000);
  }

  return { init, detectGPS, requestCompass, updateQiblaUI, toggleAdhan, testAdhan, stopAdhan, playAdhanFromFallback, dismissAzkarReminder, openReminderAzkar, toMins, pickReminder };
})();
