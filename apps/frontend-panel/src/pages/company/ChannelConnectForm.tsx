// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { connectChannel, type ChannelConnection, type ChannelProperty } from '@/api/channelConnectionApi';
import { errorMessage } from '@/api/http';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { SelectMenu } from '@/ui/SelectMenu';
import { useToast } from '@/ui/Toast';

const NEW_INVITE = '';
type ChannelConnectFormProps = {
  // Properties already connected: their access may serve another property of the same account.
  readonly properties: readonly ChannelProperty[];
  readonly onConnected: (connection: ChannelConnection) => void;
  readonly onCancel?: () => void;
};

// Adds a property. Typing the number of one already connected renews its access and keeps its links.
export function ChannelConnectForm({ properties, onConnected, onCancel }: ChannelConnectFormProps): ReactNode {
  const toast = useToast();
  const [propertyId, setPropertyId] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [accessFrom, setAccessFrom] = useState(properties.find((property) => property.status === 'active')?.id ?? NEW_INVITE);
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const isInvite = accessFrom === NEW_INVITE;
  const canSubmit = /^\d+$/.test(propertyId.trim()) && (!isInvite || inviteCode.trim() !== '');

  async function handleConnect(): Promise<void> {
    setIsSaving(true);
    setError(undefined);
    try {
      const connection = await connectChannel({ propertyId: Number(propertyId.trim()), ...(isInvite ? { inviteCode: inviteCode.trim() } : { fromConnectionId: accessFrom }) });
      toast.success(properties.length > 0 ? `Propriedade ${propertyId.trim()} conectada.` : 'Beds24 conectada.');
      onConnected(connection);
    } catch (caught) {
      setError(errorMessage(caught));
      setIsSaving(false);
    }
  }

  return (
    <div className="channel-connect">
      {properties.length > 0 ? <p className="muted">Informe o número da outra propriedade. Se ela está na mesma conta da Beds24, use o acesso que já existe; senão, gere um convite. Para renovar o acesso de uma propriedade da lista, informe o número dela com um convite novo: as ligações continuam.</p> : null}
      {isInvite ? <p className="muted">Na Beds24, em Configurações → Marketplace → API, gere um convite com permissão de reservas, calendário e propriedades (leitura e escrita em propriedades, para o painel criar os quartos). O convite vale 24 horas e é trocado aqui, no servidor: ele não fica guardado.</p> : null}
      <div className="form-grid">
        <Field label="Código da propriedade na Beds24" error={isInvite ? undefined : error}>{(props) => <input {...props} inputMode="numeric" autoComplete="off" maxLength={12} value={propertyId} onChange={(event) => { setPropertyId(event.target.value); setError(undefined); }} />}</Field>
        {properties.length > 0 ? (
          <div className="form-field">
            <span className="channel-field-label">Acesso à conta</span>
            <SelectMenu id="channel-access" label="Acesso à conta da Beds24" value={accessFrom} onChange={(value) => { setAccessFrom(value); setError(undefined); }}
              options={[...properties.map((property) => ({ id: property.id, label: `O mesmo da propriedade ${property.propertyId}` })), { id: NEW_INVITE, label: 'Convite novo' }]} />
          </div>
        ) : null}
        {isInvite ? <Field label="Convite da Beds24" error={error}>{(props) => <input {...props} type="password" autoComplete="off" spellCheck={false} maxLength={400} value={inviteCode} onChange={(event) => { setInviteCode(event.target.value); setError(undefined); }} />}</Field> : null}
      </div>
      <div className="company-actions">
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving || !canSubmit} onClick={() => void handleConnect()}><Icon name="plug" />{isSaving ? 'Conectando…' : 'Conectar'}</button>
        {onCancel ? <button type="button" className="btn btn-secondary" disabled={isSaving} onClick={onCancel}>Cancelar</button> : null}
      </div>
    </div>
  );
}
