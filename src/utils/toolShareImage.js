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

function drawAccentArcs(ctx) {
  // Leave the entire code bounding square clear of decorative lines.
  for (const [radius, color] of [[243, '#C7E9ED'], [264, '#D5EEF1']]) {
    ctx.strokeStyle = color
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(320, 430, radius, -0.65, 0.94)
    ctx.moveTo(320 - radius * Math.cos(0.94), 430 + radius * Math.sin(0.94))
    ctx.arc(320, 430, radius, Math.PI - 0.94, Math.PI + 0.65)
    ctx.stroke()
  }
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
    ctx.fillStyle = '#EAF8FA'
    ctx.fillRect(0, 0, 640, 740)
    drawAccentArcs(ctx)
    const side = Math.min(340, size)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(code, Math.ceil(320 - side / 2), Math.ceil(430 - side / 2), side, side)

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const heading = 'bold 59px system-ui, "Microsoft YaHei", SimHei, sans-serif'
    const supporting = '23px system-ui, "Microsoft YaHei", SimHei, sans-serif'
    ctx.font = heading
    const names = fitTwoLines(ctx, title, 520)
    ctx.font = supporting
    const descriptions = fitTwoLines(ctx, description, 414)
    const gap = descriptions.length ? 10 : 0
    const height = 64 * names.length + gap + 33 * descriptions.length
    let y = Math.min(145 - height / 2, 245 - height)
    ctx.font = heading
    ctx.fillStyle = '#142E35'
    for (const line of names) { ctx.fillText(line, 320, y + 32); y += 64 }
    y += gap
    ctx.font = supporting
    ctx.fillStyle = '#3F626A'
    for (const line of descriptions) { ctx.fillText(line, 320, y + 16); y += 33 }

    const scanLabel = '微信扫码打开'
    ctx.font = '600 24px system-ui, "Microsoft YaHei", SimHei, sans-serif'
    const labelWidth = ctx.measureText(scanLabel).width
    const labelX = 329
    ctx.fillStyle = '#079E80'
    ctx.beginPath()
    ctx.arc(labelX - labelWidth / 2 - 14, 667, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#28606B'
    ctx.fillText(scanLabel, labelX, 667)

    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    assertCurrent({ signal })
    if (!png?.size) throw new Error('分享图生成失败，请重试。')
    return png
  } finally {
    URL.revokeObjectURL(href)
  }
}
