import {
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { Outlet, useHref, useLinkClickHandler, useLocation } from 'react-router-dom';
import { GroupLabel, Icon, IconButton, NavRow, Popover, type NavRowProps } from 'arc-frontend/react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { BoardMobileShellProvider } from '../context/BoardMobileShellContext';
import { ThemeToggle } from './ThemeToggle';
import { PwaControls } from './PwaControls';
import { OfflineBanner } from './OfflineBanner';
import { ChatProvider } from '../context/ChatContext';
import { SmartCopyBasketProvider } from '../context/SmartCopyBasketContext';
import { ChatWidget } from './ChatWidget';
import { MobileBoardFab } from './MobileBoardFab';
import { SmartCopyBasketTray } from './SmartCopyBasketTray';
import { entityAccentStyle, useWorkspaceAccent } from './WorkspaceChrome';
import {
  PageTitleSetterContext,
  useDocumentChrome,
} from '../hooks/useDocumentChrome';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { useNewsCount } from '../hooks/useNewsCount';
import { useProjectStates } from '../hooks/useProjectStates';
import { isBoardShellPath, isTightPagePath } from '../lib/board/boardShellPath';
import {
  isLinkActive,
  visibleNav,
  type NavGroupEntry,
  type NavLinkEntry,
} from '../lib/nav/primaryNav';

/** A NavRow that the router opens. */
function RouteRow({ to, onNavigate, ...row }: NavRowProps & { to: string; onNavigate?: () => void }) {
  const open = useLinkClickHandler<HTMLAnchorElement>(to);
  return (
    <NavRow
      {...row}
      href={useHref(to)}
      onClick={(event) => {
        onNavigate?.();
        open(event as ReactMouseEvent<HTMLAnchorElement>);
      }}
    />
  );
}

/** Agent models is each person's own choice; the other settings are for administrators. */
const SETTINGS_LINKS = [
  { category: 'AI', to: '/settings/agent-models', label: 'Agent models', everyone: true },
  { category: 'AI', to: '/settings/chatbot', label: 'Chatbot' },
  { category: 'AI', to: '/settings/chatbot/testing', label: 'Testing' },
  { category: 'AI', to: '/settings/mcp-tools', label: 'MCP Tools' },
  { category: 'System', to: '/settings/storage', label: 'Storage' },
  { category: 'System', to: '/settings/seo', label: 'SEO' },
] as const;

function SettingsFlyout({
  pathname,
  isAdmin,
  onNavigate,
}: {
  pathname: string;
  isAdmin: boolean;
  onNavigate?: () => void;
}) {
  const shown = SETTINGS_LINKS.filter((item) => isAdmin || 'everyone' in item);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLElement>(null);
  const menuId = useId();

  function choose() {
    setOpen(false);
    onNavigate?.();
  }

  return (
    <div className="sidebar-settings-flyout">
      <NavRow
        ref={triggerRef}
        icon="settings"
        label="Settings"
        selected={pathname.startsWith('/settings')}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="chevron-right" />
      </NavRow>

      {open ? (
        // arc-work-area: the page's colors again, on top of the navy frame.
        <Popover
          id={menuId}
          label="Settings"
          className="arc-work-area sidebar-settings-menu"
          anchor={triggerRef}
          placement="right"
          align="end"
          onClose={() => setOpen(false)}
        >
          {[...new Set(shown.map((item) => item.category))].map((category) => (
            <div key={category}>
              <GroupLabel text={category} />
              {shown.filter((item) => item.category === category).map((item) => (
                <RouteRow
                  key={item.to}
                  to={item.to}
                  label={item.label}
                  selected={pathname === item.to}
                  onNavigate={choose}
                />
              ))}
            </div>
          ))}
        </Popover>
      ) : null}
    </div>
  );
}

/** Flat destination list + account footer. Desktop sidebar and phone Navigate share it. */
function SidebarBody({
  pathname,
  isAdmin,
  logout,
  onNavigate,
}: {
  pathname: string;
  isAdmin: boolean;
  logout: () => void;
  onNavigate?: () => void;
}) {
  const sectionId = useId();
  const projectStates = useProjectStates();
  const newsCount = useNewsCount();
  const entries = visibleNav(isAdmin, Boolean(projectStates?.some((row) => row.goalsSince)));
  const { currentProjectId, currentOrgId } = useWorkspace();
  const links = entries.filter((entry): entry is NavLinkEntry => entry.kind === 'link');
  const groups = entries.filter((entry): entry is NavGroupEntry => entry.kind === 'group');
  const row = (entry: NavLinkEntry, to = entry.to) => (
    <RouteRow
      key={entry.to}
      to={to}
      icon={entry.icon}
      label={entry.label}
      selected={isLinkActive(entry, pathname)}
      onNavigate={onNavigate}
      {...(entry.to === '/news' && newsCount > 0
        ? { count: newsCount, attention: true, 'aria-label': `News, ${newsCount} new` }
        : null)}
    />
  );

  return (
    <>
      <nav className="sidebar-primary-nav" aria-label="Main navigation">
        <div className="sidebar-nav-section">{links.map((entry) => row(entry))}</div>
        {groups.map((group) => (
          <div
            key={group.id}
            className="sidebar-nav-section"
            role="group"
            aria-labelledby={`${sectionId}-${group.id}`}
          >
            <GroupLabel id={`${sectionId}-${group.id}`} text={group.label} />
            {group.children.map((child) =>
              row(
                child,
                child.to === '/workflows' && currentOrgId && currentProjectId
                  ? `/organizations/${currentOrgId}/projects/${currentProjectId}/workflows`
                  : undefined,
              ),
            )}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        <SettingsFlyout pathname={pathname} isAdmin={isAdmin} onNavigate={onNavigate} />
        <ThemeToggle />
        <PwaControls />
        <NavRow icon="logout" label="Logout" tone="danger" onClick={logout} />
      </div>
    </>
  );
}

function SidebarBrand() {
  return (
    <p className="sidebar-brand notranslate" translate="no">
      <Icon name="brand" />
      Arc Todo
    </p>
  );
}

export function Layout({ tightPage = false }: { tightPage?: boolean }) {
  const [pageTitle, setPageTitle] = useState<string | null>(null);
  useDocumentChrome(pageTitle);
  const { logout, isAdmin } = useAuth();
  const { color: workspaceColor } = useWorkspaceAccent();
  const location = useLocation();
  const isMobileShell = useMediaQuery(SHELL_MOBILE_QUERY);
  const newsCount = useNewsCount();
  const navigateRef = useRef<HTMLDialogElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const focusMainOnRoute = useRef(false);
  const [navigateOpen, setNavigateOpen] = useState(false);
  const isBoardShell = isBoardShellPath(location.pathname);
  const isTightPage =
    tightPage ||
    isTightPagePath(location.pathname) ||
    location.pathname === '/analytics' ||
    location.pathname === '/metrics' ||
    location.pathname === '/admin/users';

  useEffect(() => {
    if (navigateOpen) closeRef.current?.focus();
  }, [navigateOpen]);

  useEffect(() => {
    // The board and page shells remount <main>; focus the new one after Navigate.
    if (!focusMainOnRoute.current) return;
    focusMainOnRoute.current = false;
    document.getElementById('app-main')?.focus();
  }, [location.pathname]);

  function openNavigate() {
    navigateRef.current?.showModal();
    setNavigateOpen(true);
  }

  function closeNavigate(returnFocusTo: HTMLElement | null) {
    navigateRef.current?.close();
    setNavigateOpen(false);
    returnFocusTo?.focus();
  }

  function navigateFromMenu() {
    focusMainOnRoute.current = true;
    closeNavigate(document.getElementById('app-main'));
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#app-main">
        Skip to main content
      </a>
      <div className="app-body">
        {isMobileShell ? null : (
          <aside
            className={`arc-frame sidebar${workspaceColor ? ' has-accent' : ''}`}
            style={entityAccentStyle(workspaceColor)}
          >
            <div className="sidebar-header">
              <SidebarBrand />
            </div>
            <SidebarBody
              pathname={location.pathname}
              isAdmin={isAdmin}
              logout={logout}
            />
          </aside>
        )}

        {isMobileShell ? (
          // arc-frontend-allow: a full-screen navy menu with the brand in its header, which Dialog has no slot for
          <dialog
            ref={navigateRef}
            className="app-navigate"
            aria-label="Navigate"
            onClose={() => setNavigateOpen(false)}
            onCancel={(event) => {
              event.preventDefault();
              closeNavigate(menuRef.current);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || event.defaultPrevented) return;
              event.preventDefault();
              closeNavigate(menuRef.current);
            }}
          >
            {navigateOpen ? (
              <div className="arc-frame sidebar app-navigate-panel">
                <div className="sidebar-header">
                  <SidebarBrand />
                  <IconButton
                    ref={closeRef}
                    icon="close"
                    label="Close menu"
                    variant="quiet"
                    onClick={() => closeNavigate(menuRef.current)}
                  />
                </div>
                <SidebarBody
                  pathname={location.pathname}
                  isAdmin={isAdmin}
                  logout={logout}
                  onNavigate={navigateFromMenu}
                />
              </div>
            ) : null}
          </dialog>
        ) : null}

        <ChatProvider>
          <BoardMobileShellProvider>
            <SmartCopyBasketProvider>
              <div
                className={`content-area${isBoardShell ? ' is-board-page' : isTightPage ? ' is-tight-page' : ''}`}
                key={isBoardShell ? 'board-shell' : 'page-shell'}
              >
                {isMobileShell ? (
                  <>
                    <IconButton
                      ref={menuRef}
                      icon="menu"
                      label={newsCount > 0 ? `Open menu, ${newsCount} new in News` : 'Open menu'}
                      className="shell-menu-btn"
                      aria-haspopup="dialog"
                      aria-expanded={navigateOpen}
                      onClick={openNavigate}
                    />
                    {newsCount > 0 ? (
                      <span className="shell-menu-count" aria-hidden="true">
                        {newsCount > 99 ? '99+' : newsCount}
                      </span>
                    ) : null}
                  </>
                ) : null}
                <OfflineBanner />
                <main
                  id="app-main"
                  tabIndex={-1}
                  className={`app-main${isBoardShell ? ' is-board-page' : ''}`}
                >
                  <PageTitleSetterContext.Provider value={setPageTitle}>
                    <Outlet />
                  </PageTitleSetterContext.Provider>
                </main>
              </div>

              <SmartCopyBasketTray />
              <ChatWidget />
              <MobileBoardFab />
            </SmartCopyBasketProvider>
          </BoardMobileShellProvider>
        </ChatProvider>
      </div>
    </div>
  );
}
