// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { ADA_WEBSITE_URL, CLIENT_NAME } from '../lib/constants';

export function SiteFooter(): ReactNode {
  const year = new Date().getFullYear();
  return (
    <footer className="site-footer">
      <img className="ada-mark" src={`${import.meta.env.BASE_URL}icons/ada-technology.png`} alt="" aria-hidden="true" width="96" height="86" />
      <p className="ada-lines">
        <span>
          © {year} {CLIENT_NAME}. Todos os direitos reservados.
        </span>
        <span>
          Plataforma Reservada — uma solução{' '}
          <a href={ADA_WEBSITE_URL} target="_blank" rel="noreferrer">
            Ada Technology
          </a>
        </span>
      </p>
    </footer>
  );
}
