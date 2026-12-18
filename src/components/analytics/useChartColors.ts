import { useEffect, useState } from 'react';

function readToken(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

/* Chart series follow New / Chart panel: blue, green, amber, red (tokens.css --chart-*). */
function readChartColors() {
  return {
    series1: readToken('--chart-1', '#a9c7ff'),
    series2: readToken('--chart-2', '#7fc19b'),
    series3: readToken('--chart-3', '#f0be6a'),
    series4: readToken('--chart-4', '#ff959f'),
    text: readToken('--text-primary', '#e8ecf4'),
    muted: readToken('--text-muted', '#9aa6bc'),
    grid: readToken('--chart-grid', '#222a37'),
  };
}

export function useChartColors() {
  const [colors, setColors] = useState(readChartColors);

  useEffect(() => {
    const sync = () => setColors(readChartColors());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  return colors;
}
