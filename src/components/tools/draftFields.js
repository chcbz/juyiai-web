// Labels affect presentation only. An unrecognised key is its own label.
export const labels = new Map(Object.entries({title:'工具名称',description:'工具简介',operation:'办理类型',leftLabel:'第一项输入名称',rightLabel:'第二项输入名称',digits:'结果小数位数',agentId:'承办 Agent ID',skillKey:'承办技能标识',inputLabel:'输入框名称',delivery:'交付要求',output:'交付类型',priceWen:'每次固定费用（文）'}))
export function draftRows(document) {
  return Object.entries(document).map(([key,value])=>{
    const type=value===null || typeof value==='object'?'json':typeof value
    return {key,type,value:type==='json'?JSON.stringify(value,null,2):value}
  })
}
export function readForm(rows) {
  try {
    return Object.fromEntries(rows.map(({key,type,value})=>{
      if(type==='number' && (value==='' || !Number.isFinite(Number(value))))throw Error('Invalid number')
      return [key,type==='number'?Number(value):type==='json'?JSON.parse(value):value]
    }))
  } catch {return null}
}
