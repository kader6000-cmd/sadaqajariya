window.BooksModule = (() => {
  let activeCat = 'الكل';

  function getCategories() {
    const cats = new Set(['الكل']);
    (window.BOOKS_DATA || []).forEach(b => cats.add(b.category));
    return Array.from(cats);
  }

  function renderCategories() {
    const el = document.getElementById('book-categories');
    if (!el) return;
    el.innerHTML = getCategories().map(c => `
      <button class="cat-chip ${c === activeCat ? 'active' : ''}" onclick="BooksModule.setCategory('${c}')">${c}</button>
    `).join('');
  }

  function setCategory(cat) {
    activeCat = cat;
    renderCategories();
    renderList();
  }

  function renderList() {
    const el = document.getElementById('books-list');
    if (!el) return;
    const q = (document.getElementById('book-search')?.value || '').trim();
    const filtered = (window.BOOKS_DATA || []).filter(b => {
      const matchCat = activeCat === 'الكل' || b.category === activeCat;
      const matchQ = !q || b.title.includes(q) || b.author.includes(q) || b.desc.includes(q);
      return matchCat && matchQ;
    });

    if (!filtered.length) {
      el.innerHTML = '<div class="card" style="text-align:center;color:var(--text-secondary);">لم يتم العثور على كتاب مطابق.</div>';
      return;
    }

    el.innerHTML = filtered.map(b => {
    const idx = window.BOOKS_DATA.indexOf(b);
    return `
      <div class="card book-card" style="cursor:pointer;" onclick="BooksModule.openBook(${idx})">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
          <div>
            <div style="font-weight:800;font-size:1rem;">📚 ${b.title}</div>
            <div style="font-size:0.82rem;color:var(--text-secondary);margin-top:2px;">${b.author}</div>
          </div>
          <span class="fatwa-tag" style="margin-top:0;white-space:nowrap;">${b.category}</span>
        </div>
        <div style="font-size:0.86rem;line-height:1.7;color:var(--text-secondary);margin-top:8px;">${b.desc}</div>
        <div style="font-size:0.76rem;color:var(--gold-dark);font-weight:700;margin-top:8px;">اضغط لعرض التفاصيل ›</div>
      </div>
    `;
  }).join('');
  }

  function openBook(idx) {
    const b = (window.BOOKS_DATA || [])[idx];
    if (!b) return;
    document.getElementById('book-modal-title').textContent = '📚 ' + b.title;
    document.getElementById('book-modal-author').textContent = b.author;
    document.getElementById('book-modal-cat').textContent = b.category;
    document.getElementById('book-modal-desc').textContent = b.desc;
    const actions = document.getElementById('book-modal-actions');
    let html = '';
    if (b.edition && window.BookReaderModule) html += `<button class="btn-primary" onclick="BooksModule.closeBook();BookReaderModule.openBook('${b.edition}', '${b.title.replace(/'/g, '')}')">📖 اقرأ الكتاب في التطبيق</button>`;
    if (b.inApp) html += `<button class="btn-primary" onclick="BooksModule.closeBook();App.navigate('hadith')">اقرأ الأحاديث في التطبيق ←</button>`;
    if (b.url) html += `<a class="btn-outline" href="${b.url}" target="_blank" rel="noopener">اقرأ الكتاب على موقع sunnah.com ↗</a>`;
    if (!b.inApp && !b.url && !b.edition) html += `<div class="form-hint">النص الكامل لهذا الكتاب غير مضمّن في التطبيق حاليًا — ستتم إضافته في تحديث قادم إن شاء الله.</div>`;
    actions.innerHTML = html;
    document.getElementById('book-modal').classList.add('open');
  }

  function closeBook() {
    const m = document.getElementById('book-modal');
    if (m) m.classList.remove('open');
  }

  function init() {
    renderCategories();
    renderList();
    const deb = window.CacheModule ? window.CacheModule.debounce : (fn => fn);
    const input = document.getElementById('book-search');
    if (input) input.addEventListener('input', deb(renderList, 140));
  }

  return { init, setCategory, openBook, closeBook };
})();
