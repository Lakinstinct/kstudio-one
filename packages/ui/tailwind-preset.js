// Shared Tailwind preset: the KStudio One design tokens (v1.1).
// Colours resolve through CSS variables (see src/styles/tokens.css) so a single
// class works in light and dark and still supports opacity modifiers (bg-blue/20).
const ch = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        bg: { DEFAULT: ch('bg'), 2: ch('bg-2') },
        surface: { DEFAULT: ch('surface'), 2: ch('surface-2') },
        label: { DEFAULT: ch('label'), 2: 'var(--label-2)', 3: 'var(--label-3)' },
        blue: { DEFAULT: ch('blue'), text: ch('blue-text') },
        orange: { DEFAULT: ch('orange'), ink: ch('orange-ink') },
        red: ch('red'),
        green: ch('green'),
        sep: 'var(--sep)',
        fill: { DEFAULT: 'var(--fill)', press: 'var(--fill-press)' },
        material: 'var(--material)',
      },
      fontFamily: {
        sans: [
          '-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', '"SF Pro Display"',
          '"Inter Variable"', 'Inter', '"Segoe UI Variable"', '"Segoe UI"', 'system-ui', 'sans-serif',
        ],
      },
      fontSize: {
        caption: ['11px', { lineHeight: '16px', letterSpacing: '0.06em', fontWeight: '600' }],
        footnote: ['13px', { lineHeight: '18px', letterSpacing: '-0.08px' }],
        callout: ['14px', { lineHeight: '20px', letterSpacing: '-0.15px' }],
        body: ['15px', { lineHeight: '22px', letterSpacing: '-0.2px' }],
        headline: ['17px', { lineHeight: '22px', letterSpacing: '-0.4px', fontWeight: '600' }],
        title3: ['20px', { lineHeight: '25px', letterSpacing: '-0.2px', fontWeight: '600' }],
        title2: ['22px', { lineHeight: '28px', letterSpacing: '-0.26px', fontWeight: '700' }],
        title1: ['28px', { lineHeight: '34px', letterSpacing: '-0.3px', fontWeight: '700' }],
        large: ['34px', { lineHeight: '41px', letterSpacing: '-0.4px', fontWeight: '700' }],
      },
      borderRadius: { chip: '6px', input: '10px', btn: '12px', card: '16px', sheet: '20px' },
      boxShadow: {
        1: 'var(--shadow-1)',
        2: 'var(--shadow-2)',
        3: 'var(--shadow-3)',
        thumb: '0 3px 8px rgba(0,0,0,.12), 0 3px 1px rgba(0,0,0,.04)',
      },
      minHeight: { tap: '44px' },
      minWidth: { tap: '44px' },
      // `ease-out` and `ease-in` are overridden on purpose: they ARE the product curves.
      transitionTimingFunction: {
        out: 'cubic-bezier(.22,1,.36,1)',
        in: 'cubic-bezier(.4,0,1,1)',
        sheet: 'cubic-bezier(.32,.72,0,1)',
        spring: 'cubic-bezier(.34,1.56,.64,1)',
      },
      transitionDuration: { 80: '80ms', 150: '150ms', 350: '350ms', 400: '400ms', 480: '480ms' },
      backdropBlur: { material: '20px' },
      backdropSaturate: { material: '1.8' },
      keyframes: {
        rise: { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'none' } },
        spin: { to: { transform: 'rotate(360deg)' } },
      },
      animation: {
        rise: 'rise 450ms cubic-bezier(.22,1,.36,1) both',
        spin: 'spin 800ms linear infinite',
      },
    },
  },
};
