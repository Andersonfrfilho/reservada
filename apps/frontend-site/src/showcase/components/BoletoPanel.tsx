// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { barcodeFromLine, interleaved2of5 } from '../../lib/boletoBarcode';
import { isSafeUrl } from '../../lib/safeUrl';
import { Icon } from './Icon';

type BoletoPanelProps = { readonly identificationField: string | null; readonly barCode: string | null | undefined; readonly url: string | null };
const BAR_HEIGHT = 50;

// The boleto on the page: its bar code (drawn here, no image from outside), the line to copy (full width, "Copiado!") and the PDF.
export function BoletoPanel({ identificationField, barCode, url }: BoletoPanelProps): ReactNode {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const code = barCode && /^\d{44}$/.test(barCode) ? barCode : identificationField === null ? undefined : barcodeFromLine(identificationField);
  const drawn = code === undefined ? undefined : interleaved2of5(code);
  const pdf = url !== null && isSafeUrl(url) ? url : undefined;

  useEffect(() => {
    if (copyState === 'idle') return undefined;
    const timer = setTimeout(() => setCopyState('idle'), 2500);
    return () => clearTimeout(timer);
  }, [copyState]);

  async function copy(): Promise<void> {
    if (identificationField === null) return;
    try {
      await navigator.clipboard.writeText(identificationField.replace(/\D/g, ''));
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  return (
    <section className="boleto-panel" aria-label={t('payment.boleto.title')}>
      <h4 className="card-pay-title"><Icon name="barcode" /><span>{t('payment.boleto.title')}</span></h4>
      <p className="boleto-hint">{t('payment.boleto.hint')}</p>
      {drawn === undefined ? null : (
        <svg className="boleto-barcode" viewBox={`0 0 ${drawn.width} ${BAR_HEIGHT}`} preserveAspectRatio="none" role="img" aria-label={t('payment.boleto.barcodeAlt')}>
          <rect x="0" y="0" width={drawn.width} height={BAR_HEIGHT} fill="#fff" />
          {drawn.bars.map((bar) => <rect key={bar.x} x={bar.x} y="0" width={bar.width} height={BAR_HEIGHT} fill="#000" />)}
        </svg>
      )}
      {identificationField === null ? null : (
        <>
          <p className="boleto-line-label">{t('payment.boleto.line')}</p>
          <p className="boleto-line">{identificationField}</p>
          <button type="button" className={`btn btn-primary boleto-copy${copyState === 'copied' ? ' is-copied' : ''}`} onClick={() => { void copy(); }}>
            <Icon name={copyState === 'copied' ? 'check' : 'copy'} />
            <span aria-live="polite">{copyState === 'copied' ? t('payment.boleto.copied') : copyState === 'failed' ? t('payment.boleto.copyFailed') : t('payment.boleto.copy')}</span>
          </button>
        </>
      )}
      {pdf === undefined ? null : <a className="btn btn-ghost boleto-pdf" href={pdf} target="_blank" rel="noreferrer"><Icon name="download" /><span>{t('payment.boleto.pdf')}</span></a>}
    </section>
  );
}
