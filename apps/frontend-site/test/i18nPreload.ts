// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// bun test has no import.meta.glob: the test preload registers every locale file from disk.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { SITE_LOCALES } from '../../api/src/shared/i18n/siteLocales';

import { registerMessages, type MessageTree } from '../src/i18n/messages';

const LOCALES_DIRECTORY = join(import.meta.dir, '..', 'src', 'i18n', 'locales');

for (const locale of SITE_LOCALES) {
  const directory = join(LOCALES_DIRECTORY, locale);
  const files = readdirSync(directory).filter((file) => file.endsWith('.locale.json'));
  registerMessages(locale, Object.fromEntries(files.map((file) => [file.replace('.locale.json', ''), JSON.parse(readFileSync(join(directory, file), 'utf8')) as MessageTree])));
}
