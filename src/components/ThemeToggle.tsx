import { Button } from 'arc-frontend/react';
import { useTheme } from '../context/ThemeContext';
import { IosHapticHit } from './IosHapticHit';
import { MoonIcon, SunIcon } from './icons';

interface ThemeToggleProps {
  variant?: 'header' | 'sidebar';
}

export function ThemeToggle({ variant = 'header' }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  const sidebarLabel = isDark ? 'Light mode' : 'Dark mode';

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        className="sidebar-footer-btn ios-haptic-host"
        onClick={toggleTheme}
        aria-label={label}
      >
        {isDark ? (
          <SunIcon className="sidebar-nav-icon" />
        ) : (
          <MoonIcon className="sidebar-nav-icon" />
        )}
        <span className="sidebar-nav-label">{sidebarLabel}</span>
        <IosHapticHit />
      </button>
    );
  }

  return (
    <Button
      className="theme-toggle-btn ios-haptic-host"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
    >
      {isDark ? <SunIcon className="theme-icon" /> : <MoonIcon className="theme-icon" />}
      <IosHapticHit />
    </Button>
  );
}
