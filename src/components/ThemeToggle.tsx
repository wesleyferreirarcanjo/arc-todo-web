import { NavRow } from 'arc-frontend/react';
import { useTheme } from '../context/ThemeContext';
import { IosHapticHit } from './IosHapticHit';

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <NavRow
      className="ios-haptic-host"
      icon={isDark ? 'sun' : 'moon'}
      label={isDark ? 'Light mode' : 'Dark mode'}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={toggleTheme}
    >
      <IosHapticHit />
    </NavRow>
  );
}
