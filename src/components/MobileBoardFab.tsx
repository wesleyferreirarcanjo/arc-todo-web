import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBoardMobileShell } from '../context/BoardMobileShellContext';
import { useChat } from '../context/ChatContext';
import { useTheme } from '../context/ThemeContext';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { vibrateSafe } from '../lib/ui/haptics';
import {
  isBoardShellPath,
  isNamesSessionPath,
} from '../lib/board/boardShellPath';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { MobileQuickCreateSheet } from './MobileQuickCreateSheet';
import { BoardStatusTabs } from './BoardStatusTabs';
import { IosHapticHit } from './IosHapticHit';
import {
  primaryNav,
  type NavGroupId,
  type NavLinkEntry,
} from '../lib/nav/primaryNav';
import { Icon, Pressable } from 'arc-frontend/react';

type DialLevel = 'main' | 'nav' | 'settings' | NavGroupId;

type DialAction = {
  id: string;
  label: string;
  icon: ReactNode;
  danger?: boolean;
  onClick: () => void;
};

function DialActionButton({
  action,
  labeled = false,
}: {
  action: DialAction;
  labeled?: boolean;
}) {
  return (
    <div className="mobile-board-fab-dial-slot">
      <Pressable
        role="menuitem"
        aria-label={labeled ? undefined : action.label}
        title={action.label}
        className={`mobile-board-fab-dial-item ios-haptic-host${
          action.danger ? ' is-danger' : ''
        }${labeled ? ' is-labeled' : ''}`}
        onClick={action.onClick}
      >
        {action.icon}
        {labeled ? (
          <span className="mobile-board-fab-dial-label">{action.label}</span>
        ) : null}
        <IosHapticHit />
      </Pressable>
    </div>
  );
}

