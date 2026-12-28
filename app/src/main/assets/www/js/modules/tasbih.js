window.TasbihModule = (() => {
  const DEFAULT_PRESETS = [
    { text: 'أَسْتَغْفِرُ اللَّهَ وَأَتُوبُ إِلَيْهِ', target: 70 },
    { text: 'سُبْحَانَ اللَّهِ', target: 33 },
    { text: 'الْحَمْدُ لِلَّهِ', target: 33 },
    { text: 'اللَّهُ أَكْبَرُ', target: 34 },
    { text: 'لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ', target: 100 },
    { text: 'اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ', target: 100 },
    {
      id: 'after-prayer',
      label: 'أذكار بعد الصلاة (33×3 + تمام المائة)',
      steps: [
        { text: 'سُبْحَانَ اللَّهِ', target: 33 },
        { text: 'الْحَمْدُ لِلَّهِ', target: 33 },
        { text: 'اللَّهُ أَكْبَرُ', target: 33 },
        { text: 'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ', target: 1 }
      ]
    }
  ];

  const RING_CIRCUMFERENCE = 2 * Math.PI * 82; // 515.22
  let presets = [...DEFAULT_PRESETS];
  try {
    const custom = JSON.parse(localStorage.getItem('sj_tasbih_custom') || '[]');
    if (Array.isArray(custom)) presets = [...DEFAULT_PRESETS, ...custom];
  } catch (e) {}

  let currentIdx = 0;
  let currentStep = 0;
  let count = Number(localStorage.getItem('sj_tasbih_count') || 0);
  let beadShift = 0;
  let beadsInitialized = false;

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  }

  let todayTotal = 0;
  try {
    const savedDate = localStorage.getItem('sj_tasbih_date');
    if (savedDate === todayStr()) {
      todayTotal = Number(localStorage.getItem('sj_tasbih_today') || 0);
    } else {
      localStorage.setItem('sj_tasbih_date', todayStr());
      localStorage.setItem('sj_tasbih_today', '0');
    }
  } catch (e) {}

  function currentZikr() {
    const p = presets[currentIdx] || presets[0];
    if (p.steps) {
      const step = p.steps[Math.min(currentStep, p.steps.length - 1)];
      return { text: step.text, target: step.target, stepLabel: ` · ${currentStep + 1}/${p.steps.length}` };
    }
    return { text: p.text, target: p.target, stepLabel: '' };
  }

  function updateUI() {
    const z = currentZikr();
    const txt = document.getElementById('tasbih-zikr-text');
    const num = document.getElementById('tasbih-num');
    const targetEl = document.getElementById('tasbih-target');
    const todayEl = document.getElementById('tasbih-today');
    const homeToday = document.getElementById('home-tasbih-count');
    const ringFg = document.getElementById('tasbih-ring-fg');

    if (txt) txt.textContent = z.text;
    if (num) num.textContent = count;
    if (targetEl) targetEl.textContent = `من ${z.target}${z.stepLabel}`;
    if (todayEl) todayEl.textContent = `${todayTotal} اليوم`;
    if (homeToday) homeToday.textContent = `${todayTotal} اليوم`;

    if (ringFg) {
      const ratio = Math.min(1, z.target > 0 ? (count % z.target || (count > 0 && count % z.target === 0 ? z.target : 0)) / z.target : 0);
      ringFg.style.strokeDasharray = RING_CIRCUMFERENCE.toFixed(2);
      ringFg.style.strokeDashoffset = (RING_CIRCUMFERENCE * (1 - ratio)).toFixed(2);
    }

    renderBeads();
  }

  function pt(t) {
    const x = (1 - t) * (1 - t) * 10 + 2 * (1 - t) * t * 200 + t * t * 390;
    const y = (1 - t) * (1 - t) * 45 + 2 * (1 - t) * t * 115 + t * t * 45;
    return { x, y };
  }

  function renderBeads() {
    const svg = document.getElementById('beads-svg');
    if (!svg) return;
    const moved = beadShift % 4;
    const positions = [
      0.06,
      moved >= 1 ? 0.14 : 0.56,
      moved >= 2 ? 0.22 : 0.65,
      moved >= 3 ? 0.30 : 0.74,
      0.83,
      0.92
    ];

    if (!beadsInitialized || !svg.querySelector('circle')) {
      beadsInitialized = true;
      let html = `
        <defs>
          <radialGradient id="beadGrad" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stop-color="#FFF2BE"/>
            <stop offset="55%" stop-color="#DEB04E"/>
            <stop offset="100%" stop-color="#8B5E15"/>
          </radialGradient>
        </defs>
        <path d="M 10 45 Q 200 115 390 45" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2.5"/>`;
      positions.forEach((t, i) => {
        const p = pt(t);
        html += `<circle id="tbead-${i}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="16.5" fill="url(#beadGrad)" stroke="rgba(255,244,200,0.42)" stroke-width="1"/>`;
      });
      svg.innerHTML = html;
      return;
    }

    positions.forEach((t, i) => {
      const c = document.getElementById(`tbead-${i}`);
      if (!c) return;
      const p = pt(t);
      c.setAttribute('cx', p.x.toFixed(1));
      c.setAttribute('cy', p.y.toFixed(1));
    });
  }

  function increment() {
    // تصفير عدّاد اليوم تلقائياً عند بداية يوم جديد
    const today = todayStr();
    try {
      if (localStorage.getItem('sj_tasbih_date') !== today) {
        todayTotal = 0;
        localStorage.setItem('sj_tasbih_date', today);
      }
    } catch (e) {}

    count++;
    todayTotal++;
    beadShift++;
    try {
      localStorage.setItem('sj_tasbih_count', String(count));
      localStorage.setItem('sj_tasbih_today', String(todayTotal));
    } catch (e) {}

    if (window.CacheModule && (todayTotal === 10 || todayTotal % 33 === 0)) {
      window.CacheModule.logDailyActivity('tasbih');
    }

    const num = document.getElementById('tasbih-num');
    if (num) {
      num.classList.add('bump');
      setTimeout(() => num.classList.remove('bump'), 110);
    }
    if (navigator.vibrate) navigator.vibrate(16);
    const z = currentZikr();
    if (count === z.target && navigator.vibrate) {
      navigator.vibrate([40, 40, 60]);
    }

    if (count >= z.target && presets[currentIdx].steps) {
      const steps = presets[currentIdx].steps;
      if (currentStep < steps.length - 1) {
        currentStep++;
        count = 0;
        try { localStorage.setItem('sj_tasbih_count', '0'); } catch (e) {}
      } else {
        currentStep = 0;
        count = 0;
        try { localStorage.setItem('sj_tasbih_count', '0'); } catch (e) {}
        if (navigator.vibrate) navigator.vibrate([60, 60, 60, 60, 120]);
        if (window.App && window.App.showToast) {
          window.App.showToast('تقبّل الله منك — أتممت أذكار بعد الصلاة 🤲');
        }
      }
    }
    updateUI();
  }

  function reset() {
    count = 0;
    currentStep = 0;
    try { localStorage.setItem('sj_tasbih_count', '0'); } catch (e) {}
    updateUI();
  }

  function renderSelect() {
    const sel = document.getElementById('tasbih-select');
    if (!sel) return;
    sel.innerHTML = presets.map((p, i) => {
      const label = p.steps ? p.label : `${p.text.slice(0, 30)} (${p.target})`;
      return `<option value="${i}">${label}</option>`;
    }).join('');
    sel.value = String(currentIdx);
  }

  function selectPreset(idx) {
    currentIdx = Number(idx) || 0;
    currentStep = 0;
    count = 0;
    try { localStorage.setItem('sj_tasbih_count', '0'); } catch (e) {}
    updateUI();
  }

  function addCustomZikr() {
    const text = prompt('اكتب نص الذكر الجديد الذي تريد إضافته للسبحة:');
    if (!text || !text.trim()) return;
    const rawTarget = prompt('العدد المستهدف لهذا الذكر (مثال: 33 أو 100):', '33');
    const target = Math.max(1, Math.min(10000, parseInt(rawTarget, 10) || 33));
    const entry = { text: text.trim(), target };
    presets.push(entry);
    try {
      const custom = presets.slice(DEFAULT_PRESETS.length);
      localStorage.setItem('sj_tasbih_custom', JSON.stringify(custom));
    } catch (e) {}
    currentIdx = presets.length - 1;
    currentStep = 0;
    count = 0;
    renderSelect();
    updateUI();
    if (window.App && window.App.showToast) window.App.showToast('تمت إضافة الذكر للسبحة ✓');
  }

  function init() {
    renderSelect();
    const sel = document.getElementById('tasbih-select');
    if (sel) sel.addEventListener('change', (e) => selectPreset(e.target.value));
    updateUI();
  }

  return { init, increment, reset, selectPreset, addCustomZikr };
})();
