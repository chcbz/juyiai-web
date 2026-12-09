import { assertCurrent } from './miniProgramFileBridge.js'

function fitTwoLines(ctx, text, width) {
  const lines = []
  let line = ''
  for (const char of text.trim().replace(/\s+/g, ' ')) {
    if (ctx.measureText(line + char).width <= width) {
      line += char
    } else if (lines.length === 0) {
      lines.push(line.trimEnd())
      line = char.trimStart()
    } else {
      const chars = [...line.trimEnd()]
      while (chars.length && ctx.measureText(chars.join('') + '…').width > width) chars.pop()
      return [...lines, chars.join('').trimEnd() + '…']
    }
  }
  if (line.trimEnd()) lines.push(line.trimEnd())
  return lines
}

function roundedFrame(ctx, x, y, w, h, fill) {
  const r = 28
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill()
  }
  ctx.stroke()
}

export async function renderToolShareImage({ codeBlob, title, description, signal }) {
  assertCurrent({ signal })
  const href = URL.createObjectURL(codeBlob)
  const code = new Image()
  let abort
  try {
    await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason)
      signal?.addEventListener('abort', abort, { once: true })
      code.onload = resolve
      code.onerror = () => reject(new Error('小程序码无法读取，请重试。'))
      code.src = href
    }).finally(() => {
      signal?.removeEventListener('abort', abort)
      code.onload = code.onerror = null
    })
    assertCurrent({ signal })
    const size = code.naturalWidth
    if (!size || size !== code.naturalHeight) throw new Error('小程序码图片尺寸无效。')

    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 740
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('当前浏览器无法制作分享图。')
    ctx.fillStyle = '#F4F1E9'
    ctx.fillRect(0, 0, 640, 740)
    ctx.lineWidth = 2
    ctx.strokeStyle = '#D9D4C7'
    roundedFrame(ctx, 26, 26, 588, 688)
    roundedFrame(ctx, 135, 238, 370, 370, '#FFFFFF')
    const side = Math.min(318, size)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(code, Math.ceil(320 - side / 2), Math.ceil(423 - side / 2), side, side)

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const heading = 'bold 57px SimSun, "Songti SC", "Noto Serif CJK SC", serif'
    ctx.font = heading
    const names = fitTwoLines(ctx, title, 506)
    ctx.font = '23px sans-serif'
    const descriptions = fitTwoLines(ctx, description, 484)
    const gap = descriptions.length ? 17 : 0
    const height = 64 * names.length + gap + 31 * descriptions.length
    let y = Math.min(151 - height / 2, 234 - height)
    ctx.font = heading
    ctx.fillStyle = '#202E28'
    for (const line of names) { ctx.fillText(line, 320, y + 32); y += 64 }
    y += gap
    ctx.font = '23px sans-serif'
    ctx.fillStyle = '#5B6A5F'
    for (const line of descriptions) { ctx.fillText(line, 320, y + 15); y += 31 }
    ctx.font = '29px sans-serif'
    ctx.fillStyle = '#202E28'
    ctx.fillText('微信扫码打开', 320, 657)

    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    assertCurrent({ signal })
    if (!png?.size) throw new Error('分享图生成失败，请重试。')
    return png
  } finally {
    URL.revokeObjectURL(href)
  }
}
