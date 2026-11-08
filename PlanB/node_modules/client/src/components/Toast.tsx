import React, { useEffect, useState } from 'react';
import { useApp } from '../hooks/useApp';

export const Toast: React.FC = () => {
  const { toastMsg, toastId } = useApp();
  const [activeToast, setActiveToast] = useState<{ msg: string; show: boolean } | null>(null);

  useEffect(() => {
    if (!toastId || !toastMsg) return;
    const showTimer = setTimeout(() => {
      setActiveToast({ msg: toastMsg, show: true });
    }, 10);
    const hideTimer = setTimeout(() => {
      setActiveToast(prev => (prev ? { ...prev, show: false } : null));
    }, 2300);

    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
    };
  }, [toastId, toastMsg]);

  if (!activeToast || !activeToast.msg) return null;

  return (
    <div
      className={`toast ${activeToast.show ? 'show' : ''}`}
      id="toast"
      role="status"
      aria-live="polite"
    >
      {activeToast.msg}
    </div>
  );
};
