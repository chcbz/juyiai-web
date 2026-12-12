import { expect } from 'chai'
import { mount, flushPromises } from '@vue/test-utils'
import { compile } from './helpers/compile-vue-component.js'

const global = { stubs: { 'var-icon': true } }
const tool = { code: 't_' + 'x'.repeat(22), title: '国际消息订阅', inputLabel: '人物或事件', publicationSha: 'a'.repeat(64) }
const fields = { input: '气候大会', period: 'DAILY', endDate: '2099-12-31', channel: 'WECHAT', account: 'news_friend' }
function fixture (agentId, agentApi) {
  const component = compile('src/components/juyiting/HallSchedules.vue', 'schedules', { '../../composables/useHttp.js': { agentApi } })
  const wrapper = mount(component, { props: { agentId }, global })
  const dialog = wrapper.get('dialog').element
  dialog.showModal = () => { dialog.open = true }
  dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new window.Event('close')) }
  return wrapper
}

describe('个人定时任务', () => {
  it('places the authenticated entry between library and reminders', async () => {
    const wrapper = mount(compile('src/components/juyiting/HallMinePage.vue', 'mine', {}), { global })
    const buttons = wrapper.findAll('button')
    const i = buttons.findIndex(button => button.text().includes('定时任务'))
    expect(buttons[i - 1].text()).to.include('典籍阁')
    expect(buttons[i + 1].text()).to.include('待办提醒')
    await buttons[i].trigger('click')
    expect(wrapper.emitted('open')).to.deep.equal([['schedules']])
    wrapper.unmount()
  })

  it('keeps the same id and input on an ambiguous submission, and never submits an owner', async () => {
    const writes = []
    const wrapper = fixture('a', { get: async () => ({ items: [tool], wechatContact: 'zi_xxx_yue' }), post: async (path, body, options) => {
      writes.push({ path, body, auth: options.needAuth })
      if (writes.length === 1) throw Error('network')
      return { id: body.id }
    } })
    await flushPromises()
    await wrapper.get('.schedule-tools button').trigger('click')
    await flushPromises()
    await wrapper.get('textarea').setValue(fields.input)
    await wrapper.get('input[type=date]').setValue(fields.endDate)
    await wrapper.findAll('select')[1].setValue('SMS')
    await wrapper.get('input[type=tel]').setValue('13812345678')
    await wrapper.findAll('select')[1].setValue('WECHAT')
    expect(wrapper.text()).to.include('zi_xxx_yue')
    expect(wrapper.get('input[type=text]').element.value).to.equal('')
    await wrapper.get('input[type=text]').setValue(fields.account)
    await wrapper.get('form').trigger('submit'); await flushPromises()
    expect(writes).to.be.empty
    await wrapper.get('input[type=checkbox]').setValue(true)
    await wrapper.get('form').trigger('submit'); await flushPromises()
    expect(wrapper.get('[role=alert]').text()).to.include('未确认')
    await wrapper.get('form').trigger('submit'); await flushPromises()
    expect(writes).to.have.length(2)
    expect(writes[0]).to.deep.equal(writes[1])
    expect(writes[0]).to.deep.equal({ path: '/my-schedules/subscriptions', auth: true, body: { id: writes[0].body.id, agentId: 'a', code: tool.code, publicationSha: tool.publicationSha, autoConsent: true, fields } })
    expect(wrapper.get('[role=status]').text()).to.include('已创建')
    wrapper.unmount()
  })

  it('uses the selected publication for any persona and does not send display metadata', async () => {
    const second = { title: '读书计划', inputLabel: '书名与目标', code: 't_' + 'y'.repeat(22), publicationSha: 'b'.repeat(64) }
    const writes = []
    const wrapper = fixture('another', {
      get: async (path, params, options) => {
        expect([path, params, options.needAuth]).to.deep.equal(['/my-schedules/tools', { agentId: 'another' }, true])
        return { items: [tool, second], wechatContact: 'contact' }
      },
      post: async (path, body) => { writes.push(body); return { id: body.id } }
    })
    await flushPromises()
    await wrapper.findAll('.schedule-tools button')[1].trigger('click'); await flushPromises()
    expect(wrapper.get('dialog').text()).to.include('书名与目标').and.not.include(tool.title)
    await wrapper.get('textarea').setValue('论语')
    await wrapper.get('input[type=date]').setValue(fields.endDate)
    await wrapper.get('input[type=email]').setValue('reader@example.org')
    await wrapper.get('input[type=checkbox]').setValue(true)
    await wrapper.get('form').trigger('submit'); await flushPromises()
    expect(writes[0]).to.include({ code: second.code, publicationSha: second.publicationSha, agentId: 'another' })
    expect(writes[0]).not.to.have.property('title')
    wrapper.unmount()
  })

  it('masks recipients, reports missing delivery and uses current revisions for maintenance', async () => {
    const item = { ...tool, ...fields, id: 'a', taskId: 'task1', state: 'ACTIVE', revision: 1 }
    const writes = []
    const wrapper = fixture('', {
      get: async () => ({ items: [{ ...item }], reminders: [], deliveryConfigured: false }),
      post: async (path, body) => {
        writes.push([path, body]); item.revision++; item.state = 'PAUSED'; return { id: item.id }
      }
    })
    await flushPromises()
    expect(wrapper.text()).not.to.include(fields.account)
    expect(wrapper.text()).to.include('尚未接通')
    await wrapper.get('article > button').trigger('click')
    expect(wrapper.emitted('open-task')).to.deep.equal([[{ id: 'task1' }]])
    await wrapper.findAll('footer button')[1].trigger('click'); await flushPromises()
    expect(wrapper.text()).to.include('已暂停')
    await wrapper.findAll('footer button')[0].trigger('click'); await flushPromises()
    await wrapper.get('textarea').setValue('联合国')
    await wrapper.get('input[type=checkbox]').setValue(true)
    await wrapper.get('form').trigger('submit'); await flushPromises()
    expect(writes).to.deep.equal([['/my-schedules/subscriptions/a/pause', { revision: 1 }],
      ['/my-schedules/subscriptions/a/edit', { revision: 2, autoConsent: true, fields: { ...fields, input: '联合国' } }]])
    wrapper.unmount()
  })
})
