import { expect } from 'chai'
import { fileURLToPath } from 'node:url'
import { createMiniRuntimeLoader } from './helpers/miniProgramRuntime.js'
import { fitRect, inspectImage } from '../src/components/tools/imageFit.js'
const load = createMiniRuntimeLoader(fileURLToPath(new URL('../miniprogram/juyiting', import.meta.url)))
function page () { let p; load('pages/index/index.js', { Page: value => { p = value } }); p.setData = data => Object.assign(p.data, data); return p }
describe('image skill shortcuts', () => {
  for (const key of ['white-square','image-resize','text-check']) it(`opens and shares only the ${key} entry`, () => {
    const p = page(); p.onLoad({ entry:key }); expect(new URL(p.data.url).pathname).to.equal(`/tools/${key}`)
    expect(p.onShareAppMessage().path).to.equal(`/pages/index/index?entry=${key}`)
    expect(p.onShareAppMessage({ webViewUrl:'https://evil.invalid/tools/'+key }).path).to.equal('/pages/index/index')
    expect(p.onShareAppMessage({webViewUrl:'https://kit.chaoyoufan.cn/juyiting?taskId=private'}).path).to.equal('/pages/index/index')
  })
  it('preserves default launch and contains wide/tall images', () => {
    const p = page(); p.onLoad({ entry:'unknown' }); expect(new URL(p.data.url).pathname).to.equal('/')
    expect(fitRect(4,2,800,800)).to.deep.equal([0,200,800,400]);expect(fitRect(1,4,800,600)).to.deep.equal([325,0,150,600])
    expect(()=>inspectImage(new ArrayBuffer(10))).to.throw('JPG')
  })
})
