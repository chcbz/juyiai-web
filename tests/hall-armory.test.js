import * as toolBundle from '../src/components/tools/toolBundle.js'
import * as submission from '../src/components/tools/toolSubmission.js'
import * as materialThumbs from '../src/components/tools/materialThumbnails.js'
import {orderDownloadState} from '../src/components/tools/orderDownloadState.js'
import * as pageReturn from '../src/composables/juyiting/useHallPageReturn.js'
import * as returnState from '../src/utils/pageReturnState.js'
import * as materialBridge from '../src/utils/miniProgramMaterialBridge.js'
import { expect } from 'chai'
import { mount, flushPromises } from '@vue/test-utils'
import { compile } from './helpers/compile-vue-component.js'
import { publicEntryTarget } from '../src/utils/publicEntryNavigation.js'
import * as madeTool from '../src/components/tools/madeTool.js'

import * as armoryIdeas from '../src/components/tools/armoryIdeas.js'
import * as draftFields from '../src/components/tools/draftFields.js'
const code = 't_' + 'a'.repeat(22)
function fixture(document, initial={}, shareFixture={}) {
  const writes = [], draft = { document, published:false, listed:false, revision:2, changed:false, ...initial }
  const reads = [], saved = [], renders = []
  const agentApi = {
    get: async (path, _, options) => {
      reads.push([path, options.needAuth])
      if (path === '/my-tools') return shareFixture.page || { items:shareFixture.empty?[]:[{code,title:document.title,operation:document.operation,description:document.description,...draft}], next:'' }
      if (path.endsWith('/wxacode')) return { code, mime:_.transparent?'image/png':'image/jpeg', base64:'AQID', ...shareFixture.image }
      if (path.startsWith('/public-tools/')) return shareFixture.published
      return {...draft}
    },
    post: async (path,data) => {
      writes.push([path,data]); if(path.endsWith('/delete'))return {deleted:true}; if(path.endsWith('/draft'))return {revision:data.revision+1,changed:true}; draft.published=path.endsWith('/publish'); draft.listed=data.listed===true; draft.revision++; return {...draft}
    }
  }
  const component=compile('src/components/juyiting/HallArmory.vue','armory',{'../tools/armoryIdeas.js':armoryIdeas,'../tools/madeTool.js':madeTool,'../tools/draftFields.js':draftFields,'../../composables/useHttp.js':{agentApi},'../../utils/outputDownload.js':{saveOutputBlob:input=>saved.push(input)},'../../utils/toolShareImage.js':{renderToolShareImage:input=>{renders.push(input);return new Blob(['poster'],{type:'image/png'})}},'../../utils/publicEntryNavigation.js':{publicEntryTarget}})
  const navigations=[]; const w=mount(component,{props:{agents:[]},global:{mocks:{$router:{push:t=>navigations.push(t)},$route:{query:{nativeOrientation:'portrait'}}}}})
  const click=async text=>{await w.findAll('button').find(b=>b.text()===text).trigger('click'); await flushPromises()}
  return { w,click,writes,navigations,reads,saved,renders,agentApi,draft }
}
describe('兵工坊',()=>{
  const idea={title:'分账',description:'',operation:'idea'}
  const agent=agentId=>({agentId,boundToMe:true,canOperate:true})
  const ready=agentId=>({agentId,skills:{status:'AVAILABLE',items:[{skillKey:'tool-maker',installationVerified:true,runtimeState:'RUNTIME_READY'}]}})
  const many = Array.from({length:105},(_,i)=>({code:`tool${i}`,title:`工具 ${i}`,description:`Plan-${i}`,operation:i===0?'idea':'none',published:i%2===1,changed:i===103}))
  it('finds later pages lazily, deduplicates and clears to a bounded list',async()=>{
    const {w,agentApi,click}=fixture(idea,{}, {page:{items:many.slice(0,50),next:'a'}})
    try {
      await flushPromises()
      const pages=[]
      agentApi.get=async (path,{after})=>{
        expect(path).to.equal('/my-tools');pages.push(after)
        return after==='a'?{items:many.slice(49,100),next:'b'}:{items:many.slice(100),next:''}
      }
      expect(w.findAll('article')).to.have.length(20)
      await click('查看更多');expect(w.findAll('article')).to.have.length(40);expect(pages).to.be.empty
      await w.get('input[type=search]').setValue(' plan-103 ');await flushPromises()
      expect(pages).to.deep.equal(['a','b']);expect(w.findAll('article')).to.have.length(1)
      await w.get('.finder select').setValue('draft');expect(w.text()).to.include('没有匹配')
      await w.get('.finder select').setValue('changed');expect(w.get('article strong').text()).to.equal('工具 103')
      await click('清空筛选');expect(w.text()).to.include('共 105 个');expect(w.findAll('article')).to.have.length(20)
      await w.get('.finder select').setValue('idea');expect(w.findAll('article')).to.have.length(1)
    }finally{w.unmount()}
  })
  it('appends cached and remote batches once, stops on failure and ignores stale observers',async()=>{
    const previous=globalThis.IntersectionObserver, observers=[]
    globalThis.IntersectionObserver=class {
      constructor(callback,options){this.fire=()=>callback([{isIntersecting:true}]);this.options=options;observers.push(this)}
      observe(end){this.end=end}
      disconnect(){this.stopped=true}
    }
    const {w,agentApi,click}=fixture(idea,{}, {page:{items:many.slice(0,50),next:'a'}})
    try {
      await flushPromises()
      const first=observers.at(-1)
      expect(first.options.root).to.equal(w.element);expect(first.options.rootMargin).to.equal('0px 0px 120px 0px')
      expect(w.text()).not.to.include('查看更多')
      first.fire();first.fire();await flushPromises();expect(w.findAll('article')).to.have.length(40)
      let requests=0
      agentApi.get=async()=>{requests++;throw Error('offline')}
      const second=observers.at(-1);second.fire();await flushPromises();second.fire();await flushPromises()
      expect(requests).to.equal(1);expect(w.findAll('article')).to.have.length(50)
      agentApi.get=async()=>({items:many.slice(50),next:''});await click('重试读取')
      expect(w.findAll('article')).to.have.length(60)
      const old=observers.at(-1);await w.get('.finder input').setValue('plan');await flushPromises()
      old.fire();await flushPromises();expect(old.stopped).to.equal(true);expect(w.findAll('article')).to.have.length(20)
      await w.get('.finder select').setValue('idea');await flushPromises();expect(w.find('.list-end').exists()).to.equal(false)
    }finally{w.unmount();if(previous===undefined)delete globalThis.IntersectionObserver;else globalThis.IntersectionObserver=previous}
  })
  it('keeps the cursor on failure and never reports incomplete results as empty',async()=>{
    const {w,agentApi,click}=fixture(idea,{}, {page:{items:many.slice(0,50),next:'a'}})
    try {
      await flushPromises();agentApi.get=async()=>{throw Error('offline')}
      await w.get('input[type=search]').setValue('plan-104');await flushPromises()
      expect(w.text()).to.include('结果可能不完整');expect(w.text()).not.to.include('没有匹配')
      agentApi.get=async (_,params)=>{expect(params.after).to.equal('a');return {items:many.slice(100),next:''}}
      await click('重试读取');expect(w.get('article strong').text()).to.equal('工具 104')
    }finally{w.unmount()}
  })
  it('locks filters and keeps unsaved text if a newer draft stops matching',async()=>{
    const doc={title:'专项',operation:'none'}
    const {w,click}=fixture(doc,{}, {page:{items:[{...doc,code},...many.slice(0,10)],next:''}})
    try {
      await flushPromises();await w.get('input[type=search]').setValue('专项');await click('基本信息')
      expect(w.get('.finder select').element.disabled).to.equal(true)
      await w.get('[name=title]').setValue('未保存')
      w.vm.refreshDraft(code,{revision:3,document:{...doc,title:'另一个标题'}});await flushPromises()
      expect(w.get('[name=title]').element.value).to.equal('未保存');await click('取消');expect(w.text()).to.include('没有匹配')
    }finally{w.unmount()}
  })
  it('saves a title alone, reuses the same key after a lost reply and offers no live actions',async()=>{
    const {w,agentApi,click}=fixture(idea,{}, {empty:true})
    const attempts=[]
    agentApi.post=async(path,data,options)=>{
      attempts.push([path,data,options.headers['Idempotency-Key']])
      if(attempts.length===1)throw new Error('连接中断')
      return {...idea,code,published:false,listed:false,changed:false}
    }
    try{
      await flushPromises();await w.get('[aria-label="新建工具草稿"]').trigger('click')
      await w.get('[name=title]').setValue('  ');await w.get('form.idea').trigger('submit');expect(attempts).to.be.empty
      await w.get('[name=title]').setValue(' 分账 ');await w.get('form.idea').trigger('submit');await flushPromises()
      expect(w.text()).to.contain('连接中断');expect(w.get('[name=title]').element.value).to.equal(' 分账 ')
      await w.get('form.idea').trigger('submit');await flushPromises()
      expect(attempts[0][2]).to.be.a('string');expect(attempts[1]).to.deep.equal(attempts[0]);expect(attempts[1].slice(0,2)).to.deep.equal(['/my-tools/ideas',{title:'分账',description:''}])
      expect(w.get('article').text()).to.contain('待完善')
      expect(w.findAll('article button').map(b=>b.text())).to.deep.equal(['密议完善','编辑想法','删除'])
      await click('密议完善');expect(w.text()).to.contain('草稿已保留');expect(w.emitted('optimize')).to.be.undefined
    }finally{w.unmount()}
  })
  it('starts with a blank idea rather than a business template',async()=>{
    const {w}=fixture(idea)
    try {
      await flushPromises();expect(w.text()).not.to.match(/模板|国际消息订阅/)
      await w.get('[aria-label="新建工具草稿"]').trigger('click')
      expect(w.get('[name=title]').element.value).to.equal('')
    } finally { w.unmount() }
  })
  it('keeps the edited idea on a stale version and never overwrites a completed tool',async()=>{
    const {w,click,agentApi,draft}=fixture(idea)
    try{
      await flushPromises();await click('编辑想法');await w.get('[name=title]').setValue('聚餐')
      const calls=[];agentApi.post=async(...args)=>{calls.push(args);throw Object.assign(new Error(),{status:409})}
      await w.get('form.idea').trigger('submit');await flushPromises()
      expect(calls[0].slice(0,2)).to.deep.equal([`/my-tools/${code}/basics`,{title:'聚餐',description:'',revision:2}]);expect(w.get('[name=title]').element.value).to.equal('聚餐')
      await click('取消');draft.document={...idea,operation:'code'};await click('编辑想法');expect(w.find('form.idea').exists()).to.equal(false);expect(w.get('article').text()).to.contain('预览')
    }finally{w.unmount()}
  })
  it('prefills only an owned verified maker with the latest idea, exact code and revision',async()=>{
    const {w,click,agentApi,writes}=fixture(idea)
    try{
      await flushPromises();await w.setProps({agents:[agent('maker'),{...agent('other'),boundToMe:false},agent('offline')]})
      const paths=[];agentApi.get=async path=>{
        paths.push(path)
        if(path.endsWith('/draft'))return {document:{...idea,description:'按人数分摊'},revision:7}
        const profile=ready(path.split('/')[1]);if(profile.agentId==='offline')profile.skills.items[0].runtimeState='UNAVAILABLE';return profile
      }
      await click('密议完善');expect(paths).not.to.include('/other/profile-capabilities');expect(paths.at(-1)).to.equal(`/my-tools/${code}/draft`)
      const intent=w.emitted('optimize')[0][0];expect(intent).to.include({mode:'PRIVATE',targetAgentId:'maker',taskId:null})
      expect(intent.reference).to.deep.equal({code,revision:7,title:idea.title})
      for(const part of [code,'第 7 版','按人数分摊','不新建、不发布'])expect(intent.instruction).to.contain(part)
      expect(writes).to.be.empty
    }finally{w.unmount()}
  })
  it('requires explicit selection among multiple makers',async()=>{
    const {w,click,agentApi,draft}=fixture(idea)
    try{
      await flushPromises();await w.setProps({agents:[agent('a'),agent('b')]})
      agentApi.get=async path=>path.endsWith('/draft')?draft:ready(path.split('/')[1])
      await click('密议完善');expect(w.find('article select').exists()).to.equal(false)
      const intent=w.emitted('optimize')[0][0]
      expect(intent.makerIds).to.deep.equal(['a','b']);expect(intent.targetAgentId).to.equal(null)
      await w.setProps({recentMaker:()=> 'b'});await click('密议完善')
      expect(w.emitted('optimize')[1][0].targetAgentId).to.equal('b')
      agentApi.get=async path=>{if(path.startsWith('/a/'))throw Error();return path.endsWith('/draft')?draft:ready('b')}
      await click('密议完善');expect(w.emitted('optimize')[2][0]).to.include({unknown:true,targetAgentId:null})
    }finally{w.unmount()}
  })
  it('does not offer to overwrite an unrelated task with a subscription',async()=>{
    const {w,click,writes}=fixture({title:'新年头像',operation:'task',agentId:'a',skillKey:'image'})
    try {
      await flushPromises();await click('基本信息')
      expect(w.text()).not.to.match(/模板|国际消息订阅/);expect(writes).to.be.empty
    } finally { w.unmount() }
  })
  const eligible = { title:'读书计划', description:'说明', operation:'task', output:'file', outputMimeType:'text/plain',
    priceWen:0, acceptanceMode:'auto', files:{'index.html':'<p>test</p>', 'style.css':'', 'main.js':''},
    skillKey:'s', agentId:'a', delivery:'结果', inputLabel:'输入' }
  const both = { ...eligible, schedulePersona:'reader', executionModes:['immediate','scheduled'] }
  it('preserves the immediate bundle and requires explicit role and text confirmation before opt-in', async () => {
    const { w, click, writes } = fixture(eligible)
    try {
      await w.setProps({agents:[{boundToMe:true, canOperate:true, personaCode:'reader', name:'吴用'}]})
      await flushPromises(); await click('基本信息')
      expect(w.get('details.advanced').element.open).to.equal(false)
      expect(w.get('details.advanced').text()).to.include('定时办理角色')
      await w.get('select[name=executionMode]').setValue('reader')
      expect(w.findAll('button').find(b=>b.text()==='保存草稿').element.disabled).to.equal(true)
      await w.get('.detail input[type=checkbox]').setValue(true)
      await click('保存草稿')
      expect(writes).to.deep.equal([[`/my-tools/${code}/draft`,{revision:2, document:both}]])
    } finally { w.unmount() }
  })
  it('removes both scheduling fields when the author switches back to immediate only',async()=>{
    const { w, click, writes } = fixture(both)
    try {
      await flushPromises(); await click('基本信息')
      await w.get('select[name=executionMode]').setValue(''); await click('保存草稿')
      expect(writes[0][1].document).to.deep.equal(eligible)
    } finally { w.unmount() }
  })
  it('never opts legacy schedules, paid tasks, files or direct execution into both modes',()=>{
    for (const change of [{schedulePersona:'reader'},{priceWen:1},{outputMimeType:'application/pdf'},
      {acceptanceMode:'manual'},{execution:{mode:'program'}},{resultSkill:'message-send'},{executionModes:['unknown']}]) {
      expect(madeTool.allowsScheduleChoice({...eligible,...change})).to.equal(false)
    }
  })
  it('opens the scheduled form separately without replacing the immediate tool and rejects unknown modes',async()=>{
    for(const page of [eligible, both, {...eligible,schedulePersona:'reader'}, {...both,executionModes:['other']}]) {
      const component=compile('src/components/tools/GeneratedTool.vue','modes',{
        '../../stores/util.js':{useUtilStore:()=>({getLocalStorage:()=>null})},
        './TaskTool.vue':{name:'TaskTool',render:()=>null}, './ScheduleTool.vue':{name:'ScheduleTool',props:['guest'],render:()=>null},
        '../../stores/api.js':{useApiStore:()=>({})},'../../utils/publicEntryNavigation.js':{publicEntryTarget},
        './madeTool.js':madeTool,'../../composables/useHttp.js':{agentApi:{get:async()=>page}}})
      const w=mount(component,{props:{code},global:{stubs:{RouterLink:true},mocks:{$route:{query:{}}}}})
      try {
        await flushPromises()
        const immediate=w.findComponent({name:'TaskTool'})
        expect(immediate.exists()).to.equal(page===eligible || page===both)
        expect(w.findComponent({name:'ScheduleTool'}).exists()).to.equal(!page.executionModes && !!page.schedulePersona)
        expect(w.find('dialog').exists()).to.equal(page===both)
        if(page===both){
          const modal=w.get('dialog').element; modal.showModal=()=>{modal.open=true}
          await w.get('.execution-choice button').trigger('click')
          expect(modal.open).to.equal(true)
          expect(w.getComponent({name:'ScheduleTool'}).props('guest')).to.equal(true)
          expect(w.findComponent({name:'TaskTool'}).vm).to.equal(immediate.vm)
        }
      } finally { w.unmount() }
    }
  })
  it('directs scheduled publications to the tool page rather than private chat', async () => {
    const { w, click, writes } = fixture({ title: '读书计划', operation: 'task', schedulePersona: 'reader' })
    try {
      await flushPromises()
      await click('发布')
      expect(w.get('.detail').text()).to.include('在工具页设置定时任务').and.not.to.include('密议')
      expect(writes).to.be.empty
    } finally { w.unmount() }
  })
  it('previews the current calculation locally, confirms the visibility and withdraws only after confirmation',async()=>{
    const {w,click,writes,navigations}=fixture({title:'分摊',operation:'divide',digits:2,leftLabel:'总额',rightLabel:'人数'});try{
      await flushPromises();expect(w.get('article .primary').text()).to.equal('预览');await click('预览');expect(navigations).to.deep.equal([{path:`/quick-tools/${code}/draft`,query:{nativeOrientation:'portrait'}}]);expect(w.find('input').exists()).to.equal(false);await click('发布');expect(writes).to.be.empty
      await w.get('.detail select').setValue('false');await click('确认发布');expect(writes[0]).to.deep.equal([`/my-tools/${code}/publish`,{revision:2,listed:false}]);expect(w.text()).to.contain('凭码访问');await click('下架');await click('取消');expect(writes).to.have.length(1);await click('下架');await click('确认下架');expect(writes[1]).to.deep.equal([`/my-tools/${code}/withdraw`,{revision:3}]);for (const label of ['小程序码','分享图']) expect(w.findAll('button').map(b=>b.text())).not.to.include(label)
    }finally{w.unmount()}
  })
  it('downloads the original code and uses only published metadata in the share image, including unlisted tools', async()=>{
    const {w,click,reads,saved,renders,writes}=fixture({title:'草稿名称',description:'草稿简介'}, {published:true,listed:false,changed:true}, {published:{title:'已发布名称',description:'已发布简介'}})
    try {
      await flushPromises()
      await click('小程序码')
      expect(reads.slice(1)).to.deep.equal([[`/my-tools/${code}/wxacode`,true]])
      expect(saved[0].item.name).to.equal('草稿名称-小程序码.jpg')
      expect([...new Uint8Array(await saved[0].blob.arrayBuffer())]).to.deep.equal([1,2,3])
      await click('分享图')
      expect(reads.slice(2)).to.deep.equal([[`/my-tools/${code}/wxacode`,true],[`/public-tools/${code}`,false]])
      expect(renders[0]).to.include({title:'已发布名称',description:'已发布简介'})
      expect(saved[1].item.name).to.equal('已发布名称-分享图.png')
      expect(saved[1].blob.type).to.equal('image/png')
      expect(writes).to.be.empty
    } finally { w.unmount() }
  })
  it('keeps the draft actions free of downloads and reports an invalid code without saving a share image', async()=>{
    const draft=fixture({title:'未发布'}), live=fixture({title:'已发布'},{published:true},{image:{base64:'?'},published:{title:'已发布'}})
    try {
      await flushPromises()
      for (const label of ['小程序码','分享图']) expect(draft.w.findAll('button').map(b=>b.text())).not.to.include(label)
      await live.click('分享图')
      expect(live.w.get('[role=status]').text()).to.equal('小程序码数据无效，请重试。')
      expect(live.saved).to.be.empty
      expect(live.renders).to.be.empty
    } finally { draft.w.unmount(); live.w.unmount() }
  })
  it('requires withdrawal and explicit confirmation before removing the draft',async()=>{
    const {w,click,writes}=fixture({title:'验收工具',operation:'none'},{published:true});try{
      await flushPromises();expect(w.findAll('button').some(b=>b.text()==='删除')).to.equal(false)
      await click('下架');await click('确认下架');await click('删除');await click('取消');expect(writes).to.have.length(1)
      await click('删除');expect(w.text()).to.contain('无法恢复');await click('确认删除');expect(writes[1]).to.deep.equal([`/my-tools/${code}/delete`,{revision:3}]);expect(w.find('article').exists()).to.equal(false)
    }finally{w.unmount()}
  })
  it('edits only the basic draft fields without publishing or entering a conversation',async()=>{
    const {w,click,writes}=fixture({title:'旧名称',description:'旧简介',operation:'none'},{published:true});try{await flushPromises();const labels=w.findAll('article button').map(b=>b.text());expect(labels.slice(0,2)).to.deep.equal(['功能优化','预览']);await click('基本信息');await w.get('[name=title]').setValue('不保存');await click('取消');expect(writes).to.be.empty;await click('基本信息');expect(w.get('[name=title]').element.value).to.equal('旧名称');await w.get('[name=title]').setValue('新名称');await w.get('[name=description]').setValue('新简介');await click('保存草稿');expect(writes).to.deep.equal([[`/my-tools/${code}/draft`,{revision:2,document:{title:'新名称',description:'新简介',operation:'none'}}]]);expect(w.get('.card-head strong').text()).to.equal('新名称');expect(w.find('button.publish.changed').exists()).to.equal(true)}finally{w.unmount()}
  })
  it('renders actual JSON keys and preserves them when operation changes',async()=>{
    const doc={title:'测试',description:'说明',operation:'divide',digits:2,enabled:false,extra:{a:[1,2]},nullable:null}
    const {w,click,writes}=fixture(doc);try{
      await flushPromises();await click('基本信息');expect(w.findAll('.detail [name]').map(f=>f.element.name)).to.deep.equal(Object.keys(doc));
      await w.get('[name=operation]').setValue('task');expect(w.find('[name=priceWen]').exists()).to.equal(false)
      await w.get('[name=digits]').setValue('0');await w.get('[name=enabled]').setValue(true);await w.get('[name=extra]').setValue('{');await click('保存草稿');expect(writes).to.be.empty
      await w.get('[name=extra]').setValue('{"a":[]}');await click('保存草稿');expect(writes[0][1].document).to.deep.equal({...doc,operation:'task',digits:0,enabled:true,extra:{a:[]}})
    }finally{w.unmount()}
  })
  it('keeps one publish action and clears its change dot only on successful publication',async()=>{
    const {w,click}=fixture({title:'草稿',operation:'none'},{published:true,changed:true})
    try {
      await flushPromises()
      expect(w.get('button.publish.changed.primary').text()).to.equal('发布更新')
      await click('发布更新'); await click('取消')
      expect(w.find('button.publish.changed').exists()).to.equal(true)
      await click('发布更新'); await click('确认发布')
      expect(w.find('button.publish').exists()).to.equal(false)
      expect(w.get('article .primary').text()).to.equal('功能优化')
      expect(w.get('details.more').text()).to.include('发布范围')
    } finally { w.unmount() }
  })
  for(const task of [true,false]) it(`loads the actual ${task?'task':'calculation'} page from the owner-only draft endpoint`,async()=>{
    const reads=[];const files={'index.html':'<p>hi</p>','style.css':'','main.js':''};const document=task?{operation:'task',files,inputLabel:'提示',priceWen:12,delivery:'仅供承办者的执行约束'}:{operation:'code',files};const component=compile('src/components/tools/GeneratedTool.vue','draft',{'../../stores/util.js':{useUtilStore:()=>({getLocalStorage:()=>null})},'./TaskTool.vue':{name:'TaskTool',props:['draft','page'],render:()=>null},'./CodeToolFrame.vue':{name:'CodeToolFrame',props:['files'],render:()=>null},'../../stores/api.js':{useApiStore:()=>({})},'../../utils/publicEntryNavigation.js':{publicEntryTarget},'./madeTool.js':madeTool,'../../composables/useHttp.js':{agentApi:{get:async(path,_,options)=>{reads.push([path,options.needAuth]);return {document:{title:'测试工具',description:'工具简介示例',...document},draftSha:'fixture-sha'}}}}});
    const w=mount(component,{props:{draft:true,code},global:{stubs:{RouterLink:true},mocks:{$route:{query:{}}}}});try{await flushPromises();expect(reads).to.deep.equal([[`/my-tools/${code}/draft`,true]]);expect(w.get('aside').text().includes('按页面标价计费')).to.equal(task);expect(w.find('.tool-meta').exists()).to.equal(task);expect((w.get('#tool-intro').element.style.display!=='none')).to.equal(false);await w.get('.tool-name').trigger('click');expect(w.get('#tool-intro').text()).to.equal('工具简介示例');expect((w.get('#tool-intro').element.style.display!=='none')).to.equal(true);await w.get('.tool-name').trigger('click');expect((w.get('#tool-intro').element.style.display!=='none')).to.equal(false);expect(w.text()).not.to.include('仅供承办者的执行约束');if(task)expect(w.get('.tool-meta').text()).to.equal('每次 12 文');if(task){expect(w.getComponent({name:'TaskTool'}).props('draft')).to.equal(true);expect(w.getComponent({name:'TaskTool'}).props('page').publicationSha).to.equal('fixture-sha')}else{expect(w.getComponent({name:'CodeToolFrame'}).props('files')).to.deep.equal(files)}}finally{w.unmount()}
  })
  it('keeps one intent across busy retries and protects unknown receipts',async()=>{
    const writes=[],navigation=[],route={path:`/quick-tools/${code}/draft`,query:{}};const sha='f'.repeat(64);
    const component=compile('src/components/tools/TaskTool.vue','trial',{'../../composables/usePersonalWorkspace.js':{usePersonalWorkspace:()=>({})},'../../utils/publicEntryNavigation.js':{publicEntryTarget},'./toolUuid.js':{toolUuid:()=>crypto.randomUUID()},'./toolSubmission.js':{...submission,submitWithBackoff:(post,current)=>submission.submitWithBackoff(post,current,async()=>{})},'./materialThumbnails.js':materialThumbs,'./orderDownloadState.js':{orderDownloadState},'./CodeToolFrame.vue':{name:'CodeToolFrame',props:['submit','retryOriginal','selection','readThumbnail'],render:()=>null},'../../composables/juyiting/useHallPageReturn.js':pageReturn,'../../utils/pageReturnState.js':returnState,'../../utils/miniProgramMaterialBridge.js':materialBridge,'../juyiting/HallMaterialPicker.vue':{name:'Picker',render:()=>null},'./ToolActivityFloat.vue':{props:['notice'],render:()=>null},'vue-router':{useRoute:()=>route,useRouter:()=>({replace:r=>navigation.push(r)})},'../../stores/api.js':{useApiStore:()=>({})},'../../stores/global.js':{useGlobalStore:()=>({})},'../../stores/util.js':{useUtilStore:()=>({})},'../../utils/identityScope.js':{createHydratedIdentityScope:()=>'owner'},'../../composables/juyiting/useHallDeliveryReview.js':{useHallDeliveryReview:()=>({})},'./TaskToolResults.vue':{},'../outputs/OutputList.vue':{},'../../composables/useHttp.js':{agentApi:{post:async(...args)=>{writes.push(args);if(writes.length<=3 || writes.length===5)throw Object.assign(Error(),{status:429,code:'TOOL_QUEUE_BUSY'});if(writes.length===4)throw Object.assign(Error(),{status:429,code:'OTHER'});return {code,taskId:'trial-1',publicationSha:sha}}}}});
    Object.defineProperty(document,'hidden',{value:false,configurable:true})
    let finishGrant, grants=0
    const pendingGrant = new Promise(resolve=>{finishGrant=resolve})
    const w=mount(component,{global:{provide:{loginGrantReady:()=>{grants++;return pendingGrant}}},props:{code,draft:true,page:{title:'图片生成',priceWen:12,publicationSha:sha}}});try{const frame=w.getComponent({name:'CodeToolFrame'});await flushPromises();expect(writes).to.be.empty;expect(w.find('button').exists()).to.equal(false);const picker=w.getComponent({name:'Picker'});picker.vm.$emit('update:modelValue',[{fileId:'private',version:'2'}]);await flushPromises();const [handle]=frame.props('selection');expect(Object.keys(handle)).to.deep.equal(['id']);expect(handle.id).not.to.equal('private');picker.vm.$emit('update:modelValue',[]);await flushPromises();let reason;try{await frame.props('readThumbnail')(handle.id)}catch(e){reason=e.message}expect(reason).to.equal('选材已变化');expect(writes).to.be.empty;const submitted=frame.props('submit')('一只鸟');await flushPromises();expect(writes).to.be.empty;finishGrant(false);
      let busyError;try{await submitted}catch(e){busyError=e.message;expect(e).to.include({outcome:'NOT_CREATED',retryMode:'NEW_REQUEST',code:'TOOL_QUEUE_BUSY'})}
      expect(grants).to.equal(1);expect(busyError).to.include('未创建事项');expect(navigation).to.be.empty
      const unknown=await frame.props('submit')('一只鸟').catch(e=>e)
      expect(unknown).to.include({outcome:'UNKNOWN',retryMode:'SAME_REQUEST'})
      const changed=await frame.props('submit')('改动').catch(e=>e)
      expect(changed.retryMode).to.equal('SAME_REQUEST');expect(writes.length).to.equal(4)
      expect(writes[0]).to.deep.equal(writes[1]);expect(writes[1]).to.deep.equal(writes[2])
      expect(await frame.props('retryOriginal')().catch(e=>e)).to.include({outcome:'UNKNOWN',retryMode:'SAME_REQUEST'})
      expect(writes.length).to.equal(5)
      expect(await frame.props('retryOriginal')()).to.deep.equal({taskId:'trial-1'})
      expect(writes.length).to.equal(6);expect(writes[3]).to.deep.equal(writes[4]);expect(writes[4]).to.deep.equal(writes[5])
      expect(writes[3][2].headers['Idempotency-Key']).not.to.equal(writes[0][2].headers['Idempotency-Key'])
      expect(writes[0].slice(0,2)).to.deep.equal([`/tool-orders/${code}/draft`,{draftSha:sha,text:'一只鸟'}]);expect(writes[0][2].headers['Idempotency-Key']).to.be.a('string');expect(navigation[0]).to.deep.equal({path:route.path,query:{taskId:'trial-1'}})}finally{delete document.hidden;w.unmount()}
  })
})

