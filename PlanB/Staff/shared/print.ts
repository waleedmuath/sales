import qrcode from 'qrcode-generator'
import type { SystemOrder } from '@shared/orders/types.ts'
import { allergenLabel, ingName, itemName, milkName } from '../data/menu/menu'
import { getJson } from './api'
import { BRANCH, brandOf, COUNTER } from './branch'
import { fmtMoney } from './money'

/*
  Paper for the kitchen and for the guest, on any printer the tablet or PC can print to, including the
  80 mm thermal printers most kitchens in Jordan already use (set the printer's paper to 80 mm and the
  margins to none once, in the print dialog). The page is laid out for 72 mm of printable width.

    kitchen  big order number, table, items with what to leave out, allergies in a black box; no prices
    receipt  the venue, the order, every line priced, tax, total and how it was paid. When the restaurant
             is linked to the national e-invoicing system (Admin → الفوترة الوطنية) it is the tax invoice:
             the seller's tax number, the invoice number, and the QR code the system gave for it
*/

export type PrintKind = 'kitchen' | 'receipt'

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** The tax invoice of an order as the national system knows it (Backend store/fotara.ts). */
export interface TaxDoc { number: string | null; status: string; qr: string | null }

function qrSvg(text: string): string {
  try {
    const q = qrcode(0, 'M')
    q.addData(text)
    q.make()
    return q.createSvgTag({ cellSize: 2, margin: 0, scalable: true })
  } catch {
    return '' // longer than a QR can hold: the number alone is printed
  }
}

function taxBlock(o: SystemOrder, doc: TaxDoc | null | undefined, ar: boolean): string {
  const f = BRANCH?.fotara
  if (!f || !o.paid) return ''
  const qr = doc?.qr ? qrSvg(doc.qr) : ''
  // a document the national system refused is not a tax invoice yet: its number stays off the paper until the owner sorts it out
  const refused = doc?.status === 'rejected'
  const waiting = refused
    ? (ar ? 'الفاتورة الضريبية لسا ما تسجّلت بالنظام الوطني. بلّغ المشرف.' : 'The tax invoice is not registered with the national system yet. Tell the manager.')
    : (ar ? 'رمز الفاتورة الضريبية لسا ما وصل. اطبعها مرة ثانية بعد قليل.' : 'The tax invoice code has not arrived yet. Print again in a moment.')
  return `<div class="tax">
      <div class="mute">${esc(f.name)}</div>
      <div class="row"><span>${ar ? 'الرقم الضريبي' : 'Tax no.'}</span><span>${esc(f.taxNumber)}</span></div>
      ${doc?.number && !refused ? `<div class="row"><span>${ar ? 'فاتورة ضريبية رقم' : 'Tax invoice'}</span><span>${esc(doc.number)}</span></div>` : ''}
      ${qr ? `<div class="qr">${qr}</div>` : `<div class="mute">${waiting}</div>`}
    </div>`
}

function body(o: SystemOrder, kind: PrintKind, lang: 'ar' | 'en', doc?: TaxDoc | null): string {
  const ar = lang === 'ar'
  const b = brandOf()
  const where = o.table === COUNTER ? (ar ? 'الكاونتر' : 'Counter') : `${ar ? 'طاولة' : 'Table'} ${o.table}`
  const when = new Date(o.ts).toLocaleString(ar ? 'ar-JO' : 'en-GB', { dateStyle: 'short', timeStyle: 'short', timeZone: BRANCH?.tz || undefined })
  const lines = o.lines.map(l => {
    const extras = [
      milkName(l.milk, lang),
      ...(l.without ?? []).map(x => `${ar ? 'بدون' : 'no'} ${ingName(x, lang)}`),
      ...(l.extra ?? []).map(x => `${ar ? 'زيادة' : 'extra'} ${ingName(x, lang)}`)
    ].filter(Boolean).join(ar ? '، ' : ', ')
    return kind === 'kitchen'
      ? `<tr><td class="q">${l.qty}×</td><td><b>${esc(itemName(l.id, lang))}</b>${extras ? `<div class="x">${esc(extras)}</div>` : ''}</td></tr>`
      : `<tr><td class="q">${l.qty}×</td><td>${esc(itemName(l.id, lang))}${extras ? `<div class="x">${esc(extras)}</div>` : ''}</td><td class="p">${fmtMoney(l.price * l.qty)}</td></tr>`
  }).join('')
  const allergy = o.allergy?.allergens.length
    ? `<div class="alg">${ar ? 'حساسية' : 'ALLERGY'}: ${esc(o.allergy.allergens.map(a => allergenLabel(a, lang)).join(ar ? '، ' : ', '))}${o.allergy.severe?.length ? (ar ? ' (شديدة)' : ' (SEVERE)') : ''}</div>` : ''
  const note = o.note ? `<div class="note">✎ ${esc(o.note)}</div>` : ''
  const guest = o.guest?.name ? `<div class="mute">${esc(o.guest.name)}</div>` : ''

  if (kind === 'kitchen') {
    return `<div class="no">#${o.no}</div><div class="where">${esc(where)}${o.takeaway ? ` · ${ar ? 'سفري' : 'Take away'}` : ''}</div>
      <div class="mute">${esc(when)}</div>${guest}${allergy}<table>${lines}</table>${note}`
  }
  const pay = o.pay === 'cash' ? (ar ? 'نقداً' : 'Cash') : o.pay === 'card' ? (ar ? 'بطاقة / CliQ' : 'Card / CliQ') : o.pay === 'room' ? (ar ? 'على الغرفة' : 'Charged to room') : (ar ? 'غير مدفوع' : 'Not paid')
  return `<div class="brand">${esc(ar ? b.nameAr : b.nameEn)}</div>
    <div class="mute">${esc(BRANCH ? (ar ? BRANCH.ar : BRANCH.en) : '')}</div>
    <div class="row"><span>${ar ? 'طلب' : 'Order'} #${o.no}</span><span>${esc(where)}</span></div>
    <div class="mute">${esc(when)}</div>${guest}
    <table>${lines}</table>
    <div class="sum">
      <div class="row"><span>${ar ? 'المجموع' : 'Subtotal'}</span><span>${fmtMoney(o.subtotal)}</span></div>
      ${o.discount ? `<div class="row"><span>${ar ? 'خصم' : 'Discount'}</span><span>-${fmtMoney(o.discount)}</span></div>` : ''}
      ${o.tax ? `<div class="row"><span>${ar ? 'الضريبة' : 'Tax'}</span><span>${fmtMoney(o.tax)}</span></div>` : ''}
      <div class="row tot"><span>${ar ? 'الإجمالي' : 'Total'}</span><span>${fmtMoney(o.total)}</span></div>
      <div class="row"><span>${ar ? 'الدفع' : 'Paid by'}</span><span>${pay}</span></div>
    </div>
    ${taxBlock(o, doc, ar)}
    <div class="thanks">${ar ? 'شكراً لزيارتكم' : 'Thank you'}</div>`
}

