// Accept only arguments defined by the published action. Never forward a frame-owned object.
export function resultParameters (skill, parameters) {
  if (skill == null && parameters == null) return undefined
  const video = skill === 'bilibili-publish'
  if (!video && skill !== 'message-send') throw Error('工具未声明此成果技能。')
  const { channel, account } = parameters || {}
  if (!['EMAIL', 'WECHAT'].includes(channel) || typeof account !== 'string' || !account.trim() || account.length > 254 ||
      /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(account)) throw Error('请核对接收信息。')
  if (video) {
    const { mid, publish } = parameters
    if (typeof mid !== 'string' || !/^[1-9][0-9]{0,18}$/.test(mid) || publish !== 'PUBLIC') throw Error('请确认投稿账号和公开授权。')
    return { channel, account: account.trim(), mid, publish }
  }
  return { channel, account: account.trim() }
}
