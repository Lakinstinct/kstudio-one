export interface Festival {
  title: string;
  message: string;
}

/** Same date every year (MM-DD). */
const FIXED: Record<string, Festival> = {
  '01-01': { title: 'Happy New Year', message: 'Wishing you a bright and creative year ahead.' },
  '01-14': { title: 'Happy Pongal', message: 'Wishing you a harvest of joy and good light.' },
  '04-14': { title: 'Happy Tamil New Year', message: 'Puthandu vazhthukal. A fresh start for the year.' },
};

/**
 * Lunar-calendar festivals (YYYY-MM-DD). These move every year:
 * VERIFY each entry against a panchang before every release, and add the next year.
 */
const LUNAR: Record<string, Festival> = {
  '2026-11-08': { title: 'Happy Deepavali', message: 'May your home be full of light and good photographs.' },
};

const pad = (n: number): string => String(n).padStart(2, '0');

export function festivalFor(date: Date): Festival | null {
  const mmdd = `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return LUNAR[`${date.getFullYear()}-${mmdd}`] ?? FIXED[mmdd] ?? null;
}
