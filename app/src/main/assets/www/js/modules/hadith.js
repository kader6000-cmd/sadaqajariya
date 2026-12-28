window.HadithModule = (() => {
  let activeColl = 'all'; // 'all' | 'nawawi' | 'qudsi'
  const COLL_NAMES = { nawawi: 'الأربعون النووية', qudsi: 'الأحاديث القدسية',
    bukhari: 'صحيح البخاري', muslim: 'صحيح مسلم', abudawud: 'سنن أبي داود',
    tirmidhi: 'جامع الترمذي', nasai: 'سنن النسائي', ibnmajah: 'سنن ابن ماجه', malik: 'موطأ مالك' };
  const BOOK_EDITIONS = { bukhari: 'ara-bukhari', muslim: 'ara-muslim', abudawud: 'ara-abudawud',
    tirmidhi: 'ara-tirmidhi', nasai: 'ara-nasai', ibnmajah: 'ara-ibnmajah', malik: 'ara-malik' };
  const bookCache = {};
  let bookLimit = 50;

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
    if (bookCache[coll]) return bookCache[coll].find(h => h.n === n);
    return allHadiths().find(h => h.coll === coll && h.n === n);
  }

  async function loadBook(coll) {
    if (bookCache[coll]) return bookCache[coll];
    const url = `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/${BOOK_EDITIONS[coll]}.min.json`;
    const idbKey = `hadith_book_${coll}`;
    let data = null;

    if (window.CacheModule) {
      data = await window.CacheModule.idbGet(idbKey);
    }
    if (!data) {
      try {
        if (window.caches) {
          const cache = await caches.open('sj-hadith-v1');
          const hit = await cache.match(url);
          if (hit) data = await hit.json();
          else {
            const res = await fetch(url);
            if (!res.ok) throw new Error('fetch failed');
            await cache.put(url, res.clone());
            data = await res.json();
          }
        } else {
          const res = await fetch(url);
          if (!res.ok) throw new Error('fetch failed');
          data = await res.json();
        }
      } catch (e) {
        const res = await fetch(url);
        if (!res.ok) throw e;
        data = await res.json();
      }
      if (data && window.CacheModule) {
        window.CacheModule.idbSet(idbKey, data);
      }
    }
    bookCache[coll] = (data.hadiths || []).filter(h => h.text).map(h => ({ n: h.hadithnumber, text: h.text, coll }));
    return bookCache[coll];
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
      <div class="card" style="border-color:var(--border-gold-strong);">
        <div style="font-weight:700;font-size:0.95rem;margin-bottom:4px;">📖 حديث اليوم</div>
        <div style="font-size:0.8rem;color:var(--gold-dark);font-weight:700;margin-bottom:8px;">${COLL_NAMES[h.coll]} · حديث رقم ${arNum(h.n)}</div>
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
      { id: 'qudsi', label: `القدسية (${arNum(d.qudsi.length)})` },
      ...Object.keys(BOOK_EDITIONS).map(id => ({ id, label: COLL_NAMES[id] }))
    ];
    el.innerHTML = tabs.map(t => `
      <button class="cat-chip ${t.id === activeColl ? 'active' : ''}" onclick="HadithModule.setCollection('${t.id}')">${t.label}</button>
    `).join('');
  }

  async function setCollection(coll) {
    activeColl = coll;
    bookLimit = 50;
    renderTabs();
    if (BOOK_EDITIONS[coll] && !bookCache[coll]) {
      const el = document.getElementById('hadith-list');
      if (el) el.innerHTML = '<div class="card" style="text-align:center;color:var(--text-secondary);">جاري تحميل الكتاب لأول مرة... بعدها سيعمل بدون إنترنت.</div>';
      try { await loadBook(coll); }
      catch (e) {
        if (el) el.innerHTML = '<div class="card" style="text-align:center;color:var(--text-secondary);">تعذر تحميل الكتاب — تحقق من الإنترنت وحاول مرة أخرى.</div>';
        return;
      }
      renderTabs();
    }
    renderList();
  }

  function loadMore() { bookLimit += 50; renderList(); }

  function renderList() {
    const el = document.getElementById('hadith-list');
    if (!el) return;
    const q = (document.getElementById('hadith-search')?.value || '').trim();
    let list = BOOK_EDITIONS[activeColl] ? (bookCache[activeColl] || []) : allHadiths();
    if (activeColl !== 'all' && !BOOK_EDITIONS[activeColl]) list = list.filter(h => h.coll === activeColl);
    if (q) list = list.filter(h => h.text.includes(q));
    const total = list.length;
    if (BOOK_EDITIONS[activeColl]) list = list.slice(0, bookLimit);

    if (!list.length) {
      el.innerHTML = '<div class="card" style="text-align:center;color:var(--text-secondary);">لم يتم العثور على حديث مطابق.</div>';
      return;
    }

    el.innerHTML = (BOOK_EDITIONS[activeColl] ? `<div class="card" style="text-align:center;color:var(--text-secondary);">${COLL_NAMES[activeColl]} — ${arNum(total)} حديثاً${q ? ' مطابقاً للبحث' : ''}</div>` : '') + list.map(h => `
      <div class="card hadith-card" data-open="0" onclick="HadithModule.toggle('${h.coll}', ${h.n}, this)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div style="font-weight:700;font-size:0.9rem;">${COLL_NAMES[h.coll]} · حديث ${arNum(h.n)}</div>
          <span class="hadith-toggle-label" style="font-size:0.76rem;color:var(--gold-dark);white-space:nowrap;">▼ عرض</span>
        </div>
        <div class="hadith-text">${escapeHtml(firstLine(h.text))}</div>
      </div>
    `).join('') + (BOOK_EDITIONS[activeColl] && total > bookLimit
      ? `<button class="btn-primary" style="display:block;width:100%;margin:12px 0;" onclick="HadithModule.loadMore()">عرض المزيد (${arNum(total - bookLimit)} متبقٍ)</button>` : '');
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
      const actions = cardEl.querySelector('.hadith-actions-row');
      if (actions) actions.remove();
    } else {
      body.textContent = h.text;
      label.textContent = '▲ إخفاء';
      cardEl.dataset.open = '1';
      const row = document.createElement('div');
      row.className = 'hadith-actions-row';
      row.style.cssText = 'display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;';
      const copyBtn = document.createElement('button');
      copyBtn.className = 'btn-outline';
      copyBtn.textContent = 'نسخ الحديث 📋';
      copyBtn.addEventListener('click', (e) => { e.stopPropagation(); copyText(h.text, copyBtn); });
      const cardBtn = document.createElement('button');
      cardBtn.className = 'btn-primary';
      cardBtn.textContent = '🖼️ مشاركة كبطاقة';
      cardBtn.addEventListener('click', (e) => { e.stopPropagation(); shareHadithCard(coll, n); });
      row.appendChild(copyBtn);
      row.appendChild(cardBtn);
      cardEl.appendChild(row);
    }
  }

  function init() {
    renderDaily();
    renderTabs();
    renderList();
    const deb = window.CacheModule ? window.CacheModule.debounce : (fn => fn);
    const input = document.getElementById('hadith-search');
    if (input) input.addEventListener('input', deb(renderList, 160));
  }

  return { init, setCollection, toggle, copyHadith, shareHadithCard, loadMore };
})();
