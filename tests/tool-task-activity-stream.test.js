import {expect} from 'chai'
import {readTaskActivity} from '../src/components/tools/taskActivityStream.js'

const event = (rev, taskId='42') => {
  const id=`task:42:${rev}`, data={taskId,revision:rev,phase:'RUNNING'}
  return `id: ${id}\r\nevent: task.activity\r\ndata: ${JSON.stringify({protocolVersion:1,requestId:'req',messageId:id,messageType:'task.activity',data})}\r\n\r\n`
}
function probe(text,seen){
  const encoded=new TextEncoder().encode(text)
  const body=new ReadableStream({start(c){for(let i=0;i<encoded.length;i+=9)c.enqueue(encoded.slice(i,i+9));c.close()}})
  return readTaskActivity({taskId:'42',code:'t_abc',signal:new AbortController().signal,onSnapshot:x=>seen.push(x.revision),open:async()=>new Response(body,{headers:{'X-Request-Id':'req'}})})
}
describe('独立事项动态流',()=>{
  it('reassembles frames, ignores heartbeat and stale snapshots',async()=>{const seen=[];await probe(': heartbeat\r\n\r\n'+event('3')+event('2')+event('3')+event('4'),seen);expect(seen).to.deep.equal(['3','4'])})
  it('rejects a cross-task frame before delivery',async()=>{const seen=[];let error;try{await probe(event('2','43'),seen)}catch(e){error=e}expect(error).to.be.instanceOf(Error);expect(seen).to.deep.equal([])})
  it('never dispatches an incomplete frame at EOF',async()=>{const seen=[];await probe(event('1').trimEnd(),seen);expect(seen).to.deep.equal([])})
})
