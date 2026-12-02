const { validateWebUrl, decodeOption, withOrientation } = require('./navigation')
const { acceptFileMessages } = require('./file-messages')
const { acceptImportMessages } = require('./import-messages')

const sceneCode = value => {
  if (typeof value !== 'string') return null
  try {
    const decoded = decodeURIComponent(value)
    return /^[A-Za-z0-9_-]{1,32}$/.test(decoded) ? decoded : null
  } catch { return null }
}
// H5 owns the tool catalogue. Native knows only the two public URL formats.
const slug = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/
const generated = /^t_[A-Za-z0-9_-]{22}$/
const toolPath = key => typeof key !== 'string' || key.length > 32 ? null
  : generated.test(key) ? '/quick-tools/' + key : slug.test(key) ? '/tools/' + key : null
const createWebViewPage = (config, orientation) => ({
  data: { url: '', message: '' },
  onShareAppMessage(event = {}) {
    // Share only a known public tool identifier; never forward files, URLs or query state.
    const pageUrl = validateWebUrl(event.webViewUrl || this.data.url, config.webPolicy)
    const clean = pageUrl && pageUrl.split(/[?#]/)[0]
    const origin = config.webPolicy.origins[0]
    const key = clean && clean.slice(clean.lastIndexOf('/') + 1)
    const path = toolPath(key)
    return path && clean === origin + path
      ? { title: '聚义快捷工具', path: '/pages/index/index?scene=' + key }
      : { title: config.applicationName, path: '/pages/index/index' }
  },
  backToTools() { this.setData({ url: withOrientation(config.entries.portrait.default, 'portrait'), message: '' }) },
  onWebMessage(event) { acceptFileMessages(event, getApp().globalData); acceptImportMessages(event, getApp().globalData, config) },
  onLoad(options = {}) {
    if (orientation === 'portrait' && Object.prototype.hasOwnProperty.call(options, 'scene')) {
      const key = sceneCode(options.scene)
      const path = toolPath(key)
      const url = path && validateWebUrl(config.webPolicy.origins[0] + path, config.webPolicy)
      this.setData(url ? { url: withOrientation(url, orientation), message: '' } : { url: '', message: '工具不存在或已下架。' })
      return
    }
    const entries = config.entries[orientation]
    const legacyPath = orientation === 'portrait' && toolPath(options.entry)
    const defaultUrl = legacyPath ? config.webPolicy.origins[0] + legacyPath : Object.prototype.hasOwnProperty.call(entries, options.entry) ? entries[options.entry] : entries.default
    const url = validateWebUrl(options.url == null ? defaultUrl : decodeOption(options.url), config.webPolicy)
    this.setData(url ? { url: withOrientation(url, orientation), message: '' } : { url: '', message: '页面地址无效，请重新打开小程序。' })
  }
})
module.exports = { createWebViewPage }
