// ============================================================
// قارئ الكتب داخل التطبيق (جديد في v2.2)
// النصوص الكاملة لكتب الحديث السبعة من hadith-api (مصدر موثّق):
// https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-{bukhari,muslim,abudawud,tirmidhi,nasai,ibnmajah,malik}.json
// لا تُضمَّن النصوص في التطبيق (7 كتب ≈ 30–40MB) — تُجلب عند الطلب
// ثم تُحفظ عبر Service Worker فتعمل دون إنترنت بعد أول عرض.
// بنية الملف: { metadata: { name, sections: {"1": "Revelation", ...} },
//               hadiths: [{ hadithnumber, arabicnumber, text, reference: {book, hadith}, grades: [] }] }
// كتب بلا مصدر مجمّع موثّق (تفسير ابن كثير، فقه السنة، السيرة، رياض الصالحين)
// تبقى فهرساً تعريفياً فقط — لا روابط مختلقة.
// ============================================================
window.BookReaderModule = (() => {
  const EDITIONS = {
    bukhari:  { name: 'صحيح البخاري',  url: 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-bukhari.json' },
    muslim:   { name: 'صحيح مسلم',     url: 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-muslim.json' },
    abudawud: { name: 'سنن أبي داود',  url: 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-abudawud.json' },
    tirmidhi: { name: 'جامع الترمذي',  url: 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-tirmidhi.json' },
    nasai:    { name: 'سنن النسائي',   url: 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-nasai.json' },
    ibnmajah: { name: 'سنن ابن ماجه',  url: 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-ibnmajah.json' },
    malik:    { name: 'موطأ مالك',     url: 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-malik.json' }
  };
  const PAGE_SIZE = 50;
  const SEARCH_LIMIT = 100;

  let currentKey = null;
  let currentTitle = '';
  let data = null; // { metadata, hadiths }
  let activeSection = 'all'; // 'all' | رقم الكتاب (string)
  let shown = PAGE_SIZE;
  let query = '';

  // --- منطق خالص (قابل للاختبار دون DOM) ---
  function editionUrl(key) {
    return EDITIONS[key] ? EDITIONS[key].url : null;
  }

  function sectionName(dataObj, bookNum) {
    if (!dataObj || !dataObj.metadata || !dataObj.metadata.sections) return null;
    const n = dataObj.metadata.sections[String(bookNum)];
    return n ? n : null;
  }

  function hadithsInSection(hadiths, bookNum) {
    return (hadiths || []).filter(h => h.reference && Number(h.reference.book) === Number(bookNum));
  }

  function filterHadiths(hadiths, q, limit) {
    const needle = (q || '').trim();
    if (!needle) return (hadiths || []).slice(0, limit || SEARCH_LIMIT);
    const num = Number(needle.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    const out = [];
    for (const h of (hadiths || [])) {
      if (out.length >= (limit || SEARCH_LIMIT)) break;
      if ((h.text && h.text.includes(needle)) || (Number.isFinite(num) && num > 0 && Number(h.hadithnumber) === num)) {
        out.push(h);
      }
    }
    return out;
  }

  // --- أدوات ---
  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function arNum(n) {
    return Number(n).toLocaleString('ar-EG');
  }

  function setStatus(html) {
    const el = document.getElementById('bookreader-list');
    if (el) el.innerHTML = html;
    const more = document.getElementById('bookreader-more');
    if (more) more.style.display = 'none';
  }

  // --- العرض ---
  function renderSections() {
    const wrap = document.getElementById('bookreader-sections');
    if (!wrap || !data) return;
    const sections = (data.metadata && data.metadata.sections) || {};
    const nums = Object.keys(sections).filter(k => k !== '0' && sections[k]).map(Number).sort((a, b) => a - b);
    const chips = [`<button class="cat-chip ${activeSection === 'all' ? 'active' : ''}" onclick="BookReaderModule.setSection('all')">الكل</button>`];
    nums.forEach(n => {
      chips.push(`<button class="cat-chip ${String(activeSection) === String(n) ? 'active' : ''}" onclick="BookReaderModule.setSection(${n})" title="${escapeHtml(sections[String(n)])}">الباب ${arNum(n)}</button>`);
    });
    wrap.innerHTML = chips.join('');
  }

  function currentList() {
    if (!data) return [];
    let list = data.hadiths || [];
    if (query.trim()) return filterHadiths(list, query, SEARCH_LIMIT);
    if (activeSection !== 'all') list = hadithsInSection(list, activeSection);
    return list;
  }

  function renderList() {
    const el = document.getElementById('bookreader-list');
    if (!el || !data) return;
    const list = currentList();
    const searching = !!query.trim();
    const total = list.length;
    const slice = searching ? list : list.slice(0, shown);

    if (!total) {
      setStatus('<div class="card" style="text-align:center;color:var(--text-secondary);">لم يتم العثور على حديث مطابق.</div>');
      return;
    }

    el.innerHTML = slice.map(h => {
      const sec = h.reference ? sectionName(data, h.reference.book) : null;
      const secLabel = h.reference ? `الباب ${arNum(h.reference.book)}${sec ? ' · ' + escapeHtml(sec) : ''}` : '';
      return `
      <div class="card bookreader-hadith">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div style="font-weight:800;font-size:0.88rem;">حديث رقم ${arNum(h.hadithnumber)}</div>
          <span style="font-size:0.74rem;color:var(--gold-dark);font-weight:700;white-space:nowrap;">${secLabel}</span>
        </div>
        <div class="hadith-text" style="margin-top:8px;">${escapeHtml(h.text)}</div>
      </div>`;
    }).join('');

    const more = document.getElementById('bookreader-more');
    if (more) {
      const hasMore = !searching && total > shown;
      more.style.display = hasMore ? 'block' : 'none';
      if (hasMore) more.textContent = `عرض المزيد (${arNum(shown)} من ${arNum(total)})`;
    }
    const countEl = document.getElementById('bookreader-count');
    if (countEl) {
      countEl.textContent = searching
        ? `نتائج البحث: ${arNum(total)} حديث`
        : `الأحاديث: ${arNum(total)}${activeSection !== 'all' ? ' في هذا الباب' : ''}`;
    }
  }

  function setSection(n) {
    activeSection = n === 'all' ? 'all' : String(n);
    shown = PAGE_SIZE;
    renderSections();
    renderList();
  }

  function loadMore() {
    shown += PAGE_SIZE;
    renderList();
  }

  function onSearch(q) {
    query = q || '';
    shown = PAGE_SIZE;
    renderList();
  }

  async function openBook(key, title) {
    const ed = EDITIONS[key];
    if (!ed) return;
    currentKey = key;
    currentTitle = title || ed.name;
    activeSection = 'all';
    shown = PAGE_SIZE;
    query = '';
    data = null;

    const titleEl = document.getElementById('bookreader-title');
    if (titleEl) titleEl.textContent = '📖 ' + currentTitle;
    const subEl = document.getElementById('bookreader-sub');
    if (subEl) subEl.textContent = 'جاري تحميل النص الكامل...';
    const secWrap = document.getElementById('bookreader-sections');
    if (secWrap) secWrap.innerHTML = '';
    const searchEl = document.getElementById('bookreader-search');
    if (searchEl) searchEl.value = '';
    const countEl = document.getElementById('bookreader-count');
    if (countEl) countEl.textContent = '';
    setStatus('<div class="card" style="text-align:center;color:var(--text-secondary);padding:30px 0;">جاري تحميل الكتاب... قد يستغرق بضع ثوانٍ عند أول مرة.</div>');
    if (window.App) window.App.navigate('bookreader');

    try {
      const idbKey = `bookreader_${key}`;
      const cached = window.CacheModule ? await window.CacheModule.idbGet(idbKey) : null;
      if (cached && Array.isArray(cached.hadiths)) {
        data = cached;
      } else {
        const res = await fetch(ed.url);
        if (!res.ok) throw new Error('fetch failed: ' + res.status);
        data = await res.json();
        if (!data || !Array.isArray(data.hadiths)) throw new Error('unexpected format');
        if (window.CacheModule) window.CacheModule.idbSet(idbKey, data);
      }
      if (subEl) subEl.textContent = `${currentTitle} · ${arNum(data.hadiths.length)} حديث — محفوظ للقراءة دون إنترنت`;
      renderSections();
      renderList();
    } catch (err) {
      if (subEl) subEl.textContent = currentTitle;
      setStatus(`<div class="card" style="text-align:center;color:var(--text-secondary);line-height:1.9;">
        تعذّر تحميل الكتاب — تحقق من اتصالك بالإنترنت وحاول مرة أخرى.
        <br/><button class="btn-primary" style="margin-top:10px;" onclick="BookReaderModule.openBook('${key}', '${escapeHtml(currentTitle)}')">إعادة المحاولة ↺</button>
      </div>`);
    }
  }

  function closeReader() {
    if (window.App) window.App.navigate('books');
  }

  function init() {
    const deb = window.CacheModule ? window.CacheModule.debounce : (fn => fn);
    const input = document.getElementById('bookreader-search');
    if (input) input.addEventListener('input', deb((e) => onSearch(e.target.value), 180));
  }

  return { init, openBook, closeReader, setSection, loadMore, editionUrl, sectionName, hadithsInSection, filterHadiths, EDITIONS };
})();
