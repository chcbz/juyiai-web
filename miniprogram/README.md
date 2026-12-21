# 小程序容器与文件下载公共框架

2026-10-31 核对范围：Web `2d95422951289ca0b3ab74aa805f7a4b03cbecdd` 后的本任务未提交候选；非线上状态。`juyiting/` 是权威源码，开发者工具目录仅为镜像，不纳管私人配置、登录信息或凭据。

## 2026-11-01 原生启动修复（基线 Web 9a8df904）

小程序入口不再 require JSON。修改共享配置后运行 `node scripts/generate-mini-program-config.mjs`，提交生成的 `juyiting/utils/app-config.js`；四个原生入口只加载该 JS 模块，H5 仍导入 JSON。回归校验两份配置完全一致，且原生 VM 加载器拒绝 JSON，避免 Node 的 JSON 扩展掩盖平台错误。

## 业务配置与公共能力

- `juyiting/utils/app-config.json`：部署业务配置。集中维护应用名称、默认返回文字、临时文件命名空间、横竖屏冷启动入口映射，以及允许的 HTTPS origin、页面路径和公开 query 键。其他业务通过替换此配置接入，不修改公共模块。
- `utils/webview-page.js`：两种屏幕方向共用的容器工厂，校验 URL 后才给 web-view 赋值；无 URL 参数时才使用配置中的冷启动入口。参数非法时展示错误，不加载默认业务页掩盖失败。
- `utils/file-messages.js`：统一消息接收、大小限制、待处理队列与防重放。
- `utils/download-page.js`：文件校验/写入/打开/分享/清理/参数化返回。页面脚本仅注册工厂；WXML 的品牌和返回文字来自数据，不包含聚义AI业务入口。
- `utils/navigation.js`：原生端 URL 策略、参数解码、方向标记替换和公共容器返回路由；不依赖小程序中未确认可用的浏览器 URL 对象。
- `utils/application.js`：应用生命周期与严格命名空间的孤儿文件清理。
- H5 的 `src/utils/miniProgramBridge.js` 和 `miniProgramFileBridge.js` 是公共 SDK/文件交接能力；`outputDownload.js` 仅适配业务文件名、业务配置和桌面下载。应用清单、页面导航颜色与样式仍是此部署的展示配置。

## 参数化返回

H5 的 `saveOutputBlob` 支持：

```js
saveOutputBlob({
  blob,
  item: { name: '活动方案.pdf' },
  returnTarget: { url: window.location.href, label: '返回成果列表' }
})
```

省略 `returnTarget` 时，业务适配器使用调用时的当前网址和配置的返回文字。公共桥接在异步处理前固定该目标，通过下载页导航参数 `requestId / returnUrl / returnLabel / orientation` 传递；文件内容不放导航参数。下载页清理完成后将目标以 `url` 参数传给横屏或竖屏公共 web-view 页，后者再次校验后加载。

仅接受配置内 HTTPS 域名/路径及公开 query 键；不接受任意外站、凭据、OAuth code/token、重复 query 键、非法编码或带鉴权内容的片段。H5 还限制同源并在发送前提供错误反馈；原生校验是最终边界。新增业务路由/公开参数应明确配置，不开放任意 URL 或透传未知参数。失效返回参数不写文件，返回按钮仅尝试返回原生上一页。

当前只保留网址中的页面、公开参数与锚点，仍会重新创建 web-view；不恢复 Vue 内存中的弹窗、选中项、滚动位置或草稿。需要这类业务现场恢复时，由 H5 业务层按身份与页面作用域管理，不放进公共原生框架。

## 消息与生命周期

依 `api/docs/interface-standard.md` v1.2（2026-10-14），本轮同步切换唯一自有请求信封：

```json
{"protocolVersion":1,"requestId":"UUID-v4","messageType":"file.download","data":{"name":"活动方案.pdf","mime":"application/pdf","size":1,"base64":"YQ=="}}
```

微信 `bindmessage` 外层格式只作平台适配。旧 `juyiting-file-download-v1` 消息不再接受；必须配套升级 H5 与小程序，不能只发一端。单文件仍为8 MiB上限，鉴权读取和固定版本语义不变。

交接前支持取消及身份/视图失效；postMessage 是不可撤销交接点，后续失败/超时不报告取消成功。原生写入后展示文件名，无可用名称时展示大文件图标；正常状态不展示技术说明，必要失败提示保留。文件仍是临时文件，返回等待删除成功后才跳转；删除失败保留路径并提示重试，退出仅尽力清理。启动扫描严格命名空间、UUID和文件名，并跳过本会话 pending/consumed，避免误删新文件。

## 定向诊断与镜像同步

从 `web/` 运行（本机诊断不替代 Flow 或平台验收）：

