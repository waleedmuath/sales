import { esc, store } from './dom.js';

export const I18N = {
  en: {
    brand: 'Marouf Coffee', tagline: 'Premium coffee, bakery and chocolate', myProfile: 'My Profile',
    featLoyalty: 'Loyalty', featAllergies: 'Allergies', featOrders: 'Orders', featPager: 'Pager',
    table: 'Table {n}', atMarouf: 'At Marouf', atTable: 'At your table',
    review: 'Google Review', reviewSub: 'Rate your visit on Google',
    menu: 'Menu', menuSub: 'Hot, cold, bakery and sweets',
    wifi: 'Free Wi-Fi', wifiSub: 'Copy the password in one tap',
    feedback: 'Anonymous Feedback', feedbackSub: 'Honest notes, no name needed',
    games: 'Games', gamesSub: 'Three quick games while you wait',
    online: 'Marouf Coffee online', website: 'Website', findUs: 'Find a Marouf café',
    since: 'Since 2018', powered: 'Powered by JoFunction',
    langOther: 'عربي', langAria: 'العربية',
    pause: 'Pause video', play: 'Play video', film: 'Marouf Coffee brand film', emblem: 'Marouf Coffee emblem',
    back: 'Back', edit: 'Edit', close: 'Close', sampleName: 'Omar Haddad', guest: 'Guest',
    memberMeta: 'Member Nº {m} · Since {s}', loyalty: 'Loyalty', loyaltyCard: 'Loyalty card', scanAt: 'Scan at the counter',
    memberNo: 'Member Nº {m}', everyNth: 'Every {g}th drink free', free: 'Free',
    cardAria: 'Loyalty card, {s} of {g} stamps. Activate to show your code.',
    nextFree: '<b>Your next drink is free.</b> Show this card at the counter.',
    addWallet: 'Add to Wallet', showCode: 'Show Code', showStamps: 'Show Stamps',
    pager: 'Pager', stReceived: 'Order received', stPreparing: 'Preparing your order', stReady: 'Your order is ready',
    subReceived: "We'll let you know the moment it's ready.",
    subPreparing: "Our baristas are on it. You'll get a notification when it's ready.",
    subReady: 'Please collect it at the counter.',
    stepReceived: 'Received', stepPreparing: 'Preparing', stepReady: 'Ready', collected: "I've Collected It",
    noOrder: 'No active order. When you order at the counter, its status shows up here.',
    demoOrder: 'Start a demo order', enjoy: 'Enjoy your order',
    allergiesPrefs: 'Allergies & preferences', allergies: 'Allergies', milk: 'Milk', sweetness: 'Sweetness', none: 'None',
    allergyNote: 'We flag menu items that may contain your allergens. Please confirm with our staff when you order.',
    orderHistory: 'Order history', plusStamp: '+1 stamp', total: 'Total', today: 'Today', yesterday: 'Yesterday', dayTime: '{d}, {t}', jod: 'JOD',
    settings: 'Settings', appearance: 'Appearance', language: 'Language', sounds: 'Sounds', vibration: 'Vibration',
    themeAuto: 'Auto', themeLight: 'Light', themeDark: 'Dark', sample: 'Sample profile and demo order for preview',
    notifTitle: 'Your order is ready', notifBody: 'Please collect it at the counter.', now: 'now',
    reviewTitle: 'Enjoyed your visit?',
    reviewText: 'If you enjoyed your visit, a short review on Google helps other people find us. It takes about 30 seconds.',
    writeReview: 'Write a Review on Google', notNow: 'Not Now',
    menuTitle: 'Menu', flagging: 'Flagging items with {list}', change: 'Change', contains: 'Contains {list}',
    menuFine: 'Sample prices in JOD. Allergen notes are a guide only; please check with our staff.',
    fullMenu: 'Full menu on maroufcoffee.com', menuSections: 'Menu sections',
    wifiTitle: 'Free Wi-Fi', network: 'Network', password: 'Password', copyPassword: 'Copy Password', copied: 'Copied',
    passwordCopied: 'Password copied', passwordSelected: 'Password selected. Press and hold to copy it.',
    wifiNote: 'Open Settings, tap Wi-Fi, choose {ssid} and paste the password.',
    fbTitle: 'Anonymous Feedback', fbQ: 'How was today?', fbTap: 'Tap a cup to rate', fbCup: '{i} of 5, {w}',
    fbWords: 'Not good|Could be better|Good|Really good|Perfect', fbStood: 'What stood out?', optional: 'Optional',
    fbTags: 'Coffee|Food|Service|Music|Seating|Cleanliness|Wait time', fbElse: 'Anything else?',
    fbPlaceholder: 'Good or bad, we want to hear it.', fbSend: 'Send Anonymously', fbFine: 'We never ask for your name or phone number.',
    thanks: 'Thank you.', fbDone: 'Your note goes straight to the team, with nothing that identifies you.',
    gamesTitle: 'Games', gamesLead: 'Your order takes a few minutes. These take about one.',
    gMatch: 'Bean Match', gMatchSub: 'Memory · 6 pairs', gCatch: 'Catch the Beans', gCatchSub: 'Arcade · 3 lives',
    gSudoku: 'Mini Sudoku', gSudokuSub: 'Puzzle · 6 × 6',
    moves: 'Moves', pairs: 'Pairs', time: 'Time', shuffle: 'Shuffle and Restart', allPairs: 'All six pairs found',
    playAgain: 'Play Again', faceDown: 'Face-down card', matched: '{n}, matched',
    syms: 'Cup|Coffee bean|Croissant|Cookie|Coffee cherry|Moka pot',
    score: 'Score', lives: 'Lives', best: 'Best',
    catchHow: 'Drag the cup to catch beans. Gold beans are worth 3. Dodge the stones.',
    start: 'Start', gameOver: 'Game over', newBest: 'New best score.', yourBest: 'Your best is {n}.',
    catchAria: 'Game area. Drag the cup, or use the arrow keys.',
    filled: 'Filled', solved: 'Solved', sdLead: 'Fill every row, column and box with 1 to 6.',
    sdSolved: 'Solved in {t}. Nicely done.', newPuzzle: 'New Puzzle', erase: 'Erase', sdBoard: 'Sudoku board',
    sdCell: 'Row {r}, column {c}, {v}', empty: 'empty', given: ', given',
    alTitle: 'Allergies & Preferences', alLead: "Turn on anything you need to avoid. We'll flag it on the menu.",
    save: 'Save', alSaved: 'Preferences saved',
    epTitle: 'Edit Profile', name: 'Name', phone: 'Phone', birthday: 'Birthday', yourName: 'Your name', optionalField: 'Optional',
    epNote: 'In this preview your details stay on this device.', profileSaved: 'Profile saved',
    walletTitle: 'Add to Wallet', passStamps: 'Stamps', passMember: 'Member', passReward: 'Reward', toGo: '{n} to go',
    walletLead: 'Keep your card on your lock screen. It updates each time you collect a stamp.',
    addTo: 'Add to {w}', walletNote: "Preview only. Issuing passes needs the café's Apple and Google wallet accounts.",
    walletToast: 'Wallet passes go live once the café connects its wallet accounts',
    passAria: 'Wallet pass preview: {s} of {g} stamps, member {m}',
    skip: 'Tap to skip',
    shareCard: 'Showing this code shares your name, birthday and allergies with the cashier.',
    soldOut: 'Sold out', stampAdded: 'A stamp was added to your card', fbSaved: 'Thank you. Your note was saved.',
    loginTitle: 'Sign in with your phone', loginCta: 'Sign in with your phone', loginSub: 'Keep your stamps and orders on any phone',
    loginLead: 'Enter your mobile number to save your card and orders. A new card starts with {n} free.',
    loginBtn: 'Continue', loginBad: 'Enter a valid mobile number', loginFail: 'Could not sign in. Check your connection and try again.', loginBusy: 'Too many attempts. Try again later.',
    codeLead: 'We sent a 6-digit code by text message to {p}. Enter it to continue.', codeField: 'Code', codeBtn: 'Verify and sign in', codeWrong: 'That code is not right. Check it and try again.', codeExpired: 'The code expired. Ask for a new one.', codeLocked: 'Too many wrong codes. Ask for a new code later.', codeResend: 'Send a new code', codeChange: 'Change number', codeSent: 'Code sent', smsFail: 'We could not send the text message. Try again in a moment.',
    loginOut: 'Sign out', signedAs: 'Signed in as {p}', loginDone: 'Signed in. Your card is on this phone.', loginWelcome: 'Welcome! Your card starts with {n}.',
    noOrders: 'No orders yet. They appear here after you order at the counter.', orderNo: 'Order {n}', orderStatus: 'Preparing|Ready|Collected'
  },
  ar: {
    brand: 'بن معروف', tagline: 'قهوة فاخرة، مخبوزات وشوكولاتة', myProfile: 'ملفي',
    featLoyalty: 'بطاقة الولاء', featAllergies: 'الحساسية', featOrders: 'الطلبات', featPager: 'البيجر',
    table: 'طاولة {n}', atMarouf: 'في معروف', atTable: 'على طاولتك',
    review: 'تقييم Google', reviewSub: 'قيّم زيارتك على Google',
    menu: 'القائمة', menuSub: 'مشروبات ساخنة وباردة، مخبوزات وحلويات',
    wifi: 'واي فاي مجاني', wifiSub: 'انسخ كلمة المرور بلمسة واحدة',
    feedback: 'تقييم مجهول', feedbackSub: 'رأيك بصراحة، بدون اسم',
    games: 'ألعاب', gamesSub: 'ثلاث ألعاب سريعة أثناء الانتظار',
    online: 'بن معروف على الإنترنت', website: 'الموقع الإلكتروني', findUs: 'فروع معروف',
    since: 'منذ 2018', powered: 'بدعم من JoFunction',
    langOther: 'EN', langAria: 'English',
    pause: 'إيقاف الفيديو', play: 'تشغيل الفيديو', film: 'فيلم بن معروف', emblem: 'شعار بن معروف',
    back: 'رجوع', edit: 'تعديل', close: 'إغلاق', sampleName: 'عمر حداد', guest: 'ضيف',
    memberMeta: 'عضوية رقم {m} · منذ {s}', loyalty: 'الولاء', loyaltyCard: 'بطاقة الولاء', scanAt: 'امسحها عند الكاشير',
    memberNo: 'عضوية رقم {m}', everyNth: 'المشروب رقم {g} مجاناً', free: 'مجاناً',
    cardAria: 'بطاقة الولاء، {s} من {g} أختام. اضغط لعرض الرمز.',
    nextFree: '<b>مشروبك القادم مجاني.</b> أظهر البطاقة عند الكاشير.',
    addWallet: 'أضف إلى المحفظة', showCode: 'عرض الرمز', showStamps: 'عرض الأختام',
    pager: 'البيجر', stReceived: 'تم استلام طلبك', stPreparing: 'جاري تحضير طلبك', stReady: 'طلبك جاهز',
    subReceived: 'سننبهك فور جاهزيته.',
    subPreparing: 'فريق الباريستا يحضّره الآن، وسيصلك إشعار فور جاهزيته.',
    subReady: 'تفضّل باستلامه من الكاشير.',
    stepReceived: 'الاستلام', stepPreparing: 'التحضير', stepReady: 'جاهز', collected: 'استلمت طلبي',
    noOrder: 'لا يوجد طلب حالياً. عند طلبك من الكاشير ستظهر حالته هنا.',
    demoOrder: 'ابدأ طلباً تجريبياً', enjoy: 'بالعافية',
    allergiesPrefs: 'الحساسية والتفضيلات', allergies: 'الحساسية', milk: 'الحليب', sweetness: 'السكر', none: 'لا يوجد',
    allergyNote: 'ننبهك إلى أصناف القائمة التي قد تحتوي على مسببات الحساسية لديك. يرجى التأكد من فريقنا عند الطلب.',
    orderHistory: 'سجل الطلبات', plusStamp: '\u2066+1\u2069 ختم', total: 'المجموع', today: 'اليوم', yesterday: 'أمس', dayTime: '{d}، {t}', jod: 'د.أ',
    settings: 'الإعدادات', appearance: 'المظهر', language: 'اللغة', sounds: 'الأصوات', vibration: 'الاهتزاز',
    themeAuto: 'تلقائي', themeLight: 'فاتح', themeDark: 'داكن', sample: 'ملف وطلب تجريبيان للمعاينة',
    notifTitle: 'طلبك جاهز', notifBody: 'تفضّل باستلامه من الكاشير.', now: 'الآن',
    reviewTitle: 'أعجبتك زيارتك؟',
    reviewText: 'إذا أعجبتك زيارتك، فتقييم قصير على Google يساعد غيرك في الوصول إلينا. لن يأخذ أكثر من 30 ثانية.',
    writeReview: 'اكتب تقييماً على Google', notNow: 'ليس الآن',
    menuTitle: 'القائمة', flagging: 'ننبهك إلى الأصناف التي تحتوي {list}', change: 'تغيير', contains: 'يحتوي {list}',
    menuFine: 'الأسعار تجريبية بالدينار الأردني. ملاحظات الحساسية للإرشاد فقط، يرجى التأكد من فريقنا.',
    fullMenu: 'القائمة الكاملة على maroufcoffee.com', menuSections: 'أقسام القائمة',
    wifiTitle: 'واي فاي مجاني', network: 'الشبكة', password: 'كلمة المرور', copyPassword: 'نسخ كلمة المرور', copied: 'تم النسخ',
    passwordCopied: 'تم نسخ كلمة المرور', passwordSelected: 'تم تحديد كلمة المرور. اضغط مطولاً لنسخها.',
    wifiNote: 'افتح الإعدادات ثم Wi-Fi، واختر {ssid} والصق كلمة المرور.',
    fbTitle: 'تقييم مجهول', fbQ: 'كيف كانت زيارتك اليوم؟', fbTap: 'اضغط على فنجان للتقييم', fbCup: '{i} من 5، {w}',
    fbWords: 'سيئة|مقبولة|جيدة|جيدة جداً|ممتازة', fbStood: 'ما الذي لفت انتباهك؟', optional: 'اختياري',
    fbTags: 'القهوة|الأكل|الخدمة|الموسيقى|الجلسات|النظافة|وقت الانتظار', fbElse: 'ملاحظات أخرى؟',
    fbPlaceholder: 'إيجابية أو سلبية، يهمنا أن نسمعها.', fbSend: 'إرسال بدون اسم', fbFine: 'لا نطلب اسمك أو رقم هاتفك أبداً.',
    thanks: 'شكراً لك.', fbDone: 'تصل ملاحظتك إلى الفريق مباشرة، دون أي معلومات تدل عليك.',
    gamesTitle: 'ألعاب', gamesLead: 'طلبك يحتاج بضع دقائق، وكل لعبة تحتاج دقيقة تقريباً.',
    gMatch: 'طابق الحبوب', gMatchSub: 'ذاكرة · 6 أزواج', gCatch: 'التقط الحبوب', gCatchSub: 'أركيد · 3 محاولات',
    gSudoku: 'سودوكو صغيرة', gSudokuSub: 'لغز · 6 × 6',
    moves: 'الحركات', pairs: 'الأزواج', time: 'الوقت', shuffle: 'خلط وإعادة', allPairs: 'وجدت الأزواج الستة',
    playAgain: 'العب مجدداً', faceDown: 'بطاقة مقلوبة', matched: '{n}، متطابقة',
    syms: 'فنجان|حبة قهوة|كرواسون|كوكيز|كرزة القهوة|إبريق موكا',
    score: 'النقاط', lives: 'المحاولات', best: 'الأفضل',
    catchHow: 'اسحب الفنجان لالتقاط الحبوب. الحبة الذهبية بثلاث نقاط، وتجنّب الحجارة.',
    start: 'ابدأ', gameOver: 'انتهت اللعبة', newBest: 'رقم قياسي جديد.', yourBest: 'أفضل نتيجة لك {n}.',
    catchAria: 'منطقة اللعب. اسحب الفنجان أو استخدم الأسهم.',
    filled: 'المملوءة', solved: 'المحلولة', sdLead: 'املأ كل صف وعمود ومربع بالأرقام من 1 إلى 6.',
    sdSolved: 'حللتها في {t}. أحسنت!', newPuzzle: 'لغز جديد', erase: 'مسح', sdBoard: 'لوحة السودوكو',
    sdCell: 'الصف {r}، العمود {c}، {v}', empty: 'فارغة', given: '، ثابتة',
    alTitle: 'الحساسية والتفضيلات', alLead: 'فعّل ما تحتاج إلى تجنّبه، وسننبهك إليه في القائمة.',
    save: 'حفظ', alSaved: 'تم حفظ التفضيلات',
    epTitle: 'تعديل الملف', name: 'الاسم', phone: 'الهاتف', birthday: 'تاريخ الميلاد', yourName: 'اسمك', optionalField: 'اختياري',
    epNote: 'في هذه المعاينة تبقى بياناتك على هذا الجهاز فقط.', profileSaved: 'تم حفظ الملف',
    walletTitle: 'أضف إلى المحفظة', passStamps: 'الأختام', passMember: 'العضوية', passReward: 'المكافأة', toGo: 'باقي {n}',
    walletLead: 'احتفظ ببطاقتك على شاشة القفل، وتتحدّث تلقائياً مع كل ختم جديد.',
    addTo: 'أضف إلى {w}', walletNote: 'معاينة فقط. إصدار البطاقات يتطلب ربط حسابات المقهى في Apple وGoogle.',
    walletToast: 'تتفعّل بطاقات المحفظة بعد ربط حسابات المقهى',
    passAria: 'معاينة بطاقة المحفظة: {s} من {g} أختام، عضوية {m}',
    skip: 'اضغط للتخطي',
    shareCard: 'عرض هذا الرمز يشارك اسمك وتاريخ ميلادك وحساسيتك مع الكاشير.',
    soldOut: 'خلص', stampAdded: 'أُضيف ختم إلى بطاقتك', fbSaved: 'شكراً لك، تم حفظ ملاحظتك.',
    loginTitle: 'الدخول برقم الجوال', loginCta: 'سجّل الدخول برقم جوالك', loginSub: 'احتفظ بأختامك وطلباتك على أي هاتف',
    loginLead: 'أدخل رقم جوالك لحفظ بطاقتك وطلباتك. البطاقة الجديدة تُمنح {n} مجاناً.',
    loginBtn: 'متابعة', loginBad: 'أدخل رقم جوال صحيح', loginFail: 'تعذّر الدخول. تحقق من الاتصال وحاول مجدداً.', loginBusy: 'محاولات كثيرة، حاول لاحقاً.',
    codeLead: 'أرسلنا رمزاً من 6 أرقام برسالة نصية إلى {p}. أدخله للمتابعة.', codeField: 'الرمز', codeBtn: 'تحقق وسجّل الدخول', codeWrong: 'الرمز غير صحيح. تحقق منه وحاول مجدداً.', codeExpired: 'انتهت صلاحية الرمز. اطلب رمزاً جديداً.', codeLocked: 'محاولات خاطئة كثيرة. اطلب رمزاً جديداً لاحقاً.', codeResend: 'إرسال رمز جديد', codeChange: 'تغيير الرقم', codeSent: 'أُرسل الرمز', smsFail: 'تعذّر إرسال الرسالة النصية. حاول بعد قليل.',
    loginOut: 'تسجيل الخروج', signedAs: 'مسجّل بالرقم {p}', loginDone: 'تم الدخول. بطاقتك الآن على هذا الهاتف.', loginWelcome: 'أهلاً بك! بطاقتك الجديدة فيها {n}.',
    noOrders: 'لا توجد طلبات بعد. ستظهر هنا بعد طلبك من الكاشير.', orderNo: 'طلب رقم {n}', orderStatus: 'قيد التحضير|جاهز|تم الاستلام'
  }
};

