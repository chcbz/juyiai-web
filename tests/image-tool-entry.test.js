import { expect } from 'chai'
import { fileURLToPath } from 'node:url'
import { createMiniRuntimeLoader } from './helpers/miniProgramRuntime.js'
import { evaluateTool } from '../src/components/tools/madeTool.js'
import { fitRect, inspectImage } from '../src/components/tools/imageFit.js'
const load = createMiniRuntimeLoader(fileURLToPath(new URL('../miniprogram/juyiting', import.meta.url)))
function page () { let p; load('pages/index/index.js', { Page: value => { p = value } }); p.setData = data => Object.assign(p.data, data); return p }
describe('image skill shortcuts', () => {
  for (const key of ['white-square','image-resize','text-check','image-generate','bili-subtitles','future-tool']) it(`opens and shares only the ${key} entry`, () => {
    const p = page(); p.onLoad({ scene:key }); expect(new URL(p.data.url).pathname).to.equal(`/tools/${key}`)
    expect(p.onShareAppMessage().path).to.equal(`/pages/index/index?scene=${key}`)
    expect(p.onShareAppMessage({ webViewUrl:'https://evil.invalid/tools/'+key }).path).to.equal('/pages/index/index')
    expect(p.onShareAppMessage({webViewUrl:'https://kit.chaoyoufan.cn/juyiting?taskId=private'}).path).to.equal('/pages/index/index')
  })
  it('resolves a code before other entry options and shares no private state', () => {
    const p = page(); p.onLoad({ scene:'text%2Dcheck', entry:'fallback', url:'https://evil.invalid/' })
    expect(new URL(p.data.url).pathname).to.equal('/tools/text-check')
    expect(p.onShareAppMessage().path).to.equal('/pages/index/index?scene=text-check')
  })
  for (const scene of ['unknown', 'https://evil.invalid/', '%', 'constructor', 'text%252Dcheck', '']) it(`rejects invalid or unavailable scene ${scene} and can return home`, () => {
    const p = page(); p.onLoad({ scene, entry:'text-check' }); expect(p.data.url).to.equal(''); expect(p.data.message).to.include('工具')
    p.backToTools(); expect(new URL(p.data.url).pathname).to.equal('/quick-tools')
  })
  it('opens an unpublished-at-build-time identifier and shares only its code', () => {
    const code='t_1234567890123456789012', p=page(); p.onLoad({scene:code})
    expect(new URL(p.data.url).pathname).to.equal('/quick-tools/'+code)
    expect(p.onShareAppMessage({webViewUrl:p.data.url+'&taskId=private'}).path).to.equal('/pages/index/index?scene='+code)
  })
  it('rounds a fee split for display without executing formulas or accepting zero divisors', () => {
    const spec={operation:'divide',digits:2};expect(evaluateTool(spec,100,3)).to.equal('33.33');expect(evaluateTool(spec,10,2)).to.equal('5.00')
    expect(evaluateTool(spec,5,0)).to.equal('除数不能为零');expect(evaluateTool(spec,'',2)).to.include('请填写');expect(evaluateTool({operation:'script',digits:2},3,4)).to.equal('无法计算')
  })
  it('preserves default launch and contains wide/tall images', () => {
    const p = page(); p.onLoad({ entry:'white-square' }); expect(new URL(p.data.url).pathname).to.equal('/quick-tools')
    expect(fitRect(4,2,800,800)).to.deep.equal([0,200,800,400]);expect(fitRect(1,4,800,600)).to.deep.equal([325,0,150,600])
    expect(()=>inspectImage(new ArrayBuffer(10))).to.throw('JPG')
  })
})
