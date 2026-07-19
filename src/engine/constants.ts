// 全部调参常量集中在此,别处不得出现魔法数。

/**
 * 应用层蒙版"待修复"值(0=保留)。
 * 注意:MI-GAN 模型语义相反(0=洞/255=保留),已实测确认,唯一反转点在 migan/worker.ts runRaw。
 */
export const MASK_HOLE = 255

/** crop-around-mask:bbox 四向外扩的最小上下文边距(native px) */
export const PAD_MIN = 128
/** 裁剪路径上限:外扩后区域长边 ≤ 此值才走"原生分辨率裁剪修复",否则整图喂 */
export const CROP_MAX_SIDE = 768
/** 整图路径:喂模型前统一降采样到长边 ≤ 此值(模型内部反正压 512,高清整图只烧内存) */
export const FULL_FEED_MAX_SIDE = 2048

/** 贴回羽化:推理蒙版膨胀半径(px) */
export const FEATHER_DILATE = 4
/** 贴回羽化:蒙版模糊半径(px) */
export const FEATHER_BLUR = 4

/** 每图 inpaint 级历史条目上限(每条持有一份前置底图 Blob) */
export const INPAINT_UNDO_DEPTH = 3

/** 模型文件字节数(下载进度兜底估算;与 public/models/migan_pipeline_v2.onnx 一致) */
export const EXPECTED_MODEL_BYTES = 28_079_181

/** 笔刷屏幕像素范围与默认值 */
export const BRUSH_MIN = 4
export const BRUSH_MAX = 200
export const BRUSH_DEFAULT = 28
