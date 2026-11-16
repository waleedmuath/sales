import type { ReactElement } from 'react'
import { Attendance } from '../attendance/Attendance'
import { CheckIn } from '../attendance/check-in/CheckIn'
import { Dashboard } from '../dashboard/Dashboard'
import { Floor } from '../dashboard/floor/Floor'
import { Audio } from '../dashboard/audio/Audio'
import { Signage } from '../dashboard/signage/Signage'
import { Cashier } from '../screens/cashier/Cashier'
import { CustomerDisplay } from '../screens/customer-display/CustomerDisplay'
import { CustomerFacing } from '../screens/customer-display/CustomerFacing'
import { Player } from '../screens/customer-display/Player'
import { Inventory } from '../management/inventory/Inventory'
import { MenuEditor } from '../management/menu/MenuEditor'
import { Reports } from '../management/reports/Reports'
import { Team } from '../management/team/Team'
import { Waste } from '../management/waste/Waste'
import { Kitchen } from '../screens/kitchen/Kitchen'
import { Speaker } from '../screens/speaker/Speaker'
import { Waiter } from '../screens/waiter/Waiter'
import { ManagerGate } from '../shared/ManagerGate'
import { useMenuSync } from '../data/menu/useMenuSync'
import { useHeartbeat } from '../shared/useHeartbeat'
import { BranchGate } from '../shared/BranchGate'
import { Home } from './Home'
import { Reception } from '../screens/reception/Reception'
import { Manage } from './Manage'
import { useRoute } from './route'
import { SCREEN_LIST, type ScreenId } from './screens'

const VIEWS: Record<ScreenId, () => ReactElement> = {
  cashier: () => <Cashier />,
  kitchen: () => <Kitchen />,
  waiter: () => <Waiter />,
  display: () => <CustomerDisplay />,
  reception: () => <Reception />,
  customer: () => <CustomerFacing />,
  manage: () => <Manage />,
  'check-in': () => <CheckIn />,
  attendance: () => <Attendance />,
  floor: () => <Floor />,
  inventory: () => <Inventory />,
  waste: () => <Waste />,
  menu: () => <MenuEditor />,
  reports: () => <Reports />,
  team: () => <Team />,
  signage: () => <Signage />,
  audio: () => <Audio />,
  dashboard: () => <Dashboard />
}

export function App() {
  return <BranchGate>{b => <Screens branchId={b.id} />}</BranchGate>
}

function Screens({ branchId }: { branchId: string }) {
  const route = useRoute()
  // the owner can change the menu at any time; every screen reads the same one
  const menuRev = useMenuSync(branchId)
  // devices report in so the dashboard can list them; the home page is only a menu
  useHeartbeat(route === 'home' ? null : route.replace('/', '-'))
  if (!menuRev) return null
  if (route === 'home') return <Home />
  const player = /^screen\/(\d+)$/.exec(route)
  if (player) return <Player n={Number(player[1])} />
  const speaker = /^speaker\/(\d+)$/.exec(route)
  if (speaker) return <Speaker n={Number(speaker[1])} />
  const page = VIEWS[route as ScreenId]()
  return SCREEN_LIST.find(s => s.id === route)?.manager ? <ManagerGate>{page}</ManagerGate> : page
}
