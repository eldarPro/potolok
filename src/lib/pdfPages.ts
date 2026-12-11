import type jsPDF from 'jspdf';

// The installed app's WebView can't show a PDF inline, so the pages are drawn
// to pictures with pdf.js — exactly the file that will be sent. Loaded only
// when a preview is asked for: pdf.js is large.

/** Every page of the PDF as a picture `width` CSS pixels wide (sharp on the phone's screen) */
export async function pdfPageImages(doc: jsPDF, width: number): Promise<string[]> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  const pdf = await pdfjs.getDocument({ data: new Uint8Array(doc.output('arraybuffer')), isEvalSupported: false }).promise;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pages: string[] = [];
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: (width * dpr) / page.getViewport({ scale: 1 }).width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      pages.push(canvas.toDataURL('image/jpeg', 0.88));
      page.cleanup();
    }
  } finally {
    await pdf.destroy();
  }
  return pages;
}
