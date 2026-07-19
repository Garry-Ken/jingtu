// 经典引擎:teleaInpaint 包装成 InpaintEngine(快速模式 / migan 失败时的兜底)。
import type { EngineProgress, InpaintEngine, InpaintRegion } from './types'
import { teleaInpaint } from './telea'

class ClassicEngine implements InpaintEngine {
  readonly id = 'classic' as const
  readonly label = '快速修复'
  readonly ready = true
  readonly backend = 'js' as const

  async init() {
    /* 无需初始化 */
  }

  async inpaint(region: InpaintRegion, onProgress?: (p: EngineProgress) => void): Promise<InpaintRegion> {
    const rgba = await teleaInpaint(region.rgba, region.width, region.height, region.mask, (fraction) =>
      onProgress?.({ phase: 'run', fraction }),
    )
    return { width: region.width, height: region.height, rgba, mask: region.mask }
  }

  dispose() {
    /* 无资源 */
  }
}

export const classicEngine: InpaintEngine = new ClassicEngine()
