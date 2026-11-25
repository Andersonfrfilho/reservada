// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

const ADA_WEBSITE_URL = 'https://adatechnology.com.br';

export function AdaFooter(): ReactNode {
  const year = new Date().getFullYear();
  return (
    <footer className="ada-attribution">
      <img className="ada-attribution-mark" src="/painel/assets/ada-technology.png" alt="" aria-hidden="true" width="96" height="86" />
      <span className="ada-attribution-text">
        <span>
          © {year} <a href={ADA_WEBSITE_URL} target="_blank" rel="noreferrer">Ada Technology</a> — Reservada. Todos os direitos reservados.
        </span>
      </span>
    </footer>
  );
}
