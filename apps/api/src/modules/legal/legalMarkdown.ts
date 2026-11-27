// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

// Small markdown subset (headings, lists, bold, links) rendered on the server so crawlers read the page without running scripts.
// Everything is escaped first; only http(s), mailto and site-relative links survive.
const LINK_PATTERN = /\[([^\]]+)\]\(((?:https?:\/\/|mailto:|\/)[^\s)]*)\)/g;

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderInline(raw: string): string {
  const escaped = escapeHtml(raw);
  const withLinks = escaped.replace(LINK_PATTERN, (_match, label: string, href: string) => `<a href="${href}" rel="noreferrer">${label}</a>`);
  return withLinks.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

const HEADING = /^(#{1,4})\s+(.*)$/;
const BULLET = /^[-*]\s+(.*)$/;
const ORDERED = /^\d+\.\s+(.*)$/;

export function renderMarkdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const output: string[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = (lines[index] ?? '').trimEnd();
    const heading = HEADING.exec(line);
    if (line.trim() === '') { index += 1; continue; }
    if (heading) {
      const level = Math.min(Math.max((heading[1] ?? '#').length, 2), 5);
      output.push(`<h${level}>${renderInline(heading[2] ?? '')}</h${level}>`);
      index += 1;
      continue;
    }
    const pattern = BULLET.test(line) ? BULLET : ORDERED.test(line) ? ORDERED : undefined;
    if (pattern) {
      const items: string[] = [];
      while (index < lines.length && pattern.test((lines[index] ?? '').trimEnd())) { items.push(pattern.exec((lines[index] ?? '').trimEnd())?.[1] ?? ''); index += 1; }
      const tag = pattern === BULLET ? 'ul' : 'ol';
      output.push(`<${tag}>${items.map((item) => `<li>${renderInline(item)}</li>`).join('')}</${tag}>`);
      continue;
    }
    const paragraph: string[] = [];
    while (index < lines.length && (lines[index] ?? '').trim() !== '' && !HEADING.test(lines[index] ?? '') && !BULLET.test(lines[index] ?? '') && !ORDERED.test(lines[index] ?? '')) { paragraph.push((lines[index] ?? '').trim()); index += 1; }
    output.push(`<p>${paragraph.map(renderInline).join('<br>')}</p>`);
  }
  return output.join('\n');
}

export { escapeHtml };
