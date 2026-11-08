/* Café settings. Everything on the page reads from here. */
export const CAFE = {
  table: '07',                                    // used when the NFC link carries no ?t= number
  wifi: { ssid: 'Marouf_Guest', password: 'maroufcoffee' },
  loyalty: { stamps: 6, goal: 10, member: '0482', since: '2024', welcomeStamps: 2 },
  pager: { receivedFor: 6, readyAfter: 30 },      // demo order timing, in seconds
  links: {
    website: 'https://maroufcoffee.com/',
    review: 'https://www.google.com/maps/search/?api=1&query=Marouf%20Coffee',   // swap for the branch's Google review link
    menu: 'https://maroufcoffee.com/menu-cafe/',
    findUs: 'https://maroufcoffee.com/find-us/',
    instagram: 'https://www.instagram.com/maroufcoffeeofficial/',
    facebook: 'https://www.facebook.com/MaroufCoffee',
    x: 'https://twitter.com/maroufcoffee',
    youtube: 'https://www.youtube.com/@MaroufOfficial'
  },
  /* Item names come from maroufcoffee.com/menu-cafe. Prices and allergen tags are samples to replace. */
  menu: [
    { id: 'hot', en: 'Hot', ar: 'ساخن', items: [
      { id: 'spanish', en: 'Spanish Latte', ar: 'سبانش لاتيه', dEn: 'Espresso, milk and condensed milk', dAr: 'إسبريسو مع الحليب والحليب المكثّف', price: 3.25, al: ['dairy'] },
      { id: 'pistachio', en: 'Pistachio Latte', ar: 'لاتيه الفستق', dEn: 'Espresso, milk and pistachio', dAr: 'إسبريسو مع الحليب والفستق', price: 3.75, al: ['dairy', 'treenuts'] },
      { id: 'flat', en: 'Flat White', ar: 'فلات وايت', dEn: 'Double shot with velvety milk', dAr: 'شوت مزدوج مع حليب مخملي', price: 2.95, al: ['dairy'] },
      { id: 'cortado', en: 'Cortado', ar: 'كورتادو', dEn: 'Espresso cut with warm milk', dAr: 'إسبريسو مع قليل من الحليب الدافئ', price: 2.5, al: ['dairy'] },
      { id: 'turkish', en: 'Turkish Coffee', ar: 'قهوة تركية', dEn: 'Finely ground, with cardamom', dAr: 'مطحونة ناعماً مع الهيل', price: 1.75, al: [] },
      { id: 'arabic', en: 'Arabic Coffee', ar: 'قهوة عربية', dEn: 'With premium cardamom', dAr: 'مع هيل فاخر', price: 1.5, al: [] },
      { id: 'hail', en: 'Marouf Hail & Saffron', ar: 'هيل وزعفران معروف', dEn: 'Tea with cardamom and saffron', dAr: 'شاي بالهيل والزعفران', price: 2, al: [] },
      { id: 'karak', en: 'Royal Karak Tea', ar: 'شاي كرك ملكي', dEn: 'Spiced tea with milk', dAr: 'شاي متبّل بالحليب', price: 2.25, al: ['dairy'] }
    ] },
    { id: 'cold', en: 'Cold', ar: 'بارد', items: [
      { id: 'ispanish', en: 'Iced Spanish Latte', ar: 'سبانش لاتيه مثلّج', dEn: 'Espresso and condensed milk over ice', dAr: 'إسبريسو وحليب مكثّف مع الثلج', price: 3.5, al: ['dairy'] },
      { id: 'ipistachio', en: 'Iced Pistachio Latte', ar: 'لاتيه الفستق المثلّج', dEn: 'Espresso, milk and pistachio over ice', dAr: 'إسبريسو وحليب وفستق مع الثلج', price: 3.95, al: ['dairy', 'treenuts'] },
      { id: 'coldbrew', en: 'Cold Brew', ar: 'كولد برو', dEn: 'Slow steeped, served black', dAr: 'منقوعة ببطء، تُقدَّم سادة', price: 3.25, al: [] },
      { id: 'imatcha', en: 'Iced Matcha Latte', ar: 'ماتشا لاتيه مثلّج', dEn: 'Matcha and milk over ice', dAr: 'ماتشا وحليب مع الثلج', price: 3.75, al: ['dairy'] },
      { id: 'pchill', en: 'Pistachio Chill', ar: 'بيستاشيو تشيل', dEn: 'Blended iced pistachio', dAr: 'فستق مثلّج مخفوق', price: 4.25, al: ['dairy', 'treenuts'] },
      { id: 'mango', en: 'Mango Smoothie', ar: 'سموذي مانجو', dEn: 'Blended mango', dAr: 'مانجو مخفوقة', price: 3.5, al: [] },
      { id: 'lemon', en: 'Lemon & Mint Juice', ar: 'عصير ليمون ونعنع', dEn: 'Fresh lemon and mint', dAr: 'ليمون طازج ونعنع', price: 2.75, al: [] }
    ] },
    { id: 'bakery', en: 'Bakery', ar: 'مخبوزات', items: [
      { id: 'croissant', en: 'Plain Croissant', ar: 'كرواسون سادة', dEn: 'Buttery and flaky', dAr: 'هشّ بالزبدة', price: 1.75, al: ['gluten', 'dairy', 'eggs'] },
      { id: 'chococroissant', en: 'Chocolate Croissant', ar: 'كرواسون بالشوكولاتة', dEn: 'Filled with chocolate', dAr: 'محشو بالشوكولاتة', price: 2.25, al: ['gluten', 'dairy', 'eggs', 'soy'] },
      { id: 'calzone', en: 'Cheese and Zaatar Calzone', ar: 'كالزوني جبنة وزعتر', dEn: 'Baked fresh', dAr: 'مخبوز طازجاً', price: 2.5, al: ['gluten', 'dairy', 'sesame'] },
      { id: 'bagel', en: 'Jerusalem Bagel Zaatar and Cheese', ar: 'كعك القدس بالزعتر والجبنة', dEn: 'Sesame bagel with zaatar and cheese', dAr: 'كعك بالسمسم مع الزعتر والجبنة', price: 2.25, al: ['gluten', 'dairy', 'sesame'] },
      { id: 'manaqish', en: 'Zaatar and Cheese Manaqish', ar: 'مناقيش زعتر وجبنة', dEn: 'From the Marouf bakery', dAr: 'من مخبز معروف', price: 1.95, al: ['gluten', 'dairy', 'sesame'] },
      { id: 'halloumi', en: 'Halloumi Sandwich', ar: 'ساندويش حلّوم', dEn: 'Grilled halloumi', dAr: 'حلّوم مشوي', price: 3.5, al: ['gluten', 'dairy'] }
    ] },
    { id: 'sweet', en: 'Sweets', ar: 'حلويات', items: [
      { id: 'tiramisu', en: 'Tiramisu Cake', ar: 'كيكة تيراميسو', dEn: 'Coffee-soaked layers', dAr: 'طبقات مشبّعة بالقهوة', price: 3.5, al: ['dairy', 'eggs', 'gluten'] },
      { id: 'pecan', en: 'Pecan Tart', ar: 'تارت البيكان', dEn: 'Caramelised pecans', dAr: 'بيكان بالكراميل', price: 3.25, al: ['treenuts', 'gluten', 'eggs', 'dairy'] },
      { id: 'dates', en: 'Dates Cake', ar: 'كيكة التمر', dEn: 'Soft and warm', dAr: 'طرية ودافئة', price: 2.95, al: ['gluten', 'eggs', 'dairy'] },
      { id: 'redvelvet', en: 'Red Velvet Cake', ar: 'كيكة ريد فيلفت', dEn: 'With cream cheese frosting', dAr: 'مع كريمة الجبن', price: 3.25, al: ['gluten', 'eggs', 'dairy'] },
      { id: 'brownie', en: 'Brownie', ar: 'براوني', dEn: 'Rich and fudgy', dAr: 'غنية وطرية', price: 2.25, al: ['gluten', 'eggs', 'dairy'] },
      { id: 'dubai', en: 'Dubai Chocolate Bar', ar: 'لوح شوكولاتة دبي', dEn: 'Pistachio and crunchy kataifi', dAr: 'فستق وكنافة مقرمشة', price: 3.95, al: ['treenuts', 'dairy', 'gluten'] }
    ] }
  ]
};
