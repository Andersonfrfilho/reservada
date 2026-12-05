// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import qrcode from 'qrcode-generator';

const CELL_SIZE = 6;
const MARGIN_CELLS = 4;

// Some providers (Stripe) return the Pix copy-and-paste code without a QR image: the QR is drawn here, in the browser, from that same code. Base64 PNG without the prefix, as the payer card expects.
export function pixQrBase64Of(copyPaste: string): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const qr = qrcode(0, 'M');
    qr.addData(copyPaste);
    qr.make();
    const modules = qr.getModuleCount();
    const size = (modules + MARGIN_CELLS * 2) * CELL_SIZE;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size, size);
    context.fillStyle = '#000000';
    for (let row = 0; row < modules; row += 1) {
      for (let column = 0; column < modules; column += 1) {
        if (qr.isDark(row, column)) context.fillRect((column + MARGIN_CELLS) * CELL_SIZE, (row + MARGIN_CELLS) * CELL_SIZE, CELL_SIZE, CELL_SIZE);
      }
    }
    return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
  } catch {
    return null;
  }
}
