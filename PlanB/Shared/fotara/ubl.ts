/*
  Jordan's national e-invoicing system (JoFotara, نظام الفوترة الوطني) takes every sale as a UBL 2.1
  document. This file turns one paid order into that document, in the shape of the tax department's
  technical guide for linking through the API (v1.4):

    - an invoice is type 388, a return (a paid order that was cancelled) is 381 and names its invoice;
    - the type's name says who the seller is: 011 a seller registered for income tax only (no tax
      lines), 012 a seller registered for general sales tax (VAT on every line and in the totals);
    - a discount on the whole order is not accepted: it is shared out over the lines here;
    - amounts are written with six decimals and add up exactly: the document's total is what the guest paid.

  Money is counted in millionths of a dinar (whole numbers), so nothing is lost to rounding.
  Nothing here talks to the network: Backend/src/store/fotara.ts keeps and sends what this builds.
*/

export type FotaraTrack = 'income' | 'sales'

/** The general sales tax rates the system accepts on a taxed line. */
export const FOTARA_RATES: readonly number[] = [1, 2, 3, 4, 5, 7, 8, 10, 16]

export interface FotaraSeller {
  /** the seller's tax number (الرقم الضريبي) */
  taxNumber: string
  /** the name as registered with the tax department */
  name: string
  /** تسلسل مصدر الدخل: the number of the activity, from the JoFotara portal */
  sequence: string
}

export interface FotaraLineIn {
  name: string
  qty: number
  /** the price of one, as the guest saw it */
  price: number
}

export interface FotaraDocIn {
  track: FotaraTrack
  /** the number printed on the invoice, never used twice */
  number: string
  uuid: string
  /** the seller's own counter of documents: 1, 2, 3, ... */
  icv: number
  /** yyyy-mm-dd, the day of the sale in Jordan */
  date: string
  seller: FotaraSeller
  lines: FotaraLineIn[]
  /** taken off the whole order, in the same terms as the prices */
  discount: number
  /** sales tax percent; ignored for an income seller */
  rate: number
  /** the prices already hold the tax (it is taken out of them); otherwise it is added on top */
  pricesIncludeTax: boolean
  note?: string
  /** a return: the invoice it gives back (all of it) and why */
  credit?: { number: string; uuid: string; reason: string }
}

export interface FotaraBuilt {
  xml: string
  /** what the document says was paid, and the tax inside it, in dinars */
  payable: number
  tax: number
}

const SCALE = 1_000_000n
const micro = (n: number) => BigInt(Math.round(n * 1_000_000))
const half = (a: bigint, b: bigint) => (2n * a + b) / (2n * b) // a ÷ b, rounded half up (a ≥ 0, b > 0)
const six = (v: bigint) => `${v / SCALE}.${String(v % SCALE).padStart(6, '0')}`
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!)

/** Shares `total` over the lines in proportion to their weights; the shares add up to it exactly. */
function share(total: bigint, weights: bigint[]): bigint[] {
  const sum = weights.reduce((a, b) => a + b, 0n)
  if (total <= 0n || sum <= 0n) return weights.map(() => 0n)
  const out = weights.map(w => (total * w) / sum)
  let left = total - out.reduce((a, b) => a + b, 0n)
  const order = weights.map((w, i) => ({ i, rem: (total * w) % sum })).sort((a, b) => (a.rem === b.rem ? a.i - b.i : a.rem > b.rem ? -1 : 1))
  for (const { i } of order) { if (left === 0n) break; out[i] += 1n; left -= 1n }
  return out
}

interface Line { id: number; name: string; qty: bigint; unit: bigint; discount: bigint; ext: bigint; tax: bigint }

function compute(d: FotaraDocIn): Line[] {
  const taxed = d.track === 'sales'
  const rate = BigInt(taxed ? Math.round(d.rate) : 0)
  const gross = d.lines.map(l => micro(l.price) * BigInt(l.qty))
  const sum = gross.reduce((a, b) => a + b, 0n)
  const off = share(micro(Math.max(0, d.discount)) > sum ? sum : micro(Math.max(0, d.discount)), gross)
  return d.lines.map((l, i) => {
    const qty = BigInt(l.qty)
    const base = { id: i + 1, name: l.name.trim() || `#${i + 1}`, qty }
    if (!taxed || !d.pricesIncludeTax || rate === 0n) {
      const ext = gross[i] - off[i]
      return { ...base, unit: micro(l.price), discount: off[i], ext, tax: half(ext * rate, 100n) }
    }
    // the tax is inside the price: it is taken out so that the line and its tax are exactly what was paid
    const paid = gross[i] - off[i]
    const before = half(paid * 100n, 100n + rate)
    let discount = half(off[i] * 100n, 100n + rate)
    const unit = half(before + discount, qty)
    let ext = unit * qty - discount
    let tax = paid - ext
    const fix = ext < 0n ? ext : tax < 0n ? -tax : 0n
    discount += fix; ext -= fix; tax += fix
    return { ...base, unit, discount, ext, tax }
  })
}

