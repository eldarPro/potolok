import jsPDF from 'jspdf';
import { fmtFtIn, loadUnitPrefs, unitsNow } from './units';
import { Project, Room } from '../types';
import { Point, sampleArc, tessellateRoom, vertexLabels } from './geometry';
import { fitBox } from './shrink';
import { crossLine, nicheCutPaths } from './nicheGeometry';
import { profileKind, takesInsert } from './fabric';
import { accessLine } from './clientContact';
import { CrewPlan, crewPlan } from './crewPlan';
import { fmtItemQty } from './workshopItems';
import { Font, RGB, centred, table } from './workshopPdf';

type T = (key: string, vars?: Record<string, string | number>) => string;

const W = 210;
const M = 15;
const INK: RGB = [17, 24, 39];
const GREY: RGB = [75, 85, 99];
const MUTED: RGB = [107, 114, 128];
const WORKER: RGB = [17, 99, 95];
const BLUE: RGB = [30, 136, 229];
const AMBER: RGB = [245, 158, 11];
const AMBER_INK: RGB = [180, 83, 9];
const NICHE: RGB = [0, 172, 193];
const NONE: RGB = [209, 213, 219];
const BOTTOM = 280;
// table rows as workshopPdf's table() draws them
const tableH = (rows: number) => 6.6 + rows * 5.6;

/** The colour a wall's profile is drawn in: by whether it takes the insert, else by its gap */
function profileColour(p: Room['profileSegments'][number]['profile'] | undefined): RGB {
  if (!p) return NONE;
  if (takesInsert(p)) return BLUE;
  const k = profileKind(p);
  return k === 'floating' ? AMBER : k === 'gapless' ? MUTED : INK;
}

const inside = (p: Point, poly: Point[]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
};

/**
 * One page per room after the crew's work order: the drawing with real wall
 * sizes, each wall in its profile's colour, the lights numbered, the niches —
 * then the lights tied to the walls, the niches, the walls and the materials.
 */
