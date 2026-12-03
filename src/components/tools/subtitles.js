const limit = 2 * 1024 * 1024
export function videoRef (input) {
  const value=input.trim(); if (/^BV[0-9A-Za-z]{10}$/.test(value)) return { bv:value, part:1 }
  let u; try { u=new URL(value) } catch { throw Error('请填写 BV 号或完整的 bilibili.com/video/BV… 链接。') }
  const bv=u.pathname.match(/^\/video\/(BV[0-9A-Za-z]{10})\/?$/)?.[1], part=Number(u.searchParams.get('p') || 1)
  if(u.protocol!=='https:'||!['www.bilibili.com','bilibili.com','m.bilibili.com'].includes(u.hostname)||!bv||!Number.isInteger(part)||part<1||part>10000) throw Error('不支持此链接，请复制视频页完整链接。')
  return { bv,part }
}
export function transcript(raw) {
  if (raw.length>limit) throw Error('字幕文件不能超过 2 MB。')
  let body;try { body=JSON.parse(raw.replace(/^\uFEFF/, '')).body } catch { throw Error('不是有效的 B 站 BCC / JSON 字幕。') }
  if(!Array.isArray(body)||!body.length||body.length>30000||body.some(x=>typeof x?.content!=='string'))throw Error('未找到有效字幕正文。')
  const text=body.map(x=>x.content.trim()).filter(Boolean).join('\n');if(!text)throw Error('字幕为空。');return text
}
