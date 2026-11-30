import { strFromU8, unzipSync } from 'fflate'

/*
  Reads the first sheet of an Excel file (.xlsx) as rows of text, with no library beyond the unzip the
  Backend already uses: an .xlsx is a zip of XML files. Numbers come back as Excel stored them; dates and
  formulas come back as their stored value, which is all a menu sheet needs.
*/
export function readXlsx(data: ArrayBuffer): string[][] {
  const files = unzipSync(new Uint8Array(data))
  const xml = (name: string) => (files[name] ? new DOMParser().parseFromString(strFromU8(files[name]), 'application/xml') : null)
  const shared = [...(xml('xl/sharedStrings.xml')?.getElementsByTagName('si') ?? [])].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent ?? '').join(''))
  // the first sheet in the workbook's order
  const rel = xml('xl/_rels/workbook.xml.rels')
  const firstId = xml('xl/workbook.xml')?.getElementsByTagName('sheet')[0]?.getAttribute('r:id')
  const target = [...(rel?.getElementsByTagName('Relationship') ?? [])].find(r => r.getAttribute('Id') === firstId)?.getAttribute('Target')
  const path = target ? `xl/${target.replace(/^\/?xl\//, '').replace(/^\//, '')}` : 'xl/worksheets/sheet1.xml'
  const sheet = xml(path) ?? xml('xl/worksheets/sheet1.xml')
  if (!sheet) throw new Error('no sheet')
  const colIndex = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1 }
  const rows: string[][] = []
  for (const row of [...sheet.getElementsByTagName('row')]) {
    const r = Number(row.getAttribute('r') ?? rows.length + 1) - 1
    const out: string[] = []
    for (const c of [...row.getElementsByTagName('c')]) {
      const at = colIndex(c.getAttribute('r') ?? 'A1')
      const type = c.getAttribute('t')
      const v = c.getElementsByTagName('v')[0]?.textContent ?? ''
      out[at] = type === 's' ? shared[Number(v)] ?? '' : type === 'inlineStr' ? [...c.getElementsByTagName('t')].map(t => t.textContent ?? '').join('') : v
    }
    rows[r] = Array.from(out, x => x ?? '')
  }
  return Array.from(rows, x => x ?? [])
}
