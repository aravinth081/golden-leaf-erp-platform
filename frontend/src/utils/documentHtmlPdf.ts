// ──────────────────────────────────────────────────
// Golden Leaf Finance — Crisp Bilingual A4 HTML-to-PDF & Print Engine
// Preserves full Tamil Unicode shaping (Noto Sans Tamil / Nirmala UI / Latha)
// and guarantees consistent A4 layout across mobile and desktop screens.
// ──────────────────────────────────────────────────

import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

async function waitForDocumentAssets(doc: Document): Promise<void> {
  try {
    if ('fonts' in doc && doc.fonts?.ready) {
      await Promise.race([
        doc.fonts.ready,
        new Promise<void>((r) => setTimeout(r, 1200)),
      ]);
    }
  } catch {
    // ignore font load waits in restricted environments
  }

  const imgs = Array.from(doc.querySelectorAll('img'));
  await Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve();
            return;
          }
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 1200);
        })
    )
  );
}

function addCanvasToPdf(
  doc: jsPDF,
  canvas: HTMLCanvasElement,
  singlePage: boolean
): void {
  const pageWidthMm = doc.internal.pageSize.getWidth(); // 210
  const pageHeightMm = doc.internal.pageSize.getHeight(); // 297
  const marginMm = 4;
  const maxContentW = pageWidthMm - marginMm * 2;
  const maxContentH = pageHeightMm - marginMm * 2;

  if (singlePage) {
    const ratio = Math.min(maxContentW / canvas.width, maxContentH / canvas.height);
    const drawW = canvas.width * ratio;
    const drawH = canvas.height * ratio;
    const offsetX = (pageWidthMm - drawW) / 2;
    const offsetY = (pageHeightMm - drawH) / 2;
    const imgData = canvas.toDataURL('image/png');
    doc.addImage(imgData, 'PNG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');
    return;
  }

  // Multi-page vertical slicing aligned to A4 height
  const pxPerMm = canvas.width / maxContentW;
  const sliceHeightPx = Math.floor(maxContentH * pxPerMm);
  let yOffsetPx = 0;
  let pageIndex = 0;

  while (yOffsetPx < canvas.height) {
    const remainingPx = canvas.height - yOffsetPx;
    const currentSliceH = Math.min(sliceHeightPx, remainingPx);

    const sliceCanvas = document.createElement('canvas');
    sliceCanvas.width = canvas.width;
    sliceCanvas.height = currentSliceH;
    const ctx = sliceCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      ctx.drawImage(
        canvas,
        0,
        yOffsetPx,
        canvas.width,
        currentSliceH,
        0,
        0,
        canvas.width,
        currentSliceH
      );
    }

    if (pageIndex > 0) doc.addPage();
    const sliceHeightMm = currentSliceH / pxPerMm;
    doc.addImage(
      sliceCanvas.toDataURL('image/png'),
      'PNG',
      marginMm,
      marginMm,
      maxContentW,
      sliceHeightMm,
      undefined,
      'FAST'
    );

    yOffsetPx += currentSliceH;
    pageIndex++;
  }
}

/**
 * Renders a self-contained HTML string in an isolated A4-width off-screen iframe
 * and downloads a crisp A4 portrait PDF supporting full Tamil Unicode text & layout.
 */
export async function downloadHtmlStringAsA4Pdf(
  htmlString: string,
  fileName: string,
  options?: { singlePage?: boolean; returnDataUrl?: boolean }
): Promise<{ fileName: string; dataUrl?: string }> {
  const singlePage = options?.singlePage === true;
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-12000px';
  iframe.style.top = '0';
  iframe.style.width = '794px';
  iframe.style.height = singlePage ? '1123px' : '1600px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument;
    if (!doc) throw new Error('Unable to initialize offscreen PDF frame.');
    doc.open();
    doc.write(htmlString);
    doc.close();

    // Inject Noto Sans Tamil font link if missing so Tamil renders crisply
    if (!doc.querySelector('link[href*="Noto+Sans+Tamil"]')) {
      const link = doc.createElement('link');
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil:wght@400;500;600;700&display=swap';
      doc.head?.appendChild(link);
    }

    await waitForDocumentAssets(doc);
    await new Promise((r) => setTimeout(r, 120));

    const targetEl = (doc.querySelector('.cert-outer') as HTMLElement) || doc.body;
    const captureHeight = Math.max(targetEl.scrollHeight, doc.body.scrollHeight, 1123);
    iframe.style.height = `${captureHeight + 40}px`;

    const canvas = await html2canvas(targetEl, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      width: 794,
      windowWidth: 794,
      logging: false,
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    addCanvasToPdf(pdf, canvas, singlePage);

    if (options?.returnDataUrl) {
      const dataUrl = pdf.output('datauristring');
      return { fileName, dataUrl };
    }
    pdf.save(fileName);
    return { fileName };
  } finally {
    document.body.removeChild(iframe);
  }
}

/**
 * Clones a live React document element into an isolated 794px A4 off-screen
 * container (preventing mobile narrowing or scroll clipping) and exports a crisp A4 PDF.
 */
export async function downloadElementAsA4Pdf(
  sourceEl: HTMLElement,
  fileName: string,
  options?: { singlePage?: boolean }
): Promise<void> {
  const singlePage = options?.singlePage === true;
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-12000px';
  host.style.top = '0';
  host.style.width = '820px';
  host.style.padding = '16px';
  host.style.background = '#ffffff';
  host.style.fontFamily = "'Inter', 'Noto Sans Tamil', 'Nirmala UI', sans-serif";
  host.style.zIndex = '-1';

  const clone = sourceEl.cloneNode(true) as HTMLElement;
  clone.style.maxWidth = 'none';
  clone.style.width = '100%';
  clone.style.margin = '0';
  clone.style.boxShadow = 'none';
  clone.querySelectorAll('.print\\:hidden, [data-pdf-hide="true"]').forEach((node) => node.remove());

  host.appendChild(clone);
  document.body.appendChild(host);

  try {
    await waitForDocumentAssets(document);
    await new Promise((r) => setTimeout(r, 100));

    const canvas = await html2canvas(host, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      width: 820,
      windowWidth: 820,
      logging: false,
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    addCanvasToPdf(pdf, canvas, singlePage);
    pdf.save(fileName);
  } finally {
    document.body.removeChild(host);
  }
}

/**
 * Opens an isolated clean print window for any HTML document string.
 */
export function openHtmlPrintWindow(htmlString: string): void {
  const win = window.open('', '_blank', 'width=880,height=1100');
  if (!win) {
    window.print();
    return;
  }
  win.document.open();
  win.document.write(htmlString);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 350);
}
