// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useLayoutEffect, type RefObject } from 'react';

import { computeWordDelay, isWhitespace, splitIntoWordParts } from './typewriter';

const TEXT_BLOCK_SELECTOR = '.news-prose > :is(p, h2, h3, h4, blockquote, ul, ol)';
const READY_CLASS = 'is-typing-ready';
const WORD_CLASS = 'news-word';
const CARET_CLASS = 'is-caret';
const TYPED_ATTRIBUTE = 'data-typed';
const INTERACTIVE_SELECTOR = 'a, button, input, textarea, select, summary, [role="button"]';
const OBSERVER_OPTIONS = { threshold: 0, rootMargin: '0px 0px -12% 0px' } as const;

type Words = readonly HTMLElement[];
type WrappedBlock = { readonly words: Words; readonly restore: () => void };
type TypingQueue = { readonly enqueue: (words: Words) => void; readonly finish: (words: Words) => void; readonly finishAll: () => void; readonly stop: () => void };

function wrapTextNode(node: Text, words: HTMLElement[]): () => void {
  const created = splitIntoWordParts(node.data).map((part) => {
    if (isWhitespace(part)) return document.createTextNode(part);
    const word = document.createElement('span');
    word.className = WORD_CLASS;
    word.textContent = part;
    words.push(word);
    return word;
  });
  node.replaceWith(...created);
  // Puts React's own text node back, so later renders still find it.
  return () => {
    created[0]?.before(node);
    for (const part of created) part.remove();
  };
}

function wrapBlock(block: Element): WrappedBlock {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node instanceof Text && /\S/.test(node.data)) textNodes.push(node);
  }
  const words: HTMLElement[] = [];
  const restorers = textNodes.map((node) => wrapTextNode(node, words));
  return { words, restore: () => { for (const restore of restorers.reverse()) restore(); } };
}

function createTypingQueue(allWords: readonly Words[]): TypingQueue {
  const waiting: Words[] = [];
  let active: { readonly words: Words; index: number } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let caret: HTMLElement | undefined;
  const moveCaret = (word: HTMLElement | undefined): void => {
    caret?.classList.remove(CARET_CLASS);
    caret = word;
    word?.classList.add(CARET_CLASS);
  };
  const revealAll = (words: Words): void => { for (const word of words) word.setAttribute(TYPED_ATTRIBUTE, ''); };
  const typeNext = (): void => {
    timer = undefined;
    const word = active?.words[active.index];
    if (active !== undefined && word !== undefined) {
      active.index += 1;
      word.setAttribute(TYPED_ATTRIBUTE, '');
      moveCaret(word);
      timer = setTimeout(typeNext, computeWordDelay({ wordCount: active.words.length, isCatchingUp: waiting.length > 0 }));
      return;
    }
    const next = waiting.shift();
    active = next === undefined ? undefined : { words: next, index: 0 };
    if (active === undefined) moveCaret(undefined);
    else typeNext();
  };
  return {
    enqueue: (words) => {
      waiting.push(words);
      if (timer === undefined && active === undefined) typeNext();
    },
    finish: (words) => {
      revealAll(words);
      const position = waiting.indexOf(words);
      if (position >= 0) waiting.splice(position, 1);
      if (active?.words === words) active.index = words.length;
    },
    finishAll: () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      waiting.length = 0;
      active = undefined;
      moveCaret(undefined);
      for (const words of allWords) revealAll(words);
    },
    stop: () => { if (timer !== undefined) clearTimeout(timer); },
  };
}

function observeBlocks(params: { readonly blocks: ReadonlyMap<Element, Words>; readonly queue: TypingQueue }): IntersectionObserver {
  const { blocks, queue } = params;
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const words = blocks.get(entry.target);
      if (words === undefined) continue;
      // Scrolled past before it ever entered the reading area: show it whole, nobody meets blank text going back up.
      if (entry.boundingClientRect.bottom <= 0) queue.finish(words);
      else if (entry.isIntersecting) queue.enqueue(words);
      else continue;
      observer.unobserve(entry.target);
    }
  }, OBSERVER_OPTIONS);
  for (const block of blocks.keys()) observer.observe(block);
  return observer;
}

// The text is typed word by word as each block reaches the screen; one tap shows everything at once.
// Progressive enhancement: the text stays in the page and is only hidden after this runs, never under reduced motion.
export function useTypewriter(articleRef: RefObject<HTMLElement | null>, resetKey: string): void {
  useLayoutEffect(() => {
    const article = articleRef.current;
    const isMotionAllowed = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!article || !isMotionAllowed || !('IntersectionObserver' in window)) return undefined;
    const wrapped = Array.from(article.querySelectorAll(TEXT_BLOCK_SELECTOR), (block) => [block, wrapBlock(block)] as const);
    const queue = createTypingQueue(wrapped.map(([, block]) => block.words));
    article.classList.add(READY_CLASS);
    const observer = observeBlocks({ blocks: new Map(wrapped.map(([element, block]) => [element, block.words])), queue });
    const handleSkip = (event: MouseEvent): void => {
      if (event.target instanceof Element && event.target.closest(INTERACTIVE_SELECTOR) !== null) return;
      observer.disconnect();
      queue.finishAll();
    };
    article.addEventListener('click', handleSkip);
    return () => {
      article.removeEventListener('click', handleSkip);
      observer.disconnect();
      queue.stop();
      article.classList.remove(READY_CLASS);
      for (const [, block] of wrapped.reverse()) block.restore();
    };
  }, [articleRef, resetKey]);
}
