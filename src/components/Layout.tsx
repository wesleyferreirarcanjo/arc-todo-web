import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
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
import { isBoardShellPath, isTightPagePath } from '../lib/board/boardShellPath';
import {
  isLinkActive,
  visibleNav,
  type NavGroupEntry,
  type NavLinkEntry,
} from '../lib/nav/primaryNav';
import {
  CaretRightIcon,
  CloseIcon,
  ConfigIcon,
  DiagramsIcon,
  LogoutIcon,
  MenuIcon,
} from './icons';

function SidebarNavLink({
  entry,
  pathname,
  onNavigate,
}: {
  entry: NavLinkEntry;
  pathname: string;
  onNavigate?: () => void;
}) {
  const Icon = entry.icon;
  const active = isLinkActive(entry, pathname);
  // Link, not NavLink: project hubs (e.g. /organizations/:o/projects/:p/diagrams)
  // mark Diagrams current through `entry.active`, which NavLink cannot express.
  return (
    <Link
      to={entry.to}
      aria-current={active ? 'page' : undefined}
      className={active ? 'sidebar-nav-link active' : 'sidebar-nav-link'}
      onClick={onNavigate}
    >
      <Icon className="sidebar-nav-icon" />
      <span className="sidebar-nav-label">{entry.label}</span>
    </Link>
  );
}

const SETTINGS_LINKS = [
  { category: 'AI', to: '/settings/chatbot', label: 'Chatbot', end: true },
  { category: 'AI', to: '/settings/chatbot/testing', label: 'Testing' },
  { category: 'AI', to: '/settings/mcp-tools', label: 'MCP Tools' },
  { category: 'System', to: '/settings/storage', label: 'Storage' },
  { category: 'System', to: '/settings/seo', label: 'SEO' },
] as const;

type MenuPlacement = { left: number; bottom: number };

/** Desktop: open beside the navy frame, bottom-aligned with the trigger, kept on screen. */
function placeBesideSidebar(trigger: HTMLElement): MenuPlacement {
  const frame = trigger.closest('.sidebar') ?? trigger;
  const gap = 8;
  return {
    left: frame.getBoundingClientRect().right + gap,
    bottom: Math.max(gap, window.innerHeight - trigger.getBoundingClientRect().bottom),
  };
}

