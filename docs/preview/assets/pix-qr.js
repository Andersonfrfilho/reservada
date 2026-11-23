// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const GRID_SIZE = 25;
  const FINDER_SIZE = 7;

  function createRandom(seedText) {
    let seed = 0;
    for (let index = 0; index < seedText.length; index += 1) seed = (seed * 31 + seedText.charCodeAt(index)) >>> 0;
    return () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function isInsideFinder(column, row) {
    const nearEnd = GRID_SIZE - FINDER_SIZE - 1;
    const isLeft = column <= FINDER_SIZE;
    const isRight = column >= nearEnd;
    const isTop = row <= FINDER_SIZE;
    const isBottom = row >= nearEnd;
    return (isLeft && isTop) || (isRight && isTop) || (isLeft && isBottom);
  }

  function finderPath(originColumn, originRow) {
    const outer = `M${originColumn} ${originRow}h7v7h-7zM${originColumn + 1} ${originRow + 1}v5h5v-5z`;
    const inner = `M${originColumn + 2} ${originRow + 2}h3v3h-3z`;
    return outer + inner;
  }

  function createPixQr(seedText) {
    const random = createRandom(seedText);
    let path = finderPath(0, 0) + finderPath(GRID_SIZE - FINDER_SIZE, 0) + finderPath(0, GRID_SIZE - FINDER_SIZE);
    for (let row = 0; row < GRID_SIZE; row += 1) {
      for (let column = 0; column < GRID_SIZE; column += 1) {
        if (!isInsideFinder(column, row) && random() > 0.52) path += `M${column} ${row}h1v1h-1z`;
      }
    }
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `-1 -1 ${GRID_SIZE + 2} ${GRID_SIZE + 2}`);
    svg.setAttribute('class', 'pix-qr');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'QR code ilustrativo do Pix, sem validade');
    const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    shape.setAttribute('d', path);
    shape.setAttribute('fill', '#0d4a4c');
    shape.setAttribute('fill-rule', 'evenodd');
    svg.append(shape);
    return svg;
  }

  V.createPixQr = createPixQr;
}(window));