describe('工具下单错峰',()=>{
  const busy={status:429,code:'TOOL_QUEUE_BUSY'}
  beforeEach(()=>Object.defineProperty(document,'hidden',{value:false,configurable:true}))
  afterEach(()=>{delete document.hidden})
  it('only retries explicit busy responses and stops immediately at the first receipt',async()=>{
    const delays=[];let calls=0
    const result=await submission.submitWithBackoff(async()=>{if(++calls<3)throw busy;return 'receipt'},()=>true,async ms=>delays.push(ms))
    expect(result).to.equal('receipt');expect(calls).to.equal(3)
    expect(delays[0]).to.be.within(300,600);expect(delays[1]).to.be.within(2000,2500)
  })
  it('never retries uncertain, conflicting or unrelated failures',async()=>{
    for(const error of [Error('timeout'),{status:409},{status:503,code:busy.code},{status:429,code:'OTHER'}]){
      let calls=0
      const result=await submission.submitWithBackoff(async()=>{calls++;throw error},()=>true,async()=>{}).catch(e=>e)
      expect(result).to.equal(error);expect(calls).to.equal(1)
    }
  })
  it('stops on context change or page hide even if visible again',async()=>{
    for(const change of ['context','visibilitychange','pagehide']){
      let calls=0,active=true
      await submission.submitWithBackoff(async()=>{calls++;throw busy},()=>active,async()=>{
        if(change==='context')active=false
        else (change==='pagehide'?window:document).dispatchEvent(new window.Event(change))
      }).catch(e=>expect(e).to.equal(busy))
      expect(calls).to.equal(1)
    }
  })
})


