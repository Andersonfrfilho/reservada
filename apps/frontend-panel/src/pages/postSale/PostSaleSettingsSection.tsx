// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { Stepper } from '@/ui/Stepper';
import { TimeInput } from '@/ui/TimeInput';
import { useToast } from '@/ui/Toast';

import { MILESTONE_ORDER, MILESTONE_VIEW, postSaleApi, type MilestoneSettings, type PostSaleMilestone, type PostSaleSettings } from './postSaleApi';

// The stepper counts days away from the stay (always positive); "before" milestones store them negative.
function dayUnit(isBefore: boolean): (value: number) => string {
  return (value) => (value === 0 ? 'no próprio dia' : `${value === 1 ? 'dia' : 'dias'} ${isBefore ? 'antes' : 'depois'}`);
}

// WhatsApp > Pós-venda > Marcos: on/off for the whole post-sale and per milestone, the day and the local time each one goes out.
export function PostSaleSettingsSection(): ReactNode {
  const toast = useToast();
  const resource = useResource(() => postSaleApi.settings(), []);
  const [draft, setDraft] = useState<PostSaleSettings | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const form = draft ?? resource.data;

  function changeMilestone(milestone: PostSaleMilestone, patch: Partial<MilestoneSettings>): void {
    if (form) setDraft({ ...form, milestones: { ...form.milestones, [milestone]: { ...form.milestones[milestone], ...patch } } });
  }

  async function handleSave(): Promise<void> {
    if (!form) return;
    setIsSaving(true);
    try {
      await postSaleApi.save(form);
      setDraft(undefined);
      resource.reload();
      toast.success('Pós-venda salvo. Vale para as reservas confirmadas daqui em diante.');
    } catch (error: unknown) {
      toast.error(errorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  if (resource.isLoading && !form) return <LoadingState label="Carregando o pós-venda…" />;
  if (resource.error && !form) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (!form) return null;
  return (
    <section className="card post-sale-settings" aria-labelledby="post-sale-settings-title">
      <h2 id="post-sale-settings-title">Marcos do pós-venda</h2>
      <p className="hint">As mensagens saem pela linha de pós-venda conectada em <Link to="/whatsapp/conexao">WhatsApp &gt; Conexão</Link>, só para reservas confirmadas, uma de cada vez. Os textos estão em <Link to="/robo#texts">Robô &gt; Textos</Link> (busque "Pós-venda").</p>
      <Toggle label="Enviar mensagens de pós-venda" isChecked={form.isEnabled} onChange={(isEnabled) => setDraft({ ...form, isEnabled })} />
      <ul className="post-sale-milestones">
        {MILESTONE_ORDER.map((milestone) => {
          const view = MILESTONE_VIEW[milestone];
          const settings = form.milestones[milestone];
          return (
            <li key={milestone} className="post-sale-milestone">
              <Toggle label={view.label} isChecked={settings.isEnabled} onChange={(isEnabled) => changeMilestone(milestone, { isEnabled })} />
              <small className="muted">{view.hint}</small>
              {settings.isEnabled ? (
                <div className="post-sale-milestone-when">
                  <Stepper label={`Quando (em relação à ${view.anchor})`} value={Math.abs(settings.dayOffset)} minimum={0} maximum={milestone === 'before_check_in' ? 30 : 120} unit={dayUnit(milestone === 'before_check_in')}
                    onChange={(days) => changeMilestone(milestone, { dayOffset: milestone === 'before_check_in' ? -days : days })} />
                  <div className="field"><label>Horário</label><TimeInput value={settings.time} aria-label={`Horário: ${view.label}`} onChange={(time) => changeMilestone(milestone, { time })} /></div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <Field label="Cupom para voltar" hint="O código que vai na mensagem de cupom (crie em Site > Campanhas).">
        {(props) => <input {...props} value={form.returnCouponCode} maxLength={40} onChange={(event) => setDraft({ ...form, returnCouponCode: event.target.value.toUpperCase() })} />}
      </Field>
      <div className="company-actions"><button type="button" className="btn btn-primary" disabled={isSaving || draft === undefined} onClick={() => void handleSave()}><Icon name="check" />{isSaving ? 'Salvando…' : 'Salvar'}</button></div>
    </section>
  );
}
