import AdaptivePage from '../components/AdaptivePage';
import React, { useState, useEffect } from 'react';
import {
  IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonButton,
  IonModal, IonContent, IonList, IonItem, IonLabel, IonIcon,
  useIonRouter, useIonToast, useIonViewWillEnter,
} from '@ionic/react';
import { chevronBackOutline, addOutline, addCircleOutline, folderOpenOutline } from 'ionicons/icons';
import { useLocation, useParams } from 'react-router-dom';
import { getFitting, upsertFitting, deleteFitting, loadProjects, upsertProject, createRoom } from '../lib/storage';
import { Fitting, Project, Room, RoomVisualization } from '../types';
import VisualizeWorkspace from '../components/VisualizeWorkspace';
import { useT } from '../lib/i18n';
import { useMenu } from '../components/Dialogs';
import ClientSheet from '../components/ClientSheet';
import { projectTitle } from '../lib/clientContact';
import './FittingVisualize.css';
import { useBilling } from '../components/BillingProvider';

const FittingVisualize: React.FC = () => {
  const { t } = useT();
  const { id } = useParams<{ id: string }>();
  // the description typed on the Try-on tab, generated from right away
  const { state } = useLocation<{ prompt?: string } | undefined>();
  const router = useIonRouter();
  const [presentToast] = useIonToast();

  const [fitting, setFitting] = useState<Fitting | null>(null);
  const menu = useMenu();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [pickedProject, setPickedProject] = useState<Project | null>(null);
  const [clientOpen, setClientOpen] = useState(false);
  const [roomName, setRoomName] = useState('');
  const { requirePaid } = useBilling();

  const load = () => setFitting(getFitting(id));

  useEffect(() => { load(); }, [id]);
  useIonViewWillEnter(() => load());

  if (!fitting) return null;

  const persist = (visualization: RoomVisualization | null) => {
    if (!visualization) {
      deleteFitting(fitting.id);
      router.goBack();
      return;
    }
    const updated: Fitting = { ...fitting, visualization, updatedAt: new Date().toISOString() };
    setFitting(updated);
    upsertFitting(updated);
  };

  /** The fitting moves into the room (it is not copied — photos are large), then the room opens. */
  const moveTo = (project: Project, room: Room, isNewRoom: boolean) => {
    const filled: Room = { ...room, visualization: fitting.visualization };
    const updated: Project = {
      ...project,
      rooms: isNewRoom ? [...project.rooms, filled] : project.rooms.map(r => r.id === room.id ? filled : r),
      updatedAt: new Date().toISOString(),
    };
    try {
      upsertProject(updated);
    } catch {
      presentToast({ message: t('viz.storageError'), duration: 2500, color: 'danger', position: 'bottom' });
      return;
    }
    deleteFitting(fitting.id);
    setPickerOpen(false);
    presentToast({ message: t('fit.saved'), duration: 2000, position: 'bottom' });
    router.push(`/project/${updated.id}`, 'forward', 'replace');
  };

  // a new project comes from the same client sheet as on the Projects tab: the phone is required
  const saveToNewProject = (project: Project) => {
    setClientOpen(false);
    moveTo(project, createRoom(roomName.trim() || t('fit.defaultRoom')), true);
  };

  // the client already has a project: put the fitting into one of its rooms instead of a duplicate
  const saveToTwin = (twin: Project) => {
    setClientOpen(false);
    setProjects(loadProjects());
    setPickedProject(twin);
    setPickerOpen(true);
  };

  const askNewProject = () => {
    if (!requirePaid('newProject')) return;
    setRoomName(t('fit.defaultRoom'));
    setClientOpen(true);
  };

  const openSave = () => menu({
    title: t('fit.saveTitle'),
    subtitle: t('fit.saveHint'),
    dark: true,
    items: [
      { icon: addCircleOutline, label: t('fit.saveNew'), onClick: askNewProject },
      { icon: folderOpenOutline, label: t('fit.saveExisting'), onClick: openPicker },
    ],
  });

  const openPicker = () => {
    setRoomName('');
    setProjects(loadProjects());
    setPickedProject(null);
    setPickerOpen(true);
  };

  return (
    <AdaptivePage layout="workspace" className="dark-page">
      <IonHeader className="dark-header">
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text="" icon={chevronBackOutline} defaultHref="/tabs/fittings" />
          </IonButtons>
          <div className="dark-header__title">
            <div className="dark-header__name">{t('fit.title')}</div>
          </div>
          <IonButtons slot="end">
            <IonButton className="fitting-save-btn" onClick={openSave}>{t('common.save')}</IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>

      <VisualizeWorkspace visualization={fitting.visualization} onChange={persist} fileName={t('fit.title')} autoPrompt={state?.prompt} />


      <ClientSheet
        isOpen={clientOpen}
        onClose={() => setClientOpen(false)}
        onCreate={saveToNewProject}
        twinAction={{ label: t('fit.saveHere'), onClick: saveToTwin }}
        submitLabel={t('common.save')}
      >
        <label className="client-field">
          <span className="client-field__body">
            <span className="client-field__label">{t('fit.roomPH')}</span>
            <input className="client-field__input" autoComplete="off" value={roomName} onChange={e => setRoomName(e.target.value)} />
          </span>
        </label>
      </ClientSheet>

      <IonModal className="fitting-picker" isOpen={pickerOpen} onDidDismiss={() => setPickerOpen(false)} initialBreakpoint={0.75} breakpoints={[0, 0.75, 1]}>
        <IonHeader>
          <IonToolbar>
            {pickedProject && (
              <IonButtons slot="start">
                <IonButton onClick={() => setPickedProject(null)}><IonIcon slot="icon-only" icon={chevronBackOutline} /></IonButton>
              </IonButtons>
            )}
            <IonTitle>{pickedProject ? t('fit.pickRoom') : t('fit.pickProject')}</IonTitle>
          </IonToolbar>
        </IonHeader>
        <IonContent>
          {!pickedProject ? (
            projects.length === 0 ? (
              <div className="fitting-picker__empty">{t('fit.noProjects')}</div>
            ) : (
              <IonList>
                {projects.map(p => (
                  <IonItem key={p.id} button detail onClick={() => setPickedProject(p)}>
                    <IonLabel>
                      <h2>{projectTitle(p) || t('proj.noName')}</h2>
                      {p.address && <p>{p.address}</p>}
                    </IonLabel>
                  </IonItem>
                ))}
              </IonList>
            )
          ) : (
            <IonList>
              {pickedProject.rooms.map(r => (
                <IonItem key={r.id} button detail onClick={() => moveTo(pickedProject, r, false)}>
                  <IonLabel>
                    <h2>{r.name}</h2>
                    {r.visualization && <p className="fitting-picker__warn">{t('fit.replaces')}</p>}
                  </IonLabel>
                </IonItem>
              ))}
              <IonItem button onClick={() => moveTo(pickedProject, createRoom(roomName.trim() || t('fit.defaultRoom')), true)}>
                <IonIcon slot="start" icon={addOutline} color="primary" />
                <IonLabel color="primary">{t('pd.newRoom')}</IonLabel>
              </IonItem>
            </IonList>
          )}
        </IonContent>
      </IonModal>
    </AdaptivePage>
  );
};

export default FittingVisualize;
