import jsPDF from 'jspdf';
import { accessLine } from './clientContact';
import { MasterProfile, Project } from '../types';
import { letterhead } from './letterhead';
import { advanceOf, fmtAdvanceDate, remainingAfter } from './advance';
import { EstimateSide, ProjectEstimate, lineTotal, objectTotals, roomCorners } from './pricing';
import { itemTitle, lineCalc, sectionedItems } from './estimateFormat';
import { unitsNow } from './units';
import { fmtMoney } from './format';
import { projectCurrency } from './currency';
import { addCrewPages } from './crewPdf';
import regularUrl from '../assets/fonts/NotoSans-Regular.ttf?url';
import boldUrl from '../assets/fonts/NotoSans-Bold.ttf?url';

type T = (key: string, vars?: Record<string, string | number>) => string;

// Noto Sans has no U+2212 minus sign, so amounts take an en dash in the PDF
const MINUS = '\u2013';

// jsPDF's built-in fonts have no Cyrillic, so embed Noto Sans. The files are
// fetched once, on the first PDF, and kept as base64 for the session.
let fonts: Promise<{ regular: string; bold: string }> | null = null;

const toBase64 = async (url: string) => {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

export const loadPdfFonts = () => {
  if (!fonts) {
    fonts = Promise.all([toBase64(regularUrl), toBase64(boldUrl)])
      .then(([regular, bold]) => ({ regular, bold }))
      .catch(e => { fonts = null; throw e; });
  }
  return fonts;
};

const W = 210;
const MARGIN = 15;
const BOTTOM = 282;
const GREY: [number, number, number] = [110, 116, 128];
const BLACK: [number, number, number] = [17, 24, 39];
const DARK: [number, number, number] = [55, 65, 81];
const BRAND: [number, number, number] = [30, 136, 229];
const LOGO = 16;

/** The client estimate or the crew work order as an A4 PDF; the client one opens with the master's letterhead */
export async function buildEstimatePdf(project: Project, est: ProjectEstimate, side: EstimateSide, t: T, master?: MasterProfile, lang = 'ru'): Promise<jsPDF> {
  const currency = projectCurrency(project);
  // fractions of an inch as «3/4»: the PDF font has no ¾
  const U = unitsNow(t, true);
  const fmtRub = (v: number) => fmtMoney(v, currency);
  const signed = (v: number) => `${v < 0 ? MINUS : '+'}${fmtRub(Math.abs(v))}`;
  const f = await loadPdfFonts();
  const doc = new jsPDF('p', 'mm', 'a4');
  doc.addFileToVFS('NotoSans-Regular.ttf', f.regular);
  doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'normal');
  doc.addFileToVFS('NotoSans-Bold.ttf', f.bold);
  doc.addFont('NotoSans-Bold.ttf', 'NotoSans', 'bold');

  let y = 20;
  const ensure = (h: number) => { if (y + h > BOTTOM) { doc.addPage(); y = 20; } };
  const font = (size: number, bold = false, color = BLACK) => {
    doc.setFontSize(size);
    doc.setFont('NotoSans', bold ? 'bold' : 'normal');
    doc.setTextColor(...color);
  };
  const right = (text: string, yy: number) => doc.text(text, W - MARGIN, yy, { align: 'right' });
  const rule = () => { doc.setDrawColor(220, 223, 228); doc.line(MARGIN, y, W - MARGIN, y); };
  /** A label on the left with an amount on the right */
  const row = (label: string, amount: string, size = 11, bold = false) => {
    ensure(7);
    font(size, bold);
    doc.text(label, MARGIN, y);
    right(amount, y);
    y += size >= 14 ? 8 : 6;
  };

  // letterhead: a brand band, the logo, the company or master, how to reach them
  const head = side === 'client' && master ? letterhead(master) : null;
  if (head) {
    doc.setFillColor(...BRAND);
    doc.rect(0, 0, W, 3, 'F');
    const top = 12;
    let x = MARGIN;
    if (head.logo) {
      try {
        doc.addImage(head.logo, head.logo.startsWith('data:image/png') ? 'PNG' : 'JPEG', MARGIN, top, LOGO, LOGO);
        x = MARGIN + LOGO + 5;
      } catch { /* a broken image must not cost the estimate */ }
    }
    let ty = top + (head.lines.length ? 5 : 9.5);
    font(13, true);
    doc.text(head.title, x, ty);
    font(9.5, false, DARK);
    for (const l of head.lines) { ty += 4.8; doc.text(l, x, ty); }
    y = Math.max(head.logo ? top + LOGO : 0, ty) + 5;
    rule(); y += 9;
  }

  font(18, true);
  doc.text(t(side === 'client' ? 'pdf.title' : 'pdf.workerTitle'), MARGIN, y); y += 10;
  font(11);
  if (project.clientName) { doc.text(`${t('pdf.client')}: ${project.clientName}`, MARGIN, y); y += 6; }
  if (project.phone) { doc.text(`${t('pdf.phone')}: ${project.phone}`, MARGIN, y); y += 6; }
  if (project.address) { doc.text(`${t('pdf.address')}: ${project.address}`, MARGIN, y); y += 6; }
  // entrance, floor, intercom — only the crew goes there
  const access = side === 'worker' ? accessLine(project, f => t(`np.${f}`).toLowerCase()) : '';
  if (access) { doc.text(`${t('pdf.access')}: ${access}`, MARGIN, y); y += 6; }
  doc.text(`${t('pdf.date')}: ${new Date().toLocaleDateString(lang)}`, MARGIN, y); y += 6;
  rule(); y += 8;

  est.rooms.forEach((r, i) => {
    const groups = sectionedItems(r.items, side);
    if (side === 'worker' && groups.length === 0) return;
    ensure(20);
    font(12, true);
    doc.text(`${i + 1}. ${r.room.name}`, MARGIN, y);
    right(fmtRub(side === 'client' ? r.client : r.worker), y);
    y += 5;
    font(9, false, GREY);
    doc.text(`${t('pdf.area')}: ${U.area(r.room.areaSqm)}   ${t('pdf.perimeter')}: ${U.len(r.room.perimeterM)}   ${t('pdf.corners')}: ${roomCorners(r.room)}`, MARGIN, y);
    y += 6;
    for (const g of groups) for (const item of g.items) {
      ensure(10);
      font(10.5);
      const title = doc.splitTextToSize(itemTitle(item, t), 120) as string[];
      doc.text(title, MARGIN + 4, y);
      right(fmtRub(lineTotal(item, side)), y);
      y += 4.6 * title.length;
      font(9, false, GREY);
      doc.text(lineCalc(item, side, t, currency), MARGIN + 4, y);
      y += 6;
    }
    y += 2;
  });

  // own lines: works without a room, a block of their own after the rooms
  const lines = side === 'client' ? est.pricing.clientLines : est.pricing.workerLines;
  const linesSum = lines.reduce((sum, l) => sum + l.amount, 0);
  const amount = (v: number) => (v < 0 ? `${MINUS}${fmtRub(-v)}` : fmtRub(v));
  if (lines.length > 0) {
    ensure(14);
    font(12, true);
    doc.text(t('sum.extra'), MARGIN, y);
    right(amount(linesSum), y);
    y += 7;
    for (const l of lines) {
      ensure(7);
      font(10.5);
      const title = doc.splitTextToSize(l.title, 120) as string[];
      doc.text(title, MARGIN + 4, y);
      right(amount(l.amount), y);
      y += 4.6 * title.length + 2;
    }
    y += 2;
  }

  rule(); y += 7;
  // the whole object: area and perimeter summed over the rooms
  const all = objectTotals(est.rooms.map(r => r.room));
  if (all.rooms > 1) {
    ensure(8);
    font(10.5, false, DARK);
    doc.text(t('sum.object'), MARGIN, y);
    font(10.5, true, DARK);
    right(t('sum.objectDims', { area: U.area(all.areaSqm), per: U.len(all.perimeterM) }), y);
    y += 8;
  }
  if (side === 'client') {
    const p = est.pricing;
    if (est.discount > 0 || lines.length > 0) {
      row(t('sum.rooms'), fmtRub(est.clientSubtotal));
      if (est.discount > 0) row(t('sum.discountRooms', { pct: p.discountPct }), `${MINUS}${fmtRub(est.discount)}`);
      if (lines.length > 0) row(t('sum.extra'), signed(linesSum));
      y += 2;
    }
    const adv = advanceOf(project);
    if (adv) {
      row(t(est.discount > 0 || lines.length > 0 ? 'sum.total' : 'adv.cost'), fmtRub(est.clientTotal));
      row(t('adv.pdfRow', { date: fmtAdvanceDate(adv.date, true, lang) }), `${MINUS}${fmtRub(adv.amount)}`);
      y += 2;
      row(t('adv.left'), fmtRub(remainingAfter(est.clientTotal, adv)), 15, true);
    } else {
      row(t('sum.totalLabel'), fmtRub(est.clientTotal), 15, true);
    }
    // one room: its area under the total (more rooms have the object line above)
    if (all.rooms <= 1) {
      font(10, false, GREY);
      doc.text(`(${U.area(all.areaSqm)} ${t('pdf.totalArea')})`, MARGIN, y);
    }
  } else {
    if (lines.length > 0) {
      row(t('sum.rooms'), fmtRub(est.workerSubtotal));
      row(t('sum.extra'), signed(linesSum));
      y += 2;
    }
    row(t('pdf.workerPay'), fmtRub(est.workerTotal), 15, true);
    // then how to put each room up: drawing, lights tied to the walls, materials
    addCrewPages(doc, project, est.rooms.map(r => r.room), t, font);
  }
  return doc;
}
