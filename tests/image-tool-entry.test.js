import { expect } from 'chai'
import { fileURLToPath } from 'node:url'
import { createMiniRuntimeLoader } from './helpers/miniProgramRuntime.js'
import { evaluateTool } from '../src/components/tools/madeTool.js'
const load = createMiniRuntimeLoader(fileURLToPath(new URL('../miniprogram/juyiting', import.meta.url)))
function page () { let p; load('pages/index/index.js', { Page: value => { p = value } }); p.setData = data => Object.assign(p.data, data); return p }
describe('generated tool scenes', () => {
  for (const scene of ['white-square', 'future-tool', 'unknown', 'https://evil.invalid/', '%', 'constructor', 'text%252Dcheck', '']) it(`rejects invalid or unavailable scene ${scene} and can return home`, () => {
    const p = page(); p.onLoad({ scene, entry:'text-check' }); expect(p.data.url).to.equal(''); expect(p.data.message).to.include('工具')
    p.backToTools(); expect(new URL(p.data.url).pathname).to.equal('/quick-tools')
  })
  it('opens an unpublished-at-build-time identifier and shares only its code', () => {
    const code='t_1234567890123456789012', p=page(); p.onLoad({scene:code,url:'https://evil.invalid/'})
    expect(new URL(p.data.url).pathname).to.equal('/quick-tools/'+code)
    expect(p.onShareAppMessage({webViewUrl:p.data.url+'&taskId=private'}).path).to.equal('/pages/index/index?scene='+code)
  })
  it('rounds a fee split for display without executing formulas or accepting zero divisors', () => {
    const spec={operation:'divide',digits:2};expect(evaluateTool(spec,100,3)).to.equal('33.33');expect(evaluateTool(spec,10,2)).to.equal('5.00')
    expect(evaluateTool(spec,5,0)).to.equal('除数不能为零');expect(evaluateTool(spec,'',2)).to.include('请填写');expect(evaluateTool({operation:'script',digits:2},3,4)).to.equal('无法计算')
  })
  it('preserves default launch', () => {
    const p = page(); p.onLoad({ entry:'white-square' }); expect(new URL(p.data.url).pathname).to.equal('/quick-tools')
  })
})
