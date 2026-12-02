// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const MARKDOWN_LINK_PATTERN = /\[([^\]]+)\]\([^)\s]+\)/g;

// Package notes may link to a section of the site as `[label](/#eventos)`; chat messages keep only the label.
export function stripMarkdownLinks(text: string): string {
  return text.replace(MARKDOWN_LINK_PATTERN, '$1');
}
