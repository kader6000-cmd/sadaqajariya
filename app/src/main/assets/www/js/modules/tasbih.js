window.TasbihModule = (() => {
  const presets = [
    { text: 'أَسْتَغْفِرُ اللَّهَ وَأَتُوبُ إِلَيْهِ', target: 70 },
    { text: 'سُبْحَانَ اللَّهِ', target: 33 },
    { text: 'الْحَمْدُ لِلَّهِ', target: 33 },
    { text: 'اللَّهُ أَكْبَرُ', target: 34 },
    { text: 'لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ', target: 100 },
    { text: 'اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ', target: 100 },
    // أذكار بعد الصلاة (جديد في v2.2): 33 سبحان الله، 33 الحمد لله، 33 الله أكبر،
    // ثم تمام المائة — كما في حديث «غُفرت خطاياه وإن كانت مثل زبد البحر» (متفق عليه)
    { id: 'after-prayer', label: 'أذكار بعد الصلاة (33×3 + تمام المائة)', steps: [
      { text: 'سُبْحَانَ اللَّهِ', target: 33 },
      { text: 'الْحَمْدُ لِلَّهِ', target: 33 },
      { text: 'اللَّهُ أَكْبَرُ', target: 33 },
      { text: 'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ', target: 1 }
    ] }
  ];

  let currentIdx = 0;
  let currentStep = 0; // يستخدم فقط مع الوصفات متعددة الخطوات (أذكار بعد الصلاة)
  let count = Number(localStorage.getItem('sj_tasbih_count') || 0);
  let todayTotal = Number(localStorage.getItem('sj_tasbih_today') || 0);
  let beadShift = 0;

  // الذكر الحالي: نصه وهدفه، مع مراعاة الخطوة الحالية في الوصفات المتسلسلة
  function currentZikr() {
    const p = presets[currentIdx];
    if (p.steps) {
      const step = p.steps[Math.min(currentStep, p.steps.length - 1)];
      return { text: step.text, target: step.target, stepLabel: ` · الخطوة ${currentStep + 1} من ${p.steps.length}` };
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

    if (txt) txt.textContent = z.text;
    if (num) num.textContent = count;
    if (targetEl) targetEl.textContent = `من ${z.target}${z.stepLabel}`;
    if (todayEl) todayEl.textContent = `${todayTotal} اليوم`;
    if (homeToday) homeToday.textContent = `${todayTotal} اليوم`;

    renderBeads();
  }

  function renderBeads() {
    const svg = document.getElementById('beads-svg');
    if (!svg) return;
    // Quadratic bezier curve from (10, 45) via control (200, 115) to (390, 45)
    const pt = (t) => {
      const x = (1 - t) * (1 - t) * 10 + 2 * (1 - t) * t * 200 + t * t * 390;
      const y = (1 - t) * (1 - t) * 45 + 2 * (1 - t) * t * 115 + t * t * 45;
      return { x, y };
    };

    // Split beads: left side (counted) & right side (remaining)
    const leftPositions = [0.06, 0.14, 0.22];
    const rightPositions = [0.58, 0.67, 0.76, 0.85, 0.94];
    const movedCount = beadShift % 4;
    let beadsHtml = `
      <defs>
        <radialGradient id="beadGrad" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#FFF2BE"/>
          <stop offset="55%" stop-color="#DEB04E"/>
          <stop offset="100%" stop-color="#8B5E15"/>
        </radialGradient>
      </defs>
      <path d="M 10 45 Q 200 115 390 45" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2.5"/>
    `;

    const allT = [
      ...leftPositions.slice(0, Math.min(3, movedCount + 1)),
      ...rightPositions
    ];

    allT.forEach((t) => {
      const { x, y } = pt(t);
      beadsHtml += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="17" fill="url(#beadGrad)" stroke="rgba(255,244,200,0.4)" stroke-width="1"/>`;
    });

    svg.innerHTML = beadsHtml;
  }

  function increment() {
    count++;
    todayTotal++;
    beadShift++;
    localStorage.setItem('sj_tasbih_count', count);
    localStorage.setItem('sj_tasbih_today', todayTotal);

    const num = document.getElementById('tasbih-num');
    if (num) {
      num.classList.add('bump');
      setTimeout(() => num.classList.remove('bump'), 110);
    }
    if (navigator.vibrate) navigator.vibrate(18);
    const z = currentZikr();
    if (count === z.target && navigator.vibrate) {
      navigator.vibrate([40, 40, 60]);
    }
    // الوصفة المتسلسلة: عند إتمام خطوة ننتقل للتي بعدها، وعند آخر خطوة نبدأ من جديد
    if (count >= z.target && presets[currentIdx].steps) {
      const steps = presets[currentIdx].steps;
      if (currentStep < steps.length - 1) {
        currentStep++;
        count = 0;
        localStorage.setItem('sj_tasbih_count', 0);
      } else {
        currentStep = 0;
        count = 0;
        localStorage.setItem('sj_tasbih_count', 0);
        if (navigator.vibrate) navigator.vibrate([60, 60, 60, 60, 120]);
      }
    }
    updateUI();
  }

  function reset() {
    count = 0;
    currentStep = 0;
    localStorage.setItem('sj_tasbih_count', 0);
    updateUI();
  }

  function selectPreset(idx) {
    currentIdx = Number(idx);
    currentStep = 0;
    count = 0;
    localStorage.setItem('sj_tasbih_count', 0);
    updateUI();
  }

  function init() {
    const sel = document.getElementById('tasbih-select');
    if (sel) {
      sel.innerHTML = presets.map((p, i) => {
        const label = p.steps ? p.label : `${p.text.slice(0, 32)} (${p.target})`;
        return `<option value="${i}">${label}</option>`;
      }).join('');
      sel.addEventListener('change', (e) => selectPreset(e.target.value));
    }
    updateUI();
  }

  return { init, increment, reset, selectPreset };
})();
