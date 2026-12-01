const { validateWebUrl, decodeOption, withOrientation } = require('./navigation')
const { acceptFileMessages } = require('./file-messages')
const { acceptImportMessages } = require('./import-messages')

const createWebViewPage = (config, orientation) => ({
  data: { url: '', message: '' },
  onShareAppMessage(event = {}) {
    // Share only a known public tool identifier; never forward files, URLs or query state.
    const pageUrl = validateWebUrl(event.webViewUrl || this.data.url, config.webPolicy)
    const clean = pageUrl && pageUrl.split(/[?#]/)[0]
    const key = ['white-square', 'image-resize', 'text-check'].find(key => config.entries.portrait[key] === clean)
    return { title: key === 'white-square' ? '方图加白边' : key === 'image-resize' ? '图片改尺寸' : key === 'text-check' ? '投稿字数核对' : config.applicationName,
      path: '/pages/index/index' + (key ? '?entry=' + key : '') }
  },
  onWebMessage(event) { acceptFileMessages(event, getApp().globalData); acceptImportMessages(event, getApp().globalData, config) },
  onLoad(options = {}) {
    const entries = config.entries[orientation]
    const defaultUrl = Object.prototype.hasOwnProperty.call(entries, options.entry) ? entries[options.entry] : entries.default
    const url = validateWebUrl(options.url == null ? defaultUrl : decodeOption(options.url), config.webPolicy)
    this.setData(url ? { url: withOrientation(url, orientation), message: '' } : { url: '', message: '页面地址无效，请重新打开小程序。' })
  }
})
module.exports = { createWebViewPage }
