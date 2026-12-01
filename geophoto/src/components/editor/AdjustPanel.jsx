import { useMemo } from 'react'
import { Eye, Loader2, RotateCcw, Wand2 } from 'lucide-react'
import { ADJUSTMENTS, PRESETS, normalizeAdjust } from '../../lib/adjust'

/**
 * Pestaña «Imagen»: ajustes tonales y de color de la foto base.
 * Cada gesto sobre un deslizador ocupa una sola entrada del historial
 * (snapshot al empezar, update mientras se arrastra).
 */
export default function AdjustPanel({
  adjust,
  onBegin,
  onChange,
  onCommit,
  onAuto,
  histogram,
  busy,
  comparing,
  onCompare,
}) {
  const groups = useMemo(() => {
    const map = new Map()
    ADJUSTMENTS.forEach((a) => {
      if (!map.has(a.group)) map.set(a.group, [])
      map.get(a.group).push(a)
    })
    return [...map.entries()]
  }, [])

  const changed = ADJUSTMENTS.filter((a) => adjust[a.id]).length

  return (
    <div className="space-y-3 p-3 text-xs">
      <div className="flex items-center gap-1">
        <button type="button" className="btn flex-1 justify-center" onClick={onAuto} title="Niveles, exposición y balance de blancos automáticos">
          <Wand2 size={12} /> Auto
        </button>
        <button
          type="button"
          className={`btn flex-1 justify-center ${comparing ? 'btn-primary' : ''}`}
          title="Mantén pulsado para ver la foto original"
          onPointerDown={() => onCompare(true)}
          onPointerUp={() => onCompare(false)}
          onPointerLeave={() => onCompare(false)}
          disabled={!changed}
        >
          <Eye size={12} /> Original
        </button>
        <button
          type="button"
          className="btn flex-1 justify-center"
          disabled={!changed}
          onClick={() => onCommit(normalizeAdjust(null))}
          title="Quitar todos los ajustes"
        >
          <RotateCcw size={12} /> Reset
        </button>
      </div>

      <Histogram bins={histogram} busy={busy} />

      <div>
        <div className="label">Preajustes</div>
        <div className="grid grid-cols-2 gap-1">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="btn justify-center"
              onClick={() => onCommit(normalizeAdjust(p.adjust))}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {groups.map(([group, items]) => (
        <div key={group} className="space-y-2 rounded-md border border-ink-600 bg-ink-900/40 p-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{group}</div>
          {items.map((a) => (
            <Slider
              key={a.id}
              def={a}
              value={adjust[a.id] || 0}
              onBegin={onBegin}
              onChange={(v) => onChange({ ...adjust, [a.id]: v })}
              onReset={() => onCommit({ ...adjust, [a.id]: 0 })}
            />
          ))}
        </div>
      ))}

      <p className="text-[10px] leading-relaxed text-slate-500">
        Los ajustes no destruyen el original: se guardan con las anotaciones y se aplican al
        exportar y al guardar la versión anotada para KML/KMZ. Doble clic en un deslizador lo
        devuelve a 0.
      </p>
    </div>
  )
}

function Slider({ def, value, onBegin, onChange, onReset }) {
  const min = def.min ?? -100
  return (
    <div>
      <label className="mb-0.5 flex justify-between text-[11px] text-slate-300">
        <span>{def.label}</span>
        <span className={value ? 'text-sky-300' : 'text-slate-500'}>
          {value > 0 && min < 0 ? '+' : ''}
          {value}
        </span>
      </label>
      <input
        type="range"
        min={min}
        max={100}
        step={1}
        value={value}
        className="w-full accent-sky-500"
        onPointerDown={onBegin}
        onKeyDown={(e) => {
          if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || e.key.startsWith('Page')) onBegin()
        }}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={onReset}
      />
    </div>
  )
}

function Histogram({ bins, busy }) {
  const path = useMemo(() => {
    if (!bins) return null
    let max = 0
    // Se ignoran los extremos para que un recorte no aplaste el resto del gráfico.
    for (let i = 2; i < 254; i++) max = Math.max(max, bins[i])
    if (!max) return null
    let d = 'M0 64'
    for (let i = 0; i < 256; i++) d += ` L${i} ${64 - Math.min(1, bins[i] / max) * 62}`
    return `${d} L255 64 Z`
  }, [bins])

  return (
    <div className="relative h-16 overflow-hidden rounded-md border border-ink-600 bg-black/40">
      {path && (
        <svg viewBox="0 0 255 64" preserveAspectRatio="none" className="h-full w-full">
          <path d={path} fill="#38bdf8" fillOpacity="0.45" stroke="#7dd3fc" strokeWidth="0.6" />
        </svg>
      )}
      {busy && (
        <Loader2 size={12} className="absolute right-1.5 top-1.5 animate-spin text-slate-400" />
      )}
    </div>
  )
}
