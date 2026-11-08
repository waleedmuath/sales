import type { Role } from '@shared/staff/types.ts'
import type { Pair } from './strings'

export const ROLE_NAMES: Record<Role, Pair> = {
  manager: ['مشرف', 'Manager'],
  cashier: ['كاشير', 'Cashier'],
  waiter: ['نادل', 'Waiter'],
  kitchen: ['مطبخ', 'Kitchen']
}
