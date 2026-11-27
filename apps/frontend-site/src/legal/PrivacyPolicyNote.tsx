// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import '../styles/legal.css';

// Under every consent checkbox: the reader can open the policy without losing the form (new tab).
export function PrivacyPolicyNote(): ReactNode {
  return <small className="consent-policy">Veja a <Link to="/privacidade" target="_blank" rel="noopener">Política de Privacidade</Link>.</small>;
}
