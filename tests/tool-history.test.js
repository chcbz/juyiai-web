import { expect } from 'chai'
import { reactive } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { compile } from './helpers/compile-vue-component.js'
import { publicEntryTarget } from '../src/utils/publicEntryNavigation.js'
import { createHydratedIdentityScope } from '../src/utils/identityScope.js'
import { validCode } from '../src/components/tools/madeTool.js'
import * as activity from '../src/components/tools/toolActivity.js'
import { orderDownloadState } from '../src/components/tools/orderDownloadState.js'
import * as materialThumbnails from '../src/components/tools/materialThumbnails.js'

const row = { code:'t_'+'a'.repeat(22), taskId:'101', createdAt:1710000000000, phase:'RUNNING', title:'示例任务' }
function fixture(get, user = { tenantId:'t', id:'owner' }) {
  const store = reactive({ user })
  const api = reactive({ authorizationGeneration:0, oauthClientId:'client' })
  const streams = []
  const view = compile('src/components/tools/ToolHistory.vue', 'history', {
    'vue-router': { useRoute:()=>({query:{nativeOrientation:'portrait',token:'private'}}), useRouter:()=>({}) },
    '../../stores/api.js': { useApiStore:()=>api },
    '../../stores/global.js': { useGlobalStore:()=>store },
    '../../stores/util.js': { useUtilStore:()=>({getLocalStorage:()=>null}) },
    '../../utils/publicEntryNavigation.js': { publicEntryTarget },
    '../../utils/identityScope.js': { createHydratedIdentityScope },
    '../../composables/useHttp.js': { agentApi:{get} },
    './madeTool.js': { validCode }, './toolActivity.js':activity,
    './taskActivityStream.js': { readTaskActivity:async options=>{ streams.push(options) } }
  })
  const w = mount(view, {global:{stubs:{RouterLink:{name:'RouterLink',props:['to'],template:'<a><slot/></a>'}}}})
  return {w, store, api, streams}
}

