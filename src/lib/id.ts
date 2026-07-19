let n = 0
export function uid(): string {
  n += 1
  return `${Date.now().toString(36)}-${n.toString(36)}`
}
