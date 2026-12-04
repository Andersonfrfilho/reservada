// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { useAuth } from '@/auth/AuthContext';
import { useResource } from '@/hooks/useResource';
import { Chip } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { FilePicker } from '@/ui/FilePicker';
import { Icon } from '@/ui/Icon';
import { SelectMenu } from '@/ui/SelectMenu';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import { NAME_STATUS_VIEW, VERTICAL_LABEL, whatsappProfileApi, type WhatsAppProfile, type WhatsAppProfileInput } from './whatsappProfileApi';

const VERTICAL_OPTIONS = Object.entries(VERTICAL_LABEL).map(([id, label]) => ({ id, label }));

function toInput(profile: WhatsAppProfile): WhatsAppProfileInput {
  const { profilePictureUrl: _picture, ...input } = profile;
  return { ...input, vertical: input.vertical || 'HOTEL' };
}

// WhatsApp > Conexão > Perfil do WhatsApp: what customers see on the official number. Photo and texts change at once; the name goes to Meta's review.
export function WhatsAppProfileSection(): ReactNode {
  const toast = useToast();
  const { can } = useAuth();
  const state = useResource(() => whatsappProfileApi.read(), []);
  const [draft, setDraft] = useState<WhatsAppProfileInput | undefined>(undefined);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState<'save' | 'photo' | 'name' | undefined>(undefined);
  const data = state.data;
  const form = draft ?? (data?.profile ? toInput(data.profile) : undefined);

  async function run(kind: 'save' | 'photo' | 'name', work: () => Promise<void>, success: string): Promise<void> {
    setBusy(kind);
    try {
      await work();
      toast.success(success);
      state.reload();
    } catch (error: unknown) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(undefined);
    }
  }

  function change(patch: Partial<WhatsAppProfileInput>): void {
    if (form) setDraft({ ...form, ...patch });
  }

  function handleSave(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (form) void run('save', async () => { await whatsappProfileApi.save({ ...form, websites: form.websites.filter((site) => site.trim() !== '') }); setDraft(undefined); }, 'Perfil do WhatsApp salvo.');
  }

  function handleName(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void run('name', async () => { await whatsappProfileApi.requestName(newName); setNewName(''); }, 'Pedido enviado à Meta. A análise costuma levar de 1 a 2 dias.');
  }

  if (state.isLoading && !data) return <LoadingState label="Carregando o perfil do WhatsApp…" />;
  if (state.error && !data) return <ErrorState message={state.error} onRetry={state.reload} />;
  if (!data) return null;
  if (!data.isAvailable || !form || !data.profile || !data.name) {
    return (
      <section className="card connection-state" aria-label="Perfil do WhatsApp">
        <div className="connection-head"><Icon name="contact" /><h3>Perfil do WhatsApp</h3><Chip tone="gray">Indisponível</Chip></div>
        <p className="muted">Foto, nome e recado são editados aqui quando o número oficial do WhatsApp está ligado. Neste ambiente ele está em modo de teste.</p>
      </section>
    );
  }
  const pending = data.name.newDisplayName ? NAME_STATUS_VIEW[data.name.newNameStatus ?? ''] ?? NAME_STATUS_VIEW['PENDING_REVIEW'] : undefined;
  const websites = [form.websites[0] ?? '', form.websites[1] ?? ''];
  return (
    <section className="card connection-state whatsapp-profile" aria-label="Perfil do WhatsApp">
      <div className="connection-head"><Icon name="contact" /><h3>Perfil do WhatsApp</h3><Chip tone="green">Número oficial</Chip></div>
      <div className="whatsapp-profile-identity">
        {data.profile.profilePictureUrl ? <img className="whatsapp-profile-photo" src={data.profile.profilePictureUrl} alt="Foto atual do WhatsApp" width={96} height={96} /> : <span className="whatsapp-profile-photo is-empty" aria-hidden="true"><Icon name="contact" /></span>}
        <div className="whatsapp-profile-name">
          <strong>{data.name.verifiedName ?? 'Sem nome'}</strong>
          {pending ? <span><Chip tone={pending.tone}>{pending.label}</Chip> <small className="muted">novo nome: {data.name.newDisplayName}</small></span> : null}
          <FilePicker label={busy === 'photo' ? 'Enviando…' : 'Trocar foto'} ariaLabel="Escolher nova foto do WhatsApp (JPG ou PNG)" accept="image/jpeg,image/png" isDisabled={busy !== undefined}
            onPick={(file) => void run('photo', async () => { await whatsappProfileApi.photo(file); }, 'Foto do WhatsApp trocada.')} />
          <small className="muted">JPG ou PNG, quadrada, até 5 MB. Muda na hora para os clientes.</small>
        </div>
      </div>
      {can('company:manage') ? (
        <form className="whatsapp-profile-rename" onSubmit={handleName}>
          <div className="whatsapp-profile-rename-row">
            <Field label="Pedir novo nome exibido">
              {(props) => <input {...props} value={newName} maxLength={75} onChange={(event) => setNewName(event.target.value)} />}
            </Field>
            <button type="submit" className="btn btn-secondary" disabled={busy !== undefined || newName.trim().length < 3}><Icon name="send" />{busy === 'name' ? 'Enviando…' : 'Enviar para análise'}</button>
          </div>
          <small className="muted">A Meta analisa o nome (1 a 2 dias, até 10 trocas por mês). O nome precisa aparecer no site da empresa.</small>
        </form>
      ) : null}
      <form className="whatsapp-profile-form" onSubmit={handleSave}>
        <Field label="Recado" hint="A frase curta abaixo do nome (até 139 caracteres).">
          {(props) => <input {...props} value={form.about} maxLength={139} onChange={(event) => change({ about: event.target.value })} />}
        </Field>
        <Field label="Descrição" hint="Até 512 caracteres.">
          {(props) => <textarea {...props} rows={3} value={form.description} maxLength={512} onChange={(event) => change({ description: event.target.value })} />}
        </Field>
        <div className="whatsapp-profile-grid">
          <Field label="Endereço">{(props) => <input {...props} value={form.address} maxLength={256} onChange={(event) => change({ address: event.target.value })} />}</Field>
          <Field label="E-mail">{(props) => <input {...props} type="email" value={form.email} maxLength={128} onChange={(event) => change({ email: event.target.value })} />}</Field>
          <Field label="Site">{(props) => <input {...props} inputMode="url" placeholder="https://" value={websites[0]} onChange={(event) => change({ websites: [event.target.value, websites[1] ?? ''] })} />}</Field>
          <Field label="Segundo site (opcional)">{(props) => <input {...props} inputMode="url" placeholder="https://" value={websites[1]} onChange={(event) => change({ websites: [websites[0] ?? '', event.target.value] })} />}</Field>
        </div>
        <div className="field"><label htmlFor="whatsapp-vertical">Categoria</label><SelectMenu id="whatsapp-vertical" label="Categoria" options={VERTICAL_OPTIONS} value={form.vertical} onChange={(vertical) => change({ vertical })} /></div>
        <div className="company-actions"><button type="submit" className="btn btn-primary" disabled={busy !== undefined || draft === undefined}><Icon name="check" />{busy === 'save' ? 'Salvando…' : 'Salvar perfil'}</button></div>
      </form>
    </section>
  );
}
