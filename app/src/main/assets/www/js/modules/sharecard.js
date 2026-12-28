window.ShareCardModule = (() => {
  let currentDataUrl = '';
  let currentPlainText = '';
  let currentTitle = 'صدقة جارية';

  function wrapRtlText(ctx, text, maxWidth) {
    const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ');
    const lines = [];
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = w;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function renderToCanvas(text, citation, badge) {
    const canvas = document.getElementById('share-card-canvas');
    if (!canvas) return;
    const W = 1080, H = 1080;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Deep royal navy gradient background
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0F162E');
    bg.addColorStop(0.5, '#1A264B');
    bg.addColorStop(1, '#111936');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle radial golden glow
    const glow = ctx.createRadialGradient(W / 2, H * 0.44, 40, W / 2, H * 0.44, 520);
    glow.addColorStop(0, 'rgba(235, 196, 109, 0.14)');
    glow.addColorStop(1, 'rgba(235, 196, 109, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Double ornate gold border
    ctx.strokeStyle = 'rgba(235, 196, 109, 0.65)';
    ctx.lineWidth = 4;
    ctx.strokeRect(42, 42, W - 84, H - 84);
    ctx.strokeStyle = 'rgba(235, 196, 109, 0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(58, 58, W - 116, H - 116);

    // Corner decorative diamonds
    const corners = [[58, 58], [W - 58, 58], [58, H - 58], [W - 58, H - 58]];
    ctx.fillStyle = '#EBC46D';
    corners.forEach(([cx, cy]) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 11);
      ctx.lineTo(cx + 11, cy);
      ctx.lineTo(cx, cy + 11);
      ctx.lineTo(cx - 11, cy);
      ctx.closePath();
      ctx.fill();
    });

    ctx.direction = 'rtl';
    ctx.textAlign = 'center';

    // Top badge
    ctx.fillStyle = '#F6DF9F';
    ctx.font = 'bold 34px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(badge || '🌙 صدقة جارية', W / 2, 138);

    // Ornamental divider
    ctx.strokeStyle = 'rgba(246, 223, 159, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 140, 168);
    ctx.lineTo(W / 2 + 140, 168);
    ctx.stroke();

    // Main text (auto-scale font size based on text length)
    const len = String(text || '').length;
    const fontSize = len > 900 ? 24 : len > 550 ? 28 : len > 320 ? 34 : len > 180 ? 42 : len > 90 ? 50 : 58;
    const lineHeight = Math.round(fontSize * 1.72);
    ctx.font = `${fontSize}px "Amiri Quran", "IBM Plex Sans Arabic", serif`;
    ctx.fillStyle = '#FFFDF8';

    const maxWidth = W - 190;
    let lines = wrapRtlText(ctx, text, maxWidth);
    const maxLines = 16;
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      lines[maxLines - 1] = lines[maxLines - 1] + ' …';
    }

    const totalH = lines.length * lineHeight;
    let startY = Math.max(250, (H - 220 - totalH) / 2 + 95);
    lines.forEach((l) => {
      ctx.fillText(l, W / 2, startY);
      startY += lineHeight;
    });

    // Citation
    ctx.fillStyle = '#F6DF9F';
    ctx.font = 'bold 32px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(citation || '', W / 2, H - 190);

    // Optional dedication line
    let dedication = '';
    try { dedication = (localStorage.getItem('sj_dedication_name') || '').trim(); } catch (e) {}
    if (dedication) {
      ctx.fillStyle = 'rgba(246, 223, 159, 0.88)';
      ctx.font = 'bold 26px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText(`صدقة جارية عن: ${dedication}`, W / 2, H - 138);
    }

    // Footer
    ctx.fillStyle = 'rgba(255, 253, 248, 0.65)';
    ctx.font = '24px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText('تطبيق صدقة جارية — القرآن والأذكار ومواقيت الصلاة', W / 2, H - 90);

    currentDataUrl = canvas.toDataURL('image/png');
  }

  function open(text, citation, badge) {
    currentTitle = citation || 'صدقة جارية';
    let dedication = '';
    try { dedication = (localStorage.getItem('sj_dedication_name') || '').trim(); } catch (e) {}
    currentPlainText = `${text}\n— ${citation}${dedication ? `\nصدقة جارية عن: ${dedication}` : ''}\nمن تطبيق صدقة جارية`;
    renderToCanvas(text, citation, badge);
    const modal = document.getElementById('share-card-modal');
    if (modal) modal.classList.add('open');
  }

  function close() {
    const modal = document.getElementById('share-card-modal');
    if (modal) modal.classList.remove('open');
  }

  async function shareImage() {
    try {
      if (navigator.share && currentDataUrl) {
        const res = await fetch(currentDataUrl);
        const blob = await res.blob();
        const file = new File([blob], 'sadaqa-jariya-card.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: currentTitle, text: currentPlainText, files: [file] });
          return;
        }
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
    // Fallback: download image or share text
    downloadImage();
  }

  function downloadImage() {
    if (!currentDataUrl) return;
    const a = document.createElement('a');
    a.href = currentDataUrl;
    a.download = 'sadaqa-jariya-card.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function copyText() {
    const notify = () => {
      if (window.App && window.App.showToast) window.App.showToast('تم نسخ النص ✓');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(currentPlainText).then(notify).catch(() => {});
    } else {
      const ta = document.createElement('textarea');
      ta.value = currentPlainText;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      notify();
    }
  }

  return { open, close, shareImage, downloadImage, copyText };
})();
