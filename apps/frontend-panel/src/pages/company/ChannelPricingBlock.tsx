// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { saveChannelPricing, type ChannelConnection, type ChannelPortalPricing } from '@/api/channelConnectionApi';
import { errorMessage } from '@/api/http';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

import {
  PORTAL_MARKUP_MAXIMUM_BASIS_POINTS, describeMarkupExample, formatBasisPointsAsPercent, highestCommission, parsePercentToBasisPoints,
} from './channelPricingMath';

type ChannelPricingBlockProps = { readonly pricing: ChannelPortalPricing; readonly onSaved: (connection: ChannelConnection) => void };

const COMMISSION_ERROR = 'Use um percentual de 0 a 50, por exemplo 16 ou 16,5. Deixe em branco se não souber.';
const MARKUP_ERROR = 'Use um percentual de 0 a 50, por exemplo 18 ou 18,5.';

// One markup for every price sent to the portals (grossed up, so the commission does not eat the site price) and the table of what each portal charges.
export function ChannelPricingBlock({ pricing, onSaved }: ChannelPricingBlockProps): ReactNode {
  const toast = useToast();
  const [markup, setMarkup] = useState(formatBasisPointsAsPercent(pricing.markupBasisPoints));
  const [commissions, setCommissions] = useState<Readonly<Record<string, string>>>(() => Object.fromEntries(pricing.commissions.map((entry) => [entry.portal, formatBasisPointsAsPercent(entry.percentBasisPoints)])));
  const [isSaving, setIsSaving] = useState(false);

  const markupBasisPoints = parsePercentToBasisPoints(markup);
  const isMarkupValid = markupBasisPoints !== undefined && markupBasisPoints <= PORTAL_MARKUP_MAXIMUM_BASIS_POINTS;
  const parsedCommissions = pricing.commissions.map((entry) => {
    const text = (commissions[entry.portal] ?? '').trim();
    return { portal: entry.portal, text, basisPoints: text === '' ? null : parsePercentToBasisPoints(text) };
  });
  const areCommissionsValid = parsedCommissions.every((entry) => entry.text === '' || (entry.basisPoints !== undefined && entry.basisPoints !== null && entry.basisPoints <= PORTAL_MARKUP_MAXIMUM_BASIS_POINTS));
  const highest = highestCommission(parsedCommissions.flatMap((entry) => (entry.basisPoints === undefined ? [] : [{ percentBasisPoints: entry.basisPoints }])));
  const isDirty = markup.trim() !== formatBasisPointsAsPercent(pricing.markupBasisPoints)
    || pricing.commissions.some((entry) => (commissions[entry.portal] ?? '').trim() !== formatBasisPointsAsPercent(entry.percentBasisPoints));

  async function handleSave(): Promise<void> {
    if (!isMarkupValid || !areCommissionsValid) return;
    setIsSaving(true);
    try {
      const saved = await saveChannelPricing({
        markupBasisPoints,
        commissions: Object.fromEntries(parsedCommissions.map((entry) => [entry.portal, entry.basisPoints ?? null])),
      });
      onSaved(saved);
      toast.success('Salvo. Os novos preços seguem para os portais em cerca de 1 minuto.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <h3 className="channel-subtitle">Comissões dos portais</h3>
      <p className="muted">Os portais descontam a comissão do valor que o hóspede paga. O acréscimo abaixo sobe o preço enviado a todos eles para o estabelecimento receber o mesmo valor do site. Os percentuais vêm do contrato de cada portal: confira os seus.</p>
      <div className="channel-commissions">
        {pricing.commissions.map((entry) => (
          <div key={entry.portal} className="channel-commission-row">
            <span className="channel-link-unit">{entry.label}{entry.note ? <small className="channel-commission-note">{entry.note}</small> : null}</span>
            <Field label={`Comissão do ${entry.label} (%)`} {...(commissions[entry.portal]?.trim() && parsedCommissions.find((item) => item.portal === entry.portal)?.basisPoints === undefined ? { error: COMMISSION_ERROR } : {})}>
              {(props) => <input {...props} inputMode="decimal" autoComplete="off" maxLength={5} placeholder="varia" value={commissions[entry.portal] ?? ''} onChange={(event) => setCommissions((current) => ({ ...current, [entry.portal]: event.target.value }))} />}
            </Field>
          </div>
        ))}
      </div>
      <div className="form-grid">
        <Field label="Acréscimo aplicado nos portais (%)" hint="0 mantém o preço do site. Máximo 50." {...(isMarkupValid ? {} : { error: MARKUP_ERROR })}>
          {(props) => <input {...props} inputMode="decimal" autoComplete="off" maxLength={5} value={markup} onChange={(event) => setMarkup(event.target.value)} />}
        </Field>
      </div>
      <div className="channel-actions">
        <button type="button" className="btn btn-secondary btn-small" disabled={highest === null} onClick={() => setMarkup(formatBasisPointsAsPercent(highest))}><Icon name="check" />Usar a maior comissão</button>
      </div>
      <p className="channel-example" aria-live="polite">{isMarkupValid ? describeMarkupExample(markupBasisPoints) : 'Informe um acréscimo válido para ver o exemplo.'}</p>
      <div className="company-actions">
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving || !isDirty || !isMarkupValid || !areCommissionsValid} onClick={() => void handleSave()}><Icon name="check" />{isSaving ? 'Salvando…' : 'Salvar comissões e acréscimo'}</button>
      </div>
    </>
  );
}