```powershell
node --import tsx ./node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup.js --reporter spec --exit tests/mini-program-file-download.test.js tests/juyiting-mini-program-orientation.test.js tests/output-delivery-rb05.test.js
$env:MINIPROGRAM_PROJECT = 'C:/Users/Think/WeChatProjects/juyiting'
node --import tsx ./node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup.js --reporter spec --exit tests/mini-program-file-download.test.js tests/public-entry-navigation.test.js
Remove-Item Env:MINIPROGRAM_PROJECT
```

默认测试不依赖个人盘符；显式镜像校验要求 `pages/`、`utils/`、`app.js/json/wxss`、`sitemap.json` 文件集合及逐文件 SHA-256 完全一致。同步前备份、核对目标旧值，再合并复制本次变化；不覆盖 `project.private.config.json`，不删无关文件。运行源码按 `.gitattributes` 固定 LF。

正式测试/生产构建/制品/部署使用 Flow4403172，不在本机生产打包；develop 推送不自动发布。上传/发布另需授权，微信开发者工具和真机的 bridge 销毁事件顺序、打开/分享能力、参数解码与横竖屏返回均需单独验收。

## 2026-11-01 全屏下载页与可选广告（基线 Web e6a95da1）

下载页采用全视口纵向布局：中部文件图标/文件名、底部全宽操作区，长内容和横屏自然滚动。正常态不追加技术说明，不改变文件分享/清理/返回语义。本轮不增加图片预览。

部署配置 `utils/app-config.json` 的 `downloadAdUnitId` 默认为空；未配置时不创建广告组件、不保留广告区域。若开通广告后需要接入，填写真实 Banner 广告单元ID，再运行 `node scripts/generate-mini-program-config.mjs` 并同步两份配置。广告只在文件写入成功后创建，加载失败移除广告区域，不阻塞分享、打开、返回或清理。不从 URL 或文件消息读取广告配置；默认没有真实广告请求，当前不证明广告接入已验收。

## 2026-11-01 文件打开不设格式白名单

文件写入成功后一律显示“打开文件”，不再维护文档MIME映射或按扩展名隐藏操作，不强制传入fileType。统一调用微信打开接口，由实际平台结果决定成功/失败；失败保留文件、打开入口与分享能力，不声称所有格式都能打开。没有图片专用分支或自定义格式准入；传输完整性、文件命名与生命周期校验不变。

## 微信聊天资料导入（2026-11-16，待平台验收）

H5与原生容器必须配套更新。首页“选择资料”保留系统上传、拍照、相册图标并新增微信；议事附件区为拍照、相册、微信、资料四个纯文字44px入口。普通浏览器不显示微信入口；未具备恢复契约的编辑器不展示原生导入。

用户点击“微信”后，原生路由就绪并收到有效交接即自动调用选择器（仅一次），不再展示中间确认按钮；取消自动返回，全部上传确认后自动返回，仅异常展示重试/返回操作。原生承接路由保留平台调用及上传职责，不要求用户再次确认。

用户主动发起的 `wx.chooseMessageFile({type: 'all'})`，按选择器最多32份的剩余额度选择聊天文件/图片。复用现有个人资料 multipart 上传，不新增后端接口。部署时配置 `juyiting/utils/app-config.json` 的 `importUploadUrl` 为实际HTTPS API地址，并核对微信后台 **uploadFile合法域名**；web-view业务域名不能代替上传域名。修改配置后运行 `node scripts/generate-mini-program-config.mjs`，同步提交生成的JS。

桥接遵循根仓 `api/docs/interface-standard.md` v1.4（2026-10-24），公共protocolVersion仍为1：`requestId/messageType=file.import/data={token,count,returnUrl}`。H5先保存同身份/同来源的草稿和固定版本选择，再通过销毁web-view交接。bearer仅用于消息与原生内存，不进入URL、文件、日志或持久存储；上传目标只取部署配置，不接受外部传入。返回URL只含请求号、固定fileId/version及状态。

返回H5后重新鉴权、恢复原会话、逐文件授权读取固定版本；点击“完成”才关联，不自动发送、建新会话或执行。原会话不可读、身份改变不转移到其他会话。快照恢复窗口24小时，退出身份清自有存储。未确认上传停止；用户手动核对沿用原文件及幂等键，已确认文件不重传。系统退出/进程丢失时不自动重新上传，应到资料列表核对未知结果。取消选择不删除服务器已保存文件。

临时文件副本仅使用严格UUID/索引自有目录；离开与启动时尽力清理该namespace，不清理其他文件。`utils/api-envelope.js` 由 `node scripts/generate-mini-program-protocol.mjs` 从H5公共解码器生成，测试核对一致。

本机VM/组件测试不替代微信平台验收。配套升级前应验证：开发者工具编译、销毁事件交接顺序、真实上传域名与鉴权、32份返回、取消/部分失败/未知结果、系统返回及横竖屏。不要把真实聊天文件用于自动化fixture；开发者工具工程的项目/私人配置不入仓。


## 微信小程序应用视口与缩放浮层（2026-11-17，待真机验收）

