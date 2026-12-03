const c = (v) => `rgb(var(${v}) / <alpha-value>)`;

/** All colours are theme tokens (CSS variables defined in src/styles/index.css), so every utility
 * below automatically follows light/dark mode without per-component `dark:` variants. */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"Onest Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
      colors: {
        bg: c('--c-bg'),
        surface: c('--c-surface'),
        'surface-2': c('--c-surface-2'),
        line: c('--c-line'),
        ink: c('--c-ink'),
        muted: c('--c-muted'),
        faint: c('--c-faint'),
        brand: { DEFAULT: c('--c-brand'), soft: c('--c-brand-soft'), ink: c('--c-brand-ink') },
        flow: c('--c-flow'),
        ok: c('--c-ok'),
        warn: c('--c-warn'),
        bad: c('--c-bad'),
      },
      boxShadow: {
        card: '0 1px 2px rgb(var(--c-shadow) / 0.06), 0 1px 1px rgb(var(--c-shadow) / 0.04)',
        pop: '0 12px 32px -8px rgb(var(--c-shadow) / 0.28), 0 2px 6px rgb(var(--c-shadow) / 0.1)',
      },
      borderRadius: { xl2: '14px' },
      keyframes: {
        'fade-in': { from: { opacity: 0, transform: 'translateY(4px)' }, to: { opacity: 1, transform: 'none' } },
        'slide-in': { from: { transform: 'translateX(-100%)' }, to: { transform: 'none' } },
        'slide-in-right': { from: { transform: 'translateX(100%)' }, to: { transform: 'none' } },
      },
      animation: {
        'fade-in': 'fade-in .16s ease-out',
        'slide-in': 'slide-in .2s ease-out',
        'slide-in-right': 'slide-in-right .2s ease-out',
      },
    },
  },
  plugins: [],
};
