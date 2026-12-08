import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { Link, matchPath, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BookOpen, FilePenLine, Settings2 } from 'lucide-react';
import { AmbientBackground } from '@nimiplatform/kit/ui';
import { startStudioWindowDrag } from '../bridge/window-drag.js';
import { LanguageSwitcher } from './language-switcher.js';

const MACOS_TRAFFIC_LIGHT_SAFE_ZONE_PX = 84;
const TITLEBAR_INTERACTIVE_SELECTOR = [
  '[data-titlebar-interactive="true"]',
  'nimi-status-pill',
  'nimi-model-pill',
  'a',
  'button',
  'input',
  'select',
  'textarea',
  '[role="button"]',
  '[tabindex]',
].join(',');

const navItems = [
  { to: '/worlds', labelKey: 'studio.library', Icon: BookOpen },
  { to: '/worlds?tab=drafts', labelKey: 'studio.drafts', Icon: FilePenLine },
] as const;

function SidebarItem({
  to,
  label,
  children,
}: {
  to: string;
  label: string;
  children: ReactNode;
}) {
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  const inDrafts = matchPath('/drafts/:draftId', pathname)
    || (matchPath('/worlds', pathname) && params.get('tab') === 'drafts')
    || (matchPath('/worlds/new', pathname) && params.get('from') === 'drafts');
  const current = inDrafts ? '/worlds?tab=drafts' : matchPath('/worlds/*', pathname) ? '/worlds' : pathname;
  const isCurrent = to === current;
  return (
    <Link
      to={to}
      aria-current={isCurrent ? 'page' : undefined}
      data-titlebar-interactive="true"
      aria-label={label}
      title={label}
      className={isCurrent ? 'ras-sidebar__item ras-sidebar__item--active' : 'ras-sidebar__item'}
    >
      {children}
      <span>{label}</span>
    </Link>
  );
}

export function ShellLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const isTitlebarInteractiveTarget = (target: EventTarget | null) =>
    target instanceof Element && target.closest(TITLEBAR_INTERACTIVE_SELECTOR) !== null;

  const handleTitlebarMouseDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if (event.detail > 1) return;
    if (event.clientX < MACOS_TRAFFIC_LIGHT_SAFE_ZONE_PX) return;
    if (isTitlebarInteractiveTarget(event.target)) return;
    void startStudioWindowDrag();
  };

  return (
    <AmbientBackground variant="minimal" className="ras-shell">
      <div className="ras-topbar" onMouseDown={handleTitlebarMouseDown}>
        <div className="ras-topbar__inner">
          <span className="ras-topbar__title">{t('app.name')}</span>
          <div className="ras-topbar__right" data-titlebar-interactive="true">
            <nimi-model-pill slot-id="main" />
            <LanguageSwitcher />
            <nimi-status-pill variant="compact" align="end" />
          </div>
        </div>
      </div>

      <div className="ras-shell__body">
        <aside className="ras-sidebar">
          <div className="ras-sidebar__logo">
            <div className="ras-sidebar__logo-mark" aria-label={t('app.name')}>
              <BookOpen size={24} strokeWidth={1.5} />
            </div>
            <div className="ras-sidebar__brand"><strong>{t('studio.brand')}</strong><span>{t('studio.byNimi')}</span></div>
          </div>
          <nav className="ras-sidebar__nav" aria-label={t('shell.navigationAria')}>
            {navItems.map((item) => {
              const label = t(item.labelKey);
              return (
                <SidebarItem key={item.to} to={item.to} label={label}>
                  <item.Icon size={19} strokeWidth={1.8} />
                </SidebarItem>
              );
            })}
          </nav>
          <div className="ras-sidebar__bottom"><SidebarItem to="/settings/ai" label={t('studio.models')}><Settings2 size={18} /></SidebarItem></div>
        </aside>

        <main
          className="ras-main"
          onMouseDown={(event) => {
            if (event.button !== 0) return;
            if (event.detail > 1) return;
            const rect = event.currentTarget.getBoundingClientRect();
            if (event.clientY - rect.top > 40) return;
            if (event.clientX < MACOS_TRAFFIC_LIGHT_SAFE_ZONE_PX) return;
            if (isTitlebarInteractiveTarget(event.target)) return;
            void startStudioWindowDrag();
          }}
          data-testid="shell-main-drag-region"
        >
          {children}
        </main>
      </div>
    </AmbientBackground>
  );
}
