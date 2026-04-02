import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  darkMode: 'media',
  theme: {
    extend: {
      fontFamily: {
        sans: ['IBM Plex Sans Arabic', 'Noto Sans Arabic', 'Arial', 'sans-serif'],
      },
      colors: {
        'legal-navy':    'hsl(220 60% 15%)',
        'legal-gold':    'hsl(38 78% 52%)',
        'legal-emerald': 'hsl(160 84% 24%)',
      },
      typography: {
        DEFAULT: {
          css: {
            direction: 'rtl',
            textAlign: 'right',
          },
        },
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
};

export default config;
