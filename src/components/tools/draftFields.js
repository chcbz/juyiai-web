import brief from './templates/international-brief.json' with { type: 'json' }
export const taskTemplates = [brief]
export function templateRows(template, rows) {
  const {agentId,skillKey} = readForm(rows) || {}
  return draftRows({...template, agentId: agentId || '', skillKey: skillKey || ''})
}
// Labels affect presentation only. An unrecognised key is its own label.
export const labels = new Map(Object.entries({resultSkill:'事项成果技能',schedulePersona:'定时工具密议角色编码',title:'工具名称',description:'工具简介',operation:'办理类型',agentId:'承办 Agent ID',skillKey:'承办技能标识',inputLabel:'输入框名称',delivery:'交付要求',output:'交付类型',priceWen:'每次固定费用（文）'}))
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
