import { test as nodeTest } from 'node:test'
// Register with the existing Mocha suite, or run dependency-free native diagnostics.
const test = globalThis.it || nodeTest
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createMiniRuntimeLoader } from './helpers/miniProgramRuntime.js'
const root = fileURLToPath(new URL('../miniprogram/juyiting/', import.meta.url))
const load = createMiniRuntimeLoader(root)
const id = '12345678-1234-4234-8234-123456789abc'
const sourceUrl = 'https://kit.chaoyoufan.cn/juyiting?view=outputs&taskId=42'
function harness({ name = 'photo.jpg', mime = 'image/jpeg', missing = [], record = {}, delayedWrite = false } = {}) {
  let page, write
  const calls = [], events = {}, audio = {
    onPlay(fn) { events.play = fn }, onPause(fn) { events.pause = fn }, onStop(fn) { events.stop = fn }, onEnded(fn) { events.ended = fn }, onError(fn) { events.error = fn },
    play() { calls.push(['play']); events.play() }, pause() { calls.push(['pause']); events.pause() }, destroy() { calls.push(['destroy']); events.stop() }
  }
  const invoke = method => options => { calls.push([method, options]); options.success?.() }
  const wx = {
    env: { USER_DATA_PATH: '/user' }, base64ToArrayBuffer: value => Uint8Array.from(Buffer.from(value, 'base64')).buffer,
    getFileSystemManager: () => ({ writeFile(options) { write = options; calls.push(['write', options]); if (!delayedWrite) options.success() }, unlink: invoke('unlink') }),
    previewImage: invoke('image'), previewMedia: invoke('video'), openDocument: invoke('document'),
    showShareImageMenu: invoke('image-share'), shareVideoMessage: invoke('video-share'), shareFileMessage: invoke('file-share'),
    createInnerAudioContext() { calls.push(['audio-create']); return audio }, redirectTo: invoke('return'), navigateBack: invoke('back')
  }
  for (const key of missing) delete wx[key]
  const app = { globalData: { pendingDownloads: { [id]: { protocolVersion: 1, requestId: id, messageType: 'file.download', name, mime, size: 1, base64: 'YQ==', receivedAt: 1000, ...record } }, consumedDownloads: {} } }
  load('pages/download/index.js', { wx, Page: value => { page = value }, getApp: () => app, Date: { now: () => 1000 }, setInterval: () => 1, clearInterval() {} })
  page.data = { ...page.data }
  page.setData = value => Object.assign(page.data, value)
  const start = options => page.onLoad({ requestId: id, returnUrl: encodeURIComponent(sourceUrl), returnLabel: encodeURIComponent('返回成果列表'), orientation: 'portrait', ...options })
  return { page, wx, app, calls, audio, events, start, write: () => write, call: method => calls.find(([key]) => key === method)?.[1] }
}
const kind = (name, mime) => load('utils/download-media.js', {}).fileKind(name, mime)
for (const [name, mime, expected] of [
  ['照片.JPG', 'image/jpeg', 'image'], ['a.png', 'IMAGE/PNG;charset=utf-8', 'image'], ['a.webp', 'image/webp', 'image'], ['a.svg', 'image/svg+xml', 'image'],
  ['a.mp4', 'video/mp4', 'video'], ['a.mov', 'video/quicktime', 'video'], ['a.mp3', 'audio/mpeg', 'audio'], ['a.m4a', 'audio/mp4', 'audio'],
  ['a.jpg', 'application/octet-stream', 'image'], ['a.PNG', 'binary/octet-stream', 'image'], ['a.MP4', 'application/octet-stream', 'video'], ['a.WAV', 'application/octet-stream', 'audio'],
  ['a.jpg', 'application/pdf', 'file'], ['a.mp4', 'text/plain', 'file'], ['a.pdf', 'application/pdf', 'file'], ['a.docx', 'application/octet-stream', 'file'],
  ['archive.zip', 'application/zip', 'file'], ['notes.txt', 'text/plain', 'file'], ['README', 'application/octet-stream', 'file']
]) test(`classifies ${name} (${mime}) as ${expected} without restricting download`, () => assert.equal(kind(name, mime), expected))
for (const [name, mime] of [['photo.jpg', 'image/jpeg'], ['成品.png', 'image/png'], ['photo.webp', 'image/webp'], ['photo.JPG', 'application/octet-stream']]) {
  test(`previews and shares ${name} as image from ordinary workspace return URL`, () => {
    const h = harness({ name, mime }); h.start()
    assert.equal(h.page.data.openLabel, '预览图片'); assert.equal(h.page.data.shareLabel, '分享图片到微信')
    h.page.openFile(); h.page.shareFile()
    assert.equal(h.call('image').current, h.page.filePath); assert.deepEqual(Array.from(h.call('image').urls), [h.page.filePath])
    assert.equal(h.call('image-share').path, h.page.filePath); assert.equal(h.call('image-share').needShowEntrance, false)
    assert.equal(h.call('document'), undefined); assert.equal(h.call('file-share'), undefined)
  })
}
test('old WeChat image sharing opens preview with guidance, never silent file sending', () => {
  const h = harness({ missing: ['showShareImageMenu'] }); h.start(); h.page.shareFile()
  assert.equal(h.page.data.shareLabel, '预览图片并长按发送')
  assert.match(h.page.data.message, /长按发送/); assert.ok(h.call('image')); assert.equal(h.call('file-share'), undefined)
})
test('explicit image-file label when neither image API exists', () => {
  const h = harness({ missing: ['showShareImageMenu', 'previewImage'] }); h.start()
  assert.equal(h.page.data.shareLabel, '分享图片文件到微信'); h.page.shareFile(); assert.ok(h.call('file-share'))
})
test('video uses native media preview and video sharing', () => {
  const h = harness({ name: '活动.mp4', mime: 'video/mp4' }); h.start(); h.page.openFile(); h.page.shareFile()
  assert.equal(h.page.data.openLabel, '播放视频'); assert.equal(h.page.data.shareLabel, '分享视频到微信')
  const options = h.call('video'); assert.equal(options.current, 0)
  assert.equal(options.sources[0].type, 'video'); assert.equal(options.sources[0].url, h.page.filePath)
  assert.equal(h.call('video-share').videoPath, h.page.filePath); assert.equal(h.call('document'), undefined); assert.equal(h.call('file-share'), undefined)
})
test('old WeChat video sharing is explicitly labelled as file', () => {
  const h = harness({ name: 'a.mp4', mime: 'video/mp4', missing: ['shareVideoMessage'] }); h.start()
  assert.equal(h.page.data.shareLabel, '分享视频文件到微信'); h.page.shareFile(); assert.ok(h.call('file-share'))
})
for (const [name, mime, missing] of [
  ['a.jpg', 'image/jpeg', ['showShareImageMenu', 'previewImage', 'shareFileMessage']],
  ['a.mp4', 'video/mp4', ['shareVideoMessage', 'shareFileMessage']], ['a.pdf', 'application/pdf', ['shareFileMessage']]
]) test(`missing all share APIs for ${name} preserves return and file`, async () => {
  const h = harness({ name, mime, missing }); h.start(); h.page.shareFile()
  assert.equal(h.page.data.canShare, false); assert.equal(h.page.data.written, true); assert.match(h.page.data.message, /不支持/)
  await h.page.returnToSource(); assert.ok(h.call('unlink')); assert.ok(h.call('return'))
})
for (const [name, mime, native] of [['a.jpg', 'image/jpeg', 'previewImage'], ['a.mp4', 'video/mp4', 'previewMedia'], ['a.mp3', 'audio/mpeg', 'createInnerAudioContext']]) {
  for (const mode of ['missing', 'throws', 'fail']) test(`${name} ${native} ${mode} is visible without document opening`, () => {
    const h = harness({ name, mime }); h.start()
    if (mode === 'missing') delete h.wx[native]
    if (mode === 'throws') h.wx[native] = () => { throw new Error('platform') }
    if (mode === 'fail') {
      if (native === 'createInnerAudioContext') h.audio.play = () => h.events.error({ errMsg: 'decoder' })
      else h.wx[native] = options => options.fail({ errMsg: 'decoder' })
    }
    assert.doesNotThrow(() => h.page.openFile()); assert.match(h.page.data.message, /未能/)
    assert.equal(h.page.data.written, true); assert.equal(h.call('document'), undefined)
  })
}
for (const native of ['showShareImageMenu', 'shareVideoMessage', 'shareFileMessage']) {
  for (const mode of ['cancel', 'fail', 'throws']) test(`${native} ${mode} never claims send or silently falls back`, () => {
    const isVideo = native === 'shareVideoMessage', isFile = native === 'shareFileMessage'
    const h = harness({ name: isVideo ? 'a.mp4' : isFile ? 'a.pdf' : 'a.jpg', mime: isVideo ? 'video/mp4' : isFile ? 'application/pdf' : 'image/jpeg' }); h.start()
    h.wx[native] = options => { if (mode === 'throws') throw new Error('platform'); options.fail({ errMsg: mode === 'cancel' ? 'share:fail cancel' : 'share:fail error' }) }
    assert.doesNotThrow(() => h.page.shareFile()); assert.equal(h.page.data.written, true)
    if (mode === 'cancel') assert.equal(h.page.data.message, ''); else assert.match(h.page.data.message, /分享未完成/)
    if (!isFile) assert.equal(h.call('file-share'), undefined)
  })
}
for (const [name, mime] of [['a.pdf', 'application/pdf'], ['a.docx', 'application/octet-stream'], ['a.zip', 'application/zip'], ['a.txt', 'text/plain']]) test(`${name} retains document opening and file sharing`, () => {
  const h = harness({ name, mime }); h.start(); h.page.openFile(); h.page.shareFile()
  assert.equal(h.call('document').filePath, h.page.filePath); assert.equal(h.call('document').showMenu, true)
  assert.equal('fileType' in h.call('document'), false); assert.equal(h.call('file-share').filePath, h.page.filePath)
})
test('audio toggles playback, pauses when hidden, ends and shares only as file', async () => {
  const h = harness({ name: 'a.mp3', mime: 'audio/mpeg' }); h.start()
  h.page.openFile(); assert.equal(h.audio.src, h.page.filePath); assert.equal(h.page.data.openLabel, '暂停音频')
  h.page.openFile(); assert.equal(h.page.data.openLabel, '播放音频'); assert.equal(h.page.data.playing, false)
  h.page.openFile(); h.page.onHide(); assert.equal(h.page.data.playing, false)
  h.page.openFile(); h.events.ended(); assert.equal(h.page.data.openLabel, '播放音频')
  h.page.shareFile(); assert.ok(h.call('file-share')); assert.equal(h.call('document'), undefined)
  await h.page.returnToSource()
  const ops = h.calls.map(([method]) => method)
  assert.ok(ops.indexOf('destroy') < ops.indexOf('unlink')); assert.ok(ops.indexOf('unlink') < ops.indexOf('return'))
})
test('pending audio start avoids duplicate contexts; late callbacks after unload are fenced', () => {
  const h = harness({ name: 'a.wav', mime: 'audio/wav' }); h.start(); h.audio.play = () => h.calls.push(['play'])
  h.page.openFile(); h.page.openFile(); assert.equal(h.calls.filter(([key]) => key === 'play').length, 1)
  h.page.onUnload(); const before = { ...h.page.data }; h.events.play(); h.events.error(); h.events.ended()
  assert.deepEqual(h.page.data, before); assert.ok(h.calls.some(([key]) => key === 'destroy'))
})
test('audio errors restore play action and preserve retry/file sharing', () => {
  const h = harness({ name: 'a.mp3', mime: 'audio/mpeg' }); h.start(); h.page.openFile(); h.events.error()
  assert.equal(h.page.data.playing, false); assert.equal(h.page.data.openLabel, '播放音频'); assert.match(h.page.data.message, /未能播放/)
  h.page.openFile(); assert.equal(h.page.data.playing, true); assert.equal(h.page.data.message, '')
})
test('failed audio destroy keeps owned file and allows return cleanup retry', async () => {
  const h = harness({ name: 'a.mp3', mime: 'audio/mpeg' }); h.start(); h.page.openFile()
  const destroy = h.audio.destroy; h.audio.destroy = () => { throw new Error('busy') }
  await h.page.returnToSource(); assert.equal(h.page.returning, false); assert.equal(h.call('unlink'), undefined); assert.match(h.page.data.message, /关闭/)
  h.audio.destroy = destroy; await h.page.returnToSource(); assert.ok(h.call('unlink')); assert.ok(h.call('return'))
})
for (const [name, mime, native] of [['a.jpg', 'image/jpeg', 'showShareImageMenu'], ['a.mp4', 'video/mp4', 'shareVideoMessage'], ['a.pdf', 'application/pdf', 'shareFileMessage']]) test(`${native} callbacks cannot overwrite state once return begins`, async () => {
  const h = harness({ name, mime }); h.start(); let callback
  h.wx[native] = options => { callback = options }; h.page.shareFile(); await h.page.returnToSource()
  const before = { ...h.page.data }; callback.fail({ errMsg: 'fail' }); callback.success(); h.page.shareFile(); h.page.openFile()
  assert.deepEqual(h.page.data, before)
})
test('opening or sharing during pending write does not make it terminal', () => {
  const h = harness({ delayedWrite: true }); h.start(); h.page.openFile(); h.page.shareFile()
  assert.equal(h.page.data.done, false); assert.equal(h.page.data.written, false); assert.equal(h.call('image'), undefined)
  h.write().success(); assert.equal(h.page.data.written, true); assert.equal(h.page.data.message, '')
})
for (const [name, record] of [['oversize', { size: 8388609 }], ['mismatch', { size: 2 }], ['invalid protocol', { protocolVersion: 2 }], ['bad base64', { base64: '????' }]]) test(`media routing keeps ${name} validation`, () => {
  const h = harness({ record }); h.start(); assert.equal(h.call('write'), undefined); assert.equal(h.page.data.written, false)
})
test('untrusted return URL cannot write or open media', () => {
  const h = harness(); h.start({ returnUrl: encodeURIComponent('https://evil.invalid/') }); h.page.openFile()
  assert.equal(h.call('write'), undefined); assert.equal(h.call('image'), undefined); assert.match(h.page.data.message, /返回地址无效|尚未准备/)
})
test('markup retains availability fences with dynamic labels', () => {
  const markup = readFileSync(root + '/pages/download/index.wxml', 'utf8')
  assert.ok(markup.includes('wx:if="{{written}}"')); assert.ok(markup.includes('bindtap="openFile">{{openLabel}}'))
  assert.ok(markup.includes('wx:if="{{written && canShare}}"')); assert.ok(markup.includes('bindtap="shareFile">{{shareLabel}}'))
  assert.ok(markup.includes('bindtap="returnToSource"'))
})

