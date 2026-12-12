// Accept only arguments defined by the published action. Never forward a frame-owned object.
export function resultParameters (skill, parameters) {
  if (skill == null && parameters == null) return undefined
  if (skill !== 'message-send') throw Error('工具未声明此成果技能。')
  const { channel, account } = parameters || {}
  if (!['EMAIL', 'SMS', 'WECHAT'].includes(channel) || typeof account !== 'string' || !account.trim() || account.length > 254 ||
      /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(account)) throw Error('请核对接收信息。')
  return { channel, account: account.trim() }
}