const CSS = `
  @page { size: 80mm auto; margin: 0 }
  * { box-sizing: border-box }
  body { margin: 0; width: 72mm; padding: 3mm 2mm 6mm; font: 12px/1.35 system-ui, Tahoma, Arial, sans-serif; color: #000 }
  .no { font-size: 34px; font-weight: 800; text-align: center; line-height: 1.1 }
  .where { font-size: 18px; font-weight: 700; text-align: center }
  .brand { font-size: 16px; font-weight: 800; text-align: center }
  .mute { text-align: center; font-size: 11px }
  .alg { border: 2px solid #000; background: #000; color: #fff; font-weight: 800; padding: 2mm; margin: 2mm 0; text-align: center; font-size: 14px }
  table { width: 100%; border-collapse: collapse; margin-top: 2mm }
  td { padding: 1mm 0; vertical-align: top; border-bottom: 1px dashed #000 }
  td.q { width: 8mm; font-weight: 700 } td.p { text-align: end; white-space: nowrap; padding-inline-start: 2mm }
  .x { font-size: 11px; font-weight: 700 }
  .note { margin-top: 2mm; font-weight: 700 }
  .row { display: flex; justify-content: space-between; gap: 2mm }
  .sum { margin-top: 2mm } .tot { font-size: 15px; font-weight: 800; border-top: 1px solid #000; padding-top: 1mm; margin-top: 1mm }
  .thanks { text-align: center; margin-top: 4mm }
  .tax { margin-top: 3mm; border-top: 1px dashed #000; padding-top: 2mm }
  .qr { width: 34mm; margin: 2mm auto 0 } .qr svg { display: block; width: 100%; height: auto }
`

/** Prints a slip of HTML on the device's printer (80 mm), without leaving the screen. */
export function printSlip(title: string, html: string, lang: 'ar' | 'en' = 'ar'): void {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none'
  document.body.appendChild(frame)
  const doc = frame.contentDocument!
  doc.open()
  doc.write(`<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${html}</body></html>`)
  doc.close()
  const go = () => {
    try { frame.contentWindow?.focus(); frame.contentWindow?.print() } finally { setTimeout(() => frame.remove(), 60_000) }
  }
  if (doc.readyState === 'complete') setTimeout(go, 50)
  else frame.onload = go
}

/** Prints one order: the kitchen ticket or the guest's receipt. */
export const printOrder = (o: SystemOrder, kind: PrintKind, lang: 'ar' | 'en' = 'ar', doc?: TaxDoc | null) => printSlip(`#${o.no}`, body(o, kind, lang, doc), lang)

/**
 * Prints the guest's receipt. With the national e-invoicing link on, the invoice's QR is fetched first;
 * it usually arrives within a second or two of the payment, so a receipt printed straight away waits
 * for it briefly. If it still has not come, the receipt prints without it and says so.
 */
export async function printReceipt(o: SystemOrder, lang: 'ar' | 'en' = 'ar'): Promise<void> {
  let doc: TaxDoc | null = null
  if (BRANCH?.fotara && o.paid) {
    for (let i = 0; i < 4; i++) {
      doc = await getJson<{ doc: TaxDoc | null }>(`api/fotara?order=${encodeURIComponent(o.id)}`).then(r => r.doc, () => null)
      if (!doc || doc.qr || (doc.status !== 'pending' && doc.status !== 'unknown')) break
      await new Promise(r => setTimeout(r, 1200))
    }
  }
  printOrder(o, 'receipt', lang, doc)
}

/** The HTML of a ticket, for tests and previews. */
export const ticketHtml = body
