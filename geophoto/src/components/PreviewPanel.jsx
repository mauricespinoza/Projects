import { useEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Loader2,
  Maximize2,
  PenTool,
  SlidersHorizontal,
} from 'lucide-react'

/**
 * Vista previa grande de la foto activa, con zoom (rueda) y desplazamiento
 * (arrastre). Puede mostrar el original o la versión anotada/ajustada guardada.
 */
export default function PreviewPanel({ photo, index, total, thumbUrl, getFull, getAnnotated, onPrev, onNext, onEdit, onAdjust }) {
  const [url, setUrl] = useState(null)
  const [loading, setLoading] = useState(false)
  const [showAnnotated, setShowAnnotated] = useState(true)
  const [view, setView] = useState({ s: 1, x: 0, y: 0 })
  const dragRef = useRef(null)

  const wantAnnotated = !!photo?.hasAnnotatedRender && showAnnotated

  useEffect(() => {
    setView({ s: 1, x: 0, y: 0 })
  }, [photo?.id])

  useEffect(() => {
    if (!photo) {
      setUrl(null)
      return undefined
    }
    let alive = true
    let objectUrl = null
    setLoading(true)
    ;(async () => {
      try {
        const blob = (wantAnnotated && (await getAnnotated(photo.id))) || (await getFull(photo.id))
        if (!alive || !blob) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
    // updatedAt: se recarga si se guarda una nueva versión anotada.
  }, [photo?.id, photo?.annotations?.updatedAt, wantAnnotated, getFull, getAnnotated])

  if (!photo) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 bg-ink-900 p-6 text-center text-xs text-slate-500">
        <ImageOff size={26} />
        Selecciona una foto en la lista o en el mapa para verla aquí.
      </div>
    )
  }

  const onWheel = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const cx = e.clientX - rect.left - rect.width / 2
    const cy = e.clientY - rect.top - rect.height / 2
    setView((v) => {
      const s = Math.min(12, Math.max(1, v.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))
      if (s === 1) return { s: 1, x: 0, y: 0 }
      const k = s / v.s
      return { s, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k }
    })
  }

  return (
    <div className="flex h-full min-w-0 flex-col bg-ink-900">
      <div className="flex items-center gap-1.5 border-b border-ink-600 bg-ink-800 px-2 py-1.5">
        <button type="button" className="btn btn-ghost px-1.5" onClick={onPrev} disabled={index <= 0} title="Anterior">
          <ChevronLeft size={14} />
        </button>
        <span className="chip shrink-0">
          {index + 1}/{total}
        </span>
        <button type="button" className="btn btn-ghost px-1.5" onClick={onNext} disabled={index >= total - 1} title="Siguiente">
          <ChevronRight size={14} />
        </button>
        <span className="min-w-0 truncate text-xs font-medium text-slate-200" title={photo.name}>
          {photo.title || photo.name}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {photo.hasAnnotatedRender && (
            <button
              type="button"
              className={`btn px-2 ${showAnnotated ? 'btn-primary' : ''}`}
              onClick={() => setShowAnnotated((v) => !v)}
              title="Alternar entre el original y la versión anotada guardada"
            >
              {showAnnotated ? 'Anotada' : 'Original'}
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={onAdjust} title="Abrir el editor en la pestaña de ajustes de imagen">
            <SlidersHorizontal size={13} /> <span className="hidden xl:inline">Editar imagen</span>
          </button>
          <button type="button" className="btn" onClick={onEdit} title="Abrir el editor vectorial">
            <PenTool size={13} /> <span className="hidden xl:inline">Anotar</span>
          </button>
        </div>
      </div>

      <div
        className="relative min-h-0 flex-1 cursor-grab overflow-hidden bg-[#070b16] active:cursor-grabbing"
        onWheel={onWheel}
        onDoubleClick={onAdjust}
        onPointerDown={(e) => {
          if (view.s === 1) return
          e.currentTarget.setPointerCapture(e.pointerId)
          dragRef.current = { x: e.clientX - view.x, y: e.clientY - view.y }
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return
          setView((v) => ({ ...v, x: e.clientX - dragRef.current.x, y: e.clientY - dragRef.current.y }))
        }}
        onPointerUp={() => {
          dragRef.current = null
        }}
        title="Rueda = zoom · arrastrar = mover · doble clic = editar imagen"
      >
        {(url || thumbUrl) && (
          <img
            src={url || thumbUrl}
            alt={photo.name}
            draggable={false}
            className="absolute inset-0 h-full w-full select-none object-contain"
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}
          />
        )}
        {loading && (
          <Loader2 size={16} className="absolute right-2 top-2 animate-spin text-slate-400" />
        )}
        {view.s > 1 && (
          <button
            type="button"
            className="btn absolute bottom-2 right-2"
            onClick={() => setView({ s: 1, x: 0, y: 0 })}
          >
            <Maximize2 size={12} /> Ajustar
          </button>
        )}
      </div>
    </div>
  )
}
