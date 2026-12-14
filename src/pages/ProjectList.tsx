import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useUnits } from '../lib/useUnits';
import { moneyIn } from '../lib/money';
import { projectCurrency } from '../lib/currency';
import AdaptivePage from '../components/AdaptivePage';
import {
  IonHeader, IonToolbar, IonTitle, IonContent,
  IonFab, IonFabButton, IonIcon, IonItem,
  IonItemSliding, IonItemOptions, IonItemOption,
  IonSearchbar, IonButtons, IonButton,
  IonInfiniteScroll, IonInfiniteScrollContent,
  useIonViewWillEnter,
} from '@ionic/react';
import { add, trashOutline, folderOpenOutline, searchOutline, closeOutline, optionsOutline, personOutline, callOutline, locationOutline, flagOutline } from 'ionicons/icons';
import { loadProjects, deleteProject } from '../lib/storage';
import { useConfirm } from '../components/Dialogs';
import { projectEstimate } from '../lib/pricing';
import { Project } from '../types';
import ActionButton from '../components/ActionButton';
import ProjectFilterSheet from '../components/ProjectFilterSheet';
import { StatusPill, useStatusMenu } from '../components/ProjectStatus';
import { StatusTab, byStatusTab, countByStatus, statusOf } from '../lib/projectStatus';
import { DEFAULT_FILTERS, ProjectFilters, activeFilterCount, filterProjects, projectDate } from '../lib/projectFilter';
import AdvanceSheet from '../components/AdvanceSheet';
import ClientSheet from '../components/ClientSheet';
import TrialBanner, { useTrialBannerVisible } from '../components/TrialBanner';
import { advanceOf, remainingAfter } from '../lib/advance';
import { useT } from '../lib/i18n';
import './ProjectList.css';
import { APPLIED_EVENT } from '../lib/dataEvents';
import { useBilling } from '../components/BillingProvider';
import { fmtNum } from '../lib/format';

const projectArea = (p: Project) => p.rooms.reduce((s, r) => s + r.areaSqm, 0);
const projectPrice = (p: Project) => projectEstimate(p).clientTotal;

/** Cards rendered per infinite-scroll step */
const PAGE_SIZE = 10;


