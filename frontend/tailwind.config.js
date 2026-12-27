/** @type {import('tailwindcss').Config} */
// Smart Farmer colour system — earth tones only, no neon / purple / bright green.
//   Coffee Brown #5A3825 : typography & primary actions
//   Pure White   #FFFFFF : page background
//   Soft Beige   #F5EBDD : dashboard cards & panels
//   Warm Sand    #E3CDB5 : hero / highlighted sections
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        coffee: {
          DEFAULT: '#5A3825',
          50: '#FBF7F2',
          100: '#F5EBDD',
          200: '#E3CDB5',
          300: '#D2B493',
          400: '#AE8867',
          500: '#8A6448',
          600: '#5A3825',
          700: '#482C1D',
          800: '#392317',
          900: '#2A1910',
        },
        cream: {
          DEFAULT: '#F5EBDD',
          50: '#FCF8F3',
          100: '#F5EBDD',
          200: '#E3CDB5',
          300: '#D2B493',
          white: '#FFFFFF',
          sand: '#E3CDB5',
          paper: '#FCF8F3',
          deep: '#EFE2D0',
        },
        clay: {
          DEFAULT: '#A1553A',
          50: '#F8ECE7',
          100: '#F0D9CF',
          600: '#A1553A',
          700: '#84432D',
        },
        moss: {
          DEFAULT: '#5F6C3F',
          50: '#EEF0E4',
          100: '#DDE1CC',
          600: '#5F6C3F',
          700: '#4B5631',
        },
        ochre: {
          DEFAULT: '#A97B2B',
          50: '#F8F0DE',
          100: '#EFE0BF',
          600: '#A97B2B',
          700: '#86601F',
        },
        ink: {
          DEFAULT: '#33241A',
          soft: '#6B5849',
          muted: '#8B7867',
          line: '#E6D8C7',
        },
      },
      fontFamily: {
        display: ['Poppins', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 1px 2px rgba(90,56,37,0.04), 0 8px 24px -12px rgba(90,56,37,0.14)',
        lift: '0 2px 4px rgba(90,56,37,0.05), 0 22px 48px -20px rgba(90,56,37,0.28)',
        inset: 'inset 0 1px 0 rgba(255,255,255,0.65)',
      },
      borderRadius: {
        '4xl': '2rem',
        '5xl': '2.75rem',
      },
      backgroundImage: {
        'paper-grain':
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160' viewBox='0 0 160 160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.35 0 0 0 0 0.22 0 0 0 0 0.14 0 0 0 0.05 0'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)'/%3E%3C/svg%3E\")",
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.45' },
        },
        'typing': {
          '0%, 60%, 100%': { transform: 'translateY(0)', opacity: '0.4' },
          '30%': { transform: 'translateY(-4px)', opacity: '1' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.5s ease-out both',
        'pulse-soft': 'pulse-soft 1.6s ease-in-out infinite',
        typing: 'typing 1.2s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
