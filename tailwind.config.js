/** TopMed identity tokens (taken from topmed.org and the logo) */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#E5272B', dark: '#C21E22', soft: '#FCE9EA' },
        ink: '#1C1D21', surface: '#F4F4F6', line: '#E4E5E8', muted: '#6B6D75',
      },
      fontFamily: { sans: ['Outfit', 'system-ui', 'sans-serif'] },
      borderRadius: { card: '24px' },
    },
  },
  plugins: [],
};
