import type { MenuCategory, MenuData, MenuSize, Station } from './types.ts'

/*
  The menu the Backend starts from, the first time it runs. It is the menu of the Client app, as it
  was: its items, prices, allergens, pictures, descriptions and cup sizes. From then on the owner
  edits it in Admin and the Backend keeps it; this file is not read again.

  Recipes are empty: what each item is made of has to be entered by the owner, and until then the
  guest sees no parts to change and the stock follows nothing.
*/

export const STATIONS: Station[] = [
  { id: 'bar', ar: 'البار', en: 'Bar' },
  { id: 'kitchen', ar: 'المطبخ', en: 'Kitchen' }
]

/** The guest's menu showed three cup sizes on every drink: S was 0.80 less, L 1.20 more. */
export const DRINK_SIZES: MenuSize[] = [
  { id: 'S', ar: 'صغير', en: 'Small', price: -0.8, scale: 1.2, factor: 1 },
  { id: 'M', ar: 'عادي', en: 'Basic', price: 0, scale: 1.36, factor: 1 },
  { id: 'L', ar: 'كبير', en: 'Large', price: 1.2, scale: 1.5, factor: 1 }
]

const sizes = () => DRINK_SIZES.map(s => ({ ...s }))
const coffee = (n: number) => `/assets/images/coffee/GLASS-${n}.webp`
const treat = (n: number) => `/assets/images/treat/TREAT_${n}.webp`

