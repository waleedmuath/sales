import type { Pair } from '../shared/strings'

/** Every screen of the system, each on its own route so a device can open just its own (`#/kitchen`). */
export interface ScreenInfo { id: string; ready: boolean; name: Pair; about: Pair; /** behind the manager's PIN, listed under Management */ manager?: boolean; /** only in a hotel venue */ hotel?: boolean }

export const SCREENS = [
  { id: 'cashier', ready: true, name: ['الكاشير', 'Cashier'], about: ['إنشاء الطلب وإرساله للمطبخ، وإلغاء الطلبات المفتوحة', 'Take orders, send them to the kitchen, cancel open ones'] },
  { id: 'kitchen', ready: true, name: ['المطبخ', 'Kitchen'], about: ['تذاكر الطلبات من الجديد حتى الجاهز مع تنبيه صوتي', 'Order tickets from new to ready, with an alert sound'] },
  { id: 'waiter', ready: true, name: ['النادل', 'Waiter'], about: ['الطاولات ونداءات الضيوف وتسليم الطلبات الجاهزة', 'Tables, guest calls and handing over ready orders'] },
  { id: 'reception', ready: true, hotel: true, name: ['الاستقبال', 'Reception'], about: ['حساب كل غرفة وتسويته عند المغادرة', 'Each room\'s folio, settled at checkout'] },
  { id: 'display', ready: true, name: ['شاشة العملاء', 'Customer display'], about: ['أرقام الطلبات الجاهزة وسلة الكاشير الحية', 'Ready order numbers and the cashier\'s live basket'] },
  { id: 'check-in', ready: true, name: ['تسجيل الحضور', 'Check in'], about: ['شاشة الدخول والخروج بالرمز السري', 'Staff check in and out with a PIN'] },
  { id: 'attendance', ready: true, manager: true, name: ['الحضور والورديات', 'Attendance'], about: ['الورديات اليوم وتقارير ساعات العمل', 'Today\'s shifts and hours reports'] },
  { id: 'signage', ready: true, manager: true, name: ['التحكم بالشاشات', 'Screen control'], about: ['مخطط المقهى والشاشات، محتوى كل شاشة وتكراره وساعات عرضه', 'The café plan, and the content, repeats and hours of each screen'] },
  { id: 'audio', ready: true, manager: true, name: ['التحكم بالصوت', 'Sound control'], about: ['السماعات والموسيقى: تشغيل وإيقاف ومستوى الصوت وقوائم التشغيل لكل منطقة', 'Speakers and music: play, pause, volume and playlists for each zone'] },
  { id: 'floor', ready: true, manager: true, name: ['المقهى الآن', 'Café live'], about: ['مخطط المقهى: حالة كل طاولة ومن عليها وأعداد الكاميرات وإحصاءات اليوم', 'The café plan: each table, who is at it, camera counts and the numbers of the day'] },
  { id: 'customer', ready: true, name: ['شاشة الزبون عند الكاشير', 'Customer screen at the till'], about: ['الطلب بالتفصيل والسعر والإجمالي ونقاط الولاء أمام الزبون', 'The order in detail with prices, the total and loyalty, facing the guest'] },
  { id: 'inventory', ready: true, manager: true, name: ['المخزون', 'Inventory'], about: ['المخزون الحالي، ما قارب على النفاد، الاستلام والجرد', 'Stock now, what is running low, receiving and counting'] },
  { id: 'waste', ready: true, manager: true, name: ['الهدر', 'Waste'], about: ['تسجيل ما أُتلف وسببه وتكلفته', 'Log what was thrown away, why, and what it cost'] },
  { id: 'menu', ready: true, manager: true, name: ['المنيو', 'Menu'], about: ['تحديد ما خلص في هذا الفرع (المنيو نفسه يعدّله المالك)', 'Mark what ran out at this branch (the owner edits the menu itself)'] },
  { id: 'team', ready: true, manager: true, name: ['الفريق', 'Team'], about: ['الموظفون وأدوارهم ورموزهم ووردياتهم', 'The staff, their roles, PINs and shifts'] },
  { id: 'reports', ready: true, manager: true, name: ['التقارير', 'Reports'], about: ['مبيعات وربح وهدر وساعات عمل مبسطة', 'Sales, profit, waste and hours in short'] },
  { id: 'manage', ready: true, manager: true, name: ['الإدارة', 'Management'], about: ['كل صفحات المسؤول خلف رمز المسؤول', 'Every manager page, behind the manager PIN'] },
  { id: 'dashboard', ready: true, manager: true, name: ['لوحة ضبط الوضع', 'Control dashboard'], about: ['نظرة حية على الصالة وضبط وضع المقهى والأجهزة', 'The floor live, the café mode and the devices'] }
] as const satisfies readonly ScreenInfo[]

/** The same list typed as plain screen info, for code that reads the optional fields. */
export const SCREEN_LIST: readonly ScreenInfo[] = SCREENS

export type ScreenId = (typeof SCREENS)[number]['id']
