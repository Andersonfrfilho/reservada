// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readFile } from 'node:fs/promises';

import type { CommunityAuthorContext, ContentModule } from '@adatechnology/content-module';

import {
  DEMO_GALLERY_PHOTO_FILES, DEMO_REJECTION_NOTE, DEMO_REPORT_REASON, DEMO_REVISED_BODY_SUFFIX, DEMO_SUITE_PHOTO_FILE,
  PENDING_BODY, REJECTED_BODY, REVISED_BODY, buildGalleryBody, buildReportedBody,
} from './demoCommunityContent.constant';

type UseCases = ContentModule['useCases'];

const PHOTO_DIRECTORY = new URL('../tenant-packs/pousada-exemplo/photos/', import.meta.url);
const PNG_MIME = 'image/png';

// Photos go through the guest's own upload use case, so they are registered like the real ones (only the author's own photos may enter the text).
async function uploadPhotos(params: { readonly useCases: UseCases; readonly author: CommunityAuthorContext; readonly files: readonly string[] }): Promise<readonly string[]> {
  const upload = params.useCases.uploadCommunityImage;
  if (!upload) throw new Error('O módulo de conteúdo não tem upload de fotos da comunidade.');
  const contents = await Promise.all(params.files.map((file) => readFile(new URL(file, PHOTO_DIRECTORY))));
  const uploaded = await Promise.all(contents.map((bytes) => upload.execute({ author: params.author, bytes, mimeType: PNG_MIME })));
  return uploaded.map((image) => image.url);
}

async function writeAndSubmit(params: { readonly useCases: UseCases; readonly author: CommunityAuthorContext; readonly title: string; readonly body: string; readonly displayName?: string }): Promise<string> {
  const { useCases, author } = params;
  const created = await useCases.createCommunityPost?.execute({ author, input: { title: params.title, body: params.body, ...(params.displayName ? { displayName: params.displayName } : {}) } });
  if (!created) throw new Error('O módulo de conteúdo não tem posts da comunidade.');
  await useCases.submitCommunityPost?.execute({ author, id: created.id, termsAccepted: true });
  return created.id;
}

export type DemoCommunityPostsResult = { readonly published: number; readonly pending: number; readonly rejected: number; readonly revisions: number; readonly reports: number };

// Real transitions in the module's own order: write, submit, then the team decides.
export async function seedDemoCommunityPosts(params: { readonly useCases: UseCases; readonly tenantId: string; readonly staffId: string; readonly authors: readonly CommunityAuthorContext[] }): Promise<DemoCommunityPostsResult> {
  const { useCases, tenantId } = params;
  const [gallery, reported, pending, rejected, reviser] = params.authors as readonly [CommunityAuthorContext, CommunityAuthorContext, CommunityAuthorContext, CommunityAuthorContext, CommunityAuthorContext];
  const decide = { companyId: tenantId, actorUserId: params.staffId };
  const [galleryPhotos, suitePhotos] = await Promise.all([
    uploadPhotos({ useCases, author: gallery, files: DEMO_GALLERY_PHOTO_FILES }),
    uploadPhotos({ useCases, author: reported, files: [DEMO_SUITE_PHOTO_FILE] }),
  ]);

  const galleryId = await writeAndSubmit({ useCases, author: gallery, title: 'Um fim de semana que pediu bis', body: buildGalleryBody(galleryPhotos), displayName: 'Ana Lúcia' });
  const reportedId = await writeAndSubmit({ useCases, author: reported, title: 'Aniversário com almoço de domingo', body: buildReportedBody(suitePhotos[0] ?? '') });
  await writeAndSubmit({ useCases, author: pending, title: 'Primeira viagem com o bebê', body: PENDING_BODY });
  const rejectedId = await writeAndSubmit({ useCases, author: rejected, title: 'Dica para quem está planejando', body: REJECTED_BODY });
  const revisedId = await writeAndSubmit({ useCases, author: reviser, title: 'Retiro de três dias', body: REVISED_BODY });

  await Promise.all([galleryId, reportedId, revisedId].map((id) => useCases.approveCommunityPost?.execute({ ...decide, id })));
  await useCases.rejectCommunityPost?.execute({ ...decide, id: rejectedId, input: { note: DEMO_REJECTION_NOTE } });
  await useCases.updateOwnCommunityPost?.execute({ author: reviser, id: revisedId, input: { body: `${REVISED_BODY}${DEMO_REVISED_BODY_SUFFIX}` } });
  await useCases.createPostReport?.execute({ companyId: tenantId, postId: reportedId, input: { reason: DEMO_REPORT_REASON } });
  return { published: 3, pending: 1, rejected: 1, revisions: 1, reports: 1 };
}
