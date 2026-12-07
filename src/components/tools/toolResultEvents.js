import { fetchHallConversationEvents } from '../../utils/authenticatedSse.js'
import { createHallSseParser } from '../../composables/juyiting/hallConversationSse.js'

// Only scoped public reply text reaches host UI; no conversation frames enter author code.
export async function listenForResults({ apiStore, conversationId, cursor, signal, wake, matchesRequest, onReply }) {
  const url=`${import.meta.env?.VITE_API_BASE_URL||''}/chat/conversation/events?${new URLSearchParams({id:conversationId})}`
  const response=await fetchHallConversationEvents({apiStore,url,signal,headers:cursor?{'Last-Event-ID':`conversation:${conversationId}:${cursor}`}:{}})
  if(!response?.ok||!response.body){await response?.body?.cancel();return}
  const reader=response.body.getReader(), decoder=new TextDecoder()
  const parser=createHallSseParser({conversationId,requestId:response.headers.get('X-Request-Id')??undefined,onEvent(event){
    if(signal.aborted)return
    if(event.type==='resync_required'){onReply?.('');wake();return}
    if(event.type!=='agent_message'||!matchesRequest(event.requestId))return
    if(event.senderType==='agent' && typeof event.content==='string' && event.content.trim())onReply?.(event.content.trim().slice(0,240))
    if(Array.isArray(event.parts)&&event.parts.some(p=>p?.state==='ready'))wake()
  },onInvalid(){throw Error('invalid result notification')}})
  try{while(!signal.aborted){const {done,value}=await reader.read();if(done)break;parser.push(decoder.decode(value,{stream:true}))}}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
}