export function MobileBoardFab() {
  const isMobileShell = useMediaQuery(SHELL_MOBILE_QUERY);
  const location = useLocation();
  const navigate = useNavigate();
  const isBoardShell = isBoardShellPath(location.pathname);
  const isNamesSession = isNamesSessionPath(location.pathname);
  const { logout, isAdmin } = useAuth();
  const { setChatOpen } = useChat();
  const { theme, toggleTheme } = useTheme();
  const { canInstall, install, isIos, isStandalone } = usePwaInstall();
  const { optedIn, enable, disable, loading: pushLoading, needsYou, changeNeedsYou } = usePushNotifications();
  const { actions, statusTabs, modeTabs } = useBoardMobileShell();
  const reducedMotion = useReducedMotion();
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialLevel, setDialLevel] = useState<DialLevel>('main');
  const [createOpen, setCreateOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) {
      setDialLevel('main');
    }
  }, [menuOpen]);

  useEffect(() => {
    setMenuOpen(false);
    setCreateOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (dialLevel !== 'main') {
          setDialLevel('main');
          return;
        }
        setMenuOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen, dialLevel]);

  const mainActions = useMemo((): DialAction[] => {
    // Logout stays index 0 so column-reverse paints it closest to +.
    // All tasks is index 1 so it paints just above Logout.
    // Do not flip `.mobile-board-fab-dial` flex-direction.
    const items: DialAction[] = [
      {
        id: 'logout',
        label: 'Logout',
        icon: <Icon name="logout" className="mobile-board-fab-glyph" />,
        danger: true,
        onClick: () => {
          setMenuOpen(false);
          logout();
        },
      },
    ];
    const allTasks = primaryNav.find(
      (entry): entry is NavLinkEntry =>
        entry.kind === 'link' && entry.isolated === true,
    );
    if (allTasks) {
      items.push({
        id: 'board',
        label: allTasks.label,
        icon: <Icon name={allTasks.icon} />,
        onClick: () => {
          setMenuOpen(false);
          navigate(allTasks.to);
        },
      });
    }
    items.push({
      id: 'navigate',
      label: 'Navigate',
      icon: <Icon name="navigate" />,
      onClick: () => setDialLevel('nav'),
    });
    if (actions?.openFilters) {
      items.push({
        id: 'filter',
        label: 'Filter',
        icon: <Icon name="filter" />,
        onClick: () => {
          setMenuOpen(false);
          actions.openFilters();
        },
      });
    }
    if (isBoardShell && actions) {
      items.push({
        id: 'new-task',
        label: 'New task',
        icon: <Icon name="plus" />,
        onClick: () => {
          setMenuOpen(false);
          setCreateOpen(true);
        },
      });
    }
    items.push({
      id: 'chatbot',
      label: 'Chatbot',
      icon: <Icon name="chat" />,
      onClick: () => {
        setMenuOpen(false);
        setChatOpen(true);
      },
    });
    items.push({
      id: 'theme',
      label: theme === 'dark' ? 'Light theme' : 'Dark theme',
      icon: theme === 'dark' ? <Icon name="sun" /> : <Icon name="moon" />,
      onClick: () => {
        toggleTheme();
        setMenuOpen(false);
      },
    });
    if (canInstall || (isIos && !isStandalone)) {
      items.push({
        id: 'install',
        label: 'Install app',
        icon: <Icon name="install" />,
        onClick: () => {
          setMenuOpen(false);
          if (canInstall) {
            void install();
            return;
          }
          window.alert(
            'To install Arc Todo on iOS: tap Share, then Add to Home Screen.',
          );
        },
      });
    }
    items.push({
      id: 'notifications',
      label: optedIn ? 'Disable notifications' : 'Enable notifications',
      icon: <Icon name="bell" />,
      onClick: () => {
        if (pushLoading) return;
        setMenuOpen(false);
        void (optedIn ? disable() : enable()).catch(() => {
          // Keep dial closed; errors stay in hook state.
        });
      },
    });
    if (optedIn) {
      items.push({
        id: 'needs-you',
        label: needsYou ? 'Turn needs you alerts off' : 'Turn needs you alerts on',
        icon: <Icon name="bell" />,
        onClick: () => {
          setMenuOpen(false);
          void changeNeedsYou(!needsYou);
        },
      });
    }
    if (isAdmin) {
      items.push({
        id: 'settings',
        label: 'Settings',
        icon: <Icon name="settings" />,
        onClick: () => setDialLevel('settings'),
      });
    }
    return items;
  }, [
    actions,
    canInstall,
    changeNeedsYou,
    needsYou,
    disable,
    enable,
    install,
    isAdmin,
    isBoardShell,
    isIos,
    isStandalone,
    logout,
    navigate,
    optedIn,
    pushLoading,
    setChatOpen,
    theme,
    toggleTheme,
  ]);

  const navLevels = useMemo(() => {
    const go = (path: string) => {
      setMenuOpen(false);
      navigate(path);
    };
    const back = (level: DialLevel): DialAction => ({
      id: 'nav-back',
      label: 'Back',
      icon: <Icon name="arrow-left" />,
      onClick: () => setDialLevel(level),
    });
    const linkAction = (entry: NavLinkEntry): DialAction => {
      return {
        id: `nav-${entry.to}`,
        label: entry.label,
        icon: <Icon name={entry.icon} />,
        onClick: () => go(entry.to),
      };
    };
    const nav: DialAction[] = [back('main')];
    const groups: Partial<Record<NavGroupId, DialAction[]>> = {};
    for (const entry of primaryNav) {
      if (entry.adminOnly && !isAdmin) continue;
      if (entry.kind === 'link') {
        if (entry.isolated) continue;
        nav.push(linkAction(entry));
        continue;
      }
      nav.push({
        id: `nav-${entry.id}`,
        label: entry.label,
        icon: <Icon name={entry.icon} />,
        onClick: () => setDialLevel(entry.id),
      });
      groups[entry.id] = [
        back('nav'),
        ...entry.children
          .filter((child) => !child.adminOnly || isAdmin)
          .map(linkAction),
      ];
    }
    return { nav, groups };
  }, [isAdmin, navigate]);

  const settingsActions = useMemo((): DialAction[] => {
    return [
      {
        id: 'back',
        label: 'Back',
        icon: <Icon name="arrow-left" />,
        onClick: () => setDialLevel('main'),
      },
      {
        id: 'settings-chatbot',
        label: 'Chatbot settings',
        icon: <Icon name="chat" />,
        onClick: () => {
          setMenuOpen(false);
          navigate('/settings/chatbot');
        },
      },
      {
        id: 'settings-chatbot-testing',
        label: 'Chatbot testing',
        icon: <Icon name="flask" />,
        onClick: () => {
          setMenuOpen(false);
          navigate('/settings/chatbot/testing');
        },
      },
      {
        id: 'settings-mcp',
        label: 'MCP Tools',
        icon: <Icon name="mcp" />,
        onClick: () => {
          setMenuOpen(false);
          navigate('/settings/mcp-tools');
        },
      },
      {
        id: 'settings-storage',
        label: 'Storage',
        icon: <Icon name="storage" />,
        onClick: () => {
          setMenuOpen(false);
          navigate('/settings/storage');
        },
      },
      {
        id: 'settings-seo',
        label: 'SEO',
        icon: <Icon name="seo" />,
        onClick: () => {
          setMenuOpen(false);
          navigate('/settings/seo');
        },
      },
    ];
  }, [navigate]);

  if (!isMobileShell) {
    return null;
  }

  const visibleStatusTabs = isBoardShell ? statusTabs : null;
  const visibleModeTabs = isNamesSession || location.pathname === '/goals' ? modeTabs : null;
  const hasBarTabs = Boolean(visibleStatusTabs || visibleModeTabs);
  const isListLevel =
    dialLevel === 'nav' ||
    dialLevel === 'make' ||
    dialLevel === 'devices' ||
    dialLevel === 'operate';
  const dialActions =
    dialLevel === 'nav'
      ? navLevels.nav
      : dialLevel === 'settings'
        ? settingsActions
        : dialLevel === 'make' || dialLevel === 'devices' || dialLevel === 'operate'
          ? navLevels.groups[dialLevel] ?? []
          : mainActions;
  const dialKey = dialLevel;
  const dialAriaLabel =
    dialLevel === 'nav'
      ? 'Main navigation'
      : dialLevel === 'make'
        ? 'Make'
        : dialLevel === 'devices'
          ? 'Devices'
          : dialLevel === 'operate'
            ? 'Operate'
            : dialLevel === 'settings'
              ? 'Settings actions'
              : 'Board actions';

  return (
    <>
      <div
        className={`mobile-bottom-app-bar${
          visibleStatusTabs ? ' has-status-tabs' : ''
        }${visibleModeTabs ? ' has-mode-tabs' : ''}`}
        aria-hidden="false"
      >
        <div className="mobile-bottom-app-bar-surface">
          {visibleStatusTabs ? (
            <BoardStatusTabs
              columns={visibleStatusTabs.columns}
              activeStatus={visibleStatusTabs.activeStatus}
              counts={visibleStatusTabs.counts}
              onChange={visibleStatusTabs.onChange}
            />
          ) : null}
          {visibleModeTabs ? (
            <nav
              className="board-status-tabs"
              aria-label={visibleModeTabs.ariaLabel}
            >
              {visibleModeTabs.items.map((item) => {
                const current = item.id === visibleModeTabs.activeId;
                return (
                  <Pressable
                    key={item.id}
                    className={`board-status-tab${current ? ' is-active' : ''}`}
                    aria-current={current ? 'true' : undefined}
                    data-guide={item.guide}
                    onClick={() => visibleModeTabs.onChange(item.id)}
                  >
                    {item.label}
                    {item.count != null ? (
                      <span className="board-status-tab-count">{item.count}</span>
                    ) : null}
                  </Pressable>
                );
              })}
            </nav>
          ) : null}
        </div>
      </div>

      {/* Sibling of the bar so open dial never grows bar height/background. */}
      <div
        ref={rootRef}
        className={`mobile-board-fab${menuOpen ? ' is-open' : ''}${
          hasBarTabs ? ' has-status-tabs' : ''
        }${visibleModeTabs ? ' has-mode-tabs' : ''}`}
      >
        <div
          className={`mobile-board-fab-dial${isListLevel ? ' is-nav-list' : ''}`}
          role="menu"
          aria-label={dialAriaLabel}
        >
          {menuOpen
            ? dialActions.map((action) => (
                <DialActionButton
                  key={`${dialKey}-${action.id}`}
                  action={action}
                  labeled={isListLevel}
                />
              ))
            : null}
        </div>

        <motion.button
          type="button"
          className="mobile-board-fab-button ios-haptic-host"
          aria-label={menuOpen ? 'Close actions' : 'Open actions'}
          aria-expanded={menuOpen}
          onClick={() => {
            vibrateSafe(10);
            setMenuOpen((open) => !open);
          }}
          animate={reducedMotion ? undefined : { rotate: menuOpen ? 45 : 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 22 }}
        >
          <span className="mobile-board-fab-icon" aria-hidden="true">
            <Icon name="plus" className="mobile-board-fab-glyph" />
          </span>
          <IosHapticHit />
        </motion.button>
      </div>

      {isBoardShell && actions ? (
        <MobileQuickCreateSheet
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreated={actions.onCreated}
          scope={actions.scope}
        />
      ) : null}
    </>
  );
}
