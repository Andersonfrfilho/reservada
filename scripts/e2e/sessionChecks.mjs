// Copyright (c) 2026 Ada Technology — Reservada. Proprietary, all rights reserved.
// Refresh concorrente: duas abas do painel (mesmo cookie) recarregadas juntas continuam logadas.
const ROUNDS = 3;

export async function checkConcurrentRefresh(ownerPage, baseUrl, check) {
  const second = await ownerPage.context().newPage();
  await second.goto(`${baseUrl}/painel/reservas`);
  for (let round = 1; round <= ROUNDS; round += 1) {
    await Promise.all([ownerPage.reload(), second.reload()]);
    await Promise.all([ownerPage.getByRole('heading', { name: 'Reservas' }).first().waitFor(), second.getByRole('heading', { name: 'Reservas' }).first().waitFor()]);
    const isLogged = !ownerPage.url().includes('/login') && !second.url().includes('/login');
    check('s', `refresh concorrente: duas abas recarregadas juntas continuam logadas (rodada ${round})`, isLogged);
  }
  await second.close();
}
