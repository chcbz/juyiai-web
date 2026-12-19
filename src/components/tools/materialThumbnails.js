import { toolUuid } from './toolUuid.js'
import { validMaterialVersion } from '../../composables/juyiting/materialVersion.js'

// A malformed receipt must not silently select a different original by changing the order.
export function orderInputRefs(refs) {
  if (!Array.isArray(refs) || refs.length > 32 || refs.some(item =>
    typeof item?.fileId !== 'string' || !item.fileId.trim() || item.fileId.length > 100 ||
    !validMaterialVersion(item.version))) return []
  return refs.map(({ fileId, version }) => ({ fileId, version }))
}

// Only confirmed selections have a handle. No workspace ids or original bytes cross the port.
export function selectionHandles(items) {
  return new Map(items.map(item => [toolUuid(),item]))
}
export async function materialThumbnail(blob) {
  if (!(blob instanceof Blob) || !blob.size || blob.size>16*1024*1024) throw Error('图片过大或不可预览')
  const b=new Uint8Array(await blob.slice(0,12).arrayBuffer()), sig=String.fromCharCode(...b)
  const mime=sig.startsWith('\x89PNG\r\n\x1a\n')?'image/png':sig.startsWith('\xff\xd8\xff')?'image/jpeg':/^GIF8[79]a/.test(sig)?'image/gif':sig.startsWith('RIFF')&&sig.endsWith('WEBP')?'image/webp':null
  if (!mime) throw Error('该格式不支持缩略图')
  const url=URL.createObjectURL(blob.slice(0,blob.size,mime)), img=new Image()
  try {
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('图片无法解码'));img.src=url})
    const scale=Math.min(1,256/Math.max(img.naturalWidth,img.naturalHeight)), canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale))
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
    return await new Promise((resolve,reject)=>canvas.toBlob(x=>x?resolve(x):reject(Error('缩略图生成失败')),'image/png'))
  } finally {URL.revokeObjectURL(url)}
}
