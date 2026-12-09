import { expect } from 'chai'
import { mount } from '@vue/test-utils'
import { compile } from './helpers/compile-vue-component.js'

describe('工具页平台动态',()=>{
  it('shows only the latest public reply or one fallback status',async()=>{
    const view=compile('src/components/tools/ToolActivityFloat.vue','activity',{})
    const w=mount(view,{props:{notice:{label:'正在办理',reply:'<b>阶段回复</b>',terminal:false}}})
    try{expect(w.get('[role=status]').text()).to.equal('<b>阶段回复</b>');expect(w.find('b,button').exists()).to.equal(false);expect(w.get('[role=timer]').text()).to.equal('0:00');await w.setProps({notice:{label:'成果已就绪',terminal:true}});expect(w.find('small').exists()).to.equal(false);expect(w.text()).to.equal('成果已就绪')}finally{w.unmount()}
  })
})
