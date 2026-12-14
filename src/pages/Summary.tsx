import AdaptivePage from '../components/AdaptivePage';
import { useUnits } from '../lib/useUnits';
import { useMoney } from '../lib/money';
import React, { useEffect, useRef, useState } from 'react';
import {
  IonHeader, IonToolbar, IonTitle, IonContent, IonFooter,
  IonButtons, IonBackButton, IonIcon,
  useIonRouter, useIonViewWillEnter, useIonViewDidEnter, useIonToast,
} from '@ionic/react';
import { chevronBackOutline, createOutline, lockClosedOutline, chevronDownOutline } from 'ionicons/icons';
import { useLocation, useParams } from 'react-router-dom';
import { getProject, loadMasterProfile, saveProjectPricing } from '../lib/storage';
import { Project } from '../types';
import {
  EstimateItem, EstimateSide, ItemPrices, changedFor, lineTotal, objectTotals, projectEstimate, roomCorners, roomsUsing, withPrices,
} from '../lib/pricing';
import { itemTitle, lineCalc, lineQty, sectionedItems } from '../lib/estimateFormat';
import RoomThumb from '../components/RoomThumb';
import { fmtNum } from '../lib/format';
import { buildEstimatePdf, loadPdfFonts } from '../lib/estimatePdf';
import { savePdf, sharePdf } from '../lib/sharePdf';
import PriceEditSheet from '../components/PriceEditSheet';
import AdvanceSheet from '../components/AdvanceSheet';
import { advanceOf, fmtAdvanceDate, remainingAfter } from '../lib/advance';
import { useT } from '../lib/i18n';
import { projectTitle } from '../lib/clientContact';
import './Summary.css';
import HelpHint from '../components/HelpHint';
import { DocActionBar, DocBusy, DocPreviewSheet } from '../components/DocActions';
import { pdfPageImages } from '../lib/pdfPages';
import type jsPDF from 'jspdf';

