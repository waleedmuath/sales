import React, { useState } from 'react';
import { useApp } from '../../hooks/useApp';
import { sfx } from '../../utils/sfx';
import { buzz } from '../../utils/helpers';

export const EditProfileSheet: React.FC = () => {
  const { t, profile, server, showToast, closeSheet } = useApp();
  const [name, setName] = useState<string>(profile.name);
  const [birthday, setBirthday] = useState<string>(profile.birthday);
  const [marketing, setMarketing] = useState<boolean>(profile.marketing);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await server.saveProfile({ name: name.trim(), ...(birthday ? { birthday } : {}), marketing });
      sfx.success();
      buzz(10);
      showToast(t('profileSaved'));
      closeSheet();
    } catch {
      showToast(t('errGeneric'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="group">
        <label className="field">
          <span>{t('name')}</span>
          <input id="epName" type="text" autoComplete="name" value={name} maxLength={60} placeholder={t('yourName')} onChange={e => setName(e.target.value)} />
        </label>
        <div className="field">
          <span>{t('phone')}</span>
          <span className="kv-v mono" dir="ltr">{profile.phone}</span>
        </div>
        <label className="field">
          <span>{t('birthday')}</span>
          <input id="epBday" type="date" value={birthday} max={new Date().toISOString().slice(0, 10)} onChange={e => setBirthday(e.target.value)} />
        </label>
        <label className="sw-row">
          <span>{t('marketingOptIn')}</span>
          <input className="switch" type="checkbox" role="switch" checked={marketing} onChange={e => setMarketing(e.target.checked)} />
        </label>
      </div>

      <p className="sec-f">{t('epNote')}</p>

      <div className="stack mt">
        <button className="btn" type="button" disabled={saving || !name.trim()} onClick={() => { void handleSave(); }}>
          {t('save')}
        </button>
      </div>
    </>
  );
};
