// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { DemoGuestSpec } from './demoCommunityGuests';

// Placeholder pictures of the fictional pack; the product never ships a client's photos.
export const DEMO_GALLERY_PHOTO_FILES = ['gallery-1.png', 'gallery-2.png', 'gallery-3.png'] as const;
export const DEMO_SUITE_PHOTO_FILE = 'room-suite.png';

export const DEMO_GUESTS: readonly DemoGuestSpec[] = [
  { fullName: 'Ana Lúcia Prado', emailName: 'ana.lucia.hospede' },
  { fullName: 'Carlos Menezes', emailName: 'carlos.hospede' },
  { fullName: 'Beatriz Tavares', emailName: 'beatriz.hospede' },
  { fullName: 'Rogério Alves', emailName: 'rogerio.hospede' },
  { fullName: 'Fernanda Lopes', emailName: 'fernanda.hospede' },
] as const;

export const DEMO_REJECTION_NOTE = 'Não conseguimos publicar: o texto cita outra hospedagem. Conte só a sua estadia aqui e envie de novo.';
export const DEMO_REPORT_REASON = 'Esse relato parece exagerado e não condiz com o que vi no local.';
export const DEMO_REVISED_BODY_SUFFIX = '\n\nAtualização: voltamos no mês seguinte e o café da manhã continuou impecável.';

export const buildGalleryBody = (photoUrls: readonly string[]): string => [
  'Passamos o fim de semana em família e saímos com vontade de voltar. O quarto era aconchegante, a varanda tinha vista para o pomar e o silêncio da manhã não tem preço.',
  photoUrls.map((url, index) => `![${['Varanda ao amanhecer', 'Mesa do café da manhã', 'Pomar no fim da tarde'][index] ?? 'Foto'}](${url} "${['Varanda ao amanhecer', 'Café da manhã colonial', 'O pomar visto da trilha'][index] ?? ''}")`).join('\n'),
  'Obrigada a toda a equipe pelo carinho.',
].join('\n\n');

export const buildReportedBody = (photoUrl: string): string => [
  'Fui comemorar o aniversário da minha esposa e o almoço de domingo foi o ponto alto da viagem.',
  `![Suíte onde ficamos](${photoUrl} "A suíte, logo na chegada")`,
  'Recomendo reservar com antecedência: a casa enche rápido.',
].join('\n\n');

export const PENDING_BODY = 'Foi a nossa primeira viagem com o bebê e fomos muito bem recebidos. Deixaram um berço no quarto sem que precisássemos pedir.';
export const REJECTED_BODY = 'A estadia foi boa, mas a pousada vizinha é muito melhor e mais barata. Fica a dica para quem está planejando.';
export const REVISED_BODY = 'Viemos para um retiro de três dias e o ritmo daqui foi exatamente o que precisávamos: trilha pela manhã, rede à tarde e jantar à luz de velas.';
