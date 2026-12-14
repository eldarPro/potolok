import React, { useMemo, useState } from 'react';
import { useMoney } from '../../lib/money';
import { IonIcon, IonToggle } from '@ionic/react';
import { checkmarkOutline, trashOutline, addOutline } from 'ionicons/icons';
import { Accessory, AdditionalService, RoomAccessoryItem, RoomServiceItem } from '../../types';
import { uuid } from '../../lib/uuid';
import { useT } from '../../lib/i18n';
import { useConfirm } from '../Dialogs';
import { accessoryUnits, CustomDraft, draftOf, editedAccessory, editedService, emptyDraft, newCustomAccessory, newCustomService, offListItems, sameTitle } from '../../lib/customItems';
import { cleanPriceTyping, parsePrice, priceText } from '../../lib/priceInput';
import { META, SEARCH_FROM, SectionProps, useSubPage, matches } from './model';
import { Empty, Search } from './parts';
import { NumInput } from '../NumPad';

// ═══ Accessories and services: no drawing needed, the count is set right here ═══
// Beside the price list, the master can type an item of their own for this room
// (lib/customItems) — and save it to the price list then or later.

/** A room's accessory or service, whichever this section is about */
interface CountLine { refId: string; item: { title: string; price: number; priceInstall: number; unit?: string }; quantity: number }

type Editing = { mode: 'new' } | { mode: 'edit'; refId: string } | null;

