window.ZakatModule = (() => {
  const DEFAULT_GOLD_PRICE = 5900; // جنيه مصري لغرام الذهب عيار 21 — بتاريخ 7 ديسمبر 2026
  const NISAB_GRAMS = 85;
  const ZAKAT_RATE = 0.025;

  // --- زكاة الفطر (جديد في v2.2) ---
  // الصاع ≈ 2.5–3 كجم من غالب قوت البلد (قمح/أرز) — الافتراضي 2.75 كجم (وسط المدى)
  // وسعر الكيلو تقديري قابل للتعديل حسب سعر اليوم.
  const FITR_DEFAULT_KG = 2.75;
  const FITR_DEFAULT_PRICE = 40; // جنيه مصري للكيلو — تقدير أولي، حدّثه حسب سعر اليوم

  // منطق خالص (قابل للاختبار دون DOM)
  function fitrMath(kgPerPerson, pricePerKg, familySize) {
    const kg = Number(kgPerPerson) > 0 ? Number(kgPerPerson) : FITR_DEFAULT_KG;
    const price = Number(pricePerKg) > 0 ? Number(pricePerKg) : FITR_DEFAULT_PRICE;
    const family = Math.max(1, Math.floor(Number(familySize)) || 1);
    const perPerson = kg * price;
    return { kg, price, family, perPerson, total: perPerson * family };
  }

  function num(id) {
    const raw = String(document.getElementById(id)?.value ?? '').replace(/,/g, '');
    const v = parseFloat(raw);
    return isNaN(v) || v < 0 ? 0 : v;
  }

  function fmt(n) {
    return Math.round(n).toLocaleString('ar-EG') + ' جنيه';
  }

  function calculate() {
    const money = num('zakat-money');
    const goldPrice = num('zakat-gold-price') || DEFAULT_GOLD_PRICE;
    const goldGrams = num('zakat-gold-grams');
    const tradeGoods = num('zakat-trade');

    const goldValue = goldGrams * goldPrice;
    const total = money + goldValue + tradeGoods;
    const nisab = NISAB_GRAMS * goldPrice;

    const resultEl = document.getElementById('zakat-result');
    if (!resultEl) return;

    const breakdown = `
      <div style="font-size:0.85rem;line-height:2;color:var(--text-secondary);">
        <div>💰 المال النقدي: <strong>${fmt(money)}</strong></div>
        ${goldGrams > 0 ? `<div>🪙 قيمة الذهب (${goldGrams.toLocaleString('ar-EG')} غ): <strong>${fmt(goldValue)}</strong></div>` : ''}
        ${tradeGoods > 0 ? `<div>🛒 عروض التجارة: <strong>${fmt(tradeGoods)}</strong></div>` : ''}
        <div>📊 إجمالي المال الخاضع للزكاة: <strong>${fmt(total)}</strong></div>
        <div>⚖️ النصاب (85 غ ذهب عيار 21 × ${goldPrice.toLocaleString('ar-EG')} جنيه): <strong>${fmt(nisab)}</strong></div>
      </div>`;

    if (total <= 0) {
      resultEl.innerHTML = '<div style="text-align:center;color:var(--text-secondary);padding:10px 0;">أدخل مبلغ المال لحساب الزكاة.</div>';
      return;
    }

    if (total >= nisab) {
      const zakat = total * ZAKAT_RATE;
      resultEl.innerHTML = breakdown + `
        <div style="margin-top:12px;background:var(--surface-soft);border:1px solid var(--border-gold);border-radius:12px;padding:14px;text-align:center;">
          <div style="font-size:0.85rem;color:var(--text-secondary);">مقدار الزكاة الواجبة (2.5%)</div>
          <div style="font-size:1.6rem;font-weight:800;color:var(--gold-dark);margin-top:4px;">${fmt(zakat)}</div>
        </div>`;
    } else {
      resultEl.innerHTML = breakdown + `
        <div style="margin-top:12px;background:var(--surface-soft);border:1px solid var(--border-gold);border-radius:12px;padding:14px;text-align:center;">
          <div style="font-size:1.05rem;font-weight:800;color:var(--gold-dark);">لم يبلغ النصاب</div>
          <div style="font-size:0.85rem;color:var(--text-secondary);margin-top:4px;">مالك (${fmt(total)}) أقل من النصاب (${fmt(nisab)}) — فلا زكاة عليك في هذا المال.</div>
        </div>`;
    }
  }

  function calculateFitr() {
    const r = fitrMath(num('fitr-kg'), num('fitr-price'), num('fitr-family'));
    const resultEl = document.getElementById('fitr-result');
    if (!resultEl) return;
    resultEl.innerHTML = `
      <div style="font-size:0.85rem;line-height:2;color:var(--text-secondary);">
        <div>🌾 مقدار الفطرة للفرد: <strong>${r.kg.toLocaleString('ar-EG')} كجم × ${r.price.toLocaleString('ar-EG')} جنيه</strong></div>
        <div>👤 قيمة الفطرة للفرد الواحد: <strong>${fmt(r.perPerson)}</strong></div>
        <div>👨‍👩‍👧‍👦 عدد أفراد الأسرة: <strong>${r.family.toLocaleString('ar-EG')}</strong></div>
      </div>
      <div style="margin-top:12px;background:var(--surface-soft);border:1px solid var(--border-gold);border-radius:12px;padding:14px;text-align:center;">
        <div style="font-size:0.85rem;color:var(--text-secondary);">إجمالي زكاة الفطر للأسرة</div>
        <div style="font-size:1.6rem;font-weight:800;color:var(--gold-dark);margin-top:4px;">${fmt(r.total)}</div>
      </div>
      <div style="font-size:0.78rem;color:var(--text-secondary);line-height:1.8;margin-top:10px;">
        ⚠️ مقدار زكاة الفطر يتبع <strong>إعلان دار الإفتاء المصرية السنوي</strong> — القيمة أعلاه تقديرية بناءً على سعر الكيلو الذي أدخلتَه، فتحقق من إعلان الدار لرمضان الحالي قبل الإخراج.
      </div>`;
  }

  function init() {
    const priceInput = document.getElementById('zakat-gold-price');
    if (priceInput && !priceInput.value) priceInput.value = DEFAULT_GOLD_PRICE;
    ['zakat-money', 'zakat-gold-price', 'zakat-gold-grams', 'zakat-trade'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', calculate);
    });
    calculate();
    const kgInput = document.getElementById('fitr-kg');
    if (kgInput && !kgInput.value) kgInput.value = FITR_DEFAULT_KG;
    const fitrPrice = document.getElementById('fitr-price');
    if (fitrPrice && !fitrPrice.value) fitrPrice.value = FITR_DEFAULT_PRICE;
    ['fitr-kg', 'fitr-price', 'fitr-family'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', calculateFitr);
    });
    calculateFitr();
  }

  return { init, calculate, calculateFitr, fitrMath };
})();