核对范围：Web develop `62fffa7443b3d33b2729e9dd7a1631bed8546de9` 及本次修复。线上公开入口 HTML 与此基线均仅声明 `width=device-width,initial-scale=1.0`；该声明在初始开源提交 `2ee2349a` 中已存在，不足以将本次出现时间归因于最近代码或某个微信版本。截图样式符合 Android 原生网页缩放控件，但当前没有来自报告手机的内核/版本诊断或原生树证据。

H5 `index.html` 在应用前同步加载 `public/mini-program-viewport.v2.js`。所有小程序平台统一按应用视口处理：UA 含 `miniProgram` 或微信注入 `__wxjs_environment=miniprogram` 时，增加 `minimum-scale=1,maximum-scale=1,user-scalable=no`；桥接环境延迟注入时在 `WeixinJSBridgeReady` / `DOMContentLoaded` 补应用。不依赖网络 SDK、登录、URL 查询参数或 Vue 挂载，不拦截触摸/键盘事件，不挪动底部导航；普通浏览器、微信普通网页及预览组件自有缩放不改；iOS/桌面小程序也使用相同固定比例声明。该策略有意停用小程序整页捏合缩放，不是隐藏网页 DOM 按钮。

脚本文件名按不可变资源版本化；逻辑变更须换文件名并更新两个入口，避免现有 service worker 的静态资源 cache-first 返回旧策略。原型预览服务器仅映射该固定公共脚本路径，与产品共用实现，不复制策略。

诊断：`node ./node_modules/mocha/bin/mocha.js --no-config --reporter spec --exit tests/mini-program-viewport.test.js`。浏览器/JSDOM只能证明环境分流和实际入口接线，不能证明微信原生按钮已消失。发布时须同时包含新 HTML 和此公共脚本（仅 H5 变化，不需要改原生包）；重新进入小程序后在问题安卓手机验收：四个底部导航无遮挡、输入键盘开合、横竖屏、下载/微信选材返回；对照普通浏览器仍可缩放。用户负责部署，本次排查不授权发布/重启。声明式 viewport 限制是否被具体平台内核遵循仍以真机为准，不全局阻止触摸事件来强制压制系统无障碍能力。

## 密议制作的工具入口

普通启动显示官网首页和公开工具列表。扫码和分享统一使用 `pages/index/index?scene=<工具码>`；工具码由服务端生成，原生不维护具体工具列表。工具码不是用户身份。下载、微信选材仍使用经过校验的来源 URL 返回。更新原生包需在微信开发者工具验证并发布。


## 2026-12-04 按媒体类型打开与分享（本次源码，待微信平台验收）

本节按用户新要求覆盖2026-11-01统一使用文档打开接口的历史口径。下载接收协议、8 MiB限制、固定版本鉴权、防重放、返回地址及临时文件所有权不变，不新增文件准入白名单、不转码或上传。

| 类型 | 打开 | 分享 |
| --- | --- | --- |
| 图片 | `wx.previewImage`；普通资料和工具成果同样处理 | `wx.showShareImageMenu`，明确 `needShowEntrance: false`，不附带下载请求入口 |
| 视频 | `wx.previewMedia` 视频源 | `wx.shareVideoMessage` |
| 音频 | `wx.createInnerAudioContext` 播放/暂停 | 原文件 `wx.shareFileMessage`，不伪装成语音消息 |
| 文档及未知格式 | 保留 `wx.openDocument` 尝试打开，不硬设fileType | `wx.shareFileMessage` |

优先按具体MIME分类，只有通用二进制MIME才按常见扩展名辅助；分类用于选择操作，不证明实际编码可解码。预览/分享失败保留文件、重试与返回。图片分享不可用时优先明确“预览图片并长按发送”；两种图片API均不可用而文件分享可用时明确显示“分享图片文件到微信”。视频分享缺失时明确“分享视频文件到微信”，不静默改变发送形态。取消分享不误报失败；成功回调不展示“已发送”。不自动请求相册权限或保存相册。

音频只有收到真实开始事件后显示暂停，隐藏时暂停，返回先销毁播放器再删除临时文件；卸载尽力释放。迟到回调不能覆盖返回/卸载状态。

轻量原生诊断（复用JS-only运行时加载器，mock微信API，不代表真机）：`node --test tests/mini-program-download-media.test.js`；同文件由既有Mocha默认配置自动收录。原桥接/安全/生命周期回归继续使用 `mini-program-file-download.test.js`。本机依赖或worker不可用时不得宣称完整套件通过。

镜像同步同时覆盖 `pages/`、`utils/` 与实际变化的应用入口，先备份并逐文件核验；保留微信工程和私人配置。发布前在Android/iOS实际微信核验普通资料图片、图片成果、视频收件形态、音频暂停/结束/系统返回、文档与旧版能力提示。仅同步或H5发布不等于小程序已更新；上传/审核/发布另按实际授权。
