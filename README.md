# 净图 JingTu

**本地 AI 图片去水印** —— 浏览器内跑修复模型,图片不上传、不出本机。

在线使用:https://garry-ken.github.io/jingtu/

## 特性

- 🧠 **AI 修复**:MI-GAN 修复模型在浏览器内推理,WebGPU 加速、WASM 自动兜底;另备"快速修复"经典算法(零加载)
- 🔒 **隐私**:全程本机处理,零上传、零服务端;PWA 安装后可离线使用(模型 26.8MB 下载一次终身缓存)
- 🖌 **编辑器**:笔刷 / 矩形框选 / 橡皮,缩放平移,撤销重做贯通(含修复级回退),按住看原图 + 分屏对比
- 📚 **批量**:多图导入,同一区域按相对位置套用到全部,队列批量修复,ZIP 一键导出
- ⌨️ 快捷键:`B/R/E` 工具 · `[ ]` 笔刷大小 · `⌘Z / ⇧⌘Z` 撤销重做 · `⌘↩` 修复 · `+/-/0` 缩放 · `⌘V` 直接粘贴截图

## 技术

React 19 + Vite 8 + Tailwind v3 + TypeScript,onnxruntime-web(worker 内推理)。
大图走 **crop-around-mask**:小水印按原生分辨率裁剪修复(高保真);超大区域整图降采样喂入,结果经羽化蒙版贴回,**蒙版羽化环之外逐字节不变**。

```bash
pnpm install
pnpm dev        # http://localhost:5204
pnpm build
pnpm testimg    # 生成带水印测试图(test-assets/)
```

调试开关:`?ep=wasm` 强制 WASM,`?ep=webgpu` 强制 WebGPU,`?ep=classic` 默认经典引擎。

## 诚实边界

- 角标、文字、logo 类局部水印效果最好(主打场景)
- **半透明平铺满屏水印 / 横跨复杂纹理的大面积水印,修复质量有限**(会出现涂抹感),属当前模型能力边界
- iOS Safari 有画布像素上限,超大图会自动等比缩小处理(导入时有提示);长期不访问时 iOS 可能回收缓存的模型,需重新下载

## 模型与许可

- 修复模型:[MI-GAN](https://github.com/Picsart-AI-Research/MI-GAN)(ICCV 2023,Picsart AI Research,**MIT License**),onnx 文件取自作者 [andraniksargsyan/migan](https://huggingface.co/andraniksargsyan/migan) 的 `migan_pipeline_v2.onnx`,vendor 于 `public/models/` 随站点同源分发
- 推理层 / 编辑器为本仓库自研代码
- 经典修复算法移植自同作者 toolbox 项目(Telea 简化版)

## 使用边界

仅限处理**你拥有权利**的图片(自己拍摄/制作/购买了授权的素材)。请勿用于去除他人版权水印,也不要去除依法添加的 AI 生成内容标识。

## Roadmap(Phase 2)

- 视频去水印(固定区域 delogo)
- 文字水印自动检测(一键选区)
- HEIC 导入
- 更高质量引擎(LaMa / 本地 IOPaint 适配器,引擎接口已预留)