const CATEGORIES: MenuCategory[] = [
  {
    id: 'coffee', en: 'Coffee', ar: 'قهوة', kind: 'drink', station: 'bar',
    items: [
      {
        id: 'iced_americano', en: 'Iced Americano', ar: 'آيس أمريكانو', price: 2.0, al: [], image: coffee(0), w: 700, h: 766, sizes: sizes(),
        dEn: 'Prepared by combining our signature espresso with water and pouring it over ice to chill: All the flavour of your favourite brew, minus the heat.',
        dAr: 'إسبريسو مميز ممزوج بالماء البارد ومسكوب فوق الثلج للانتعاش: كل نكهة قهوتك المفضلة بدون حرارة.'
      },
      {
        id: 'batch_brew', en: 'Batch Brew', ar: 'باتش برو (قهوة اليوم)', price: 3.0, al: [], image: coffee(8), w: 700, h: 755, sizes: sizes(),
        dEn: "Back home in our tasting room, we take these amazing coffees and mix them with beans from other regions. That's how we create some of our most famous blends.",
        dAr: 'قهوة اليوم المقطرة المحضرة من أجود حبوب القهوة المختارة بعناية فائقة.'
      },
      {
        id: 'caramel_macchiato', en: 'Caramel Macchiato', ar: 'كاراميل ماكياتو', price: 4.0, al: ['dairy'], image: coffee(2), w: 700, h: 766, sizes: sizes(), milk: true,
        dEn: "you'd think it was some kind of magical elixir. Well there's no hocus pocus here. We'll tell you exactly what goes into it: creamy vanilla-flavoured syrup, freshly steamed milk with a topping of velvety-rich foam, an intense hit of our Espresso Roast, a finishing of buttery caramel drizzle … okay, we take it back. That does sound like magic to us.",
        dAr: 'شراب الفانيليا الكريمي مع الحليب المبخر والرغوة المخملية، إسبريسو مركز ولمسة صوص الكاراميل.'
      },
      {
        id: 'cappuccino', en: 'Cappuccino', ar: 'كابوتشينو', price: 7.0, al: ['dairy'], image: coffee(5), w: 700, h: 754, sizes: sizes(), milk: true,
        dEn: "To make it properly requires much skill and attentiveness. Arguably the most important part is frothing the foam to velvety perfection as the milk steams - something our baristas take great care to achieve. The milky moustache that clings to your upper lip is proof we've made yours right. And may we say, you wear it well.",
        dAr: 'إسبريسو غني مع رغوة الحليب المبخر المخملية المحضرة بإتقان وعناية فائقة.'
      },
      {
        id: 'iced_caffe_mocha', en: 'Iced Caffè Mocha', ar: 'آيس كافيه موكا', price: 3.0, al: ['dairy'], image: coffee(1), w: 700, h: 766, sizes: sizes(), milk: true,
        dEn: 'What more could you want from a summertime treat? Espresso, bittersweet mocha sauce poured over ice and topped with rich, sweetened whipped cream. Delightful. The real question is what to call it, coffee or dessert?',
        dAr: 'إسبريسو مع صوص الموكا الغني والثلج، يعلوه خفق الكريمة المحلاة الغنية.'
      },
      {
        id: 'iced_caramel_macchiato', en: 'Iced Caramel Macchiato', ar: 'آيس كاراميل ماكياتو', price: 5.0, al: ['dairy'], image: coffee(3), w: 700, h: 754, sizes: sizes(), milk: true,
        dEn: "To our bold espresso we add a creamy mix of vanilla syrup and cold milk poured over ice; it's then topped with our proprietary buttery caramel sauce. Sweet! And, fret not, this ever-popular beverage is here to stay.",
        dAr: 'إسبريسو غني مع شراب الفانيليا والحليب البارد فوق الثلج، يعلوه صوص الكاراميل المميز.'
      }
    ]
  },
  {
    id: 'frappuccino', en: 'Frappuccino', ar: 'فرابوتشينو', kind: 'drink', station: 'bar',
    items: [
      {
        id: 'chai_frappuccino', en: 'Chai Frappuccino', ar: 'تشاي فرابوتشينو', price: 6.0, al: ['dairy'], image: coffee(4), w: 700, h: 766, sizes: sizes(), milk: true,
        dEn: 'In many parts of the world, chai simply means tea, but in North America the word has come to be shorthand for masala chai, a traditional Indian spiced tea like the one offered by Tazo.',
        dAr: 'شاي الشاي الهندي المتبل التقليدي المخفوق مع الحليب والثلج لنكهة مميزة ومنعشة.'
      },
      {
        id: 'strawberries_frappuccino', en: 'Strawberries Frappuccino', ar: 'ستروبري فرابوتشينو', price: 8.0, al: ['dairy'], image: coffee(6), w: 700, h: 765, sizes: sizes(), milk: true,
        dEn: "Inspired by the classic, country-style treat of strawberries and cream, we've created a refreshing beverage that sweetens any summer activity.",
        dAr: 'مشروب بارد ومنعش مستوحى من كلاسيكية الفراولة والكريمة اللذيذة.'
      },
      {
        id: 'java_chip_frappuccino', en: 'Java Chip Frappuccino', ar: 'جافا شيب فرابوتشينو', price: 2.0, al: ['dairy'], image: coffee(7), w: 700, h: 767, sizes: sizes(), milk: true,
        dEn: 'We created this wondrously decadent beverage for those who love the taste of chocolate - and lots of it - with their iced coffee. Rich, chocolatey chips punctuate a cool, refreshing blend of coffee and mocha flavours.',
        dAr: 'قطع الشوكولاتة الغنية والمقرمشة مخفوقة مع القهوة الباردة ونكهة الموكا اللذيذة.'
      }
    ]
  },
  {
    id: 'treats', en: 'Sweet Treats', ar: 'الحلويات والمخبوزات', kind: 'food', station: 'kitchen',
    items: [
      {
        id: 'ny_cheesecake', en: 'New York Cheesecake', ar: 'نيويورك تشيز كيك', price: 6.34, al: ['dairy', 'gluten', 'eggs'], calories: '2195 kJ', image: treat(0), w: 620, h: 634,
        dEn: "One of the creamiest cheesecakes you'll ever taste with a crumbly biscuit base.",
        dAr: 'من أطعم وأغنى أنواع التشيز كيك مع قاعدة البسكويت الهشة.'
      },
      {
        id: 'strawberry_donut', en: 'Strawberry Jam Filled Donut', ar: 'دونات بمربى الفراولة', price: 4.23, al: ['gluten', 'eggs', 'dairy'], calories: '1292 kJ', image: treat(1), w: 620, h: 634,
        dEn: 'A traditional soft and tasty donut, iced with strawberry glaze and filled with strawberry jam.',
        dAr: 'دونات هشة وطرية مغطاة بطلاء الفراولة ومحشوة بمربى الفراولة الطازج.'
      },
      {
        id: 'chocolate_donut', en: 'Chocolate Jam Filled Donut', ar: 'دونات الشوكولاتة والمربى', price: 3.23, al: ['gluten', 'eggs', 'dairy', 'soy'], calories: '1207 kJ', image: treat(2), w: 620, h: 634,
        dEn: 'A traditional soft and tasty donut, iced with chocolate glaze and filled with strawberry jam.',
        dAr: 'دونات طرية ولذيذة مغطاة بالشوكولاتة ومحشوة بالمربى اللذيذ.'
      },
      {
        id: 'galaxy_donut', en: 'Galaxy Donut', ar: 'جالاكسي دونات', price: 5.38, al: ['gluten', 'eggs', 'dairy'], calories: '1252 kJ', image: treat(3), w: 620, h: 634,
        dEn: 'A traditional soft and delicious donut iced with either pink or blue galaxy style glaze.',
        dAr: 'دونات طرية ولذيذة مغطاة بطلاء الجالاكسي الملون والجذاب.'
      },
      {
        id: 'choco_raspberry_mudcake', en: 'Chocolate Raspberry Mudcake', ar: 'كيكة الشوكولاتة والتوت', price: 6.69, al: ['soy'], calories: '2916 kJ', image: treat(4), w: 620, h: 634,
        dEn: 'A dense and decadently rich flourless chocolate cake made completely from plant-based ingredients',
        dAr: 'كيكة شوكولاتة غنية ومكثفة مع لمسة التوت خالية من الطحين.'
      },
      {
        id: 'donut_cookie', en: 'Donut Cookie', ar: 'كوكيز الدونات', price: 3.13, al: ['gluten', 'dairy', 'eggs'], calories: '705 kJ', image: treat(5), w: 620, h: 634,
        dEn: 'Colourful shortbread cookies in fun, novelty shapes of donuts.',
        dAr: 'بسكويت الشورت بريد الملون بأشكال الدونات اللطيفة.'
      },
      {
        id: 'choco_chip_cookie', en: 'Chocolate Chip Cookie', ar: 'كوكيز بحبيبات الشوكولاتة', price: 5.13, al: ['gluten', 'dairy', 'eggs', 'soy'], calories: '978 kJ', image: treat(6), w: 620, h: 634,
        dEn: 'Baked to perfection by one of Melbourne’s best small-batch bakehouses with generous chunks of milk chocolate. So soft, so chewy, so snackable!',
        dAr: 'مخبوزة بقطع شوكولاتة الحليب الفاخرة، طرية وغنية ومقرمشة!'
      }
    ]
  }
]

/** A fresh copy of the starting menu. */
export const seedMenu = (): MenuData => structuredClone({ categories: CATEGORIES, stations: STATIONS })