const jo = (tag: string, v: bigint) => `<cbc:${tag} currencyID="JO">${six(v)}</cbc:${tag}>`

const category = (id: string, percent: number) => `<cac:TaxCategory>
          <cbc:ID schemeAgencyID="6" schemeID="UN/ECE 5305">${id}</cbc:ID>
          <cbc:Percent>${percent}</cbc:Percent>
          <cac:TaxScheme>
            <cbc:ID schemeAgencyID="6" schemeID="UN/ECE 5153">VAT</cbc:ID>
          </cac:TaxScheme>
        </cac:TaxCategory>`

/** One paid order (or the return of one) as the XML the system takes. */
export function buildFotara(d: FotaraDocIn): FotaraBuilt {
  const taxed = d.track === 'sales'
  const rate = taxed ? Math.round(d.rate) : 0
  const cat = rate > 0 ? 'S' : 'Z'
  const lines = compute(d)
  const excl = lines.reduce((s, l) => s + l.unit * l.qty, 0n)
  const allowance = lines.reduce((s, l) => s + l.discount, 0n)
  const tax = lines.reduce((s, l) => s + l.tax, 0n)
  const payable = excl - allowance + tax
  const credit = d.credit
  // a return of a sale carries a few more fields than its invoice (the guide, pages 49 to 54)
  const salesReturn = !!credit && taxed

  const line = (l: Line) => `
  <cac:InvoiceLine>
    <cbc:ID>${l.id}</cbc:ID>
    <cbc:InvoicedQuantity unitCode="PCE">${six(l.qty * SCALE)}</cbc:InvoicedQuantity>
    ${jo('LineExtensionAmount', l.ext)}${taxed ? `
    <cac:TaxTotal>
      ${jo('TaxAmount', l.tax)}
      ${jo('RoundingAmount', l.ext + l.tax)}
      <cac:TaxSubtotal>${salesReturn ? `
        ${jo('TaxableAmount', l.ext)}` : ''}
        ${jo('TaxAmount', l.tax)}
        ${category(cat, rate)}
      </cac:TaxSubtotal>
    </cac:TaxTotal>` : ''}
    <cac:Item>
      <cbc:Name>${esc(l.name)}</cbc:Name>
    </cac:Item>
    <cac:Price>
      ${jo('PriceAmount', l.unit)}${salesReturn ? `
      <cbc:BaseQuantity unitCode="C62">1</cbc:BaseQuantity>` : ''}
      <cac:AllowanceCharge>
        <cbc:ChargeIndicator>false</cbc:ChargeIndicator>
        <cbc:AllowanceChargeReason>DISCOUNT</cbc:AllowanceChargeReason>
        ${jo('Amount', l.discount)}
      </cac:AllowanceCharge>
    </cac:Price>
  </cac:InvoiceLine>`

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"
         xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">
  <cbc:ProfileID>reporting:1.0</cbc:ProfileID>
  <cbc:ID>${esc(d.number)}</cbc:ID>
  <cbc:UUID>${esc(d.uuid)}</cbc:UUID>
  <cbc:IssueDate>${esc(d.date)}</cbc:IssueDate>
  <cbc:InvoiceTypeCode name="${taxed ? '012' : '011'}">${credit ? '381' : '388'}</cbc:InvoiceTypeCode>${d.note ? `
  <cbc:Note>${esc(d.note)}</cbc:Note>` : ''}
  <cbc:DocumentCurrencyCode>JOD</cbc:DocumentCurrencyCode>
  <cbc:TaxCurrencyCode>JOD</cbc:TaxCurrencyCode>${credit ? `
  <cac:BillingReference>
    <cac:InvoiceDocumentReference>
      <cbc:ID>${esc(credit.number)}</cbc:ID>
      <cbc:UUID>${esc(credit.uuid)}</cbc:UUID>
      <cbc:DocumentDescription>${six(payable)}</cbc:DocumentDescription>
    </cac:InvoiceDocumentReference>
  </cac:BillingReference>` : ''}
  <cac:AdditionalDocumentReference>
    <cbc:ID>ICV</cbc:ID>
    <cbc:UUID>${d.icv}</cbc:UUID>
  </cac:AdditionalDocumentReference>
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PostalAddress>
        <cac:Country>
          <cbc:IdentificationCode>JO</cbc:IdentificationCode>
        </cac:Country>
      </cac:PostalAddress>
      <cac:PartyTaxScheme>
        <cbc:CompanyID>${esc(d.seller.taxNumber)}</cbc:CompanyID>
        <cac:TaxScheme>
          <cbc:ID>VAT</cbc:ID>
        </cac:TaxScheme>
      </cac:PartyTaxScheme>
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>${esc(d.seller.name)}</cbc:RegistrationName>
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PartyIdentification>
        <cbc:ID schemeID="TN">0</cbc:ID>
      </cac:PartyIdentification>
      <cac:PostalAddress>
        <cac:Country>
          <cbc:IdentificationCode>JO</cbc:IdentificationCode>
        </cac:Country>
      </cac:PostalAddress>
      <cac:PartyTaxScheme>${taxed ? `
        <cbc:CompanyID>0</cbc:CompanyID>` : ''}
        <cac:TaxScheme>
          <cbc:ID>VAT</cbc:ID>
        </cac:TaxScheme>
      </cac:PartyTaxScheme>
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>زبون نقدي</cbc:RegistrationName>
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingCustomerParty>
  <cac:SellerSupplierParty>
    <cac:Party>
      <cac:PartyIdentification>
        <cbc:ID>${esc(d.seller.sequence)}</cbc:ID>
      </cac:PartyIdentification>
    </cac:Party>
  </cac:SellerSupplierParty>${credit ? `
  <cac:PaymentMeans>
    <cbc:PaymentMeansCode listID="UN/ECE 4461">10</cbc:PaymentMeansCode>
    <cbc:InstructionNote>${esc(credit.reason)}</cbc:InstructionNote>
  </cac:PaymentMeans>` : ''}
  <cac:AllowanceCharge>
    <cbc:ChargeIndicator>false</cbc:ChargeIndicator>
    <cbc:AllowanceChargeReason>discount</cbc:AllowanceChargeReason>
    ${jo('Amount', allowance)}
  </cac:AllowanceCharge>${taxed ? `
  <cac:TaxTotal>
    ${jo('TaxAmount', tax)}${salesReturn ? `
    <cac:TaxSubtotal>
      ${jo('TaxableAmount', excl - allowance)}
      ${jo('TaxAmount', tax)}
      ${category(cat, rate)}
    </cac:TaxSubtotal>` : ''}
  </cac:TaxTotal>` : ''}
  <cac:LegalMonetaryTotal>
    ${jo('TaxExclusiveAmount', excl)}
    ${jo('TaxInclusiveAmount', payable)}
    ${jo('AllowanceTotalAmount', allowance)}${salesReturn ? `
    ${jo('PrepaidAmount', 0n)}` : ''}
    ${jo('PayableAmount', payable)}
  </cac:LegalMonetaryTotal>${lines.map(line).join('')}
</Invoice>
`
  return { xml, payable: Number(payable) / 1e6, tax: Number(tax) / 1e6 }
}

/* ---------- the system's answer ---------- */

export type FotaraOutcome =
  | { status: 'accepted'; qr: string; number?: string }
  | { status: 'rejected'; error: string }
  /** no clear answer (a timeout, a server error, a page instead of JSON): the sale may or may not have been recorded */
  | { status: 'unknown'; error: string }

/**
 * Reads the answer to a submission. It counts as accepted only with a success status and a QR code,
 * and as rejected only when the system says so; anything else is unknown, and the same document is
 * sent again later rather than a new one (which could record the sale twice).
 */
export function readFotaraAnswer(httpStatus: number, text: string): FotaraOutcome {
  let b: Record<string, unknown> | null = null
  try { const v = JSON.parse(text) as unknown; if (v && typeof v === 'object') b = v as Record<string, unknown> } catch { /* not JSON */ }
  const clip = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 400)
  if (!b) return { status: 'unknown', error: clip(`HTTP ${httpStatus} ${text.slice(0, 200)}`) }
  const results = (b.EINV_RESULTS && typeof b.EINV_RESULTS === 'object' ? b.EINV_RESULTS : {}) as Record<string, unknown>
  const state = String(b.EINV_STATUS ?? '').toUpperCase()
  const result = String(results.status ?? '').toUpperCase()
  const qr = typeof b.EINV_QR === 'string' ? b.EINV_QR.trim() : ''
  const errors = (Array.isArray(results.ERRORS) ? results.ERRORS : []) as unknown[]
  const words = errors.map(e => (e && typeof e === 'object' ? String((e as Record<string, unknown>).EINV_MESSAGE ?? (e as Record<string, unknown>).message ?? JSON.stringify(e)) : String(e))).filter(Boolean)
  const said = clip(words.join(' · ') || String(b.message ?? b.error ?? b.errorMessage ?? '') || `HTTP ${httpStatus}`)
  const good = httpStatus >= 200 && httpStatus < 300 && !errors.length && (state === 'SUBMITTED' || state === 'ALREADY_SUBMITTED' || result === 'PASS')
  if (good && qr) return { status: 'accepted', qr, ...(typeof b.EINV_NUM === 'string' && b.EINV_NUM ? { number: b.EINV_NUM } : {}) }
  const bad = errors.length > 0 || state === 'NOT_SUBMITTED' || state === 'ERROR' || result === 'ERROR' || httpStatus === 400 || httpStatus === 401 || httpStatus === 403 || httpStatus === 422
  if (bad && !qr) return { status: 'rejected', error: said }
  return { status: 'unknown', error: said }
}