export const CountBody: React.FC<SectionProps> = ({ section, room, pricing, accessories, services, onChange, onSaveToPriceList, onToast }) => {
  const { t } = useT();
  const money = useMoney();
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Editing>(null);
  const isAcc = section === 'accessories';
  const catalog: { id: string; title: string; price: number; unit?: string }[] = isAcc ? accessories : services;
  const accList = room.selectedAccessories ?? [];
  const svcList = room.selectedServices ?? [];
  const lines: CountLine[] = isAcc
    ? accList.map(a => ({ refId: a.accessoryId, item: a.accessory, quantity: a.quantity }))
    : svcList.map(s => ({ refId: s.serviceId, item: s.service, quantity: s.quantity }));
  const own = offListItems(lines, l => l.refId, catalog);
  const qtyOf = (id: string) => lines.find(l => l.refId === id)?.quantity ?? 0;
  const priceOf = (id: string, price: number) => pricing?.overrides[id]?.price ?? price;
  const unitOf = (unit?: string) => isAcc ? unit || t('unit.pcs') : t('unit.pcs');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const inRoomAtOpen = useMemo(() => new Set(lines.filter(l => l.quantity > 0).map(l => l.refId)), [section]);

  useSubPage(
    editing ? { crumb: t(META[section].title), title: t(editing.mode === 'new' ? 'ci.newTitle' : 'ci.editTitle'), onBack: () => setEditing(null) } : null,
    editing ? (editing.mode === 'new' ? 'new' : editing.refId) : null,
  );

  const setQty = (id: string, qty: number) => {
    if (isAcc) {
      const existing = accList.find(x => x.accessoryId === id);
      const a = existing?.accessory ?? accessories.find(x => x.id === id)!;
      const item: RoomAccessoryItem = existing ? { ...existing, quantity: qty } : { id: uuid(), accessoryId: id, accessory: { ...a }, quantity: qty };
      onChange({ selectedAccessories: qty <= 0 ? accList.filter(x => x !== existing) : existing ? accList.map(x => x === existing ? item : x) : [...accList, item] });
    } else {
      const existing = svcList.find(x => x.serviceId === id);
      const s = existing?.service ?? services.find(x => x.id === id)!;
      const item: RoomServiceItem = existing ? { ...existing, quantity: qty } : { id: uuid(), serviceId: id, service: { ...s }, quantity: qty };
      onChange({ selectedServices: qty <= 0 ? svcList.filter(x => x !== existing) : existing ? svcList.map(x => x === existing ? item : x) : [...svcList, item] });
    }
  };

  // an item of one's own is gone for good once removed — ask first
  const removeOwn = async (l: CountLine) => {
    if (await confirm({ title: t('ci.removeTitle'), message: `«${l.item.title}»`, confirmText: t('common.delete'), dark: true })) {
      setQty(l.refId, 0);
      setEditing(null);
    }
  };

  const savePrice = (refId: string, roomCopy?: { accessory?: Accessory; service?: AdditionalService }) => {
    if (isAcc) {
      const a = roomCopy?.accessory ?? accList.find(x => x.accessoryId === refId)!.accessory;
      onSaveToPriceList({ kind: 'accessory', item: { ...a, id: refId } });
    } else {
      const s = roomCopy?.service ?? svcList.find(x => x.serviceId === refId)!.service;
      onSaveToPriceList({ kind: 'service', item: { ...s, id: refId } });
    }
    onToast(t('ci.savedToPrice'));
  };

  const add = (d: CustomDraft, toPrice: boolean) => {
    if (isAcc) {
      const item = newCustomAccessory(d);
      onChange({ selectedAccessories: [...accList, item] });
      if (toPrice) savePrice(item.accessoryId, { accessory: item.accessory });
    } else {
      const item = newCustomService(d);
      onChange({ selectedServices: [...svcList, item] });
      if (toPrice) savePrice(item.serviceId, { service: item.service });
    }
    setEditing(null);
  };

  /** applies the typed fields; returns the new copy so it can go to the price list right away */
  const edit = (refId: string, d: CustomDraft) => {
    if (isAcc) {
      const accessory = editedAccessory(accList.find(x => x.accessoryId === refId)!.accessory, d);
      onChange({ selectedAccessories: accList.map(x => x.accessoryId === refId ? { ...x, accessory } : x) });
      return { accessory };
    }
    const service = editedService(svcList.find(x => x.serviceId === refId)!.service, d);
    onChange({ selectedServices: svcList.map(x => x.serviceId === refId ? { ...x, service } : x) });
    return { service };
  };

  const takeCatalog = (id: string) => {
    if (qtyOf(id) === 0) setQty(id, 1);
    setEditing(null);
  };

  if (editing) {
    const line = editing.mode === 'edit' ? own.find(l => l.refId === editing.refId) : undefined;
    if (editing.mode === 'edit' && !line) { setTimeout(() => setEditing(null)); return null; }
    return (
      <div className="spanel__body">
        <CustomForm
          isAcc={isAcc}
          initial={line ? draftOf(line.item) : emptyDraft(t('unit.pcs'))}
          catalog={catalog}
          editing={!!line}
          onTake={takeCatalog}
          onSubmit={(d, toPrice) => {
            if (!line) return add(d, toPrice);
            edit(line.refId, d);
            setEditing(null);
          }}
          onToPrice={async d => {
            if (!line) return;
            const twin = sameTitle(catalog, d.title);
            if (twin && !await confirm({
              title: t('ci.twinTitle'), message: t('ci.twinMsg', { title: twin.title }), confirmText: t('ci.saveAnyway'), dark: true,
            })) return;
            savePrice(line.refId, edit(line.refId, d));
            setEditing(null);
          }}
          onRemove={line ? () => removeOwn(line) : undefined}
        />
      </div>
    );
  }

  // what's already in the room goes first, so a long price list doesn't hide it
  // — as it was when the section opened: a row that jumped away on «+» or «−» would look
  // like the tap didn't work
  const shown = catalog.filter(c => matches(q, c.title))
    .sort((a, b) => Number(inRoomAtOpen.has(b.id)) - Number(inRoomAtOpen.has(a.id)));
  const shownOwn = own.filter(l => matches(q, l.item.title));
  return (
    <div className="spanel__body">
      {catalog.length === 0 && own.length === 0
        ? (isAcc
          ? <Empty text={t('mat.noAccessoryCatalog')} sub={t('mat.noAccessoryCatalogSub')} addTo="accessories" />
          : <Empty text={t('mat.noServiceCatalog')} sub={t('mat.noServiceCatalogSub')} addTo="services" />)
        : <div className="spanel__hint">{t('qa.countHere')}</div>}
      {catalog.length + own.length > SEARCH_FROM && <Search value={q} onChange={setQ} />}
      {q && shown.length + shownOwn.length === 0 && <Empty text={t('proj.noResults')} />}
      {shownOwn.map(l => (
        <Stepper key={l.refId} title={l.item.title} own={t('ci.own')}
          sub={`${money.price(priceOf(l.refId, l.item.price))}/${unitOf(l.item.unit)}`}
          qty={l.quantity}
          onTitle={() => setEditing({ mode: 'edit', refId: l.refId })}
          onSet={qty => qty <= 0 ? removeOwn(l) : setQty(l.refId, qty)} />
      ))}
      {shown.map(c => (
        <Stepper key={c.id} title={c.title}
          sub={`${money.price(priceOf(c.id, c.price))}${c.unit ? `/${c.unit}` : ''}`}
          qty={qtyOf(c.id)} onSet={qty => setQty(c.id, qty)} />
      ))}
      <button className="spanel__addrow" onClick={() => setEditing({ mode: 'new' })}>
        <IonIcon icon={addOutline} />{t('ci.add')}
      </button>
    </div>
  );
};

