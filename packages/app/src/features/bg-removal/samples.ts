/** Demo portraits generated as SVG so the whole pipeline (validate → load → remove → export) runs without assets. */
const SAMPLES = new WeakSet<File>();
export const isSampleFile = (f: File): boolean => SAMPLES.has(f);

const PEOPLE = [
  { name: 'asha', skin: '#C58B64', hair: '#1E1410', top: '#C0392B', bg: '#9FB4CC' },
  { name: 'ravi', skin: '#A8704A', hair: '#14100D', top: '#2F5D8A', bg: '#B8C9A6' },
  { name: 'meena', skin: '#D9A07A', hair: '#2A1A12', top: '#7B3F98', bg: '#E3B6C9' },
  { name: 'karthik', skin: '#8E5A3C', hair: '#0F0B09', top: '#E0A526', bg: '#8FB7B0' },
  { name: 'lakshmi', skin: '#B87A56', hair: '#1B120D', top: '#1E7F5C', bg: '#E8C79A' },
  { name: 'arjun', skin: '#9C6443', hair: '#16100C', top: '#444B5A', bg: '#C9B7D6' },
] as const;

function svg(p: (typeof PEOPLE)[number]): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.bg}"/><stop offset="1" stop-color="#F1E3CE"/></linearGradient></defs><rect width="1200" height="900" fill="url(#g)"/><path d="M200 900C200 690 380 610 600 610C820 610 1000 690 1000 900Z" fill="${p.top}"/><rect x="555" y="560" width="90" height="70" fill="${p.skin}"/><ellipse cx="600" cy="400" rx="150" ry="185" fill="${p.skin}"/><path d="M445 390C445 230 520 190 600 190C680 190 755 230 755 390C730 300 680 275 600 275C520 275 470 300 445 390Z" fill="${p.hair}"/></svg>`;
}

export function makeSampleFiles(count = 6): File[] {
  return PEOPLE.slice(0, count).map((p) => {
    const f = new File([svg(p)], `portrait-${p.name}.svg`, { type: 'image/svg+xml' });
    SAMPLES.add(f);
    return f;
  });
}
