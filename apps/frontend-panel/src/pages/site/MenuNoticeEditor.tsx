// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { MenuNotice } from '@/api/types';
import { Field, Toggle } from '@/ui/Field';
import { TranslationsField } from '@/translations/TranslationsField';

export const EMPTY_MENU_NOTICE: MenuNotice = { isEnabled: false, title: '', message: '', buttonLabel: '' };

type MenuNoticeEditorProps = { value: MenuNotice | undefined; error?: string | undefined; onChange: (next: MenuNotice) => void };

// The pop-up of the table menu (/cardapio): shown once per visit, before the dishes.
export function MenuNoticeEditor({ value, error, onChange }: MenuNoticeEditorProps): ReactNode {
  const notice = value ?? EMPTY_MENU_NOTICE;
  return (
    <section className="card" data-preview-field="menuNotice">
      <h2>Aviso do cardápio</h2>
      <p className="muted">Janela que abre uma vez por visita no cardápio da mesa (QR code), antes dos pratos. Use para avisar de pedido antecipado, pratos em falta ou horários.</p>
      <Toggle label="Mostrar o aviso" isChecked={notice.isEnabled} onChange={(isEnabled) => onChange({ ...notice, isEnabled })} />
      <div className="form-grid">
        <div className="is-wide"><Field label="Título">{(props) => <input {...props} maxLength={120} value={notice.title} onChange={(event) => onChange({ ...notice, title: event.target.value })} />}</Field></div>
        <TranslationsField entityType="site" entityKey="site" path="menuNotice.title" label="Título do aviso do cardápio" />
        <div className="is-wide"><Field label="Texto">{(props) => <textarea {...props} rows={5} maxLength={800} value={notice.message} onChange={(event) => onChange({ ...notice, message: event.target.value })} />}</Field></div>
        <TranslationsField entityType="site" entityKey="site" path="menuNotice.message" label="Texto do aviso do cardápio" />
        <Field label="Texto do botão" hint="Ex.: Entendi, ver cardápio">{(props) => <input {...props} maxLength={40} value={notice.buttonLabel} onChange={(event) => onChange({ ...notice, buttonLabel: event.target.value })} />}</Field>
      </div>
      {error ? <small className="field-error" role="alert">{error}</small> : null}
    </section>
  );
}