export function addCrewPages(doc: jsPDF, project: Project, rooms: Room[], t: T, font: Font) {
  const client = [project.clientName, project.phone].filter(Boolean).join(' · ');
  const access = accessLine(project, f => t(`np.${f}`).toLowerCase());
  const where = [project.address, access].filter(Boolean).join(' · ');
  const U = unitsNow(t, true);

  rooms.filter(r => r.points.length >= 3).forEach((room, idx) => {
    const plan = crewPlan(room);
    doc.addPage();
    let y = 18;

    // title, then who and where
    font(15, true, WORKER);
    doc.text(t('crew.title', { name: room.name }), M, y);
    font(8.5, false, MUTED);
    doc.text(t('pdf.workerTitle'), W - M, y, { align: 'right' });
    doc.setDrawColor(...WORKER); doc.setLineWidth(0.6);
    doc.line(M, y + 2.5, W - M, y + 2.5);
    y += 8;
    font(9.5, true); if (client) { doc.text(client, M, y); y += 4.6; }
    font(9.5, false, GREY); if (where) { doc.text(doc.splitTextToSize(where, W - 2 * M) as string[], M, y); y += 4.6; }
    doc.text(`${t('pdf.area')}: ${U.area(room.areaSqm)}   ${t('pdf.perimeter')}: ${U.len(room.perimeterM)}`, M, y);
    y += 4;

    // what goes under the drawing, so the drawing takes the rest of the page (no less than 70 mm)
    // the object's notes once, on the first room's page
    const noteText = idx === 0 ? project.notes?.trim() : '';
    const note = noteText ? `${t('crew.notes')}: ${noteText}` : '';
    font(9.5);
    const noteLines = note ? doc.splitTextToSize(note, W - 2 * M - 8) as string[] : [];
    const noteH = note ? noteLines.length * 4.4 + 4 : 0;
    const lightsH = plan.lights.length ? 2 + tableH(plan.lights.length) + 6 : 0;
    const nichesH = plan.niches.length ? 2 + tableH(plan.niches.length) + 6 : 0;
    const wallsH = 2 + tableH(Math.max(plan.walls.length, plan.materials.length)) + 6;
    const below = 3 + 10 + lightsH + nichesH + wallsH + noteH;
    const drawH = Math.max(70, Math.min(125, BOTTOM - y - below));
    // a section that doesn't fit goes whole onto the next page, never split across two
    const need = (h: number) => { if (y + h > BOTTOM) { doc.addPage(); y = 20; } };

    // the drawing
    drawPlan(doc, room, plan, M, y, W - 2 * M, drawH, font);
    y += drawH + 3;

    // legend: the profiles on this room's walls, the insert, niches
    const used = new Map<string, RGB>();
    for (const s of room.profileSegments ?? []) {
      const ins = room.insert && takesInsert(s.profile) ? ` + ${room.insert.title.toLowerCase()}` : '';
      used.set(s.profile.title + ins, profileColour(s.profile));
    }
    if (plan.niches.some(n => !n.pcs)) used.set(t('sec.niches'), NICHE);
    let lx = M;
    font(8.5, false, GREY);
    used.forEach((c, label) => {
      const w = doc.getTextWidth(label) + 12;
      if (lx + w > W - M) { lx = M; y += 4.5; }
      doc.setDrawColor(...c); doc.setLineWidth(1.2); doc.line(lx, y - 1.1, lx + 6, y - 1.1);
      doc.text(label, lx + 8, y);
      lx += w + 2;
    });
    y += 6;

    // lights, tied to the walls
    if (plan.lights.length) {
      need(lightsH);
      font(10, true, WORKER); doc.text(t('crew.lights').toUpperCase(), M, y); y += 2;
      const from = (a?: { wall: string; cm: number }) => (a ? t('crew.from', { cm: U.cm(a.cm), wall: a.wall }) : '—');
      y = table(doc, M, y, W - 2 * M, ['№', t('crew.what'), t('crew.anchor'), t('crew.anchor')],
        plan.lights.map(l => [
          String(l.n),
          l.path ? `${l.title} · ${U.qty(l.lengthM ?? 0)} (${t('crew.start')})` : l.title,
          from(l.anchors[0]), from(l.anchors[1]),
        ]), [0.07, 0.45, 0.24, 0.24], ['l', 'l', 'r', 'r'], font, [true, false, false, false]) + 6;
    }

    // niches
    if (plan.niches.length) {
      need(nichesH);
      font(10, true, WORKER); doc.text(t('sec.niches').toUpperCase(), M, y); y += 2;
      y = table(doc, M, y, W - 2 * M, [t('crew.what'), t('crew.where'), t('crew.length'), t('crew.caps')],
        plan.niches.map(n => [
          n.title,
          n.pcs ? '—' : n.kind === 'wall' ? n.walls.join(', ') : n.kind === 'cross' ? t('crew.across', { a: n.walls[0], b: n.walls[1] })
            : n.kind === 'inside' ? t('crew.inside') : t('crew.byDrawing'),
          n.pcs ? `${n.pcs} ${t('unit.pcs')}` : U.qty(n.lengthM),
          n.caps ? String(n.caps) : '—',
        ]), [0.38, 0.32, 0.16, 0.14], ['l', 'l', 'r', 'r'], font, [false, false, true, false]) + 6;
    }

    // walls and materials side by side
    const colW = (W - 2 * M - 6) / 2;
    need(wallsH);
    font(10, true, WORKER);
    doc.text(t('crew.walls').toUpperCase(), M, y);
    doc.text(t('crew.materials').toUpperCase(), M + colW + 6, y);
    y += 2;
    const yWalls = table(doc, M, y, colW, [t('ws.wall'), t('crew.length'), t('crew.profile')],
      plan.walls.map(w => [w.name, U.len(w.lengthCm / 100),
        w.profile ? (w.insert ? `${w.profile} + ${t('crew.insertShort')}` : w.profile) : t('crew.noProfile')]),
      [0.18, 0.24, 0.58], ['l', 'r', 'l'], font, [true, false, false]);
    const yMat = table(doc, M + colW + 6, y, colW, [t('crew.what'), t('crew.qty')],
      plan.materials.map(m => [m.title, fmtItemQty(Math.round(m.qty * 100) / 100, m.unit, t)]),
      [0.66, 0.34], ['l', 'r'], font, [false, true]);
    y = Math.max(yWalls, yMat) + 6;

    // the master's notes on the object
    if (note) {
      need(noteH);
      doc.setFillColor(254, 243, 199);
      doc.roundedRect(M, y, W - 2 * M, noteH, 1.5, 1.5, 'F');
      font(9.5, false, [120, 53, 15]);
      doc.text(noteLines, M + 4, y + 5);
    }
  });
}

