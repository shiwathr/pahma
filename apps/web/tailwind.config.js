/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          950: '#0C1F18',
          900: '#102A21',
          800: '#153A2E',
          700: '#1E4D3B',
          600: '#2C6A50',
          500: '#3D8768',
          400: '#64A98B',
          300: '#94C9B1',
          200: '#C2E2D3',
          100: '#E3F2EB',
          50: '#F1F8F5',
        },
        stonehill: {
          950: '#141310',
          900: '#1E1B17',
          800: '#2C2822',
          700: '#413B33',
          600: '#5D5549',
          500: '#7D7263',
          400: '#A59A8A',
          300: '#CEC6B9',
          200: '#E6E1D7',
          100: '#F4F1EA',
          50: '#FAF9F5',
        },
        terracotta: {
          700: '#8F4327',
          600: '#B85D3B',
          500: '#CE6F4B',
          400: '#DC8E70',
          100: '#F8E6DF',
        },
        ridge: {
          600: '#3D5B62',
          500: '#4E6E75',
          400: '#719198',
          100: '#E6EEF0',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Noto Sans Devanagari', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
