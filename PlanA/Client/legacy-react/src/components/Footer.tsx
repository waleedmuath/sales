import React from 'react';
import { useApp } from '../hooks/useApp';

export const Footer: React.FC = () => {
  const { t } = useApp();

  return (
    <footer className="foot reveal" style={{ '--i': 8 } as React.CSSProperties}>
      <span className="foot-em" aria-hidden="true" />
      <span>
        <b>{t('brand')}</b> · <span>{t('since')}</span>
      </span>
      <span>{t('powered')}</span>
    </footer>
  );
};
