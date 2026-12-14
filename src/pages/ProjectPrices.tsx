import AdaptivePage from '../components/AdaptivePage';
import { Money, useMoney } from '../lib/money';
import React, { useEffect, useState } from 'react';
import {
  IonHeader, IonToolbar, IonTitle, IonContent,
  IonButtons, IonBackButton, IonIcon, useIonViewWillEnter,
} from '@ionic/react';
import { chevronBackOutline, chevronForwardOutline, addOutline } from 'ionicons/icons';
import { useLocation, useParams } from 'react-router-dom';
import { getProject, saveProjectPricing } from '../lib/storage';
import { uuid } from '../lib/uuid';
import { EstimateAdjustment, Project, ProjectPricing } from '../types';
import { EstimateItem, ItemPrices, changedFor, projectEstimate, projectItems, resetSideAll, roomsUsing, withPrices } from '../lib/pricing';
import { KIND_CATALOG_KEY, itemTitle, unitLabel } from '../lib/estimateFormat';
import { unitFactor } from '../lib/units';
import { parseDecimal } from '../lib/format';
import { projectTitle } from '../lib/clientContact';
import { NumInput } from '../components/NumPad';
import PriceEditSheet from '../components/PriceEditSheet';
import LineSheet from '../components/LineSheet';
import { useT } from '../lib/i18n';
import { useConfirm } from '../components/Dialogs';
import './ProjectPrices.css';

type LinesKey = 'clientLines' | 'workerLines';

/** «500–700 ₽»: an item picked at different prices in different rooms */
/** prices per metre are shown per foot to a master in feet: divided by the unit's factor */
const rangeLabel = (money: Money, r: NonNullable<EstimateItem['range']>, k: 'price' | 'priceInstall', per = 1) =>
  r.min[k] === r.max[k] ? money.price(r.min[k] / per) : `${money.price(r.min[k] / per)}–${money.price(r.max[k] / per)}`;