describe('个人工具记录', () => {
  let hidden
  beforeEach(() => {
    hidden = Object.getOwnPropertyDescriptor(document,'hidden')
    Object.defineProperty(document,'hidden',{value:false,configurable:true})
  })
  afterEach(() => { if(hidden) Object.defineProperty(document,'hidden',hidden); else delete document.hidden })
  it('does not fetch private records as a guest', async () => {
    const calls = []
    const {w} = fixture(async (...args)=>calls.push(args),null)
    try { await flushPromises(); expect(calls).to.be.empty; expect(w.text()).to.include('登录后') } finally { w.unmount() }
  })
  it('exposes only tool codes to the catalog and clears them on logout', async () => {
    const {w,store} = fixture(async()=>({items:[row,{...row,taskId:'102'}]}))
    try {
      await flushPromises()
      expect(w.emitted('usage').at(-1)).to.deep.equal([[row.code,row.code]])
      store.user = null
      expect(w.emitted('usage').at(-1)).to.deep.equal([[]])
    } finally { w.unmount() }
  })
  it('routes historical results away from executable tool pages', async () => {
    const {w,streams} = fixture(async()=>({items:[{...row,phase:'ACCEPTED',readOnly:true}]}))
    try {
      await flushPromises()
      expect(w.getComponent({name:'RouterLink'}).props('to')).to.deep.equal({path:`/quick-tools/${row.code}/history`,query:{taskId:row.taskId,nativeOrientation:'portrait'}})
      expect(streams).to.be.empty
    } finally {w.unmount()}
  })
  it('paginates past filtered pages, reads only, and updates the active order in place', async () => {
    const calls = []
    const {w,streams} = fixture(async (path,params,opts)=>{
      calls.push([path,params,opts.needAuth])
      return params.before ? {items:[{...row}],nextCursor:null} : {items:[],nextCursor:'opaque'}
    })
    try {
      await flushPromises()
      await w.findAll('button').find(b=>b.text()==='查看更早记录').trigger('click')
      await flushPromises()
      expect(calls).to.deep.equal([['/tool-orders',{},true],['/tool-orders',{before:'opaque'},true]])
      expect(w.getComponent({name:'RouterLink'}).props('to')).to.deep.equal({path:`/quick-tools/${row.code}`,query:{taskId:row.taskId,nativeOrientation:'portrait'}})
      expect(streams).to.have.length(1)
      streams[0].onSnapshot({phase:'ACCEPTED',recoverable:true})
      await flushPromises()
      expect(w.get('.recent').text()).to.include('已完成')
      expect(streams[0].signal.aborted).to.equal(true)
    } finally { w.unmount() }
  })
  it('keeps an older task’s live outcome visible and switches to the next active task', async () => {
    const {w,streams} = fixture(async () => ({items:[
      {...row,taskId:'103',title:'先完成',phase:'ACCEPTED'},
      {...row,taskId:'102',title:'刚完成'},
      {...row,taskId:'101',title:'另一条任务'}
    ]}))
    try {
      await flushPromises()
      expect(streams.map(stream=>stream.taskId)).to.deep.equal(['102'])
      streams[0].onSnapshot({phase:'ACCEPTED',recoverable:true})
      await flushPromises()
      expect(w.get('.recent').text()).to.include('刚完成').and.not.include('先完成')
      expect(streams[0].signal.aborted).to.equal(true)
      expect(streams[1].taskId).to.equal('101')
      streams[1].onSnapshot({phase:'FAILED',recoverable:true})
      await flushPromises()
      expect(w.get('.recent').text()).to.include('另一条任务').and.include('未成功')
      expect(streams[1].signal.aborted).to.equal(true)
    } finally { w.unmount() }
  })
  it('clears the old identity synchronously and rejects late responses and events', async () => {
    let finish, reads = 0
    const {w,store,streams,api} = fixture(async ()=>{
      if(++reads === 1) return {items:[{...row}]}
      if(reads === 2) return new Promise(resolve=>{finish=resolve})
      return {items:[]}
    })
    try {
      await flushPromises(); expect(w.text()).to.include(row.title)
      api.authorizationGeneration++
      await flushPromises(); expect(w.text()).not.to.include(row.title)
      store.user = {tenantId:'t',id:'other'}
      finish({items:[{...row}]})
      streams[0].onSnapshot({phase:'ACCEPTED'})
      await flushPromises(); expect(w.text()).not.to.include(row.title)
      expect(streams[0].signal.aborted).to.equal(true)
    } finally { w.unmount() }
  })
  it('restores only a verified order, projects safe facts and reconnects without submitting', async () => {
    const streams = [], reads = [], route = reactive({ query:{ taskId:row.taskId } })
    let version = 'old'
    const stores = { '../../stores/api.js': { useApiStore:()=>({authorizationGeneration:1}) } }
    const results = compile('src/components/tools/TaskToolResults.vue', 'results', {
      ...stores, './toolActivity.js':activity,
      './taskActivityStream.js':{ readTaskActivity: options => new Promise(resolve => {
        streams.push(options)
        options.signal.addEventListener('abort',()=>resolve())
      }) },
      '../../composables/useHttp.js':{createApi:()=>({})},
      '../../composables/juyiting/bountyRequestCatalog.js':{},
      '../../composables/juyiting/useHallSelectedOutputReview.js':{ useHallSelectedOutputReview:()=>({open:{value:false},message:{value:''}}) }
    })
    const view = compile('src/components/tools/TaskTool.vue', 'restore', {
      ...stores, 'vue-router':{useRoute:()=>route,useRouter:()=>({})},
      '../../stores/global.js':{useGlobalStore:()=>({})}, '../../stores/util.js':{useUtilStore:()=>({})},
      '../../utils/identityScope.js':{createHydratedIdentityScope:()=> 'owner'},
      '../../utils/publicEntryNavigation.js':{publicEntryTarget},
      '../../composables/useHttp.js':{agentApi:{get:async path=>{reads.push(path);return {...row,publicationSha:version}}}},
      '../../composables/usePersonalWorkspace.js':{usePersonalWorkspace:()=>({})},
      '../../composables/juyiting/useHallPageReturn.js':{useHallPageReturn:()=>({error:{value:''}}),useHallReturnReceiver:()=>{}},
      '../../composables/juyiting/useHallDeliveryReview.js':{useHallDeliveryReview:()=>({})},
      '../../utils/pageReturnState.js':{}, '../../utils/miniProgramMaterialBridge.js':{hasWechatImportReturn:()=>false},
      './toolUuid.js':{}, './toolSubmission.js':{}, './materialThumbnails.js':materialThumbnails,
      './orderDownloadState.js':{orderDownloadState}, './TaskToolResults.vue':results,
      './ToolActivityFloat.vue':compile('src/components/tools/ToolActivityFloat.vue','bar',{}),
      './CodeToolFrame.vue':{name:'Frame',props:['state'],render:()=>null}
    })
    const w = mount(view,{props:{code:row.code,page:{publicationSha:'current'}},global:{provide:{loginGrantReady:async()=>true},stubs:{RouterLink:true}}})
    try {
      await flushPromises()
      expect(w.findComponent({name:'Frame'}).exists()).to.equal(false)
      expect(streams).to.be.empty
      version='current'
      await w.get('button').trigger('click'); await flushPromises()
      const frame = w.getComponent({name:'Frame'})
      expect(streams).to.have.length(1)
      streams[0].onSnapshot({...row,serverTime:row.createdAt+36000,recoverable:true,conversationId:'private',reply:'仅供宿主'})
      await flushPromises()
      expect(frame.props('state')).to.include({status:'running',phase:'RUNNING',connection:'connected',canLeave:true})
      expect(frame.props('state')).not.to.have.any.keys('reply','conversationId')
      expect(w.get('[role=timer]').text()).to.equal('已用 0:36')
      document.dispatchEvent(new window.Event('visibilitychange')); await flushPromises()
      expect(streams[0].signal.aborted).to.equal(true)
      expect(frame.props('state')).to.include({connection:'reconnecting',canLeave:false})
      streams[0].onSnapshot({...row,phase:'ACCEPTED'})
      streams[1].onSnapshot({...row,phase:'FAILED',recoverable:true})
      await flushPromises()
      expect(frame.props('state')).to.include({status:'failed',phase:'FAILED'})
      expect(w.find('[role=timer]').exists()).to.equal(false)
      expect(reads).to.deep.equal(Array(2).fill(`/tool-orders/${row.code}/${row.taskId}`))
    } finally { w.unmount() }
  })
})
