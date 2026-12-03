// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { JourneyDeviationId, JourneyPaymentMethod, JourneyStepId, JourneyStepState } from './reservationJourney';

type JourneyId = JourneyStepId | JourneyDeviationId;

export const JOURNEY_STEP_LABEL: Record<JourneyId, string> = {
  request: 'Pedido', held: 'Pré-reserva', payment: 'Pagamento', clearing: 'Em confirmação', confirmed: 'Confirmada',
  expired: 'Expirada', cancelled: 'Cancelada', refused: 'Recusada', refunded: 'Estornada', chargeback: 'Contestada',
};

// What the step means for the team and what happens next; the deviations say what to do.
export const JOURNEY_STEP_HINT: Record<JourneyId, string> = {
  request: 'Pedido recebido. Confirme ou recuse pelo painel; a pessoa não é avisada sozinha, use Responder pelo WhatsApp.',
  held: 'Pré-reserva criada: as datas ficam bloqueadas até o prazo para pagar o sinal.',
  payment: 'Aguardando o sinal. Se o prazo vencer sem pagamento, a reserva expira sozinha e as datas são liberadas.',
  clearing: 'Pagamento aprovado, aguardando a compensação. As datas seguem bloqueadas e a reserva confirma sozinha quando o Asaas avisar o recebimento.',
  confirmed: 'Reserva confirmada: as datas estão garantidas.',
  expired: 'O prazo venceu sem pagamento e as datas foram liberadas. Se a pessoa ainda quiser, crie uma nova reserva; um pagamento que chegar depois reabre esta se as datas estiverem livres.',
  cancelled: 'Reserva cancelada e datas liberadas. Se já houve pagamento, confira o estorno com a pessoa.',
  refused: 'Pedido recusado. Avise a pessoa pelo WhatsApp e ofereça outra data.',
  refunded: 'O valor foi estornado. Confira se a reserva deve ser cancelada e avise a pessoa.',
  chargeback: 'O pagamento foi contestado no banco ou no cartão. A reserva não é cancelada sozinha: decida com a pessoa e reúna os comprovantes no Asaas.',
};

export const JOURNEY_METHOD_HINT: Record<'payment' | 'clearing', Record<JourneyPaymentMethod, string>> = {
  payment: {
    pix: 'Pix: confirma na hora, assim que o banco avisa.',
    card: 'Cartão: depois de aprovado, o valor espera a liberação pela operadora.',
    boleto: 'Boleto: compensa em 1 a 3 dias úteis depois do pagamento.',
  },
  clearing: {
    pix: 'Pix: costuma confirmar assim que o valor é recebido.',
    card: 'Cartão: aguarda a liberação pela operadora do cartão.',
    boleto: 'Boleto: a compensação leva de 1 a 3 dias úteis.',
  },
};

export const JOURNEY_STATE_LABEL: Record<JourneyStepState, string> = { done: 'concluída', current: 'etapa atual', upcoming: 'próxima etapa', deviation: 'etapa atual' };
export const JOURNEY_ARIA_LABEL = 'Andamento da reserva';
