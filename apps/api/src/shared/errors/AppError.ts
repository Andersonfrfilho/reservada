// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ERROR_CODES, type ErrorCode } from './codes';

type AppErrorParams = {
  readonly code: ErrorCode;
  readonly message: string;
  readonly status: number;
  readonly details?: unknown;
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: unknown;

  constructor({ code, message, status, details }: AppErrorParams) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export class DomainError extends AppError {}

export class ValidationError extends DomainError {
  constructor(message: string, details?: unknown) {
    super({ code: ERROR_CODES.VALIDATION_FAILED, message, status: 400, details });
  }
}

export class MinimumAgeNotMetError extends DomainError {
  constructor(minimumAge: number | undefined) {
    super({ code: ERROR_CODES.MINIMUM_AGE_NOT_MET, message: `Este item é só para maiores de ${minimumAge ?? 18} anos`, status: 400, details: { minimumAge } });
  }
}

export class BirthDateRequiredError extends DomainError {
  constructor(minimumAge: number | undefined) {
    super({ code: ERROR_CODES.BIRTH_DATE_REQUIRED, message: `Informe a data de nascimento: este item é só para maiores de ${minimumAge ?? 18} anos`, status: 400, details: { field: 'birthDate', minimumAge } });
  }
}

export class StayingGuestsOnlyError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.STAYING_GUESTS_ONLY, message: 'Este item é só para hóspedes com estadia ativa', status: 400 });
  }
}

export class NotFoundError extends DomainError {
  constructor(resource: string) {
    super({ code: ERROR_CODES.NOT_FOUND, message: `${resource} não encontrado`, status: 404 });
  }
}

export class ReservationAlreadyLinkedError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.RESERVATION_ALREADY_LINKED, message: 'Esta reserva já está ligada a outra conta', status: 409 });
  }
}

// The same network keeps too many unpaid holds on the site (one person trying many phones to block the calendar). The maximum is not told.
export class ActiveHoldsPerNetworkLimitReachedError extends DomainError {
  constructor() {
    super({
      code: ERROR_CODES.ACTIVE_HOLDS_PER_NETWORK_LIMIT_REACHED, status: 409,
      message: 'Há muitas reservas aguardando pagamento feitas a partir desta conexão. Pague uma delas ou aguarde o prazo para fazer outra.',
    });
  }
}

export class ReservationDatesUnavailableError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.RESERVATION_DATES_UNAVAILABLE, message: 'Estas datas já estão reservadas para este pacote', status: 409 });
  }
}

export class ActiveHoldsLimitReachedError extends DomainError {
  constructor(maximum: number) {
    super({
      code: ERROR_CODES.ACTIVE_HOLDS_LIMIT_REACHED, status: 409, details: { maximum },
      message: `Você já tem ${maximum} reserva${maximum === 1 ? '' : 's'} aguardando pagamento. Pague ou aguarde o prazo de uma delas para fazer outra.`,
    });
  }
}

export class HoldTimerNotLiveError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.HOLD_TIMER_NOT_LIVE, message: 'Não foi possível agendar o prazo da reserva. Tente novamente.', status: 500 });
  }
}

export class ReservationChangedMeanwhileError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.RESERVATION_CHANGED_MEANWHILE, message: 'A reserva foi alterada enquanto você a revisava. Abra de novo e repita a ação.', status: 409 });
  }
}

export class ChargeNotCancellableError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.CHARGE_NOT_CANCELLABLE, message: 'Só uma cobrança ainda em aberto pode ser cancelada (paga, estornada ou já cancelada não).', status: 409 });
  }
}

export class PaymentAlreadyReceivedError extends DomainError {
  constructor(message = 'Já recebemos o pagamento desta reserva: não dá mais para trocar a forma de pagamento.') {
    super({ code: ERROR_CODES.PAYMENT_ALREADY_RECEIVED, message, status: 409 });
  }
}

export class CancellationWindowClosedError extends DomainError {
  constructor(message: string) {
    super({ code: ERROR_CODES.CANCELLATION_WINDOW_CLOSED, message, status: 409 });
  }
}

export class CancellationAlreadyRequestedError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.CANCELLATION_ALREADY_REQUESTED, message: 'Já recebemos o seu pedido de cancelamento desta reserva. A equipe responde em breve.', status: 409 });
  }
}

// The guest cancelled as many paid reservations as the company allows in the year: new bookings wait for the team (the message names the way to reach them).
export class GuestBookingBlockedError extends DomainError {
  constructor(message: string) {
    super({ code: ERROR_CODES.GUEST_BOOKING_BLOCKED, message, status: 403 });
  }
}

export class RefundInvalidAmountError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.REFUND_INVALID, message: 'O valor do estorno passa do que ainda pode ser devolvido, ou a cobrança não está paga.', status: 400 });
  }
}

export class RefundConflictError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.REFUND_CONFLICT, message: 'Este estorno mudou enquanto você o revisava. Abra a cobrança de novo.', status: 409 });
  }
}

export class StayRecordAlreadyExistsError extends DomainError {
  constructor(kind: 'check_in' | 'check_out') {
    super({ code: ERROR_CODES.STAY_RECORD_ALREADY_EXISTS, message: kind === 'check_in' ? 'A entrada desta reserva já foi registrada.' : 'A saída desta reserva já foi registrada.', status: 409 });
  }
}

export class PriceChangedMeanwhileError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.PRICE_CHANGED_MEANWHILE, message: 'O valor mudou enquanto você reservava (uma oferta acabou ou mudou). Confira o novo valor e tente de novo.', status: 409 });
  }
}

export class FrozenPriceEditRefusedError extends DomainError {
  constructor() {
    super({
      code: ERROR_CODES.FROZEN_PRICE_EDIT_REFUSED, status: 400,
      message: 'O valor desta reserva já foi fixado. Mudar o pacote, as datas ou o número de pessoas muda o valor: cancele e crie uma nova reserva, ou ajuste o valor com a equipe.',
    });
  }
}

export class TenantHolidayDuplicateError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.TENANT_HOLIDAY_DUPLICATE, message: 'Já existe um feriado cadastrado nesta data', status: 409 });
  }
}

export class UnauthenticatedError extends DomainError {
  constructor(message = 'Sessão inválida ou expirada') {
    super({ code: ERROR_CODES.UNAUTHENTICATED, message, status: 401 });
  }
}

export class ForbiddenError extends DomainError {
  constructor(message = 'Sem permissão para esta ação') {
    super({ code: ERROR_CODES.FORBIDDEN, message, status: 403 });
  }
}

// Whole minutes up to two hours, then hours: the wait a person can act on.
export function describeWait(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  if (minutes <= 120) return `Muitas tentativas. Tente de novo em ${minutes} min.`;
  return `Muitas tentativas. Tente de novo em ${Math.ceil(minutes / 60)} h.`;
}

export class RateLimitedError extends DomainError {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super({ code: ERROR_CODES.RATE_LIMITED, message: describeWait(retryAfterSeconds), status: 429 });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ExportTooLargeError extends DomainError {
  constructor(params: { readonly total: number; readonly maximumRows: number }) {
    super({
      code: ERROR_CODES.EXPORT_TOO_LARGE, status: 422, details: params,
      message: `São ${params.total} resultados e o limite de uma planilha é ${params.maximumRows}. Filtre mais (período, status) e exporte de novo.`,
    });
  }
}
