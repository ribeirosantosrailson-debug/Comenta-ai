/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        roxo: {
          DEFAULT: '#6D28D9',
          dark: '#4C1D95',
          deep: '#3B1473',
          light: '#EDE9FE',
          soft: '#F5F1FF',
        },
        dourado: {
          DEFAULT: '#D9A441',
          light: '#F6E3B8',
          soft: '#FBF3DF',
        },
        fundo: '#FAF8FF',
        tinta: '#241538',
        suave: '#6E6390',
        linha: '#E6DEF5',
        ok: '#15803D',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      borderRadius: {
        card: '1rem',
      },
      boxShadow: {
        card: '0 1px 2px rgba(59, 20, 115, 0.05), 0 4px 16px rgba(59, 20, 115, 0.07)',
        nav: '0 -4px 20px rgba(59, 20, 115, 0.10)',
      },
    },
  },
  plugins: [],
};
