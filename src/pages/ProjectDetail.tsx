import React, { useEffect, useRef, useState } from 'react';
import { useUnits } from '../lib/useUnits';
import { useMoney } from '../lib/money';
import {
  IonPage, IonHeader, IonToolbar, IonContent, IonFooter,
  IonButtons, IonBackButton, IonButton, IonIcon,
  useIonRouter, useIonViewWillEnter,
} from '@ionic/react';
import {
  chevronBackOutline, addOutline,
  documentTextOutline, ellipsisVerticalOutline, readerOutline,
  callOutline, locationOutline, chevronForwardOutline, createOutline, trashOutline, sparklesOutline,
} from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { getProject, upsertProject, createRoom, deleteProject } from '../lib/storage';
import { useConfirm, useMenu } from '../components/Dialogs';
import { Project } from '../types';
import { calcRoomClientPrice, projectEstimate, projectPricing } from '../lib/pricing';
import ActionButton from '../components/ActionButton';
import RoomThumb from '../components/RoomThumb';
import WorkshopSheet from '../components/WorkshopSheet';
import ClientSheet from '../components/ClientSheet';
import ContactSheet from '../components/ContactSheet';
import { accessLine, projectTitle } from '../lib/clientContact';
import { workshopIcon } from '../lib/icons';
import { isDrawn } from '../lib/shrink';
import { StatusPill, useStatusMenu } from '../components/ProjectStatus';
import { statusOf } from '../lib/projectStatus';
import AdvanceSheet, { AdvanceChip } from '../components/AdvanceSheet';
import { advanceOf, remainingAfter } from '../lib/advance';
import { useT } from '../lib/i18n';
import { useBilling } from '../components/BillingProvider';
import BottomSheet from '../components/BottomSheet';
import './ProjectDetail.css';
import DesktopNav from '../components/DesktopNav';
import { fmtDec1, fmtNum } from '../lib/format';


