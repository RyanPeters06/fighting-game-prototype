/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        pixel: ['"Press Start 2P"', 'monospace'],
      },
      colors: {
        // Shared UI palette. Element colours live in src/data/elements.ts so
        // gameplay and UI never drift apart.
        ink: '#0b0d1a',
        slate: '#161a2e',
        panel: '#1e2440',
        edge: '#3a4470',
        parchment: '#e8e4d9',
        ember: '#ff5c3a',
        aqua: '#3ad1ff',
        leaf: '#5fd66a',
        volt: '#ffd23f',
        void: '#a35cff',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
      },
      animation: {
        'fade-in': 'fade-in 220ms ease-out both',
        'slide-up': 'slide-up 260ms ease-out both',
        'pulse-soft': 'pulse-soft 1.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
