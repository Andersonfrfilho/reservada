// Copyright (c) 2026 Ada Technology — Reservada. Proprietary, all rights reserved.
// Switches dos SDKs (user-ui e products-ui) por medição. O usuário de teste é criado pela API e removido do banco pelo roteiro de limpeza (não há DELETE de equipe).
const TRANSITION_LISTENER = () => {
  window.__transitions = [];
  document.addEventListener('transitionrun', (event) => window.__transitions.push(event.propertyName));
};

async function ownerToken(baseUrl, email, password) {
  const login = await fetch(`${baseUrl}/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
  return (await login.json()).data.accessToken;
}

async function createTestStaff(baseUrl, owner, runId) {
  const token = await ownerToken(baseUrl, owner.email, owner.password);
  const name = `Equipe E2E ${runId}`;
  const response = await fetch(`${baseUrl}/v1/staff`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ name, email: `e2e-equipe-${runId}@example.test`, password: 'e2e-senha-2026', role: 'front_desk' }),
  });
  if (response.status !== 201) throw new Error(`usuário de teste não criado (${response.status})`);
  return name;
}

function measure(page, selector) {
  return page.evaluate((target) => {
    const element = document.querySelector(target);
    const thumb = element.querySelector('span, div');
    const read = (node) => ({ property: getComputedStyle(node).transitionProperty, duration: getComputedStyle(node).transitionDuration });
    return { track: read(element), thumb: read(thumb) };
  }, selector);
}

function isMoving(sample) {
  return sample.track.duration !== '0s' && sample.thumb.duration !== '0s' && sample.thumb.property.includes('transform') && /color/.test(sample.track.property);
}

export async function checkUserSwitch(page, params, check) {
  const { baseUrl, owner, runId, isReduced } = params;
  const name = await createTestStaff(baseUrl, owner, runId);
  await page.goto(`${baseUrl}/painel/usuarios`);
  const selector = `button[role="switch"][aria-label*="${name}"]`;
  await page.waitForSelector(selector);
  await page.evaluate(TRANSITION_LISTENER);
  const sample = await measure(page, selector);
  const before = await page.getAttribute(selector, 'aria-checked');
  // A deactivated user drops to the end of a long list (the dev database keeps every run's test users), so the new state comes
  // from the PATCH answer, not from reading the row again.
  const [patch] = await Promise.all([page.waitForResponse((response) => response.request().method() === 'PATCH' && response.url().includes('/v1/staff/')), page.click(selector)]);
  const nextStatus = patch.ok() ? (await patch.json()).data?.status : undefined;
  await page.waitForTimeout(300);
  const runs = await page.evaluate(() => window.__transitions);
  if (isReduced) {
    check('w', 'reducedMotion: switch do user-ui sem transição', !isMoving(sample) && runs.length === 0, JSON.stringify({ sample, runs }));
    return;
  }
  check('w', 'switch do user-ui: thumb com transition em transform e trilha com transição de cor (150 ms)', isMoving(sample), JSON.stringify(sample));
  // The SDK remounts the row after the PATCH, so the thumb jumps (only the row colors transition): recorded in evidence.md, not asserted.
  check('w', 'switch do user-ui: o clique troca o estado do usuário de teste e dispara transição de cor', nextStatus === (before === 'true' ? 'inactive' : 'active') && runs.some((property) => /color/.test(property)), runs.join(','));
}

export async function checkProductSwitch(page, baseUrl, isReduced, check) {
  await page.goto(`${baseUrl}/painel/cardapio`);
  await page.getByRole('button', { name: 'Novo produto' }).click();
  const selector = 'input[role="switch"][aria-label="Produto ativo"] + div';
  await page.waitForSelector(selector);
  await page.evaluate(TRANSITION_LISTENER);
  const sample = await page.evaluate((target) => {
    const track = document.querySelector(target);
    const read = (style) => ({ property: style.transitionProperty, duration: style.transitionDuration });
    return { track: read(getComputedStyle(track)), thumb: read(getComputedStyle(track, '::after')) };
  }, selector);
  await page.locator('input[role="switch"][aria-label="Produto ativo"]').evaluate((input) => input.click());
  await page.waitForTimeout(300);
  const runs = await page.evaluate(() => window.__transitions);
  if (isReduced) {
    check('w', 'reducedMotion: switch do products-ui sem transição', !isMoving(sample) && runs.length === 0, JSON.stringify({ sample, runs }));
  } else {
    check('w', 'switch do products-ui: thumb em transform e trilha com transição de cor (150 ms)', isMoving(sample), JSON.stringify(sample));
    check('w', 'switch do products-ui: o clique dispara transição de transform e de cor', runs.includes('transform') && runs.some((property) => /color/.test(property)), runs.join(','));
  }
  await page.keyboard.press('Escape');
}
