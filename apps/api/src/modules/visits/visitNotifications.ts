// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { MAIL_TEMPLATE_KEY } from '@/modules/mail/mail.constant';
import type { MailService } from '@/modules/mail/mail.service';
import { isDemoPhoneNumber } from '@/modules/mail/demoRecipients';
import { PANEL_LINK, STAFF_NOTIFICATION_CATEGORY } from '@/modules/notification/staffNotification.constant';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { formatIsoDateBr } from '@/shared/time/dates';

import { VISIT_OCCASION_LABEL } from './visits.constant';
import type { VisitView, VisitsService } from './visits.service';

const PANEL_VISITS_PATH = '/painel/visitas';

function describeOccasion(visit: VisitView): string {
  return visit.occasionKind === 'other' && visit.occasionNote ? visit.occasionNote : VISIT_OCCASION_LABEL[visit.occasionKind];
}

function describeVisitWish(visit: VisitView): string {
  if (visit.visitDate === null) return 'Sem preferência de dia';
  return `${formatIsoDateBr(visit.visitDate)}${visit.visitTime === null ? '' : ` às ${visit.visitTime}`}`;
}

// The team hears about a visit request in the bell and by e-mail as soon as it is saved (no guest data in the bell title).
export function registerVisitNotifications(params: { readonly visitsService: VisitsService; readonly notifyStaff: NotifyStaff; readonly mail: MailService }): void {
  params.visitsService.onCreated = async (tenantId, visit) => {
    await params.notifyStaff({
      tenantId, category: STAFF_NOTIFICATION_CATEGORY.VISIT, title: 'Novo pedido de visita ao espaço de eventos',
      message: `${visit.guestName} · evento em ${formatIsoDateBr(visit.eventDate)} · ${visit.guests} ${visit.guests === 1 ? 'pessoa' : 'pessoas'}`,
      link: PANEL_LINK.VISIT(visit.code), dedupeKey: `visit:created:${visit.id}`,
    });
    if (isDemoPhoneNumber(visit.guestPhone)) return;
    await params.mail.sendStaffMail({
      tenantId, templateKey: MAIL_TEMPLATE_KEY.STAFF_NEW_VISIT, dedupeKey: `mail:staff-visit:${visit.id}`, buttonLabel: 'Abrir no painel',
      panelPath: `${PANEL_VISITS_PATH}?q=${encodeURIComponent(visit.code)}`,
      variables: {
        visitCode: visit.code, guestName: visit.guestName, eventDate: formatIsoDateBr(visit.eventDate), guestsCount: String(visit.guests),
        occasionText: describeOccasion(visit), visitWish: describeVisitWish(visit),
      },
    });
  };
}
