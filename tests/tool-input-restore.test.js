import { expect } from 'chai'
import { reactive } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { compile } from './helpers/compile-vue-component.js'
import * as thumbnails from '../src/components/tools/materialThumbnails.js'
import { orderDownloadState } from '../src/components/tools/orderDownloadState.js'
import { publicEntryTarget } from '../src/utils/publicEntryNavigation.js'
import { createHydratedIdentityScope } from '../src/utils/identityScope.js'

const code = 't_' + 'a'.repeat(22)
const original = { fileId:'private-file-id', version:'17' }
const receipt = { code, publicationSha:'current', taskId:'42', inputRefs:[original] }
const failed = promise => promise.then(() => { throw Error('expected rejection') }, error => error.message)

function fixture({ read = async () => receipt, blob, thumbnail, draft = false, taskId = '42' } = {}) {
  const route = reactive({ path:`/quick-tools/${code}`, query:{ taskId } })
  const globalStore = reactive({ user:{ tenantId:'tenant', id:'owner' } })
  const api = reactive({ authorizationGeneration:1, oauthClientId:'client' })
  const reads = [], writes = []
  const component = compile('src/components/tools/TaskTool.vue', 'input-restore', {
    'vue-router':{ useRoute:()=>route, useRouter:()=>({ replace:async ({query})=>{route.query=query} }) },
    '../../stores/api.js':{ useApiStore:()=>api }, '../../stores/global.js':{ useGlobalStore:()=>globalStore },
    '../../stores/util.js':{ useUtilStore:()=>({getLocalStorage:()=>null}) },
    '../../utils/identityScope.js':{ createHydratedIdentityScope },
    '../../utils/publicEntryNavigation.js':{ publicEntryTarget },
    '../../composables/useHttp.js':{ agentApi:{get:read, post:async (...args)=>{writes.push(args);return receipt}} },
    '../../composables/usePersonalWorkspace.js':{usePersonalWorkspace:()=>({
      readBlob:async (fileId,version,signal)=>{
        reads.push({fileId,version,signal})
        return {blob:blob ? await blob() : new Blob(['original'])}
      }
    })},
    '../../composables/juyiting/useHallPageReturn.js':{useHallPageReturn:()=>({error:{value:''},held:{value:false}}),useHallReturnReceiver:()=>{}},
    '../../composables/juyiting/useHallDeliveryReview.js':{useHallDeliveryReview:()=>({})},
    '../../utils/pageReturnState.js':{}, '../../utils/miniProgramMaterialBridge.js':{hasWechatImportReturn:()=>false},
    './toolUuid.js':{toolUuid:()=>crypto.randomUUID()}, './toolSubmission.js':{submitWithBackoff:post=>post()},
    './materialThumbnails.js':{...thumbnails,materialThumbnail:thumbnail || (async ()=>new Blob(['preview']))},
    './orderDownloadState.js':{ orderDownloadState },
    './TaskToolResults.vue':{name:'Results',props:['confirmReceipt'],emits:['tool-state'],render:()=>null},
    './ToolActivityFloat.vue':{render:()=>null},
    '../juyiting/HallMaterialPicker.vue':{name:'Picker',props:['modelValue'],emits:['update:modelValue'],render:()=>null},
    './CodeToolFrame.vue':{name:'Frame',props:['state','selection','readThumbnail','newRound','submit','pick'],render:()=>null}
  })
  const w = mount(component,{props:{code,draft,page:{publicationSha:'current',priceWen:0}},global:{provide:{loginGrantReady:async()=>true}}})
  const frame = () => w.getComponent({name:'Frame'}).props()
  const results = () => w.getComponent({name:'Results'})
  return {w,route,api,globalStore,reads,writes,frame,results}
}

