import { expect } from 'chai'
import { mount } from '@vue/test-utils'
import { compile } from './helpers/compile-vue-component.js'
import { activityFacts } from '../src/components/tools/toolActivity.js'

const view = compile('src/components/tools/ToolActivityFloat.vue', 'activity', {})
const global = { stubs: { RouterLink: true } }

describe('工具页平台动态', () => {
  it('keeps older snapshots usable without inventing elapsed time or exposing private fields', () => {
    const state = activityFacts({ phase:'RUNNING', conversationId:'private', reply:'private' }, 'connected')
    expect(state).to.deep.equal({ phase:'RUNNING', connection:'connected', canLeave:false })
    const w = mount(view, { global, props:{ notice:{ ...state, label:'处理中', reply:'<b>阶段回复</b>' } } })
    try {
      expect(w.get('[role=status]').text()).to.equal('<b>阶段回复</b>')
      expect(w.find('b,button,[role=timer],router-link-stub').exists()).to.equal(false)
    } finally { w.unmount() }
  })
  it('starts from the server age, not component mount, and keeps terminal feedback', async () => {
    const frame = { phase:'QUEUED', recoverable:true, createdAt:100000, serverTime:225000 }
    const notice = { ...activityFacts(frame, 'connected'), label:'排队中' }
    const w = mount(view, { global, props:{ notice, historyTarget:{path:'/quick-tools'} } })
    try {
      expect(w.get('[role=timer]').text()).to.equal('已用 2:05')
      expect(w.find('router-link-stub').exists()).to.equal(true)
      await w.setProps({ notice:{ ...activityFacts(frame,'unavailable'), label:'无法读取', retry:true } })
      expect(w.find('router-link-stub').exists()).to.equal(false)
      await w.get('button').trigger('click')
      expect(w.emitted('retry')).to.have.length(1)
      await w.setProps({ notice:{ label:'未成功', terminal:true } })
      expect(w.find('[role=timer]').exists()).to.equal(false)
      expect(w.text()).to.equal('未成功')
    } finally { w.unmount() }
  })
  it('does not promise recovery for unknown states or fabricate malformed timing', () => {
    expect(activityFacts({phase:'ACCEPTED',createdAt:1000,serverTime:99000},'connected')).not.to.have.property('timing')
    expect(activityFacts({phase:'FUTURE',recoverable:true,createdAt:100,serverTime:1},'connected'))
      .to.deep.equal({connection:'connected',canLeave:false})
  })
})
