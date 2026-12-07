// Classification selects native actions only; it never grants download permission.
const fileKind = (name, mime) => {
  const normalized = mime.split(';', 1)[0].trim().toLowerCase()
  for (const kind of ['image', 'video', 'audio']) if (normalized.startsWith(kind + '/')) return kind
  if (normalized !== 'application/octet-stream' && normalized !== 'binary/octet-stream') return 'file'
  const extension = name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() || ''
  if (/^(png|jpe?g|gif|bmp|webp|heic|heif|avif|tiff?)$/.test(extension)) return 'image'
  if (/^(mp4|m4v|mov|webm|mkv|avi|3gp)$/.test(extension)) return 'video'
  if (/^(mp3|m4a|aac|wav|ogg|flac|opus|amr)$/.test(extension)) return 'audio'
  return 'file'
}
const mediaActions = kind => {
  const fileShare = typeof wx.shareFileMessage === 'function'
  if (kind === 'image') {
    if (typeof wx.showShareImageMenu === 'function') return { openLabel: '预览图片', shareLabel: '分享图片到微信', shareMode: 'image', canShare: true, message: '' }
    if (typeof wx.previewImage === 'function') return { openLabel: '预览图片', shareLabel: '预览图片并长按发送', shareMode: 'image-preview', canShare: true, message: '当前微信版本不支持直接分享图片，请在预览中长按发送。' }
    return { openLabel: '预览图片', shareLabel: '分享图片文件到微信', shareMode: 'file', canShare: fileShare, message: fileShare ? '当前微信版本不支持图片预览或直接分享，可作为文件发送。' : '当前微信版本不支持图片预览或分享，请升级微信后重试。' }
  }
  if (kind === 'video') {
    if (typeof wx.shareVideoMessage === 'function') return { openLabel: '播放视频', shareLabel: '分享视频到微信', shareMode: 'video', canShare: true, message: '' }
    return { openLabel: '播放视频', shareLabel: '分享视频文件到微信', shareMode: 'file', canShare: fileShare, message: fileShare ? '当前微信版本不支持直接分享视频，可作为文件发送。' : '当前微信版本不支持分享视频，请升级微信后重试。' }
  }
  return { openLabel: kind === 'audio' ? '播放音频' : '打开文件', shareLabel: '分享文件到微信', shareMode: 'file', canShare: fileShare, message: fileShare ? '' : '当前微信版本不支持分享文件。' }
}
module.exports = { fileKind, mediaActions }