test('sharing a playing audio file does not change the pause action into a play label', () => {
  const h = harness({ name: 'a.mp3', mime: 'audio/mpeg' }); h.start(); h.page.openFile(); h.page.shareFile()
  assert.equal(h.page.data.playing, true); assert.equal(h.page.data.openLabel, '暂停音频')
})
test('extensionless names are not mistaken for media extensions', () => {
  assert.equal(kind('png', 'application/octet-stream'), 'file')
})
for (const [name, mime, expected] of [['a.jpg','image/jpeg','image-share'], ['a.mp4','video/mp4','video-share']]) test(`${name} can share without a generic file-share API`, () => {
  const h = harness({ name, mime, missing: ['shareFileMessage'] }); h.start(); h.page.shareFile()
  assert.equal(h.page.data.canShare, true); assert.ok(h.call(expected))
})

test('audio remains playable after successful player destruction but failed file cleanup', async () => {
  const h = harness({ name: 'a.mp3', mime: 'audio/mpeg' }); h.start(); h.page.openFile()
  const fs = h.wx.getFileSystemManager(); h.wx.getFileSystemManager = () => ({ ...fs, unlink: options => options.fail() })
  await h.page.returnToSource()
  assert.equal(h.page.returning, false); assert.equal(h.page.data.playing, false); assert.equal(h.page.data.openLabel, '播放音频')
  assert.ok(h.page.filePath); h.page.openFile(); assert.equal(h.page.data.playing, true)
  h.wx.getFileSystemManager = () => fs; await h.page.returnToSource(); assert.ok(h.call('return'))
})
