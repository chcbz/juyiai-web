import { expect } from 'chai'
import { fileURLToPath } from 'node:url'
import { createMiniRuntimeLoader } from './helpers/miniProgramRuntime.js'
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
  it('preserves default launch', () => {
    const p = page(); p.onLoad({ entry:'white-square' }); expect(new URL(p.data.url).pathname).to.equal('/quick-tools')
  })
})