/** Soft background / strong text pairs; picked by name so a client keeps one color */
const AVATAR_COLORS: [string, string][] = [
  ['#E3F2FD', '#1565C0'],
  ['#E0F2EF', '#11635F'],
  ['#FEF3C7', '#B45309'],
  ['#FCE7F3', '#BE185D'],
  ['#EDE9FE', '#6D28D9'],
  ['#DCFCE7', '#15803D'],
  ['#FFEDD5', '#C2410C'],
  ['#E0E7FF', '#4338CA'],
];

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map(w => w.match(/\p{L}|\p{N}/u)?.[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

const ClientAvatar: React.FC<{ name: string }> = ({ name }) => {
  const letters = initials(name);
  if (!letters) {
    return (
      <div className="client-avatar client-avatar--empty">
        <IonIcon icon={personOutline} />
      </div>
    );
  }
  let hash = 0;
  for (const ch of name.trim().toLowerCase()) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  const [bg, fg] = AVATAR_COLORS[hash % AVATAR_COLORS.length];
  return (
    <div className="client-avatar" style={{ background: bg, color: fg }}>
      {letters}
    </div>
  );
};

const ProjectList: React.FC = () => {
  const { t, lang } = useT();
  const u = useUnits();
  const trialShown = useTrialBannerVisible();
  const [projects, setProjects] = useState<Project[]>([]);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchbarRef = useRef<HTMLIonSearchbarElement>(null);
  const [filters, setFilters] = useState<ProjectFilters>(DEFAULT_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [statusTab, setStatusTab] = useState<StatusTab>('all');
  const statusMenu = useStatusMenu();
  // the last project stays mounted in the sheet so it can animate out
  const [advTarget, setAdvTarget] = useState<Project | null>(null);
  const [advOpen, setAdvOpen] = useState(false);

  const openSearch = () => {
    setSearchOpen(true);
    setTimeout(() => searchbarRef.current?.setFocus(), 50);
  };

  const closeSearch = () => {
    setSearchOpen(false);
    setQuery('');
  };

  const refresh = () => setProjects(loadProjects());
  const { requirePaid } = useBilling();
  const [creating, setCreating] = useState(false);
  // after the trial a new project needs a subscription; old ones stay open
  const newProject = () => {
    const go = () => setCreating(true);
    if (requirePaid('newProject', go)) go();
  };
  useIonViewWillEnter(() => { refresh(); });
  // projects arriving from the master's other devices
  useEffect(() => {
    window.addEventListener(APPLIED_EVENT, refresh);
    return () => window.removeEventListener(APPLIED_EVENT, refresh);
  }, []);

  const confirm = useConfirm();
  const handleDelete = async (id: string, name: string, slider: HTMLIonItemSlidingElement | null) => {
    const ok = await confirm({
      title: t('pd.deleteTitle'),
      message: <><b>«{name}»</b><br />{t('proj.deleteMsg')}</>,
      confirmText: t('common.delete'),
    });
    slider?.close();
    if (!ok) return;
    deleteProject(id);
    refresh();
  };

  const relDate = (iso: string) => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(new Date()) - day(d)) / 86400000);
    if (diff === 0) return t('proj.today');
    if (diff === 1) return t('proj.yesterday');
    return d.toLocaleDateString(lang, { day: 'numeric', month: 'short' });
  };

  // the estimate is the heaviest part of a card, so it's computed once per load
  const prices = useMemo(() => new Map(projects.map(p => [p.id, projectPrice(p)])), [projects]);
  const priceOf = (p: Project) => prices.get(p.id) ?? 0;

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    const searched = q
      ? projects.filter(p =>
          p.clientName.toLowerCase().includes(q) ||
          p.address.toLowerCase().includes(q) ||
          p.phone.toLowerCase().includes(q)
        )
      : projects;
    return filterProjects(searched, filters, p => prices.get(p.id) ?? 0);
  }, [projects, prices, q, filters]);

  const counts = useMemo(() => countByStatus(filtered), [filtered]);
  const visible = useMemo(() => byStatusTab(filtered, statusTab), [filtered, statusTab]);

  // status lives only in the filter sheet now, so it counts toward the badge
  const filterCount = activeFilterCount(filters) + (statusTab !== 'all' ? 1 : 0);
  const resetFilters = () => { setFilters(DEFAULT_FILTERS); setStatusTab('all'); };
  const page = visible.slice(0, shown);

  // a new search, filter or tab starts again from the first page
  useEffect(() => { setShown(PAGE_SIZE); }, [q, filters, statusTab]);

  const changeStatus = (p: Project, slider: HTMLIonItemSlidingElement | null) => {
    slider?.close();
    statusMenu(p, updated => setProjects(list => list.map(x => (x.id === updated.id ? updated : x))));
  };

  const openAdvance = (p: Project, slider: HTMLIonItemSlidingElement | null) => {
    slider?.close();
    setAdvTarget(p);
    setAdvOpen(true);
  };

  const loadMore = (e: CustomEvent<void>) => {
    setShown(n => n + PAGE_SIZE);
    (e.target as HTMLIonInfiniteScrollElement).complete();
  };

  return (
    <AdaptivePage inTabs layout="overview">
      <IonHeader className="blue-header">
        <IonToolbar>
          {searchOpen ? (
            <>
              <IonSearchbar
                ref={searchbarRef}
                value={query}
                onIonInput={e => setQuery(e.detail.value ?? '')}
                placeholder={t('proj.search')}
                debounce={100}
                className="project-searchbar-inline"
              />
              <IonButtons slot="end">
                <IonButton onClick={closeSearch}>
                  <IonIcon slot="icon-only" icon={closeOutline} />
                </IonButton>
              </IonButtons>
            </>
          ) : (
            <>
              <IonTitle>{t('proj.title')}</IonTitle>
              {projects.length > 0 && (
                <IonButtons slot="end">
                  <IonButton onClick={() => setFiltersOpen(true)} className="project-filter-btn">
                    <IonIcon slot="icon-only" icon={optionsOutline} />
                    {filterCount > 0 && <span className="project-filter-btn__badge">{filterCount}</span>}
                  </IonButton>
                  <IonButton onClick={openSearch}>
                    <IonIcon slot="icon-only" icon={searchOutline} />
                  </IonButton>
                </IonButtons>
              )}
            </>
          )}
        </IonToolbar>
      </IonHeader>

      <IonContent className="project-list-content">
        {projects.length === 0 ? (
          <>
          {trialShown && (
            <div className="blue-hero project-list-trial-hero project-list-trial-hero--empty"><TrialBanner /></div>
          )}
          <div className="project-list-empty">
            <div className="empty-state">
              <div className="empty-state__icon-wrap">
                <IonIcon icon={folderOpenOutline} />
              </div>
              <p className="empty-state__title">{t('proj.emptyTitle')}</p>
              <p className="empty-state__subtitle">
                {t('proj.emptySubtitle')}
              </p>
              <ActionButton solid onClick={newProject}>
                {t('proj.create')}
              </ActionButton>
            </div>
          </div>
          </>
        ) : (
          <>
            <div className="blue-hero project-list-trial-hero"><TrialBanner /></div>

            <div className="card-list project-list-cards blue-hero-overlap">
              {visible.length === 0 ? (
                <div className="project-list-no-results card">
                  <IonIcon icon={filterCount > 0 ? optionsOutline : searchOutline} />
                  <p>{t('proj.noResults')}</p>
                  {filterCount > 0 && (
                    <button className="project-list-reset" onClick={resetFilters}>
                      {t('pf.reset')}
                    </button>
                  )}
                </div>
              ) : page.map(p => {
                const sqm = projectArea(p);
                const price = priceOf(p);
                const status = statusOf(p);
                const advance = advanceOf(p);
                return (
                  <IonItemSliding key={p.id}>
                    <IonItem
                      button
                      detail={false}
                      routerLink={`/project/${p.id}`}
                      lines="none"
                      className="project-list-item"
                    >
                      <div className={`project-card card${status === 'cancelled' ? ' project-card--cancelled' : ''}`}>
                        <ClientAvatar name={p.clientName} />

                        <div className="project-card__body">
                          <div className="project-card__top">
                            <div className="project-card__name">{p.clientName || t('proj.noName')}</div>
                            <div className="project-card__date">{relDate(projectDate(p))}</div>
                          </div>
                          {p.phone && (
                            <div className="project-card__line">
                              <IonIcon icon={callOutline} />
                              <span>{p.phone}</span>
                            </div>
                          )}
                          <div className={`project-card__line${p.address ? '' : ' project-card__line--empty'}`}>
                            <IonIcon icon={locationOutline} />
                            <span>{p.address || t('proj.noAddress')}</span>
                          </div>

                          <div className="project-card__bottom">
                            <div className="project-card__tags">
                              <StatusPill status={status} />
                              {p.rooms.length === 0
                                ? <span className="chip">{t('proj.noRooms')}</span>
                                : sqm > 0 && <span className="chip">{u.area1(sqm)}</span>}
                            </div>
                            {price > 0 && (
                              <div className="project-card__sum">
                                {moneyIn(projectCurrency(p)).fmt(price)}
                                {advance && status !== 'cancelled' && (
                                  <small>{t('adv.leftShort', { v: fmtNum(remainingAfter(price, advance)) })}</small>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </IonItem>

                    <IonItemOptions side="end">
                      <IonItemOption className="project-swipe-advance" onClick={e => openAdvance(p, (e.currentTarget as HTMLElement).closest('ion-item-sliding'))}>
                        <div className="project-swipe-option">
                          <b className="project-swipe-option__rub">{moneyIn(projectCurrency(p)).sym}</b>
                          {t('adv.title')}
                        </div>
                      </IonItemOption>
                      <IonItemOption color="primary" onClick={e => changeStatus(p, (e.currentTarget as HTMLElement).closest('ion-item-sliding'))}>
                        <div className="project-swipe-option">
                          <IonIcon icon={flagOutline} />
                          {t('proj.status')}
                        </div>
                      </IonItemOption>
                      <IonItemOption color="danger" onClick={e => handleDelete(p.id, p.clientName, (e.currentTarget as HTMLElement).closest('ion-item-sliding'))}>
                        <div className="project-swipe-option">
                          <IonIcon icon={trashOutline} />
                          {t('common.delete')}
                        </div>
                      </IonItemOption>
                    </IonItemOptions>
                  </IonItemSliding>
                );
              })}
            </div>

            <IonInfiniteScroll onIonInfinite={loadMore} disabled={shown >= filtered.length}>
              <IonInfiniteScrollContent />
            </IonInfiniteScroll>
          </>
        )}

        {advTarget && (
          <AdvanceSheet
            project={advTarget}
            total={priceOf(advTarget)}
            isOpen={advOpen}
            onClose={() => setAdvOpen(false)}
            onSaved={updated => setProjects(list => list.map(x => (x.id === updated.id ? updated : x)))}
          />
        )}

        <ProjectFilterSheet
          isOpen={filtersOpen}
          filters={filters}
          found={visible.length}
          status={statusTab}
          statusCounts={counts}
          onStatus={setStatusTab}
          onChange={setFilters}
          onClose={() => setFiltersOpen(false)}
        />

        <ClientSheet isOpen={creating} onClose={() => setCreating(false)} />

        <IonFab vertical="bottom" horizontal="end" slot="fixed">
          <IonFabButton onClick={newProject}>
            <IonIcon icon={add} />
          </IonFabButton>
        </IonFab>
      </IonContent>
    </AdaptivePage>
  );
};

export default ProjectList;
