import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Compass,
  Crosshair,
  ImageOff,
  MapPin,
  PenTool,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { formatBearing, formatLatLon } from '../lib/geo'

function fmtDate(iso) {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString()
}

/**
 * Lista compacta de fotos para el panel lateral: selección múltiple, búsqueda,
 * filtros y acciones rápidas por fila.
 */
export default function PhotoList({
  photos,
  thumbUrls,
  selectedIds,
  activeId,
  compassPoints,
  onToggle,
  onToggleAll,
  onActivate,
  onEdit,
  onAdjust,
  onPlace,
  onDelete,
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all') // all | located | unlocated | annotated
  const activeRef = useRef(null)

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return photos
      .map((p, index) => ({ p, index }))
      .filter(({ p }) => {
        if (q && !`${p.name} ${p.title} ${p.description}`.toLowerCase().includes(q)) return false
        const hasPos = Number.isFinite(p.lat) && Number.isFinite(p.lon)
        if (filter === 'located') return hasPos
        if (filter === 'unlocated') return !hasPos
        if (filter === 'annotated') return !!(p.annotations?.shapes?.length || p.annotations?.adjust)
        return true
      })
  }, [photos, query, filter])

  // La foto activa (p. ej. elegida en el mapa) se trae a la vista.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [activeId])

  const allVisibleSelected =
    visible.length > 0 && visible.every(({ p }) => selectedIds.includes(p.id))

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-ink-600 p-2">
        <div className="relative">
          <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            className="input pl-6"
            placeholder="Buscar…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="flex shrink-0 items-center gap-1.5 text-[11px] text-slate-300">
            <input
              type="checkbox"
              className="h-3.5 w-3.5 accent-sky-500"
              checked={allVisibleSelected}
              onChange={() => onToggleAll(visible.map(({ p }) => p.id), !allVisibleSelected)}
            />
            Todas
          </label>
          <select className="input py-1" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">Todas ({photos.length})</option>
            <option value="located">Con coordenadas</option>
            <option value="unlocated">Sin coordenadas</option>
            <option value="annotated">Editadas / anotadas</option>
          </select>
        </div>
        {selectedIds.length > 0 && (
          <div className="text-[10px] text-sky-300">{selectedIds.length} seleccionadas</div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {visible.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-xs text-slate-500">
            <ImageOff size={24} />
            <p>No hay fotos que coincidan. Importa imágenes desde el panel «Importar».</p>
          </div>
        ) : (
          <ul>
            {visible.map(({ p, index }) => {
              const hasPos = Number.isFinite(p.lat) && Number.isFinite(p.lon)
              const selected = selectedIds.includes(p.id)
              const isActive = activeId === p.id
              const shapeCount = p.annotations?.shapes?.length || 0
              const date = fmtDate(p.takenAt)
              return (
                <li
                  key={p.id}
                  ref={isActive ? activeRef : null}
                  data-photo-row={p.id}
                  onClick={() => onActivate(p.id)}
                  className={`group flex cursor-pointer gap-2 border-b border-ink-700/70 px-2 py-1.5 transition ${
                    isActive
                      ? 'bg-sky-950/70 ring-1 ring-inset ring-sky-600/60'
                      : selected
                        ? 'bg-ink-700/50'
                        : 'hover:bg-ink-700/30'
                  }`}
                >
                  <div className="flex flex-col items-center gap-1 pt-0.5" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-sky-500"
                      checked={selected}
                      onChange={() => onToggle(p.id)}
                    />
                    <span className="text-[9px] font-bold text-slate-500">{index + 1}</span>
                  </div>
                  <div className="relative h-12 w-16 shrink-0 overflow-hidden rounded border border-ink-600 bg-ink-900">
                    {thumbUrls[p.id] ? (
                      <img src={thumbUrls[p.id]} alt={p.name} className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-slate-600">
                        <ImageOff size={14} />
                      </div>
                    )}
                    {shapeCount > 0 && (
                      <span className="absolute bottom-0.5 right-0.5 rounded bg-emerald-600/90 px-1 text-[8px] font-bold text-white">
                        <Sparkles size={7} className="inline" /> {shapeCount}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] font-medium text-slate-100" title={p.name}>
                      {p.title || p.name}
                    </div>
                    <div className="flex items-center gap-1 truncate text-[10px] text-slate-400">
                      {hasPos ? (
                        <>
                          <MapPin
                            size={9}
                            className={`shrink-0 ${
                              p.manualLocation
                                ? 'text-amber-400'
                                : p.locationSource === 'exif'
                                  ? 'text-emerald-400'
                                  : 'text-sky-400'
                            }`}
                          />
                          {formatLatLon(p.lat, p.lon, 4)}
                        </>
                      ) : (
                        <span className="text-slate-500">Sin coordenadas</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 truncate text-[10px] text-slate-500">
                      {Number.isFinite(p.bearing) && (
                        <span className="flex items-center gap-0.5 text-slate-400">
                          <Compass size={9} className="text-sky-400" />
                          {formatBearing(p.bearing, compassPoints, false)}
                        </span>
                      )}
                      {date && <span>{date}</span>}
                    </div>
                  </div>
                  <div
                    className={`flex flex-col justify-center gap-0.5 transition ${
                      isActive ? 'opacity-100' : 'opacity-60 group-hover:opacity-100'
                    }`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex">
                      <IconBtn title="Editar imagen (ajustes)" onClick={() => onAdjust(p.id)}>
                        <SlidersHorizontal size={12} />
                      </IconBtn>
                      <IconBtn title="Editar y anotar" onClick={() => onEdit(p.id)}>
                        <PenTool size={12} />
                      </IconBtn>
                    </div>
                    <div className="flex">
                      <IconBtn title="Ubicar en el mapa" onClick={() => onPlace(p.id)}>
                        <Crosshair size={12} />
                      </IconBtn>
                      <IconBtn title="Eliminar" className="text-rose-300" onClick={() => onDelete(p.id)}>
                        <Trash2 size={12} />
                      </IconBtn>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

function IconBtn({ title, onClick, children, className = '' }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`flex h-6 w-6 items-center justify-center rounded text-slate-300 hover:bg-ink-600 ${className}`}
    >
      {children}
    </button>
  )
}
