const { ID, MAX_BYTES } = require('./file-messages')
const { readReturnTarget, returnRoute } = require('./navigation')
const { fileKind, mediaActions } = require('./download-media')
const MIME = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,63}$/
const utf8Length = value => [...value].reduce((size, char) => { const point = char.codePointAt(0); return size + (point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4) }, 0)
const truncateBytes = (value, budget) => {
  let result = ''
  for (const char of value) { if (utf8Length(result + char) > budget) break; result += char }
  return result
}
const safeName = (value, prefix) => {
  const name = [...value].map(char => /[\\/:*?"<>|\x00-\x1f]/.test(char) ? '_' : char).join('').replace(/^\.+/, '').trim() || 'download.bin'
  const extension = name.match(/\.[a-zA-Z0-9]{1,16}$/)?.[0] || ''
  const budget = 240 - utf8Length(prefix)
  return truncateBytes(extension ? name.slice(0, -extension.length) : name, budget - utf8Length(extension)) + extension
}
const createDownloadPage = config => ({
  data: { adUnitId: typeof config.downloadAdUnitId === 'string' ? config.downloadAdUnitId.trim() : '', applicationName: config.applicationName, returnLabel: '返回来源页面', fileName: '', message: '正在接收文件…', done: false, written: false, playing: false, openLabel: '打开文件', shareLabel: '分享文件到微信', canShare: typeof wx.shareFileMessage === 'function' },
  onLoad(options = {}) {
    this.disposed = false
    this.terminal = false
    this.requestId = options.requestId
    this.returnTarget = readReturnTarget(options, config.webPolicy)
    if (this.returnTarget) this.setData({ returnLabel: this.returnTarget.label })
    else return this.finish('返回地址无效，请重新打开下载。')
    if (!ID.test(this.requestId || '')) return this.finish('下载请求无效。')
    this.waitDeadline = Date.now() + 3000
    this.waitTimer = setInterval(() => this.consume(), 100)
    this.consume()
  },
  stopWaiting() { if (this.waitTimer != null) clearInterval(this.waitTimer); this.waitTimer = null },
  discardPending() {
    if (!ID.test(this.requestId || '')) return
    const state = getApp().globalData
    delete state.pendingDownloads[this.requestId]
    state.consumedDownloads[this.requestId] = Date.now()
  },
  removeOwnFile(path = this.filePath) {
    if (!path) return Promise.resolve(true)
    return new Promise(resolve => wx.getFileSystemManager().unlink({
      filePath: path,
      success: () => { if (path === this.filePath) this.filePath = null; resolve(true) },
      fail: () => { this.updateData({ message: '临时文件删除失败，文件可能仍在小程序目录中；请点击返回重试清理。', done: true }); resolve(false) }
    }))
  },
  onHide() { this.pauseAudio() },
  onUnload() { this.disposed = true; this.terminal = true; this.stopWaiting(); this.discardPending(); this.releaseAudio(); this.removeOwnFile() },
  consume() {
    if (this.disposed || this.terminal) return
    if (Date.now() >= this.waitDeadline) return this.finish('未收到文件数据，请返回后重试。')
    const app = getApp()
    const record = app.globalData.pendingDownloads[this.requestId]
    if (!record) {
      if (Date.now() >= this.waitDeadline) this.finish('未收到文件数据，请返回后重试。')
      return
    }
    this.stopWaiting()
    this.terminal = true
    delete app.globalData.pendingDownloads[this.requestId]
    if (app.globalData.consumedDownloads[this.requestId] || Date.now() - record.receivedAt > 30000) return this.finish('文件请求已过期或已处理。')
    app.globalData.consumedDownloads[this.requestId] = Date.now()
    const mime = typeof record.mime === 'string' ? record.mime.split(';', 1)[0].trim().toLowerCase() : ''
    const encodedLimit = Math.ceil(MAX_BYTES / 3) * 4
    if (record.protocolVersion !== 1 || record.messageType !== 'file.download' || record.requestId !== this.requestId ||
        !Number.isInteger(record.size) || record.size < 1 || record.size > MAX_BYTES ||
        typeof record.base64 !== 'string' || record.base64.length > encodedLimit ||
        record.base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(record.base64) ||
        typeof record.name !== 'string' || record.name.length > 180 || !MIME.test(mime)) return this.finish('文件数据无效或超过8 MiB限制。')
    let bytes
    try { bytes = wx.base64ToArrayBuffer(record.base64) } catch { return this.finish('文件数据解码失败。') }
    if (bytes.byteLength !== record.size || bytes.byteLength > MAX_BYTES) return this.finish('文件长度不匹配，未写入文件。')
    const prefix = `${config.filePrefix}${this.requestId}-`
    const name = safeName(record.name, prefix)
    const path = `${wx.env.USER_DATA_PATH}/${prefix}${name}`
    wx.getFileSystemManager().writeFile({
      filePath: path, data: bytes,
      success: () => {
        this.filePath = path
        if (this.disposed || this.returning) { this.removeOwnFile(path); return }
        this.kind = fileKind(name, mime)
        this.setData({ done: true, written: true, fileName: /^[.\s]*$/.test(record.name) ? '' : name, ...mediaActions(this.kind) })
      },
      fail: () => this.finish('文件写入失败，请检查小程序存储空间。')
    })
  },
  onAdError() { this.updateData({ adUnitId: '' }) },
  updateData(value) { if (!this.disposed) this.setData(value) },
  fileUpdate(path, value) {
    if (this.filePath === path && !this.returning && !this.disposed) this.updateData(value)
  },
  openFile() {
    if (this.disposed || this.returning) return
    if (!this.filePath) return this.updateData({ message: '文件尚未准备好，请稍后重试。' })
    const path = this.filePath
    const update = message => this.fileUpdate(path, { done: true, message })
    const fail = () => update(this.kind === 'image' ? '此设备未能预览该图片，可尝试分享。' : this.kind === 'video' ? '此设备未能播放该视频，可尝试分享。' : '此设备未能打开该文件，可尝试分享。')
    try {
      if (this.kind === 'audio') { this.toggleAudio(); return }
      if (this.kind === 'image') {
        if (typeof wx.previewImage !== 'function') { fail(); return }
        wx.previewImage({ current: path, urls: [path], success: () => update(''), fail })
        return
      }
      if (this.kind === 'video') {
        if (typeof wx.previewMedia !== 'function') { fail(); return }
        wx.previewMedia({ sources: [{ url: path, type: 'video' }], current: 0, success: () => update(''), fail })
        return
      }
      if (typeof wx.openDocument !== 'function') { fail(); return }
      wx.openDocument({ filePath: path, showMenu: true, success: () => update(''), fail })
    } catch { fail() }
  },
  toggleAudio() {
    const path = this.filePath
    const fail = () => { this.audioStarting = false; this.fileUpdate(path, { playing: false, openLabel: '播放音频', message: '此设备未能播放该音频，可尝试分享文件。' }) }
    try {
      if (this.data.playing) { this.pauseAudio(); return }
      if (this.audioStarting) return
      if (!this.audio) {
        if (typeof wx.createInnerAudioContext !== 'function') { fail(); return }
        const audio = wx.createInnerAudioContext()
        this.audio = audio
        const current = () => this.audio === audio && this.filePath === path && !this.disposed && !this.returning
        const stopped = () => { if (current()) { this.audioStarting = false; this.updateData({ playing: false, openLabel: '播放音频' }) } }
        audio.onPlay(() => { if (current()) { this.audioStarting = false; this.updateData({ playing: true, openLabel: '暂停音频', message: '' }) } })
        audio.onPause(stopped)
        audio.onStop(stopped)
        audio.onEnded(stopped)
        audio.onError(() => { if (current()) fail() })
        audio.src = path
      }
      this.audioStarting = true
      this.audio.play()
    } catch { this.releaseAudio(); fail() }
  },
  pauseAudio() {
    if (!this.audio) return
    try {
      this.audio.pause()
      this.audioStarting = false
      if (!this.disposed && !this.returning) this.updateData({ playing: false, openLabel: '播放音频' })
    } catch { this.updateData({ message: '音频暂停失败，请重试。' }) }
  },
  releaseAudio() {
    if (!this.audio) return true
    try {
      this.audio.destroy()
      this.audio = null
      this.audioStarting = false
      this.updateData({ playing: false, openLabel: '播放音频' })
      return true
    } catch { this.updateData({ message: '音频播放器未能关闭，请重试返回。' }); return false }
  },
  shareFile() {
    if (this.disposed || this.returning) return
    if (!this.filePath) return this.updateData({ message: '文件尚未准备好，请稍后重试。' })
    const path = this.filePath
    const actions = mediaActions(this.kind)
    const update = message => this.fileUpdate(path, { done: true, message })
    this.updateData({ ...actions, openLabel: this.data.playing ? '暂停音频' : actions.openLabel })
    if (!actions.canShare) return
    const success = () => update('')
    const fail = error => update(/cancel/i.test(error?.errMsg || '') ? '' : '分享未完成，请重试。')
    try {
      if (actions.shareMode === 'image') {
        // Do not attach the current download route/request ID to the shared image.
        wx.showShareImageMenu({ path, needShowEntrance: false, success, fail })
      } else if (actions.shareMode === 'image-preview') {
        wx.previewImage({ current: path, urls: [path], success: () => update(actions.message), fail: () => update('此设备未能预览该图片，请升级微信后重试。') })
      } else if (actions.shareMode === 'video') {
        wx.shareVideoMessage({ videoPath: path, success, fail })
      } else wx.shareFileMessage({ filePath: path, success, fail })
    } catch { fail() }
  },
  finish(message) { this.terminal = true; this.stopWaiting(); this.discardPending(); this.updateData({ message, done: true }) },
  async returnToSource() {
    if (this.disposed || this.returning) return
    this.returning = true
    if (!this.releaseAudio()) { this.returning = false; return }
    this.terminal = true; this.stopWaiting(); this.discardPending()
    const removed = await this.removeOwnFile()
    if (this.disposed) return
    if (!removed) { this.returning = false; return }
    this.updateData({ written: false, done: true, playing: false, message: '正在返回…' })
    const fail = () => { this.returning = false; if (!this.disposed) wx.showToast({ title: '返回失败，请关闭此页后重试', icon: 'none' }) }
    if (!this.returnTarget) { wx.navigateBack({ delta: 1, fail }); return }
    wx.redirectTo({ url: returnRoute(this.returnTarget), fail })
  }
})

module.exports = { createDownloadPage, safeName }
