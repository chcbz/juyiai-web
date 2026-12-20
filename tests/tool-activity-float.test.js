import { expect } from 'chai'
import { mount } from '@vue/test-utils'
import { compile } from './helpers/compile-vue-component.js'
import { activityFacts } from '../src/components/tools/toolActivity.js'

const view = compile('src/components/tools/ToolActivityFloat.vue', 'activity', {})
const global = { stubs: { RouterLink: { name:'RouterLink', props:['to'], template:'<a :href="to.path"><slot /></a>' } } }

describe('工具页平台动态', () => {
  it('keeps older snapshots usable without inventing elapsed time or exposing private fields', () => {
    const state = activityFacts({ phase:'RUNNING', conversationId:'private', reply:'private' }, 'connected')
    expect(state).to.deep.equal({ phase:'RUNNING', connection:'connected', canLeave:false })
    const w = mount(view, { global, props:{ notice:{ ...state, label:'处理中', reply:'<b>阶段回复</b>' } } })
    try {
      expect(w.get('[role=status]').text()).to.equal('<b>阶段回复</b>')
      expect(w.find('b,button,[role=timer],a').exists()).to.equal(false)
    } finally { w.unmount() }
  })
  it('starts from the server age, not component mount, and keeps terminal feedback', async () => {
    const frame = { phase:'QUEUED', recoverable:true, createdAt:100000, serverTime:225000 }
    const notice = { ...activityFacts(frame, 'connected'), label:'排队中' }
    const w = mount(view, { global, props:{ notice, historyTarget:{path:'/quick-tools'} } })
    try {
      expect(w.get('[role=timer]').text()).to.equal('已用 2:05')
      expect(w.text()).to.include('不用停留')
      expect(w.get('a').text()).to.equal('使用记录')
      expect(w.get('a').attributes('href')).to.equal('/quick-tools')
      await w.setProps({ notice:{ ...activityFacts(frame,'unavailable'), label:'无法读取', retry:true, reply:'旧阶段反馈', canLeave:true } })
      expect(w.text()).not.to.include('不用停留')
      expect(w.find('a').exists()).to.equal(false)
      expect(w.get('[role=status]').text()).to.equal('无法读取')
      expect(w.get('[role=status]').classes()).not.to.include('reply')
      await w.get('button').trigger('click')
      expect(w.emitted('retry')).to.have.length(1)
      await w.setProps({ notice:{ label:'未成功', terminal:true } })
      expect(w.find('[role=timer]').exists()).to.equal(false)
      expect(w.text()).to.equal('未成功')
    } finally { w.unmount() }
  })
  it('does not mask terminal problems with stale progress or link to an unavailable route', async () => {
    const notice = { terminal:true, reply:'正在处理', label:'验收未成功，请核对本次任务。', canLeave:true }
    const w = mount(view, { global, props:{ notice } })
    try {
      expect(w.get('[role=status]').text()).to.equal(notice.label)
      expect(w.find('a,button,[role=timer]').exists()).to.equal(false)
      await w.setProps({historyTarget:{path:'/quick-tools',query:{history:'1'}}})
      expect(w.get('a').text()).to.equal('使用记录')
      expect(w.getComponent({name:'RouterLink'}).props('to').query).to.deep.equal({history:'1'})
      expect(w.get('[role=status]').text()).to.equal(notice.label)
    } finally { w.unmount() }
  })
  it('does not promise recovery for unknown states or fabricate malformed timing', () => {
    expect(activityFacts({phase:'ACCEPTED',createdAt:1000,serverTime:99000},'connected')).not.to.have.property('timing')
    expect(activityFacts({phase:'FUTURE',recoverable:true,createdAt:100,serverTime:1},'connected'))
      .to.deep.equal({connection:'connected',canLeave:false})
  })
})