describe('工具历史选材', () => {
  it('reads only verified versions on demand and never forwards workspace references or original bytes', async () => {
    let denied = false
    const {w,frame,results,reads,writes} = fixture({blob:()=>{if(denied) throw Error('forbidden');return new Blob(['original'])}})
    try {
      await flushPromises()
      expect(frame().state.historyInputs).to.equal(true)
      expect(frame().state.hostUi).to.deep.equal({title:true,elapsed:true,history:true})
      expect(frame().selection).to.have.length(1)
      const [{ id }] = frame().selection
      expect(frame().selection).to.deep.equal([{id}])
      expect(JSON.stringify(frame())).not.to.include(original.fileId)
      expect(await failed(frame().readThumbnail(original.fileId))).to.equal('选材已变化')
      expect(reads).to.be.empty
      expect(await (await frame().readThumbnail(id)).text()).to.equal('preview')
      expect(reads[0]).to.include(original)
      await results().props('confirmReceipt')('42',new AbortController().signal)
      await flushPromises()
      expect(frame().selection).to.deep.equal([{id}])
      denied = true
      expect(await failed(frame().readThumbnail(id))).to.equal('forbidden')
      expect(reads).to.have.length(2)
      expect(()=>frame().pick('')).to.throw('当前无法选择资料')
      expect(await failed(frame().submit('text'))).to.equal('当前不可提交')
      expect(writes).to.be.empty
    } finally { w.unmount() }
  })

  it('does not grant handles for legacy, draft or invalid receipts', async () => {
    for (const inputRefs of [undefined, [], [original,null], [{...original,version:2}], Array(33).fill(original), [original]]) {
      const draft = inputRefs?.[0] === original && inputRefs.length === 1
      const {w,frame} = fixture({draft,read:async()=>({...receipt,inputRefs})})
      try {
        await flushPromises()
        expect(frame().selection).to.deep.equal([])
        expect(frame().state.historyInputs).to.equal(false)
      } finally { w.unmount() }
    }
  })

  it('aborts old reads on switch and suppresses late decode after account changes or unmount', async () => {
    for (const change of ['task','owner','epoch','version','unmount']) {
      let release
      const pending = new Promise(resolve=>{release=resolve})
      const {w,frame,route,api,globalStore,reads} = fixture(change==='task'?{blob:()=>pending}:{thumbnail:()=>pending})
      try {
        await flushPromises()
        const {selection:[{id}],readThumbnail} = frame()
        const reading = failed(readThumbnail(id))
        await flushPromises()
        if (change==='task') route.query.taskId='43'
        if (change==='owner') globalStore.user.id='other'
        if (change==='epoch') api.authorizationGeneration++
        if (change==='version') await w.setProps({page:{publicationSha:'different'}})
        if (change==='unmount') w.unmount()
        expect(reads[0].signal.aborted).to.equal(true)
        release(new Blob(['late']))
        expect(await reading).to.equal('选材已变化')
        await flushPromises()
        expect(await failed(readThumbnail(id))).to.equal('选材已变化')
        if (change==='task'||change==='version') expect(w.findComponent({name:'Frame'}).exists()).to.equal(false)
      } finally { if(change!=='unmount') w.unmount() }
    }
  })

  for (const local of [false,true]) it(`newRound retains only in-page selections (local=${local})`, async () => {
    const {w,frame,results,writes} = fixture({taskId:local?'':'42'})
    try {
      await flushPromises()
      if(local){
        w.getComponent({name:'Picker'}).vm.$emit('update:modelValue',[original])
        await frame().submit('text')
        await flushPromises()
      }
      results().vm.$emit('tool-state',{taskId:'42',status:'ready',outputs:[]})
      await flushPromises()
      const [{id}] = frame().selection
      await frame().newRound()
      await flushPromises()
      expect(frame().state.historyInputs).to.equal(false)
      expect(frame().state.hostUi.title).to.equal(true)
      expect(frame().selection).to.have.length(local?1:0)
      expect(await failed(frame().readThumbnail(id))).to.equal('选材已变化')
      expect(w.getComponent({name:'Picker'}).props('modelValue')).to.deep.equal(local?[original]:[])
      expect(writes).to.have.length(local?1:0)
    } finally { w.unmount() }
  })
})