const PREF_KEY = 'marouf.prefs.v2';
export const THEMES = ['auto', 'light', 'dark'];
const savedPrefs = store.get(PREF_KEY, null);
export const prefs = Object.assign({ theme: 'auto', lang: 'en', sound: true, vib: true }, savedPrefs && typeof savedPrefs === 'object' ? savedPrefs : {});
if (!savedPrefs || !savedPrefs.lang) {
  let q = '';
  try { q = (new URLSearchParams(location.search).get('lang') || '').toLowerCase(); } catch (e) {}
  if (q === 'ar' || q === 'en') prefs.lang = q;            // an NFC tag can open in Arabic with ?lang=ar
}
if (!THEMES.includes(prefs.theme)) prefs.theme = 'auto';
if (!I18N[prefs.lang]) prefs.lang = 'en';
prefs.sound = prefs.sound !== false; prefs.vib = prefs.vib !== false;
export const savePrefs = () => store.set(PREF_KEY, prefs);

export const isAr = () => prefs.lang === 'ar';
export const DIR = () => (isAr() ? -1 : 1);
export function t(k, v) {
  const d = I18N[prefs.lang] || I18N.en;
  let s = k in d ? d[k] : I18N.en[k];
  if (s == null) return k;
  if (v) s = s.replace(/\{(\w+)\}/g, (m, n) => (v[n] != null ? String(v[n]) : m));
  return s;
}
export const T = (k, v) => esc(t(k, v));
export const L = o => (o ? (isAr() ? o.ar || o.en : o.en) : '');
export const joinList = a => a.join(isAr() ? '، ' : ', ');
export const listWords = a => (a.length <= 1 ? (a[0] || '') : isAr() ? a.slice(0, -1).join('، ') + ' و' + a[a.length - 1] : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
/* counted nouns: English one/other, Arabic one/two/few (3 to 10)/many */
export function countWord(n, en1, enN, ar) {
  if (!isAr()) return n === 1 ? en1 : enN.replace('{n}', n);
  const r = n % 100;
  return n === 1 ? ar[0] : n === 2 ? ar[1] : (r >= 3 && r <= 10 ? ar[2] : ar[3]).replace('{n}', n);
}
