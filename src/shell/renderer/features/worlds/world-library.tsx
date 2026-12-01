import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useStudioScope } from '@renderer/app-shell/studio-scope.js';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, CloudOff, FilePenLine, Plus, RefreshCw, Search, X } from 'lucide-react';
import { Button, LoadingSkeleton } from '@nimiplatform/kit/ui';
import { extractNimiErrorFields } from '@nimiplatform/sdk/types';
import { listCreatorWorldRecords } from './world-core-client.js';
import { addWorldDraft } from './world-draft-store.js';
import { DraftStorageNotice, WorldMark, dateLabel, useDraftLibrary } from './studio-ui.js';

export const WORLD_RECORDS_KEY = ['world-studio', 'realm-world-records'] as const;

// @nimi-authority: rule.realm-world-studio.core.r005
export function WorldIdeaComposer({ disabled = false }: { disabled?: boolean }) {
  const scope = useStudioScope();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [idea, setIdea] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  function start(event: FormEvent) {
    event.preventDefault();
    if (disabled || !idea.trim()) return;
    const draft = addWorldDraft(scope, idea.trim());
    navigate(`/drafts/${draft.id}`);
  }
  return <section className="studio-idea" aria-labelledby="idea-title">
    <div className="studio-idea__intro"><h2 id="idea-title">{t('studio.ideaTitle')}</h2><p>{t('studio.ideaHint')}</p></div>
    <form onSubmit={start}>
      <label className="studio-idea__label" htmlFor="world-idea">{t('studio.brief')}</label>
      <textarea id="world-idea" ref={input} autoFocus aria-describedby="idea-next-step" placeholder={t('studio.ideaPlaceholder')} value={idea} onChange={event => setIdea(event.target.value)} rows={5} />
      <div className="studio-idea__footer"><p id="idea-next-step">{t('studio.ideaNextStep')}</p><Button type="submit" tone="primary" disabled={disabled || !idea.trim()} trailingIcon={<ArrowRight size={16} />}>{t('studio.start')}</Button></div>
    </form>
    {!idea.trim() && <>
      <div className="studio-seeds"><span>{t('studio.inspiration')}</span><div>{(['seed1', 'seed2', 'seed3'] as const).map(key => <button type="button" key={key} onClick={() => { setIdea(t(`studio.${key}`)); input.current?.focus(); }}>{t(`studio.${key}`)}<ArrowRight size={14} aria-hidden="true" /></button>)}</div></div>
      <div className="studio-blank-start"><div><h3>{t('studio.blankTitle')}</h3><p>{t('studio.blankHint')}</p></div><Button tone="secondary" disabled={disabled} onClick={() => { const draft = addWorldDraft(scope); navigate(`/drafts/${draft.id}`); }}>{t('studio.blank')}</Button></div>
    </>}
  </section>;
}

function LibraryState({ icon, title, description, children }: { icon: ReactNode; title: string; description: string; children?: ReactNode }) {
  return <div className="studio-library-state"><span className="studio-library-state__icon" aria-hidden="true">{icon}</span><h2>{title}</h2><p>{description}</p>{children && <div className="studio-library-state__actions">{children}</div>}</div>;
}

function newestFirst(a: { updatedAt: string }, b: { updatedAt: string }) {
  return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
}

function libraryErrorDetail(error: unknown) {
  const { reasonCode, message } = extractNimiErrorFields(error);
  const cause = error instanceof Error && typeof error.cause === 'string' ? error.cause : undefined;
  return [reasonCode, message, cause].filter(Boolean).join('\n\n');
}