/** An item of one's own: its name, unit and prices; a new one can go to the price list at once */
const CustomForm: React.FC<{
  isAcc: boolean;
  initial: CustomDraft;
  catalog: { id: string; title: string; price: number; unit?: string }[];
  editing: boolean;
  onSubmit: (d: CustomDraft, toPrice: boolean) => void;
  onTake: (catalogId: string) => void;
  onToPrice: (d: CustomDraft) => void;
  onRemove?: () => void;
}> = ({ isAcc, initial, catalog, editing, onSubmit, onTake, onToPrice, onRemove }) => {
  const { t } = useT();
  const money = useMoney();
  const [d, setD] = useState(initial);
  const [toPrice, setToPrice] = useState(false);
  const set = <K extends keyof CustomDraft>(k: K, v: CustomDraft[K]) => setD(x => ({ ...x, [k]: v }));
  const twin = editing ? undefined : sameTitle(catalog, d.title);
  const unit = isAcc ? d.unit : t('unit.pcs');
  const ok = d.title.trim().length > 0;
  return (
    <div className="spanel__form">
      <label className="spanel__field">
        <small>{t('ci.name')}</small>
        <input className="spanel__text" value={d.title} autoFocus={!editing} enterKeyHint="next"
          placeholder={t(isAcc ? 'ci.namePhAcc' : 'ci.namePhSvc')} onChange={e => set('title', e.target.value)} />
      </label>
      {twin && (
        <div className="spanel__twin">
          <span>{t('ci.inPrice')} <b>«{twin.title}»</b> · {money.price(twin.price)}</span>
          <button onClick={() => onTake(twin.id)}>{t('ci.take')}</button>
        </div>
      )}
      {isAcc && (
        <div className="spanel__field">
          <small>{t('af.unit')}</small>
          <div className="spanel__chips">
            {accessoryUnits(t, d.unit).map(u => (
              <button key={u} className={u === d.unit ? 'on' : ''} onClick={() => set('unit', u)}>{u}</button>
            ))}
          </div>
        </div>
      )}
      <div className="spanel__split-fields">
        <label className="spanel__field spanel__split-field">
          <small>{t('ci.client', { unit })}</small>
          <PriceField value={d.price} onChange={v => set('price', v)} label={t('ci.client', { unit })} />
        </label>
        <label className="spanel__field spanel__split-field">
          <small>{t('ci.crew', { unit })}</small>
          <PriceField value={d.priceInstall} onChange={v => set('priceInstall', v)} worker label={t('ci.crew', { unit })} />
        </label>
      </div>
      {!editing && (
        <label className="spanel__switch">
          <span className="spanel__grow">{t('ci.saveToPrice')}<small>{t('ci.saveToPriceSub')}</small></span>
          <IonToggle checked={toPrice} onIonChange={e => setToPrice(e.detail.checked)} aria-label={t('ci.saveToPrice')} />
        </label>
      )}
      <button className="spanel__go" disabled={!ok} onClick={() => onSubmit(d, toPrice)}>
        <IonIcon icon={editing ? checkmarkOutline : addOutline} />{t(editing ? 'common.save' : 'ci.addToRoom')}
      </button>
      {editing && (
        <div className="spanel__form-links">
          <button className="spanel__link" disabled={!ok} onClick={() => onToPrice(d)}>{t('sp.addToPriceList')}</button>
          {onRemove && <button className="spanel__link spanel__link--danger" onClick={onRemove}>
            <IonIcon icon={trashOutline} />{t('ci.remove')}
          </button>}
        </div>
      )}
    </div>
  );
};

/** A price typed on our number pad: a decimal comma allowed, empty instead of «0» */
const PriceField: React.FC<{ value: number; onChange: (v: number) => void; worker?: boolean; label?: string }> = ({ value, onChange, worker, label }) => {
  const money = useMoney();
  const [text, setText] = useState(priceText(value));
  return (
    <span className={`spanel__money${worker ? ' spanel__money--worker' : ''}`}>
      <NumInput decimal placeholder="0" value={text} label={label} aria-label={label}
        onChange={v => { const s = cleanPriceTyping(v); setText(s); onChange(parsePrice(s)); }}
        onBlur={() => setText(priceText(value))} />
      <i>{money.sym}</i>
    </span>
  );
};

const Stepper: React.FC<{
  title: string; sub: string; qty: number; onSet: (qty: number) => void;
  /** an item of one's own: its tag, and tapping the name opens it */
  own?: string; onTitle?: () => void;
}> = ({ title, sub, qty, onSet, own, onTitle }) => {
  const name = <>{title}{own && <i className="spanel__own">{own}</i>}<small>{sub}</small></>;
  return (
    <div className={`spanel__row${qty > 0 ? ' spanel__row--has' : ''}`}>
      {onTitle
        ? <button className="spanel__grow spanel__plain" onClick={onTitle}>{name}</button>
        : <span className="spanel__grow">{name}</span>}
      <span className="spanel__stepper">
        <button disabled={qty <= 0} onClick={() => onSet(qty - 1)}>−</button>
        <b>{qty}</b>
        <button onClick={() => onSet(qty + 1)}>+</button>
      </span>
    </div>
  );
};
