// Procesa los ajustes de imagen fuera del hilo principal.
import { applyAdjustments } from './adjust'

self.onmessage = (e) => {
  const { id, buffer, width, height, adj, scale } = e.data
  try {
    const data = new Uint8ClampedArray(buffer)
    applyAdjustments(data, width, height, adj, scale)
    self.postMessage({ id, buffer: data.buffer }, [data.buffer])
  } catch (err) {
    self.postMessage({ id, error: err?.message || String(err) })
  }
}