// @nimi-authority: rule.realm-world-studio.core.r004
// @nimi-authority: rule.realm-world-studio.core.r006
export function CreatorWorldListPage() {
  const scope = useStudioScope();
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const draftsTab = params.get('tab') === 'drafts';
  const search = params.get('q') ?? '';
  const requestedVisibility = params.get('visibility');
  const visibility = requestedVisibility && ['private', 'unlisted', 'public'].includes(requestedVisibility) ? requestedVisibility : 'all';
  const sort = params.get('sort') === 'name' ? 'name' : 'recent';
  const { drafts, loaded, error: storageError } = useDraftLibrary();
  const query = useQuery({ queryKey: WORLD_RECORDS_KEY, queryFn: () => listCreatorWorldRecords(scope), retry: false, enabled: !draftsTab });
  const normalizedSearch = search.trim().toLocaleLowerCase(i18n.language);
  const matches = (text: string) => text.toLocaleLowerCase(i18n.language).includes(normalizedSearch);
  const worlds = (query.data ?? []).filter(world => (visibility === 'all' || world.visibility === visibility) && matches(`${world.core.identity.name} ${world.core.identity.summary}`));
  const filteredDrafts = drafts.filter(draft => matches(`${draft.name} ${draft.summary} ${draft.brief}`));
  if (sort === 'name') {
    const untitled = t('studio.untitled');
    worlds.sort((a, b) => a.core.identity.name.localeCompare(b.core.identity.name, i18n.language));
    filteredDrafts.sort((a, b) => (a.name || untitled).localeCompare(b.name || untitled, i18n.language));
  } else {
    worlds.sort(newestFirst);
    filteredDrafts.sort(newestFirst);
  }
  const recentDraft = !draftsTab && loaded ? drafts.filter(draft => !draft.savedWorld).sort(newestFirst)[0] : undefined;
  const ready = draftsTab ? loaded : query.isSuccess;
  const total = draftsTab ? drafts.length : query.data?.length ?? 0;
  const shown = draftsTab ? filteredDrafts.length : worlds.length;
  const filtered = !!normalizedSearch || (!draftsTab && visibility !== 'all');
  function updateParam(key: string, value: string) {
    setParams(current => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  }
  function clearFilters() {
    setParams(current => {
      const next = new URLSearchParams(current);
      next.delete('q');
      next.delete('visibility');
      return next;
    }, { replace: true });
  }
  const errorDetail = query.isError ? libraryErrorDetail(query.error) : '';
  return <div className="studio-page studio-library">
    <header className="studio-page-title"><div><h1>{t(draftsTab ? 'studio.drafts' : 'studio.library')}</h1><p>{t(draftsTab ? 'studio.draftsHint' : 'studio.libraryHint')}</p></div><Link className="studio-primary-link" to={draftsTab ? '/worlds/new?from=drafts' : '/worlds/new'}><Plus size={16} aria-hidden="true" />{t('studio.new')}</Link></header>
    <DraftStorageNotice />
    {!draftsTab && recentDraft && <Link className="studio-resume-row" to={`/drafts/${recentDraft.id}`}><FilePenLine size={19} aria-hidden="true" /><div><span>{t('studio.resume')}</span><strong>{recentDraft.name || recentDraft.brief || t('studio.untitled')}</strong></div><span className="studio-resume-row__date">{dateLabel(recentDraft.updatedAt, i18n.language)}</span><ArrowRight size={17} aria-hidden="true" /></Link>}
    <section className="studio-collection" aria-label={t(draftsTab ? 'studio.drafts' : 'studio.library')}>
      {ready && total > 0 && <div className="studio-collection__toolbar">
        <div className="studio-search"><Search size={17} aria-hidden="true" /><input type="search" aria-label={t(draftsTab ? 'studio.searchDrafts' : 'studio.search')} placeholder={t(draftsTab ? 'studio.searchDrafts' : 'studio.search')} value={search} onChange={event => updateParam('q', event.target.value)} />{search && <button type="button" aria-label={t('studio.clearSearch')} onClick={() => updateParam('q', '')}><X size={15} /></button>}</div>
        <div className="studio-collection__tools">
          {!draftsTab && <select className="studio-library-select" aria-label={t('studio.visibilityFilter')} value={visibility} onChange={event => updateParam('visibility', event.target.value === 'all' ? '' : event.target.value)}>{['all', 'private', 'unlisted', 'public'].map(value => <option key={value} value={value}>{t(`studio.${value}`)}</option>)}</select>}
          <select className="studio-library-select" aria-label={t('studio.sort')} value={sort} onChange={event => updateParam('sort', event.target.value === 'recent' ? '' : event.target.value)}><option value="recent">{t('studio.sortRecent')}</option><option value="name">{t('studio.sortName')}</option></select>
          {!draftsTab && <Button size="sm" tone="ghost" aria-label={t('studio.refresh')} loading={query.isFetching} disabled={query.isFetching} onClick={() => void query.refetch()} leadingIcon={<RefreshCw size={16} />} />}
        </div>
      </div>}
      {ready && total > 0 && <div className="studio-list-heading"><span role="status">{t(draftsTab ? 'studio.draftCount' : 'studio.worldCount', { count: shown })}{filtered && shown > 0 && <button type="button" onClick={clearFilters}>{t('studio.resetFilters')}</button>}</span>{shown > 0 && <span>{t('studio.lastUpdated')}</span>}</div>}
      {draftsTab ? <>
        {!loaded && !storageError && <div className="studio-library-loading" role="status"><span>{t('studio.loadingDrafts')}</span><LoadingSkeleton lines={5} /></div>}
        {loaded && filteredDrafts.map(draft => <Link className="studio-world-row" to={`/drafts/${draft.id}`} key={draft.id}><span className="studio-draft-mark" aria-hidden="true"><FilePenLine size={23} strokeWidth={1.5} /></span><div className="studio-world-row__copy"><h3>{draft.name || t('studio.untitled')}</h3><p>{draft.summary || draft.brief || t('studio.noDescription')}</p><span className={`studio-badge${draft.savedWorld ? ' studio-badge--success' : ''}`}>{t(draft.savedWorld ? 'studio.savedRealm' : draft.source ? 'studio.revisionDraft' : 'studio.draft')}</span></div><div className="studio-world-row__meta"><time dateTime={draft.updatedAt} title={new Date(draft.updatedAt).toLocaleString(i18n.language)}>{dateLabel(draft.updatedAt, i18n.language)}</time></div><ChevronRight size={18} aria-hidden="true" /></Link>)}
      </> : <>
        {query.isLoading && <div className="studio-library-loading" role="status"><span>{t('studio.loadingWorlds')}</span><LoadingSkeleton lines={6} /></div>}
        {query.isError && <div role="alert"><LibraryState icon={<CloudOff size={30} strokeWidth={1.4} />} title={t('studio.worldsUnavailable')} description={t('studio.worldsUnavailableHint')}>
          <Button tone="primary" loading={query.isFetching} disabled={query.isFetching} onClick={() => void query.refetch()} leadingIcon={<RefreshCw size={15} />}>{t('studio.retry')}</Button><Link className="studio-secondary-link" to="/worlds?tab=drafts">{t('studio.goToDrafts')}<ArrowRight size={15} aria-hidden="true" /></Link>
          {errorDetail && <details className="studio-library-error"><summary>{t('studio.details')}</summary><pre>{errorDetail}</pre></details>}
        </LibraryState></div>}
        {query.isSuccess && worlds.map(world => <Link className="studio-world-row" to={`/worlds/${encodeURIComponent(world.id)}`} key={world.id}><WorldMark name={world.core.identity.name} /><div className="studio-world-row__copy"><h3>{world.core.identity.name}</h3><p>{world.core.identity.summary || t('studio.noDescription')}</p><div className="studio-row-labels"><span className="studio-badge">{t(`studio.${world.visibility}`)}</span>{world.core.identity.genre && <span className="studio-row-genre">{world.core.identity.genre}</span>}</div></div><div className="studio-world-row__meta"><time dateTime={world.updatedAt} title={new Date(world.updatedAt).toLocaleString(i18n.language)}>{dateLabel(world.updatedAt, i18n.language)}</time></div><ChevronRight size={18} aria-hidden="true" /></Link>)}
      </>}
      {ready && shown === 0 && (filtered ? <LibraryState icon={<Search size={28} strokeWidth={1.4} />} title={t(draftsTab ? 'studio.noDraftMatch' : 'studio.noMatch')} description={t('studio.noMatchHint')}><Button tone="secondary" onClick={clearFilters}>{t('studio.resetFilters')}</Button></LibraryState> : <LibraryState icon={draftsTab ? <FilePenLine size={30} strokeWidth={1.4} /> : <BookOpen size={30} strokeWidth={1.4} />} title={t(draftsTab ? 'studio.emptyDrafts' : 'studio.emptyWorlds')} description={t(draftsTab ? 'studio.emptyDraftsHint' : 'studio.emptyHint')}><span className="studio-creation-steps">{t('studio.creationSteps')}</span></LibraryState>)}
      {!draftsTab && query.isSuccess && <footer className="studio-library-footer"><p>{t('studio.limit')}</p>{total === 0 && <Button size="sm" tone="ghost" loading={query.isFetching} disabled={query.isFetching} onClick={() => void query.refetch()} leadingIcon={<RefreshCw size={14} />}>{t('studio.refresh')}</Button>}</footer>}
    </section>
  </div>;
}

export function CreatorWorldCreatePage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const fromDrafts = params.get('from') === 'drafts';
  const { loaded, error } = useDraftLibrary();
  return <div className="studio-page studio-new-world"><Link className="studio-back" to={fromDrafts ? '/worlds?tab=drafts' : '/worlds'}><ArrowLeft size={15} aria-hidden="true" />{t(fromDrafts ? 'studio.backToDrafts' : 'studio.back')}</Link><header className="studio-page-title"><div><h1>{t('studio.new')}</h1><p>{t('studio.createHint')}</p></div></header><DraftStorageNotice />{!loaded && !error && <p role="status" className="studio-help">{t('studio.loadingDrafts')}</p>}<WorldIdeaComposer disabled={!loaded} /></div>;
}