function drawPlan(doc: jsPDF, room: Room, plan: CrewPlan, bx: number, by: number, bw: number, bh: number, font: Font) {
  const pts = room.points, n = pts.length;
  const outline = tessellateRoom(pts, true);
  const fit = fitBox(outline, bw, bh, 16);
  const T = (p: Point) => { const q = fit(p); return { x: bx + q.x, y: by + q.y }; };
  const poly = outline.map(T);

  // fill
  doc.setFillColor(246, 248, 251);
  const segs = poly.slice(1).map((p, i) => [p.x - poly[i].x, p.y - poly[i].y]);
  doc.lines(segs, poly[0].x, poly[0].y, [1, 1], 'F', true);

  // niches under the walls
  doc.setDrawColor(...NICHE); doc.setLineWidth(0.7);
  const stroke = (ps: Point[], closed = false) => {
    const q = ps.map(T);
    for (let i = 1; i < q.length; i++) doc.line(q[i - 1].x, q[i - 1].y, q[i].x, q[i].y);
    if (closed && q.length > 2) doc.line(q[q.length - 1].x, q[q.length - 1].y, q[0].x, q[0].y);
  };
  nicheCutPaths(room).forEach(p => stroke(p));
  for (const nc of room.selectedNiches ?? []) {
    if (nc.kind === 'cross') { const l = crossLine(room, nc); if (l) stroke(l); }
    if (nc.kind === 'inside') stroke(nc.points, true);
  }

  // walls in their profile's colour, length outside
  const labels = vertexLabels(pts);
  const cx = poly.reduce((s, p) => s + p.x, 0) / poly.length, cy = poly.reduce((s, p) => s + p.y, 0) / poly.length;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % n];
    const seg = room.profileSegments?.find(s => s.edgeIndex === i);
    const line = [a, ...sampleArc(a, b, a.bulge, 16)].map(T);
    doc.setDrawColor(...profileColour(seg?.profile)); doc.setLineWidth(1.1);
    if (!seg) doc.setLineDashPattern([1.2, 1], 0);
    for (let k = 1; k < line.length; k++) doc.line(line[k - 1].x, line[k - 1].y, line[k].x, line[k].y);
    doc.setLineDashPattern([], 0);
    // an arc's middle is on the arc, a straight wall's halfway along it
    const mid = a.bulge ? line[Math.floor(line.length / 2)] : { x: (line[0].x + line[line.length - 1].x) / 2, y: (line[0].y + line[line.length - 1].y) / 2 };
    const A = T(a), B = T(b);
    const len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
    const dir = { x: (B.x - A.x) / len, y: (B.y - A.y) / len };
    let out = { x: dir.y, y: -dir.x };
    if (inside({ x: mid.x + out.x * 2, y: mid.y + out.y * 2 }, poly)) out = { x: -out.x, y: -out.y };
    const w = plan.walls[i];
    if (w) { font(9, true); centred(doc, `${labels[i]}–${labels[(i + 1) % n]}  ${drawCmPdf(w.lengthCm)}`, mid.x + out.x * 4.5, mid.y + out.y * 4.5, 9, dir); }
  });

  // corner letters
  pts.forEach((p, i) => {
    const q = T(p);
    const d = Math.hypot(q.x - cx, q.y - cy) || 1;
    doc.setFillColor(255, 255, 255); doc.setDrawColor(...INK); doc.setLineWidth(0.35);
    doc.circle(q.x, q.y, 0.9, 'FD');
    font(10, true, INK);
    centred(doc, labels[i], q.x + (q.x - cx) / d * 3.6, q.y + (q.y - cy) / d * 3.6, 10);
  });

  // lights with their numbers
  for (const l of room.lighting ?? []) {
    const num = plan.lights.find(x => x.id === l.id)?.n;
    let at: Point;
    if (l.kind === 'path') {
      const q = l.points.map(T);
      doc.setDrawColor(...AMBER); doc.setLineWidth(0.9);
      if (l.catalogItem.type === 'track') doc.setLineDashPattern([2, 0.8], 0);
      for (let k = 1; k < q.length; k++) doc.line(q[k - 1].x, q[k - 1].y, q[k].x, q[k].y);
      doc.setLineDashPattern([], 0);
      at = q[0] ?? { x: bx, y: by };
      doc.setFillColor(...AMBER_INK); doc.circle(at.x, at.y, 0.7, 'F');
    } else {
      at = T({ x: l.x, y: l.y });
      doc.setDrawColor(...AMBER_INK); doc.setLineWidth(0.35);
      if (l.catalogItem.type === 'chandelier') {
        doc.setFillColor(255, 183, 77); doc.circle(at.x, at.y, 1.9, 'FD');
      } else {
        doc.setFillColor(255, 248, 225); doc.circle(at.x, at.y, 1.3, 'FD');
        doc.setFillColor(...AMBER_INK); doc.circle(at.x, at.y, 0.45, 'F');
      }
    }
    if (num != null) {
      const p = { x: at.x + 2.6, y: at.y - 2.6 };
      doc.setFillColor(...WORKER); doc.circle(p.x, p.y, 1.9, 'F');
      font(7, true, [255, 255, 255]);
      centred(doc, String(num), p.x, p.y, 7);
    }
  }
}

/** a size on the crew's plan: bare cm (mm if the master draws in them), or «6' 6 3/4"» for a master in feet (PDF fonts have no ¾) */
const drawCmPdf = (cm: number) => {
  const p = loadUnitPrefs();
  return p.system === 'imperial' ? fmtFtIn(cm, p, true) : p.metric === 'mm' ? String(Math.round(cm * 10)) : String(cm);
};
