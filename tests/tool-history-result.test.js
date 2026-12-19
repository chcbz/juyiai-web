import { expect } from 'chai'
import { reactive } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { compile } from './helpers/compile-vue-component.js'
import { publicEntryTarget } from '../src/utils/publicEntryNavigation.js'
import { validCode } from '../src/components/tools/madeTool.js'
import { exactOutputId } from '../src/composables/juyiting/bountyOutputCatalog.js'
import { catalogPage } from '../src/composables/juyiting/bountyRequestCatalog.js'

const code = 't_' + 'b'.repeat(22), taskId = '123', conversationId = 'conv1'
const history = {conversationId, acceptedOutputId:'out_1', acceptedHash:'a'.repeat(64)}
const receipt = {code, taskId, readOnly:true, history, acceptanceStatus:'accepted', acceptedOutputId:'out_1'}
const request = {conversationId, conversationGeneration:'1', requestId:'r1', requestRevision:'1', userMessageId:'1',
  turns:[], state:'RESULT_COMMITTED', stateVersion:'1', steps:[{taskId,stepId:'s1',stepNumber:'1',assignmentRevision:'1',
    kind:'EXECUTE',state:'COMPLETED',stateVersion:'1',executionIntentId:'i1',executionId:'e1',executionState:'RESULT_COMMITTED',targetAgentId:'agent'}]}
const page = {schemaVersion:1,scope:{conversationId,taskId,conversationGeneration:'1'},after:'0',through:'1',nextAfter:null,hasMore:false,entries:[{ordinal:'1',request}]}
function fixture(read, catalog = async()=>page) {
  const route = reactive({ query:{taskId} }), store = reactive({user:'owner'}), calls=[]
  const view = compile('src/components/tools/ToolHistoryResult.vue','result',{
    'vue-router':{useRoute:()=>route}, '../../stores/api.js':{useApiStore:()=>({authorizationGeneration:1})},
    '../../stores/global.js':{useGlobalStore:()=>store}, '../../stores/util.js':{useUtilStore:()=>({getLocalStorage:()=>null})},
    '../../utils/identityScope.js':{createHydratedIdentityScope:user=>user}, '../../utils/publicEntryNavigation.js':{publicEntryTarget},
    '../../composables/juyiting/bountyOutputCatalog.js':{exactOutputId}, '../../composables/juyiting/bountyRequestCatalog.js':{catalogPage},
    './madeTool.js':{validCode}, '../juyiting/BountyExecutionOutputs.vue':{name:'Gallery',props:{readOnly:Boolean,acceptedFile:Object,taskId:String},render:()=>null},
    '../../composables/useHttp.js':{agentApi:{get:path=>{calls.push(path);return read()}},createApi:()=>({get:path=>{calls.push(path);return catalog()}})}
  })
  return { w:mount(view,{props:{code},global:{stubs:{RouterLink:true}}}), store, calls }
}
describe('历史任务只读展示',()=>{
  it('loads the original scoped request catalog without an author document or write operations',async()=>{
    const {w,store,calls}=fixture(async()=>receipt)
    try {
      await flushPromises()
      expect(calls).to.deep.equal([`/tool-orders/${code}/${taskId}`,`/conversations/${conversationId}/requests`])
      expect(w.getComponent({name:'Gallery'}).props()).to.include({readOnly:true,taskId})
      expect(w.getComponent({name:'Gallery'}).props('acceptedFile')).to.deep.equal(history)
      expect(w.find('iframe').exists()).to.equal(false)
      store.user=null; await flushPromises(); expect(w.findComponent({name:'Gallery'}).exists()).to.equal(false)
    } finally { w.unmount() }
  })
  it('does not open unaccepted, wrong-file, wrong-task or unsupported receipts',async()=>{
    for(const patch of [{readOnly:false},{acceptanceStatus:'pending'},{history:null},{acceptedOutputId:'out_2'},{taskId:'999'}]) {
      const {w,calls}=fixture(async()=>({...receipt,...patch}))
      try {await flushPromises();expect(calls).to.have.length(1);expect(w.find('[role=alert]').exists()).to.equal(true)} finally {w.unmount()}
    }
  })
  it('rejects a catalog whose task does not match the route',async()=>{
    const {w}=fixture(async()=>receipt,async()=>({...page,scope:{...page.scope,taskId:'999'}}))
    try {await flushPromises();expect(w.findComponent({name:'Gallery'}).exists()).to.equal(false)} finally {w.unmount()}
  })
})
