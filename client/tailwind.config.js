/** Colors resolve to CSS variables in src/styles/tokens.css so the whole palette can be changed in one place. */
const c = (name) => `rgb(var(--${name}) / <alpha-value>)`;
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: c('brand'), dark: c('brand-dark'), light: c('brand-light'), soft: c('brand-soft') },
        accent: { blue: c('accent-blue'), orange: c('accent-orange') },
        ink: { DEFAULT: c('ink'), muted: c('ink-muted') },
        sev: { low: c('sev-low'), moderate: c('sev-moderate'), high: c('sev-high'), critical: c('sev-critical') },
      },
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
      boxShadow: { glass: '0 8px 32px rgba(15, 60, 35, 0.14)' },
      borderRadius: { glass: '1.25rem' },
    },
  },
  plugins: [],
};