const ProjectDetail: React.FC = () => {
  const { t } = useT();
  const money = useMoney();
  const u = useUnits();
  const { id } = useParams<{ id: string }>();
  const router = useIonRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [showNewRoom, setShowNewRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomError, setNewRoomError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const menu = useMenu();
  const statusMenu = useStatusMenu();
  const confirm = useConfirm();
  const [showEdit, setShowEdit] = useState(false);
  const [showContact, setShowContact] = useState(false);
  const [workshop, setWorkshop] = useState<'all' | string | null>(null);
  const [showAdvance, setShowAdvance] = useState(false);
  const { requirePaid } = useBilling();

  const load = () => setProject(getProject(id));
  useEffect(() => { load(); }, [id]);
  useIonViewWillEnter(() => { load(); });

  if (!project) return null;

  const handleAddRoom = () => {
    const roomName = newRoomName.trim() || `${t('pd.room')} ${project.rooms.length + 1}`;
    if (project.rooms.some(r => r.name.toLowerCase() === roomName.toLowerCase())) {
      setNewRoomError(t('pd.roomExists'));
      return;
    }
    const room = createRoom(roomName);
    const updated = { ...project, rooms: [...project.rooms, room], updatedAt: new Date().toISOString() };
    upsertProject(updated);
    setProject(updated);
    setShowNewRoom(false);
    setNewRoomName('');
    setNewRoomError('');
    router.push(`/project/${id}/room/${room.id}`, 'forward', 'push');
  };

  const openNewRoom = () => {
    setNewRoomName('');
    setNewRoomError('');
    // no auto-focus: a ready name from the chips is usually enough, the keyboard opens on a tap in the field
    setShowNewRoom(true);
  };
  // after the trial a new room needs a subscription; once paid, the sheet opens by itself
  const handleOpenNewRoom = () => { if (requirePaid('newRoom', openNewRoom)) openNewRoom(); };

  const handleDeleteRoom = async (roomId: string, name: string) => {
    const ok = await confirm({
      title: t('re.deleteRoomTitle'),
      message: t('re.deleteRoomMsg', { name }),
      confirmText: t('common.delete'),
    });
    if (!ok) return;
    const updated = { ...project, rooms: project.rooms.filter(r => r.id !== roomId), updatedAt: new Date().toISOString() };
    upsertProject(updated);
    setProject(updated);
  };

  const handleDeleteProject = async () => {
    const ok = await confirm({
      title: t('pd.deleteTitle'),
      message: <><b>«{project.clientName}»</b><br />{t('pd.deleteMsg')}</>,
      confirmText: t('common.delete'),
    });
    if (!ok) return;
    deleteProject(project.id);
    router.push('/', 'back', 'pop');
  };

  const totalSqm = project.rooms.reduce((s, r) => s + r.areaSqm, 0);
  const totalPerimeterM = project.rooms.reduce((s, r) => s + r.perimeterM, 0);
  const pricing = projectPricing(project);
  const totalPrice = projectEstimate(project).clientTotal;
  const advance = advanceOf(project);
  const drawnCount = project.rooms.filter(r => r.areaSqm > 0).length;
  const tel = (project.phone ?? '').replace(/[^\d+]/g, '');

  const left = advance && totalPrice > 0 ? t('adv.leftShort', { v: fmtNum(remainingAfter(totalPrice, advance)) }) : '';
  // One bottom bar for every size: compact on a phone (__phone), the full row from 900 px (__wide)
  const totals = (
    <div className="project-detail-totals">
      <div className="project-detail-totals__stat project-detail-totals__stat--price">
        <b className={totalPrice > 0 ? '' : 'project-detail-totals__none'}>{totalPrice > 0 ? money.fmt(totalPrice) : `— ${money.sym}`}</b>
        {left
          ? <small className="project-detail-totals__left">{left}</small>
          : <>
              <small className="project-detail-totals__wide">{t('pd.approxShort')}</small>
              <small className="project-detail-totals__phone">
                {u.area1(totalSqm)} · {fmtDec1(u.lenQty(totalPerimeterM))} {u.linU}
              </small>
            </>}
      </div>
      <div className="project-detail-totals__stat project-detail-totals__wide">
        <b className={totalSqm > 0 ? '' : 'project-detail-totals__none'}>{fmtDec1(u.areaQty(totalSqm))}</b>
        <small>{u.areaU}</small>
      </div>
      <div className="project-detail-totals__stat project-detail-totals__wide">
        <b className={totalPerimeterM > 0 ? '' : 'project-detail-totals__none'}>{fmtDec1(u.lenQty(totalPerimeterM))}</b>
        <small>{u.linU}</small>
      </div>
      <button
        className="project-detail-totals__workshop"
        aria-label={t('ws.title')}
        disabled={!project.rooms.some(isDrawn)}
        onClick={() => setWorkshop('all')}
      >
        <IonIcon icon={workshopIcon} />
        <span className="project-detail-totals__phone">
          <span className="project-detail-totals__short">{t('ws.short')}</span>
          <span className="project-detail-totals__mid">{t('ws.title')}</span>
        </span>
        <span className="project-detail-totals__wide">{t('ws.title')} <small>· {t('ws.btnHint')}</small></span>
      </button>
      <button
        className="project-detail-totals__estimate"
        disabled={project.rooms.length === 0}
        onClick={() => router.push(`/project/${id}/summary`, 'forward', 'push')}
      >
        <IonIcon icon={documentTextOutline} />
        {t('pd.estimate')}
      </button>
    </div>
  );

  const access = accessLine(project, f => t(`np.${f}`).toLowerCase());
  const place = [project.address, access].filter(Boolean).join(' · ');

  return (
    <IonPage className="project-detail-page">
      <DesktopNav />
      <IonHeader className="blue-header">
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text="" icon={chevronBackOutline} defaultHref="/" />
          </IonButtons>
          <div className="project-detail-header__name">{projectTitle(project) || t('pd.project')}</div>
          <IonButtons slot="end">
            <IonButton fill="clear" onClick={() => { if (requirePaid('editClient', () => setShowEdit(true))) setShowEdit(true); }} aria-label={t('common.edit')}>
              <IonIcon slot="icon-only" icon={createOutline} />
            </IonButton>
            <IonButton fill="clear" onClick={handleDeleteProject} aria-label={t('common.delete')}>
              <IonIcon slot="icon-only" icon={trashOutline} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>

      <IonContent className="project-detail-content">
        {/* ── Client ── */}
        <div className="blue-hero project-detail-hero">
          {/* Client card: phone, address, note shown once; tapping opens call / messengers / route */}
          {(tel || project.address || project.notes) && (
            <button type="button" className="project-detail-hero__contact" onClick={() => setShowContact(true)}>
              <span className="project-detail-hero__contact-text">
                {project.phone && <span><IonIcon icon={callOutline} /><span>{project.phone}</span></span>}
                {place && <span><IonIcon icon={locationOutline} /><span>{place}</span></span>}
                {project.notes && <span><IonIcon icon={readerOutline} /><span>{project.notes}</span></span>}
              </span>
              <IonIcon icon={chevronForwardOutline} className="project-detail-hero__contact-chevron" />
            </button>
          )}
          <div className="project-detail-hero__chips">
            <StatusPill
              status={statusOf(project)}
              onClick={() => statusMenu(project, setProject)}
              className="project-detail-hero__status"
            />
            <AdvanceChip project={project} onClick={() => setShowAdvance(true)} />
          </div>
        </div>

        <AdvanceSheet
          project={project}
          total={totalPrice}
          isOpen={showAdvance}
          onClose={() => setShowAdvance(false)}
          onSaved={setProject}
        />


        {/* ── Rooms ── */}
        <div className="project-detail-section-header">
          <div className="project-detail-section-title">{t('pd.rooms')}</div>
          {project.rooms.length > 0 && (
            <div className="project-detail-section-meta">
              {t('pd.drawnOf', { n: drawnCount, total: project.rooms.length })}
            </div>
          )}
        </div>

        <div className="project-detail-rooms">
          {project.rooms.map(room => {
            const roomPrice = calcRoomClientPrice(room, pricing);
            const drawn = room.areaSqm > 0;
            return (
              <div
                key={room.id}
                className="room-tile card"
                onClick={() => router.push(`/project/${id}/room/${room.id}`, 'forward', 'push')}
              >
                <div className={`room-tile__preview${drawn ? '' : ' room-tile__preview--empty'}`}>
                  {drawn ? (
                    <RoomThumb points={room.points} size={88} pad={4} strokeWidth={2} />
                  ) : (
                    <>
                      <svg className="room-tile__ghost" width="90" height="64" viewBox="0 0 90 64" aria-hidden="true">
                        <path d="M10 6h46v20h24v32H10z" />
                      </svg>
                      {t('pd.empty')}
                    </>
                  )}
                </div>
                <div className="room-tile__body">
                  <div className="room-tile__top">
                    <div className="room-tile__name">{room.name}</div>
                    <button
                      className="room-tile__menu"
                      aria-label={t('pd.roomMenu')}
                      onClick={e => {
                        e.stopPropagation();
                        menu({
                          title: room.name,
                          items: [
                            { icon: sparklesOutline, label: t('viz.menuItem'), onClick: () => router.push(`/project/${id}/room/${room.id}/visualize`, 'forward', 'push') },
                            ...(drawn ? [{ icon: workshopIcon, label: t('ws.title'), onClick: () => setWorkshop(room.id) }] : []),
                            { icon: trashOutline, label: t('common.delete'), danger: true, onClick: () => handleDeleteRoom(room.id, room.name) },
                          ],
                        });
                      }}
                    >
                      <IonIcon icon={ellipsisVerticalOutline} />
                    </button>
                  </div>
                  <div className="room-tile__meta">
                    {drawn
                      ? [u.area1(room.areaSqm), room.fabric?.title].filter(Boolean).join(' · ')
                      : t('pd.noDrawing')}
                  </div>
                  <div className={`room-tile__price${roomPrice > 0 ? '' : ' room-tile__price--none'}`}>
                    {roomPrice > 0 ? money.fmt(roomPrice) : '—'}
                  </div>
                </div>
              </div>
            );
          })}

          <button className="room-tile room-tile--add" onClick={handleOpenNewRoom}>
            <IonIcon icon={addOutline} />
            {t('pd.newRoom')}
          </button>
        </div>

        {project.rooms.length === 0 && (
          <div className="project-detail-empty-hint">{t('pd.emptyHint')}</div>
        )}

        <BottomSheet
          isOpen={showNewRoom}
          onClose={() => { setShowNewRoom(false); setNewRoomName(''); setNewRoomError(''); }}
          className="new-room-modal"
        >
          <div className="new-room-modal__content">
            <div className="sheet__handle" />
            <div className="new-room-modal__header">
              <div className="new-room-modal__title">{t('pd.newRoom')}</div>
            </div>
            <div className="new-room-modal__body">
              <div className="new-room-modal__suggestions">
                {[t('rs.0'), t('rs.1'), t('rs.2'), t('rs.3'), t('rs.4'), t('rs.5'), t('rs.6'), t('rs.7'), t('rs.8')].map(s => (
                  <button
                    key={s}
                    className={`new-room-modal__suggestion${newRoomName === s ? ' new-room-modal__suggestion--active' : ''}`}
                    onClick={() => { setNewRoomName(s); setNewRoomError(''); inputRef.current?.blur(); }}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <input
                ref={inputRef}
                className="new-room-modal__input"
                type="text"
                enterKeyHint="done"
                placeholder={t('pd.roomName')}
                value={newRoomName}
                onChange={e => { setNewRoomName(e.target.value); setNewRoomError(''); }}
                onKeyDown={e => { if (e.key === 'Enter') handleAddRoom(); }}
              />
              {newRoomError && <div className="new-room-modal__error">{newRoomError}</div>}
            </div>
            <div className="new-room-modal__footer">
              <button
                className="new-room-modal__btn new-room-modal__btn--cancel"
                onClick={() => { setShowNewRoom(false); setNewRoomName(''); }}
              >
                {t('common.cancel')}
              </button>
              <ActionButton expand={false} solid onClick={handleAddRoom} className="new-room-modal__action-btn">
                {t('common.add')}
              </ActionButton>
            </div>
          </div>
        </BottomSheet>
      </IonContent>



      <WorkshopSheet project={project} target={workshop} onClose={() => setWorkshop(null)} onChange={p => { upsertProject(p); setProject(p); }} />

      <ContactSheet isOpen={showContact} project={project} place={place} onClose={() => setShowContact(false)} />
      <ClientSheet isOpen={showEdit} onClose={() => setShowEdit(false)} project={project} onSaved={setProject} />
      <IonFooter className="project-detail-footer">{totals}</IonFooter>
    </IonPage>
  );
};

export default ProjectDetail;