/** Every price and adjustment that makes this project differ from the price list */
const ProjectPrices: React.FC = () => {
  const { t } = useT();
  const money = useMoney();
  const { id } = useParams<{ id: string }>();
  // «Цены» from the client tab, «Ставки» from the crew tab: each side sees only its own settings
  const worker = new URLSearchParams(useLocation().search).get('side') === 'worker';
  const side = worker ? 'worker' : 'client';
  const [project, setProject] = useState<Project | null>(null);
  const [editing, setEditing] = useState<EstimateItem | null>(null);
  const confirm = useConfirm();
  const [discountDraft, setDiscountDraft] = useState('');
  // the own line being added ('new') or edited, on its sheet
  const [lineOpen, setLineOpen] = useState<{ key: LinesKey; line: EstimateAdjustment | 'new' } | null>(null);

  const load = () => {
    const p = getProject(id);
    setProject(p);
    setDiscountDraft(p?.pricing?.discountPct ? String(p.pricing.discountPct) : '');
  };
  useEffect(() => { load(); }, [id]);
  useIonViewWillEnter(() => { load(); });

  if (!project) return null;

  const est = projectEstimate(project);
  const { pricing } = est;
  const items = projectItems(est);
  const save = (next: ProjectPricing) => setProject(saveProjectPricing(project, next));

  const savePrices = (item: EstimateItem, prices: ItemPrices, reset?: boolean) => {
    save(withPrices(pricing, item, prices, side, reset));
    setEditing(null);
  };

  const saveDiscount = (raw: string) => {
    setDiscountDraft(raw);
    const v = parseDecimal(raw);
    save({ ...pricing, discountPct: Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 0 });
  };

  const saveLine = (key: LinesKey, line: EstimateAdjustment | null, title: string, amount: number) => {
    if (!title.trim() || !Number.isFinite(amount)) return;
    const next = { id: line?.id ?? uuid(), title: title.trim(), amount };
    const lines = line ? pricing[key].map(l => l.id === line.id ? next : l) : [...pricing[key], next];
    save({ ...pricing, [key]: lines });
  };

  const deleteLine = async (key: LinesKey, line: EstimateAdjustment) => {
    const ok = await confirm({
      title: t('pl.deleteTitle'),
      message: <><b>«{line.title}»</b><br />{t('pl.deleteMsg')}</>,
      confirmText: t('common.delete'),
    });
    if (!ok) return;
    save({ ...pricing, [key]: pricing[key].filter(l => l.id !== line.id) });
    setLineOpen(null);
  };

  const openLine = (key: LinesKey, line: EstimateAdjustment | null) => setLineOpen({ key, line: line ?? 'new' });

  const askReset = async () => {
    const ok = await confirm({
      title: t(worker ? 'pp.resetTitleWorker' : 'pp.resetTitle'),
      message: t(worker ? 'pp.resetMsgWorker' : 'pp.resetMsg'),
      confirmText: t('pe.reset'),
      tone: 'warning',
    });
    if (ok) save(resetSideAll(pricing, items, side));
  };

  const linesCard = (key: LinesKey, titleKey: string) => (
    <div className="card prices-card">
      <div className="prices-card__label">{t(titleKey)}</div>
      {pricing[key].length === 0 && <div className="prices-empty">{t('pp.noLines')}</div>}
      {pricing[key].map(l => (
        <button key={l.id} className="prices-row" onClick={() => openLine(key, l)}>
          <span className="prices-row__name">{l.title}</span>
          <span className={`prices-row__value${l.amount < 0 ? ' prices-row__value--minus' : ''}`}>
            {l.amount < 0 ? '−' : '+'}{money.fmt(Math.abs(l.amount))}
          </span>
        </button>
      ))}
      <button className="prices-add" onClick={() => openLine(key, null)}>
        <IonIcon icon={addOutline} />{t('pp.addLine')}
      </button>
    </div>
  );

  const changedCount = items.filter(i => changedFor(i, side)).length;

  return (
    <AdaptivePage layout="prices">
      <IonHeader className={`blue-header${worker ? ' prices-header--worker' : ''}`}>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text="" icon={chevronBackOutline} defaultHref={`/project/${id}/summary${worker ? '?tab=worker' : ''}`} />
          </IonButtons>
          <IonTitle>{t(worker ? 'pp.titleWorker' : 'pp.title')}</IonTitle>
        </IonToolbar>
      </IonHeader>

      <IonContent className={`prices-content${worker ? ' prices-content--worker' : ''}`}>
        {/* the project these prices are for, as on the estimate */}
        <div className={`prices-hero${worker ? ' prices-hero--worker' : ''}`}>
          <div className="prices-hero__name">{projectTitle(project) || t('pd.project')}</div>
          <div className="prices-hero__sub">{t('pp.sub')}</div>
        </div>
        <div className="prices-list">
          {/* ── Client adjustments ── */}
          {!worker && <div className="card prices-card">
            <div className="prices-card__label">{t('pp.clientAdj')}</div>
            <label className="prices-row prices-row--input">
              <span className="prices-row__name">{t('pp.discount')}</span>
              <NumInput
                className="prices-input"
                decimal
                placeholder="0"
                label={t('pp.discount')}
                aria-label={t('pp.discount')}
                value={discountDraft}
                onChange={v => saveDiscount(v.replace('.', ','))}
              />
            </label>
            {est.discount > 0 && (
              <div className="prices-hint">{t('sum.subtotal')} {money.fmt(est.clientSubtotal)} · −{money.fmt(est.discount)}</div>
            )}
          </div>}

          {/* ── Item prices ── */}
          <div className="card prices-card">
            <div className="prices-card__label">{t('pp.items')}</div>
            {items.length === 0 && <div className="prices-empty">{t('pp.empty')}</div>}
            {items.map((item, i) => {
              const u = unitLabel(item.unit, t);
              const per = unitFactor(item.unit);
              const newGroup = i === 0 || items[i - 1].kind !== item.kind;
              return (
                <React.Fragment key={item.itemId}>
                  {newGroup && <div className="prices-group">{t(KIND_CATALOG_KEY[item.kind])}</div>}
                  <button className="prices-row" onClick={() => setEditing(item)}>
                    <span className="prices-row__name">
                      {changedFor(item, side) && <i className="prices-row__dot" aria-label={t('pp.changed')} />}
                      <span>
                        {itemTitle(item, t)}
                        {/* the crew side may see the client's price; the client side never sees the crew's */}
                        {worker && (
                          <span className="prices-row__other">
                            {' · '}
                            <span>{t('pp.clientPrice', { v: `${money.price(item.prices.price / per)}/${u}` })}</span>
                          </span>
                        )}
                        {changedFor(item, side) && (
                          <small className="prices-row__was">{t('pp.catalog', { v: `${money.price((worker ? item.base.priceInstall : item.base.price) / per)}/${u}` })}</small>
                        )}
                      </span>
                    </span>
                    <span className="prices-row__value">
                      {item.mixed && item.range && !changedFor(item, side)
                        ? rangeLabel(money, item.range, worker ? 'priceInstall' : 'price', per)
                        : money.price((worker ? item.prices.priceInstall : item.prices.price) / per)}/{u}
                    </span>
                    {/* the row opens the price to change it */}
                    <IonIcon icon={chevronForwardOutline} className="prices-row__chevron" />
                  </button>
                </React.Fragment>
              );
            })}
          </div>

          {changedCount > 0 && (
            <button className="prices-reset" onClick={() => askReset()}>{t(worker ? 'pp.resetAllWorker' : 'pp.resetAll')}</button>
          )}

          {/* own lines last, as on the estimate: works after the rooms */}
          {worker ? linesCard('workerLines', 'pp.workerLines') : linesCard('clientLines', 'pp.clientLines')}
        </div>

        <LineSheet
          line={lineOpen?.line ?? null}
          worker={lineOpen?.key === 'workerLines'}
          onClose={() => setLineOpen(null)}
          onSave={(title, amount) => {
            if (!lineOpen) return;
            saveLine(lineOpen.key, lineOpen.line === 'new' ? null : lineOpen.line, title, amount);
            setLineOpen(null);
          }}
          onDelete={() => { if (lineOpen && lineOpen.line !== 'new') deleteLine(lineOpen.key, lineOpen.line); }}
        />

        <PriceEditSheet
          item={editing}
          roomsCount={editing ? roomsUsing(est, editing.itemId) : 0}
          onClose={() => setEditing(null)}
          side={side}
          onSave={(prices, reset) => editing && savePrices(editing, prices, reset)}
        />
      </IonContent>


    </AdaptivePage>
  );
};

export default ProjectPrices;
