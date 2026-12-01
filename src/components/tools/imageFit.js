// image-edit / image-process: contain, centre, never stretch or crop. Local JPEG/static PNG only.
export function fitRect (w, h, width, height) {
  const scale = Math.min(width / w, height / h)
  const dw = Math.max(1, Math.round(w * scale)), dh = Math.max(1, Math.round(h * scale))
  return [Math.floor((width - dw) / 2), Math.floor((height - dh) / 2), dw, dh]
}
export function inspectImage (buffer) {
  const b = new Uint8Array(buffer), v = new DataView(buffer)
  const reject = () => { throw new Error('请选择完整的静态 JPG 或 PNG 图片。') }
  const size = (w, h) => { if (!w || !h || w * h > 24000000) throw new Error('请选择不超过 2400 万像素的图片。') }
  if (b.length >= 33 && v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a && v.getUint32(12) === 0x49484452) {
    size(v.getUint32(16), v.getUint32(20))
    for (let p = 8; p + 12 <= b.length;) {
      const length = v.getUint32(p), type = v.getUint32(p + 4)
      p += 12 + length
      if (p > b.length) reject()
      if (type === 0x6163544c) throw new Error('暂不处理动图，请先选择一张静态图片。')
      if (type === 0x49454e44 && p === b.length) return
    }
  } else if (b[0] === 255 && b[1] === 216) {
    for (let p = 2; p + 4 < b.length && b[p] === 255;) {
      while (b[p] === 255) p++
      const marker = b[p++]
      if (p + 2 > b.length) break
      const length = v.getUint16(p)
      if (length < 2 || p + length > b.length || marker === 218) break
      if ([192, 193, 194].includes(marker) && length >= 8) { size(v.getUint16(p + 5), v.getUint16(p + 3)); return }
      p += length
    }
  }
  reject()
}
export async function makeImage (file, width, height, white) {
  if (file.size > 16 * 1024 * 1024) throw new Error('图片超过 16 MB，请先选较小的原图。')
  inspectImage(await file.arrayBuffer())
  const src = URL.createObjectURL(file)
  try {
    const img = new Image()
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('图片无法读取，请重新选图。')); img.src = src })
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('当前设备无法处理图片。')
    if (white) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height) }
    ctx.drawImage(img, ...fitRect(img.naturalWidth, img.naturalHeight, width, height))
    return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('未能生成 PNG，请重试。')), 'image/png'))
  } finally { URL.revokeObjectURL(src) }
}
