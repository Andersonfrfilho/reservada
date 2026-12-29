// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { PlanAvailability, StockForm, StockQuantity } from './StockForms';
import { resourceName, stockApi, stockBalance, type Stay, type StockData } from './stockApi';

export function StockStayForm({ stay, data, onClose, onSaved }: {
  stay: Stay; data: StockData; onClose: () => void; onSaved: () => void;
}): ReactNode {
  const checkout = stay.check !== null;
  const lines = stay.check?.supplied ?? data.plans.find((plan) => plan.resourceId === stay.resourceId)?.lines ?? [];
  return <StockForm title={`${checkout ? 'Conferir saída' : 'Preparar entrada'} · ${resourceName(data, stay.resourceId)}`}
    submit={checkout ? 'Confirmar saída' : 'Confirmar preparo'} onClose={onClose} onSaved={onSaved}
    action={(values) => {
      const value = (name: string) => String(values.get(name) ?? '0');
      return checkout ? stockApi.checkout(stay, lines.map(({ itemId }) => ({
        itemId, remaining: value(`remaining:${itemId}`), damaged: value(`damaged:${itemId}`), missing: value(`missing:${itemId}`),
      }))) : stockApi.prepare(stay, lines.map(({ itemId }) => ({ itemId, quantity: value(itemId) })));
    }}>
    <p><strong>{stay.code}</strong> · {stay.guestName}</p>
    {checkout ? <p className="muted">Registre as unidades em boas condições, as avariadas e as faltantes. O restante dos itens de consumo será registrado como consumido.</p>
      : <PlanAvailability data={data} resourceId={stay.resourceId} />}
    {lines.map(({ itemId, quantity }) => {
      const item = data.items.find((entry) => entry.id === itemId);
      if (!item) return null;
      return checkout
        ? <fieldset className="stock-form-grid" key={itemId}><legend>{item.name} ({item.unit})</legend>
          <StockQuantity label="Em boas condições" name={`remaining:${itemId}`} initial={quantity} />
          <StockQuantity label="Avariado" name={`damaged:${itemId}`} />
          <StockQuantity label="Faltante" name={`missing:${itemId}`} />
        </fieldset>
        : <StockQuantity key={itemId} name={itemId} label={`Entregue · ${item.name} (${item.unit})`}
          initial={Math.max(quantity, stockBalance(data, itemId, stay.resourceId))} />;
    })}
  </StockForm>;
}
