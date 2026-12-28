window.FatwasModule = (() => {
  let activeCat = 'الكل';

  function getCategories() {
    const cats = new Set(['الكل']);
    window.DAR_ALIFTA_FATWAS.forEach(f => cats.add(f.category));
    return Array.from(cats);
  }

  function renderCategories() {
    const el = document.getElementById('fatwa-categories');
    if (!el) return;
    el.innerHTML = getCategories().map(c => `
      <button class="cat-chip ${c === activeCat ? 'active' : ''}" onclick="FatwasModule.setCategory('${c}')">${c}</button>
    `).join('');
  }

  function setCategory(cat) {
    activeCat = cat;
    renderCategories();
    renderList();
  }

  function renderList() {
    const el = document.getElementById('fatwas-list');
    const q = (document.getElementById('fatwa-search')?.value || '').trim();
    if (!el) return;
    const filtered = window.DAR_ALIFTA_FATWAS.filter(f => {
      const matchCat = activeCat === 'الكل' || f.category === activeCat;
      const matchQ = !q || f.title.includes(q) || f.answer.includes(q);
      return matchCat && matchQ;
    });

    if (!filtered.length) {
      el.innerHTML = '<div class="card" style="text-align:center;color:var(--text-secondary);">لم يتم العثور على فتوى مطابقة. يمكنك البحث مباشرة في بوابة دار الإفتاء المصرية الرسمية بالأعلى.</div>';
      return;
    }

    el.innerHTML = filtered.map(f => `
      <div class="fatwa-card">
        <div class="fatwa-q">${f.title}</div>
        <div class="fatwa-a">${f.answer}</div>
        <div class="fatwa-summary-note">ملخص من فتاوى دار الإفتاء المصرية — للنص الكامل والتوثيق راجع الموقع الرسمي</div>
        <a class="fatwa-link" href="${f.url || 'https://www.dar-alifta.org/ar/fatawa'}" target="_blank" rel="noopener">الموقع الرسمي لدار الإفتاء ↗</a>
        <span class="fatwa-tag">🏛️ ${f.source} · ${f.category}</span>
      </div>
    `).join('');
  }

  function init() {
    renderCategories();
    renderList();
    const deb = window.CacheModule ? window.CacheModule.debounce : (fn => fn);
    const input = document.getElementById('fatwa-search');
    if (input) input.addEventListener('input', deb(renderList, 140));
  }

  return { init, setCategory };
})();