describe('工具页加载和重新加载', () => {
  it('uses the WeChat loader, rejects stale readiness and retries without submitting', async () => {
    const previous = window.__wxjs_environment
    window.__wxjs_environment = 'miniprogram'
    const tickets = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222']
    const component = compile('src/components/tools/CodeToolFrame.vue', 'tool-load', {
      './toolBundle.js': toolBundle,
      './toolUuid.js': { toolUuid: () => tickets[attempt++] }
    })
    let attempt = 0, submissions = 0, resets = 0
    const w = mount(component, { attachTo: document.body, props: {
      title: '生成图片', files: {'index.html': '<output>就绪</output>', 'style.css': '', 'main.js': ''},
      newRound: async () => { resets++; throw Error('unavailable') },
      submit: () => { submissions++ }
    } })
    const send = (source, data, ports = []) => window.dispatchEvent(new window.MessageEvent('message', {
      source, origin: 'null', data, ports
    }))
    try {
      await flushPromises()
      const first = w.get('iframe')
      expect(first.attributes('src')).to.equal('/tool-frame-v1.html')
      expect(first.attributes('sandbox')).to.equal('allow-scripts')
      expect(w.get('[role=status]').text()).to.equal('正在打开工具…')
      const oldWindow = first.element.contentWindow
      send(oldWindow, {kind:'tool-error', ticket:tickets[0]})
      await flushPromises()
      expect(w.find('iframe').exists()).to.equal(false)
      await w.get('button').trigger('click')
      const second = w.get('iframe')
      expect(second.attributes('srcdoc')).to.include(tickets[1])
      const nextWindow = second.element.contentWindow
      send(oldWindow, {kind:'tool-rendered', ticket:tickets[1]})
      send(nextWindow, {kind:'tool-rendered', ticket:tickets[0]})
      await flushPromises()
      expect(w.get('[role=status]').text()).to.equal('正在打开工具…')
      const channel = new MessageChannel()
      try {
        send(nextWindow, {kind:'tool-ready', ticket:tickets[1], proof:tickets[1]}, [channel.port1])
        send(nextWindow, {kind:'tool-rendered', ticket:tickets[1], overflow:true})
        await flushPromises()
        expect(w.attributes('data-stage')).to.equal('ready')
        expect(w.find('[role=status]').exists()).to.equal(false)
        await w.setProps({draft:true})
        send(nextWindow, {kind:'tool-layout', ticket:tickets[0], overflow:true})
        await flushPromises()
        expect(w.find('.layout-hint').exists()).to.equal(false)
        send(nextWindow, {kind:'tool-layout', ticket:tickets[1], overflow:true})
        await flushPromises()
        expect(w.get('.layout-hint').text()).to.include('超出屏幕宽度')
        send(nextWindow, {kind:'tool-layout', ticket:tickets[1], overflow:false})
        await flushPromises()
        expect(w.find('.layout-hint').exists()).to.equal(false)
        const hint = async available => {
          channel.port2.postMessage({proof:tickets[1],event:'failedActions',available})
          await new Promise(resolve=>setTimeout(resolve,15))
        }
        await hint(false)
        expect(w.find('.restart').exists()).to.equal(false)
        const state = {status:'failed',phase:'FAILED',connection:'reconnecting'}
        await w.setProps({state}); await hint(false)
        expect(w.find('.restart').exists()).to.equal(false)
        await w.setProps({state:{...state,connection:'connected'}}); await hint(true)
        expect(w.find('.restart').exists()).to.equal(false)
        await hint(false)
        expect(resets).to.equal(0)
        await w.get('.restart button').trigger('click'); await flushPromises()
        expect(resets).to.equal(1)
        expect(w.get('[role=alert]').text()).to.include('请刷新')
        expect(submissions).to.equal(0)
      } finally { channel.port1.close(); channel.port2.close() }
    } finally {
      w.unmount()
      if (previous === undefined) delete window.__wxjs_environment
      else window.__wxjs_environment = previous
    }
  })
})