function SettingsFlyout({
  active,
  beside = false,
  onNavigate,
}: {
  active: boolean;
  /** Desktop sidebar: fixed beside the frame so the sidebar's scroll box cannot clip it. */
  beside?: boolean;
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<MenuPlacement | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    // ponytail: a fixed menu does not follow its trigger, so it closes on resize or
    // sidebar scroll instead of re-measuring. Re-place it here if that ever feels abrupt.
    const close = () => setOpen(false);
    const scroller = beside ? rootRef.current?.closest('.sidebar') : null;
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('resize', close);
    scroller?.addEventListener('scroll', close);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('resize', close);
      scroller?.removeEventListener('scroll', close);
    };
  }, [open, beside]);

  function toggle() {
    if (!open && beside && triggerRef.current) {
      setPlacement(placeBesideSidebar(triggerRef.current));
    }
    setOpen((value) => !value);
  }

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (open && !(next instanceof Node && event.currentTarget.contains(next))) {
      setOpen(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Escape' || !open) return;
    // Keep the Escape here so an enclosing Navigate dialog stays open.
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
    triggerRef.current?.focus();
  }

  function choose() {
    setOpen(false);
    onNavigate?.();
  }

  let lastCategory = '';
  return (
    <div
      className="sidebar-settings-flyout"
      ref={rootRef}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    >
      <button
        type="button"
        ref={triggerRef}
        className={`sidebar-nav-link${active ? ' active' : ''}`}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={toggle}
      >
        <ConfigIcon className="sidebar-nav-icon" />
        <span className="sidebar-nav-label">Settings</span>
        <CaretRightIcon className="sidebar-nav-icon sidebar-settings-chevron" />
      </button>

      {open ? (
        <div
          className={`sidebar-settings-menu${beside ? ' is-beside' : ''}`}
          id={menuId}
          style={beside && placement ? placement : undefined}
        >
          {SETTINGS_LINKS.map((item) => {
            const heading =
              item.category !== lastCategory ? (
                <p className="sidebar-settings-category">{item.category}</p>
              ) : null;
            lastCategory = item.category;
            return (
              <div key={item.to} className="sidebar-settings-entry">
                {heading}
                <NavLink
                  to={item.to}
                  end={'end' in item ? item.end : undefined}
                  className={({ isActive }) =>
                    isActive ? 'sidebar-settings-menu-item active' : 'sidebar-settings-menu-item'
                  }
                  onClick={choose}
                >
                  {item.label}
                </NavLink>
              </div>
            );
          })}
        </div>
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
  const entries = visibleNav(isAdmin);
  const { currentProjectId, currentOrgId } = useWorkspace();
  const links = entries.filter((entry): entry is NavLinkEntry => entry.kind === 'link');
  const groups = entries.filter((entry): entry is NavGroupEntry => entry.kind === 'group');

  return (
    <>
      <nav className="sidebar-primary-nav" aria-label="Main navigation">
        <div className="sidebar-nav-section">
          {links.map((entry) => (
            <SidebarNavLink
              key={entry.to}
              entry={entry}
              pathname={pathname}
              onNavigate={onNavigate}
            />
          ))}
        </div>
        {groups.map((group) => (
          <div
            key={group.id}
            className="sidebar-nav-section"
            role="group"
            aria-labelledby={`${sectionId}-${group.id}`}
          >
            <p className="sidebar-nav-section-label" id={`${sectionId}-${group.id}`}>
              {group.label}
            </p>
            {group.children.map((child) => (
              <SidebarNavLink
                key={child.to}
                entry={child}
                pathname={pathname}
                onNavigate={onNavigate}
              />
            ))}
            {group.id === 'make' && currentProjectId && currentOrgId && (
              <SidebarNavLink
                entry={{
                  kind: 'link', label: 'Workflows', icon: DiagramsIcon,
                  to: `/organizations/${currentOrgId}/projects/${currentProjectId}/workflows`,
                }}
                pathname={pathname}
                onNavigate={onNavigate}
              />
            )}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        {isAdmin ? (
          <SettingsFlyout
            active={pathname.startsWith('/settings')}
            beside={!onNavigate}
            onNavigate={onNavigate}
          />
        ) : null}
        <ThemeToggle variant="sidebar" />
        <PwaControls />
        <button
          type="button"
          className="sidebar-nav-link sidebar-logout-btn"
          onClick={logout}
        >
          <LogoutIcon className="sidebar-nav-icon" />
          <span className="sidebar-nav-label">Logout</span>
        </button>
      </div>
    </>
  );
}

export function Layout({ tightPage = false }: { tightPage?: boolean }) {
  const [pageTitle, setPageTitle] = useState<string | null>(null);
  useDocumentChrome(pageTitle);
  const { logout, isAdmin } = useAuth();
  const { color: workspaceColor } = useWorkspaceAccent();
  const location = useLocation();
  const isMobileShell = useMediaQuery(SHELL_MOBILE_QUERY);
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
            className={`sidebar${workspaceColor ? ' has-accent' : ''}`}
            style={entityAccentStyle(workspaceColor)}
          >
            <div className="sidebar-header">
              <p className="sidebar-brand notranslate" translate="no">
                Arc Todo
              </p>
            </div>
            <SidebarBody
              pathname={location.pathname}
              isAdmin={isAdmin}
              logout={logout}
            />
          </aside>
        )}

        {isMobileShell ? (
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
              <div className="sidebar app-navigate-panel">
                <div className="sidebar-header">
                  <p className="sidebar-brand notranslate" translate="no">
                    Arc Todo
                  </p>
                  <button
                    type="button"
                    ref={closeRef}
                    className="icon-btn icon-btn-quiet"
                    aria-label="Close menu"
                    onClick={() => closeNavigate(menuRef.current)}
                  >
                    <CloseIcon className="icon-btn-glyph" />
                  </button>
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
                  <button
                    type="button"
                    ref={menuRef}
                    className="icon-btn shell-menu-btn"
                    aria-label="Open menu"
                    aria-haspopup="dialog"
                    aria-expanded={navigateOpen}
                    onClick={openNavigate}
                  >
                    <MenuIcon className="icon-btn-glyph" />
                  </button>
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