const Summary: React.FC = () => {
  const { t, tn, nRooms, lang } = useT();
  const money = useMoney();
  const u = useUnits();
  const signedRub = (v: number) => `${v < 0 ? '−' : '+'}${money.fmt(Math.abs(v))}`;
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const router = useIonRouter();
  const query = new URLSearchParams(location.search);
  // Opened from a room: show that room, fold the others
  const focusRoomId = query.get('room');
  const contentRef = useRef<HTMLIonContentElement>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [side, setSide] = useState<EstimateSide>(query.get('tab') === 'worker' ? 'worker' : 'client');
  const [editing, setEditing] = useState<EstimateItem | null>(null);
  const [showAdvance, setShowAdvance] = useState(false);
  const [busy, setBusy] = useState<DocBusy>('');
  // the very PDF that will go out, its pages as pictures
  const [preview, setPreview] = useState<{ doc: jsPDF; pages: string[] } | null>(null);
  // Opened from a room: only that one is open. Many rooms: the first open, the rest a table of contents
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    const rooms = (getProject(id)?.rooms ?? []).filter(r => r.areaSqm > 0);
    const open = focusRoomId ?? (rooms.length > 2 ? rooms[0].id : null);
    if (!open) return {};
    return Object.fromEntries(rooms.filter(r => r.id !== open).map(r => [r.id, true]));
  });

  const load = () => setProject(getProject(id));
  useEffect(() => { load(); }, [id]);
  useIonViewWillEnter(() => { load(); });
  useIonViewDidEnter(() => {
    const content = contentRef.current;
    const card = focusRoomId && document.querySelector<HTMLElement>(`.summary-room[data-room-id="${focusRoomId}"]`);
    if (!content || !card) return;
    content.getScrollElement().then(scroller => {
      const top = card.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      content.scrollToPoint(0, top - 12, 300);
    });
  });
  // Warm the PDF font so sharing doesn't lose the tap's user activation to a fetch
  useEffect(() => { loadPdfFonts().catch(() => {}); }, []);

  const [presentToast] = useIonToast();

  if (!project) return null;

  const est = projectEstimate(project);
  const { pricing } = est;
  const worker = side === 'worker';
  const totalSqm = est.rooms.reduce((s, r) => s + r.room.areaSqm, 0);
  const all = objectTotals(est.rooms.map(r => r.room));
  // the whole object: area and perimeter summed, on both sides of the estimate
  const objectRow = all.rooms > 1 && (
    <div className="summary-sums__row summary-sums__row--object">
      <span>{t('sum.object')}</span>
      <span>{t('sum.objectDims', { area: u.area(all.areaSqm), per: u.len(all.perimeterM) })}</span>
    </div>
  );
  const advance = advanceOf(project);
  const left = remainingAfter(est.clientTotal, advance);
  const total = worker ? est.workerTotal : advance ? left : est.clientTotal;
  // own lines of this side: shown as a block of works after the rooms
  const lines = worker ? pricing.workerLines : pricing.clientLines;
  const linesSum = lines.reduce((sum, l) => sum + l.amount, 0);

  const savePrices = (item: EstimateItem, prices: ItemPrices, reset?: boolean) => {
    setProject(saveProjectPricing(project, withPrices(pricing, item, prices, side, reset)));
    setEditing(null);
  };

  const pdfFileName = `${worker ? 'naryad' : 'smeta'}_${projectTitle(project).replace(/[\s/\\,.]+/g, '_') || 'project'}.pdf`;
  const pdfTitle = t(worker ? 'pdf.workerTitle' : 'pd.estimate');
  const build = () => buildEstimatePdf(project, est, side, t, loadMasterProfile(), lang);
  const fail = (key: string) => (e: unknown) => {
    console.error(e);
    presentToast({ message: t(key), duration: 2500, color: 'danger', position: 'top' });
  };
  /** Share the PDF: the one just previewed, or a fresh one */
  const send = async (ready?: jsPDF) => {
    if (busy) return;
    setBusy('send');
    try {
      await sharePdf(ready ?? await build(), pdfFileName, pdfTitle);
      setPreview(null);
    } catch (e) { fail('ws.shareError')(e); } finally { setBusy(''); }
  };
  const save = async (doc: jsPDF) => {
    if (busy) return;
    setBusy('save');
    try {
      const to = await savePdf(doc, pdfFileName, pdfTitle);
      if (to === 'documents') presentToast({ message: t('sum.savedDocs', { name: pdfFileName }), duration: 3000, position: 'top', color: 'success' });
      setPreview(null);
    } catch (e) { fail('doc.saveError')(e); } finally { setBusy(''); }
  };
  const showPreview = async () => {
    if (busy) return;
    setBusy('preview');
    try {
      const doc = await build();
      setPreview({ doc, pages: await pdfPageImages(doc, Math.min(window.innerWidth, 640) - 32) });
    } catch (e) { fail('ws.previewError')(e); } finally { setBusy(''); }
  };

  const openPrices = () => router.push(`/project/${id}/prices${worker ? '?side=worker' : ''}`, 'forward', 'push');
  const date = new Date().toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <AdaptivePage layout="summary">
      <IonHeader className={`blue-header${worker ? ' summary-header--worker' : ''}`}>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text="" icon={chevronBackOutline} defaultHref={`/project/${id}`} />
          </IonButtons>
          <IonTitle>{t('pd.estimate')}</IonTitle>
        </IonToolbar>
      </IonHeader>

      <IonContent ref={contentRef} className={`summary-content${worker ? ' summary-content--worker' : ''}`}>
        {/* ── Client + tab switch ── */}
        <div className={`summary-hero${worker ? ' summary-hero--worker' : ''}`}>
          <div className="summary-hero__name">{projectTitle(project) || t('pd.project')}</div>
          <div className="summary-hero__sub">{[project.address, date].filter(Boolean).join(' · ')}</div>
          <div className="summary-tabs" role="tablist">
            {(['client', 'worker'] as EstimateSide[]).map(s => (
              <button
                key={s}
                role="tab"
                aria-selected={side === s}
                className={`summary-tabs__tab${side === s ? ' summary-tabs__tab--on' : ''}`}
                onClick={() => setSide(s)}
              >
                {t(s === 'client' ? 'sum.tabClient' : 'sum.tabWorker')}
              </button>
            ))}
          </div>
        </div>

        {/* ── Overview: the whole and the prices ── */}
        <div className="summary-overview">
          <div className="summary-overview__row">
            <span className="summary-overview__facts">
              <b>{money.fmt(worker ? est.workerTotal : est.clientTotal)}</b>
              {' · '}{u.area1(totalSqm)} · {est.rooms.length} {nRooms(est.rooms.length)}
            </span>
            <button className="summary-overview__prices" onClick={openPrices}>
              <IonIcon icon={createOutline} />
              {t(worker ? 'sum.rates' : 'sum.prices')}
            </button>
          </div>
        </div>

        <div className="summary-list">
          {/* ── Margin: only the master sees it, never in a PDF ── */}
          {worker && est.clientTotal > 0 && (
            <div className="summary-margin">
              <div className="summary-margin__row">
                <span>{t('sum.margin', { client: money.fmt(est.clientTotal), worker: money.fmt(est.workerTotal) })}</span>
                <b>{money.fmt(est.clientTotal - est.workerTotal)}</b>
              </div>
              <small><IonIcon icon={lockClosedOutline} />{t('sum.marginHint')}</small>
              {advance && (
                <div className="summary-margin__row summary-margin__row--advance">
                  <span>{t('adv.clientPaid')}</span>
                  <b>{money.fmt(advance.amount)}</b>
                </div>
              )}
            </div>
          )}

          {/* ── Rooms ── */}
          {est.rooms.map(r => {
            const groups = sectionedItems(r.items, side);
            const roomTotal = worker ? r.worker : r.client;
            const isCollapsed = collapsed[r.room.id];
            const lineCount = groups.reduce((s, g) => s + g.items.length, 0);
            return (
              <div key={r.room.id} className="card summary-room" data-room-id={r.room.id}>
                <button
                  className="summary-room__head"
                  aria-expanded={!isCollapsed}
                  onClick={() => setCollapsed({ ...collapsed, [r.room.id]: !isCollapsed })}
                >
                  <span className="summary-room__thumb"><RoomThumb points={r.room.points} size={36} pad={4} strokeWidth={1.4} /></span>
                  <span className="summary-room__title">
                    <span className="summary-room__name">{r.room.name}</span>
                    {isCollapsed && (
                      <span className="summary-room__brief">
                        {u.area(r.room.areaSqm)}
                        {lineCount > 0 && ` · ${t('rs.positions', { n: lineCount })}`}
                      </span>
                    )}
                  </span>
                  {roomTotal > 0 && <span className="summary-room__total">{money.fmt(roomTotal)}</span>}
                  <IonIcon
                    icon={chevronDownOutline}
                    className={`summary-room__chevron${isCollapsed ? ' summary-room__chevron--closed' : ''}`}
                  />
                </button>
                {!isCollapsed && (
                  <div className="summary-room__dims">
                    {u.area(r.room.areaSqm)} · {u.len(r.room.perimeterM)} · {tn('sum.cornersN', roomCorners(r.room))}
                    <HelpHint title={t('help.cornersTitle')}>{t('help.corners')}</HelpHint>
                  </div>
                )}
                {!isCollapsed && groups.map(g => (
                  <React.Fragment key={g.key}>
                    <div className="summary-section-label">{t(g.key)}</div>
                    {g.items.map(item => {
                      const changed = changedFor(item, side);
                      return (
                        <button key={`${item.itemId}#${item.base.price}#${item.base.priceInstall}`} className="summary-line" onClick={() => setEditing(item)}>
                          <span className="summary-line__name">
                            {changed && <i className="summary-line__dot" aria-label={t('pp.changed')} />}
                            <span>
                              {itemTitle(item, t)}
                              <span className="summary-line__qty"> · {lineQty(item, side, t)}</span>
                            </span>
                          </span>
                          {/* the rate is shown where it was changed; wide screens give it a column */}
                          <span className={`summary-line__calc${changed ? ' summary-line__calc--changed' : ''}`}>
                            {lineCalc(item, side, t, money.currency)}
                          </span>
                          <span className="summary-line__total">{fmtNum(lineTotal(item, side))}</span>
                        </button>
                      );
                    })}
                  </React.Fragment>
                ))}
                {!isCollapsed && worker && groups.length === 0 && (
                  <div className="summary-room__empty">{t('sum.noWorker')}</div>
                )}
              </div>
            );
          })}

          {/* ── Own lines: works without a room (road, debris…), a block of their own ── */}
          {lines.length > 0 && (
            <div className="card summary-room summary-extra">
              <button className="summary-room__head" onClick={openPrices}>
                <span className="summary-room__name">{t('sum.extra')}</span>
                <span className="summary-room__total">{signedRub(linesSum).replace(/^\+/, '')}</span>
              </button>
              {lines.map(l => (
                <button key={l.id} className="summary-line" onClick={openPrices}>
                  <span className="summary-line__name">{l.title}</span>
                  <span className={`summary-line__total${l.amount < 0 ? ' summary-line__total--minus' : ''}`}>
                    {l.amount < 0 ? `−${fmtNum(-l.amount)}` : fmtNum(l.amount)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* ── The sums: rooms, discount (rooms only), extra, advance ── */}
          {!worker ? (
            <div className="card summary-sums">
              {objectRow}
              {(est.discount > 0 || lines.length > 0) && (
                <>
                  <div className="summary-sums__row"><span>{t('sum.rooms')}</span><span>{money.fmt(est.clientSubtotal)}</span></div>
                  {est.discount > 0 && (
                    <div className="summary-sums__row summary-sums__row--minus">
                      <span>{t('sum.discountRooms', { pct: pricing.discountPct })}</span><span>−{money.fmt(est.discount)}</span>
                    </div>
                  )}
                  {lines.length > 0 && (
                    <div className="summary-sums__row"><span>{t('sum.extra')}</span><span>{signedRub(linesSum)}</span></div>
                  )}
                </>
              )}
              {advance ? (
                <>
                  <div className="summary-sums__row">
                    <span>{t(est.discount > 0 || lines.length > 0 ? 'sum.total' : 'adv.cost')}</span><span>{money.fmt(est.clientTotal)}</span>
                  </div>
                  <button className="summary-sums__advance" onClick={() => setShowAdvance(true)}>
                    <span>
                      {t('adv.title')}
                      <small>{fmtAdvanceDate(advance.date, false, lang)} · {t(`adv.m.${advance.method}`).toLowerCase()}</small>
                    </span>
                    <b>−{money.fmt(advance.amount)}<IonIcon icon={createOutline} /></b>
                  </button>
                  <div className="summary-sums__row summary-sums__row--final">
                    <span>{t('adv.left')}</span><span>{money.fmt(left)}</span>
                  </div>
                </>
              ) : (
                <div className="summary-sums__row summary-sums__row--final">
                  <span>{t('sum.totalLabel')}</span><span>{money.fmt(est.clientTotal)}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="card summary-sums">
              {objectRow}
              {lines.length > 0 && (
                <>
                  <div className="summary-sums__row"><span>{t('sum.rooms')}</span><span>{money.fmt(est.workerSubtotal)}</span></div>
                  <div className="summary-sums__row"><span>{t('sum.extra')}</span><span>{signedRub(linesSum)}</span></div>
                </>
              )}
              <div className="summary-sums__row summary-sums__row--final">
                <span>{t('sum.workerTotal')}</span><span>{money.fmt(est.workerTotal)}</span>
              </div>
            </div>
          )}
        </div>

        <AdvanceSheet
          project={project}
          total={est.clientTotal}
          isOpen={showAdvance}
          onClose={() => setShowAdvance(false)}
          onSaved={setProject}
        />

        <PriceEditSheet
          item={editing}
          roomsCount={editing ? roomsUsing(est, editing.itemId) : 0}
          onClose={() => setEditing(null)}
          side={side}
          onSave={(prices, reset) => editing && savePrices(editing, prices, reset)}
        />
      </IonContent>

      <IonFooter className={`summary-footer${worker ? ' summary-footer--worker' : ''}`}>
        {/* what's due, always in sight */}
        {(() => {
          const label = (
            <span className="summary-due__label">
              {t(worker ? 'sum.workerTotal' : advance ? 'adv.left' : 'sum.totalLabel')}
              {!worker && advance && <small>✓ {t('adv.received', { v: money.fmt(advance.amount) })}</small>}
            </span>
          );
          const amount = <b className="summary-due__amount">{money.fmt(total)}</b>;
          return !worker && advance
            ? <button className="summary-due" onClick={() => setShowAdvance(true)}>{label}{amount}</button>
            : <div className="summary-due">{label}{amount}</div>;
        })()}
        <DocActionBar busy={busy} tone={side} onPreview={showPreview} onSend={() => send()} />
      </IonFooter>
      <DocPreviewSheet
        pages={preview?.pages ?? null}
        title={t(worker ? 'doc.seenByCrew' : 'doc.seenByClient')}
        fileName={pdfFileName}
        busy={busy}
        tone={side}
        onClose={() => setPreview(null)}
        onSend={() => preview && send(preview.doc)}
        onSave={() => preview && save(preview.doc)}
      />
    </AdaptivePage>
  );
};

export default Summary;
