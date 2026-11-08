import React from 'react';
import { useApp } from '../hooks/useApp';
import { CAFE } from '../constants/cafe';
import { Icon } from './Icon';
import { asset } from '../utils/asset';

export const Identity: React.FC = () => {
  const { t } = useApp();

  return (
    <div className="identity">
      <div className="avatar">
        <img src={asset('emblem.png')} alt={t('emblem')} width="176" height="184" />
      </div>
      <div className="id-text">
        <h1 className="wordmark">
          <span className="sr">{t('brand')}</span>
          <i aria-hidden="true" />
          <i className="g" aria-hidden="true" />
        </h1>
        <p className="id-sub">{t('tagline')}</p>
        <a
          className="id-link"
          data-link="website"
          href={CAFE.links.website}
          target="_blank"
          rel="noopener noreferrer"
        >
          maroufcoffee.com
          <Icon name="i-ext" />
        </a>
      </div>
    </div>
  );
};
