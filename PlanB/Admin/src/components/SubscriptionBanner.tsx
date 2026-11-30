import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { useStore } from '../store/context'

interface Sub { state: 'trial' | 'active' | 'due' | 'suspended'; until: number; daysLeft: number }

/**
 * The restaurant's subscription with the platform (Backend/src/lib/subscription.ts), above every page:
 * the trial's last week, a payment that is late, or ordering from phones stopped. Nothing when this
 * copy has no platform, or all is paid with time to spare.
 */
export function SubscriptionBanner() {
  const { t } = useStore()
  const [sub, setSub] = useState<Sub | null>(null)
  useEffect(() => {
    void api<{ subscription: Sub | null }>('/api/admin/subscription').then(r => setSub(r.subscription)).catch(() => {})
  }, [])
  if (!sub) return null
  const date = new Date(sub.until).toLocaleDateString('ar-JO', { day: 'numeric', month: 'long' })
  const msg = sub.state === 'suspended' ? t('subSuspended')
    : sub.state === 'due' ? t('subDue', { d: date })
    : sub.state === 'trial' && sub.daysLeft <= 7 ? t('subTrial', { n: Math.max(0, sub.daysLeft) })
    : sub.state === 'active' && sub.daysLeft <= 5 ? t('subSoon', { d: date })
    : null
  if (!msg) return null
  return <div className={`sub-banner ${sub.state}`} role={sub.state === 'suspended' ? 'alert' : 'status'}>{msg}</div>
}
