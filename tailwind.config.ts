import type { Config } from 'tailwindcss'

export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
      colors: {
        brand: {
          50: '#eef4ff',
          100: '#d9e6ff',
          500: '#3b6ef5',
          600: '#2555db',
          700: '#1e43ae',
          900: '#132a6e',
        },
      },
    },
  },
  plugins: [],
} satisfies Config
