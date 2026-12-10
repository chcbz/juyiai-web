import assert from 'node:assert/strict'
import { renderToolShareImage } from '../src/utils/toolShareImage.js'

describe('tool share image', () => {
  it('draws the transparent code intact over a uniform pale cyan canvas', async () => {
    const originalImage = globalThis.Image
    const originalCreate = document.createElement
    const calls = []
    const ctx = {
      fillRect(...args) { calls.push(['background', this.fillStyle, ...args]) },
      beginPath() {}, moveTo() {}, stroke() {}, fill() {},
      arc(...args) { calls.push(['arc', ...args]) },
      drawImage(img, ...args) { calls.push(['code', img.naturalWidth, ...args]) },
      fillText(text) { calls.push(['text', text]) },
      measureText(text) { return { width: [...text].length * 23 } },
    }
    const output = new Blob(['fixture'], { type: 'image/png' })
    const canvas = { getContext: () => ctx, toBlob: (cb, type) => { assert.equal(type, 'image/png'); cb(output) } }
    try {
      globalThis.Image = class {
        naturalWidth = 340
        naturalHeight = 340
        set src(_) { queueMicrotask(() => this.onload()) }
      }
      document.createElement = name => { assert.equal(name, 'canvas'); return canvas }
      const description = '从 PDF 提取指定页面，保留原有页序、文字和页面尺寸。'
      const image = await renderToolShareImage({ codeBlob: new Blob([], { type: 'image/png' }), title: 'PDF 抽页', description })
      assert.equal(image, output)
      assert.deepEqual([canvas.width, canvas.height], [640, 740])
      assert.deepEqual(calls.filter(([type]) => type === 'background'), [['background', '#EAF8FA', 0, 0, 640, 740]])
      assert.deepEqual(calls.find(([type]) => type === 'code'), ['code', 340, 150, 260, 340, 340])
      assert.ok(calls.filter(([type, x, y]) => type === 'arc' && x === 320 && y === 430).every(([, , , r]) => r > 170 * Math.SQRT2))
      assert.deepEqual(calls.filter(([type]) => type === 'text').map(([, value]) => value), ['PDF 抽页', description.slice(0, 18), description.slice(18), '微信扫码打开'])
    } finally {
      globalThis.Image = originalImage
      document.createElement = originalCreate
    }
  })
})
