// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    emptyOutDir: false,
    target: 'es2019',
    lib: {
      entry: 'src/embed/aviso.ts',
      name: 'ReservadaAviso',
      formats: ['iife'],
      fileName: () => 'aviso.js',
    },
  },
});
