window.HadithModule = (() => {
  let activeColl = 'all'; // 'all' | 'nawawi' | 'qudsi'
  const COLL_NAMES = { nawawi: 'الأربعون النووية', qudsi: 'الأحاديث القدسية' };

  function getData() {
    return window.HADITH_DATA || { nawawi: [], qudsi: [] };
  }

  function allHadiths() {
    const d = getData();
    return [
      ...d.nawawi.map(h => ({ n: h.n, text: h.text, coll: 'nawawi' })),
      ...d.qudsi.map(h => ({ n: h.n, text: h.text, coll: 'qudsi' }))
    ];
  }

  function findHadith(coll, n) {
    return allHadiths().find(h => h.coll === coll && h.n === n);
  }

  function arNum(n) {
    return n.toLocaleString('ar-EG');
  }

  function escapeHtml(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function firstLine(text) {
    const line = text.split('\n')[0].trim();
    return line.length > 150 ? line.slice(0, 150) + '…' : line;
  }

  function copyText(text, btn) {
    const done = () => {
      if (!btn) return;
      const old = btn.textContent;
      btn.textContent = 'تم النسخ ✓';
      setTimeout(() => { btn.textContent = old; }, 1500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    done();
  }

  function shareHadithCard(coll, n) {
    const h = findHadith(coll, n);
    if (h && window.ShareCardModule) {
      window.ShareCardModule.open(h.text, `${COLL_NAMES[h.coll]} — حديث رقم ${arNum(h.n)}`, '📜 من أحاديث النبي ﷺ');
    }
  }

  function copyHadith(coll, n, btn) {
    const h = findHadith(coll, n);
    if (h) copyText(h.text, btn);
  }

  function renderDaily() {
    const el = document.getElementById('hadith-daily');
    if (!el) return;
    const list = allHadiths();
    if (!list.length) { el.innerHTML = ''; return; }
    const now = new Date();
    const doy = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);
    const h = list[doy % list.length];
    el.innerHTML = `
      <div class="card" style="border-color:var(--border-gold);">
        <div style="font-weight:800;font-size:0.95rem;margin-bottom:4px;">📖 حديث اليوم</div>
        <div style="font-size:0.78rem;color:var(--gold-dark);font-weight:700;margin-bottom:8px;">${COLL_NAMES[h.coll]} · حديث رقم ${arNum(h.n)}</div>
        <div class="hadith-text">${escapeHtml(h.text)}</div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;"><button class="btn-outline" onclick="HadithModule.copyHadith('${h.coll}', ${h.n}, this)">نسخ الحديث 📋</button><button class="btn-primary" onclick="HadithModule.shareHadithCard('${h.coll}', ${h.n})">🖼️ مشاركة كبطاقة</button></div>
      </div>`;
  }

  function renderTabs() {
    const el = document.getElementById('hadith-tabs');
    if (!el) return;
    const d = getData();
    const tabs = [
      { id: 'all', label: `الكل (${arNum(d.nawawi.length + d.qudsi.length)})` },
      { id: 'nawawi', label: `النووية (${arNum(d.nawawi.length)})` },
      { id: 'qudsi', label: `القدسية (${arNum(d.qudsi.length)})` }
    ];
    el.innerHTML = tabs.map(t => `
      <button class="cat-chip ${t.id === activeColl ? 'active' : ''}" onclick="HadithModule.setCollection('${t.id}')">${t.label}</button>
    `).join('');
  }

  function setCollection(coll) {
    activeColl = coll;
    renderTabs();
    renderList();
  }

  function renderList() {
    const el = document.getElementById('hadith-list');
    if (!el) return;
    const q = (document.getElementById('hadith-search')?.value || '').trim();
    let list = allHadiths();
    if (activeColl !== 'all') list = list.filter(h => h.coll === activeColl);
    if (q) list = list.filter(h => h.text.includes(q));

    if (!list.length) {
      el.innerHTML = '<div class="card" style="text-align:center;color:var(--text-secondary);">لم يتم العثور على حديث مطابق.</div>';
      return;
    }

    el.innerHTML = list.map(h => `
      <div class="card hadith-card" data-open="0" onclick="HadithModule.toggle('${h.coll}', ${h.n}, this)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div style="font-weight:800;font-size:0.9rem;">${COLL_NAMES[h.coll]} · حديث ${arNum(h.n)}</div>
          <span class="hadith-toggle-label" style="font-size:0.75rem;color:var(--gold-dark);white-space:nowrap;">▼ عرض</span>
        </div>
        <div class="hadith-text">${escapeHtml(firstLine(h.text))}</div>
      </div>
    `).join('');
  }

  function toggle(coll, n, cardEl) {
    const h = findHadith(coll, n);
    if (!h) return;
    const body = cardEl.querySelector('.hadith-text');
    const label = cardEl.querySelector('.hadith-toggle-label');
    const isOpen = cardEl.dataset.open === '1';
    if (isOpen) {
      body.textContent = firstLine(h.text);
      label.textContent = '▼ عرض';
      cardEl.dataset.open = '0';
      const btn = cardEl.querySelector('.hadith-copy-btn');
      if (btn) btn.remove();
    } else {
      body.textContent = h.text;
      label.textContent = '▲ إخفاء';
      cardEl.dataset.open = '1';
      const btn = document.createElement('button');
      btn.className = 'btn-outline hadith-copy-btn';
      btn.style.marginTop = '10px';
      btn.textContent = 'نسخ الحديث 📋';
      btn.addEventListener('click', (e) => { e.stopPropagation(); copyText(h.text, btn); });
      cardEl.appendChild(btn);
    }
  }

  function init() {
    renderDaily();
    renderTabs();
    renderList();
    const input = document.getElementById('hadith-search');
    if (input) input.addEventListener('input', renderList);
  }

  return { init, setCollection, toggle, copyHadith, shareHadithCard };
})();
