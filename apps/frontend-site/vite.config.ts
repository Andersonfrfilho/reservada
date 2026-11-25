// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const API_ORIGIN = 'http://localhost:4100';

export default defineConfig({
  base: '/reservas/',
  plugins: [react()],
  server: {
    port: 5181,
    strictPort: true,
    proxy: { '/v1': API_ORIGIN, '/aviso.js': API_ORIGIN },
  },
});
