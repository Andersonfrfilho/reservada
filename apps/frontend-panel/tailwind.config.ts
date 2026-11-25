// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Config } from 'tailwindcss';

// The SDK screens (conversations, flows, users, products, templates) are written with Tailwind classes: their `dist`
// has to be scanned. Their accent is `blue`; here it becomes the Reservada teal so the SDK screens match the panel.
const RESERVADA_TEAL = {
  50: '#e3f2f2', 100: '#c9e7e7', 200: '#9fd3d4', 300: '#6bb9ba', 400: '#3fa1a3',
  500: '#1f8a8c', 600: '#1a7a7c', 700: '#146466', 800: '#105556', 900: '#0d4a4c', 950: '#072d2e',
} as const;

export default {
  content: [
    './index.html',
    './src/**/*.{ts,tsx}',
    './node_modules/@adatechnology/*/dist/**/*.js',
    '../../node_modules/.bun/@adatechnology+*/node_modules/@adatechnology/*/dist/**/*.js',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: { blue: RESERVADA_TEAL, indigo: RESERVADA_TEAL, sky: RESERVADA_TEAL, brand: RESERVADA_TEAL },
      fontFamily: { sans: ['"Space Grotesk"', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
} satisfies Config;
