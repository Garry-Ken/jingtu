export type EpOverride = 'webgpu' | 'wasm' | 'classic' | null

/** ?ep=webgpu|wasm|classic 调试开关 */
export function epOverride(): EpOverride {
  const v = new URLSearchParams(location.search).get('ep')
  return v === 'webgpu' || v === 'wasm' || v === 'classic' ? v : null
}

export function hasWebGPU(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator
}

export function isIOS(): boolean {
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Mac') && navigator.maxTouchPoints > 1)
}
