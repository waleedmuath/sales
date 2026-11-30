/**
 * `type` 'image/png' is for the logo: Apple and Google Wallet take only PNG, so the logo is always
 * redrawn as one, whatever was picked.
 *
 * A photo from a phone is often 3 to 8 MB. Before it is uploaded it is made at most `max` pixels wide and
 * saved as WebP (transparency kept), so a guest on mobile data loads ~100 KB instead. A file that cannot
 * be read as a picture, or that is already small, goes up as it is.
 */
export async function shrinkImage(file: File, max = 800, quality = 0.82, type: 'image/webp' | 'image/png' = 'image/webp'): Promise<File> {
  const png = type === 'image/png'
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type) || (!png && file.size < 150_000)) return file
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, max / bmp.width)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, type, quality))
    if (!blob || (!png && blob.size >= file.size)) return file
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + (png ? '.png' : '.webp'), { type })
  } catch {
    return file
  }
}
