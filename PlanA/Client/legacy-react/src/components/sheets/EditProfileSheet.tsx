import React, { useState } from 'react';
import { useApp } from '../../hooks/useApp';
import { sfx } from '../../utils/sfx';
import { buzz } from '../../utils/helpers';

export const EditProfileSheet: React.FC = () => {
  const { t, profile, updateProfile, showToast, closeSheet } = useApp();
  const [name, setName] = useState<string>(profile.name || '');
  const [phone, setPhone] = useState<string>(profile.phone || '');
  const [birthday, setBirthday] = useState<string>(profile.birthday || '');

  const handleSave = () => {
    updateProfile({
      name: name.trim() || null,
      phone: phone.trim(),
      birthday
    });
    sfx.success();
    buzz(10);
    showToast(t('profileSaved'));
    closeSheet();
  };

  return (
    <div className="sheet-content-inner">
      <div className="group">
        <label className="field">
          <span>{t('name')}</span>
          <input
            id="epName"
            type="text"
            autoComplete="name"
            value={name}
            placeholder={t('yourName')}
            onChange={e => setName(e.target.value)}
          />
        </label>
        <label className="field">
          <span>{t('phone')}</span>
          <input
            id="epPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            placeholder={t('optionalField')}
            onChange={e => setPhone(e.target.value)}
          />
        </label>
        <label className="field">
          <span>{t('birthday')}</span>
          <input
            id="epBday"
            type="date"
            value={birthday}
            onChange={e => setBirthday(e.target.value)}
          />
        </label>
      </div>

      <p className="sec-f">{t('epNote')}</p>

      <div className="stack mt">
        <button className="btn" type="button" onClick={handleSave}>
          {t('save')}
        </button>
      </div>
    </div>
  );
};
