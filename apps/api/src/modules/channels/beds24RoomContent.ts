// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Pure: what the company wrote about a lodging package, turned into the texts Beds24 keeps for a room (and sends to Airbnb with
// the sync type "Everything"). Amenities, inclusions and notes go INTO the description as lines: Beds24's own amenity codes are a
// closed list the package does not use, so nothing is guessed from a free label.
import type { PackageView } from '@/modules/catalog/packages.service';

import { ROOM_NAME_MAXIMUM_LENGTH, type ChannelRoomTexts } from './beds24RoomCreator';

// Airbnb cuts the listing title at 50 characters.
export const HEADLINE_MAXIMUM_LENGTH = ROOM_NAME_MAXIMUM_LENGTH;
// Conservative cap (an assumption, not a documented Beds24 limit): a longer text is cut at a line end, never mid-word.
export const DESCRIPTION_MAXIMUM_LENGTH = 3000;
const SHORT_DESCRIPTION_MAXIMUM_LENGTH = 500;

type RoomContentSource = Pick<PackageView, 'name' | 'description' | 'includes' | 'notes' | 'details'>;

function cutAtLine(text: string, maximum: number): string {
  if (text.length <= maximum) return text;
  const head = text.slice(0, maximum);
  const lineEnd = head.lastIndexOf('\n');
  const wordEnd = head.lastIndexOf(' ');
  const cut = lineEnd > maximum / 2 ? lineEnd : wordEnd > maximum / 2 ? wordEnd : maximum;
  return head.slice(0, cut).trimEnd();
}

function section(title: string, lines: readonly string[]): string {
  const filled = lines.map((line) => line.trim()).filter((line) => line.length > 0);
  return filled.length > 0 ? `${title}\n${filled.map((line) => `- ${line}`).join('\n')}` : '';
}

export function buildRoomTexts(source: RoomContentSource): ChannelRoomTexts {
  const name = source.name.trim();
  const description = source.description.trim();
  const { content } = source.details;
  const parts = [
    description,
    section('O que tem', content.amenities.map((amenity) => amenity.label)),
    section('Está incluso', [...content.inclusions, ...source.includes.split('\n')]),
    section('Bom saber', [...content.notes.map((note) => (note.title.trim() ? `${note.title.trim()}: ${note.text.trim()}` : note.text.trim())), ...source.notes.split('\n')]),
  ].filter((part) => part.length > 0);
  const full = cutAtLine(parts.join('\n\n'), DESCRIPTION_MAXIMUM_LENGTH);
  return {
    displayName: name.slice(0, ROOM_NAME_MAXIMUM_LENGTH),
    roomDescription: cutAtLine(description.length > 0 ? description : full, SHORT_DESCRIPTION_MAXIMUM_LENGTH),
    contentHeadline: name.slice(0, HEADLINE_MAXIMUM_LENGTH),
    contentDescription: full.length > 0 ? full : name,
  };
}
