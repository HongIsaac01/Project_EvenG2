// Minimal observable state: ViewModels own it, Views subscribe and re-render.
export class Observable<T extends object> {
  private listeners = new Set<(s: T) => void>()
  private value: T
  constructor(value: T) { this.value = value }

  get state(): T { return this.value }

  set(patch: Partial<T>) {
    this.value = { ...this.value, ...patch }
    this.listeners.forEach(fn => fn(this.value))
  }

  subscribe(fn: (s: T) => void): () => void {
    this.listeners.add(fn)
    fn(this.value)
    return () => this.listeners.delete(fn)
  }
}
