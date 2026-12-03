// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { t } from '../../i18n/messages';
import { Icon } from './Icon';

type PaymentStepBoundaryProps = { readonly children: ReactNode; readonly onClose: () => void };
type PaymentStepBoundaryState = { readonly hasFailed: boolean };

// The payment step is a lazy chunk with a third-party card: if it cannot load or render, the pre-reservation is still received, so the guest keeps the success content and a way to the guest area.
export class PaymentStepBoundary extends Component<PaymentStepBoundaryProps, PaymentStepBoundaryState> {
  override state: PaymentStepBoundaryState = { hasFailed: false };

  static getDerivedStateFromError(): PaymentStepBoundaryState {
    return { hasFailed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('payment step failed to render', error.name, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.hasFailed) return this.props.children;
    return (
      <p className="portal-note" role="status">
        <Icon name="message" />
        <span>{t('payment.unavailable')} <Link to="/conta" onClick={this.props.onClose}>{t('reservation.common.trackInAccount')}</Link></span>
      </p>
    );
  }
}
