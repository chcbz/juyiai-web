import { expect } from 'chai'
import { mount, flushPromises } from '@vue/test-utils'
import { compile } from './helpers/compile-vue-component.js'
import { evaluateTool } from '../src/components/tools/madeTool.js'

const code = 't_' + 'a'.repeat(22)
function fixture(document) {
  const writes = [], draft = { document, published:false, listed:false, revision:2 }
  const agentApi = {
    get: async path => path === '/my-tools' ? { items:[{code,title:document.title}],next:'' } : {...draft},
    post: async (path,data) => {
      writes.push([path,data]); draft.published=path.endsWith('/publish'); draft.listed=data.listed===true; draft.revision++; return {...draft}
    }
  }
  const component=compile('src/components/juyiting/HallArmory.vue','armory',{'../../composables/useHttp.js':{agentApi},'../../utils/outputDownload.js':{},'../tools/madeTool.js':{evaluateTool}})
  const w=mount(component,{props:{agents:[]}})
  const click=async text=>{await w.findAll('button').find(b=>b.text()===text).trigger('click'); await flushPromises()}
  return { w,click,writes }
}
describe('兵工坊',()=>{
  it('previews the current calculation locally, confirms the visibility and withdraws only after confirmation',async()=>{
    const {w,click,writes}=fixture({title:'分摊',operation:'divide',digits:2,leftLabel:'总额',rightLabel:'人数'});try{
      await flushPromises();await click('预览');await w.findAll('input')[0].setValue('12');await w.findAll('input')[1].setValue('3');expect(w.text()).to.contain('4.00');await click('关闭预览');await click('发布');expect(writes).to.be.empty
      await w.get('select').setValue('false');await click('确认发布');expect(writes[0]).to.deep.equal([`/my-tools/${code}/publish`,{revision:2,listed:false}]);expect(w.text()).to.contain('凭码访问');await click('下架');await click('取消');expect(writes).to.have.length(1);await click('下架');await click('确认下架');expect(writes[1]).to.deep.equal([`/my-tools/${code}/withdraw`,{revision:3}]);expect(w.text()).not.to.contain('下载小程序码')
    }finally{w.unmount()}
  })
  it('task preview accepts sample input but never sends an order',async()=>{
    const {w,click,writes}=fixture({title:'出图',operation:'task',priceWen:12,inputLabel:'要求',delivery:'图片'});try{await flushPromises();await click('预览');await w.get('textarea').setValue('一只鸟');expect(w.text()).to.contain('12 文');expect(w.text()).not.to.contain('确认按');expect(writes).to.be.empty}finally{w.unmount()}
  })
})
