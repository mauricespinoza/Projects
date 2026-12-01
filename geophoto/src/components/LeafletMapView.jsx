import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { boundsOf } from '../lib/geo'

// Capas equivalentes a los tipos de vista de Google Maps, sin necesidad de API key.
// `maxNativeZoom` es el último nivel con teselas reales; por encima Leaflet escala
// las del último nivel en vez de dejar el mapa en blanco (pasaba al acercar mucho o
// al cambiar a una capa con menos niveles que el zoom actual).
const MAP_MAX_ZOOM = 21
const ESRI_IMAGERY =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
const OSM = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© OpenStreetMap',
  maxNativeZoom: 19,
}
const LAYERS = {
  roadmap: { ...OSM },
  satellite: {
    url: ESRI_IMAGERY,
    attribution: '© Esri, Maxar, Earthstar Geographics',
    maxNativeZoom: 18,
    fallback: OSM,
  },
  hybrid: {
    url: ESRI_IMAGERY,
    attribution: '© Esri, Maxar, Earthstar Geographics',
    maxNativeZoom: 18,
    fallback: OSM,
    labels:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  },
  terrain: {
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    subdomains: 'abc',
    attribution: '© OpenTopoMap, © OpenStreetMap',
    maxNativeZoom: 17,
    fallback: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      attribution: '© Esri',
      maxNativeZoom: 19,
    },
  },
}

// Tesela transparente para los fallos definitivos (evita el icono de imagen rota).
const BLANK_TILE =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

/**
 * Capa de teselas que reintenta las que fallan (cortes de red, 429/503 del
 * servidor) y, si fallan demasiadas, avisa para cambiar a la capa de respaldo.
 */
function makeTileLayer(cfg, { onTooManyErrors, pane } = {}) {
  const layer = L.tileLayer(cfg.url, {
    attribution: cfg.attribution,
    subdomains: cfg.subdomains || 'abc',
    maxNativeZoom: cfg.maxNativeZoom,
    maxZoom: MAP_MAX_ZOOM,
    minZoom: 0,
    keepBuffer: 4,
    updateWhenZooming: false,
    errorTileUrl: BLANK_TILE,
    ...(pane ? { pane } : {}),
  })
  let errors = 0
  let loaded = 0
  layer.on('tileerror', (ev) => {
    const img = ev.tile
    const tries = Number(img.dataset.retry || 0)
    if (tries < 2 && ev.coords) {
      img.dataset.retry = String(tries + 1)
      const src = layer.getTileUrl(ev.coords)
      setTimeout(() => {
        // La tesela puede haberse descartado mientras tanto (zoom/pan).
        if (img.isConnected) img.src = `${src}${src.includes('?') ? '&' : '?'}r=${tries + 1}`
      }, 400 * (tries + 1))
      return
    }
    errors += 1
    if (errors >= 12 && errors > loaded) onTooManyErrors?.()
  })
  layer.on('tileload', (ev) => {
    if (ev.tile?.getAttribute('src') !== BLANK_TILE) loaded += 1
  })
  return layer
}
function markerIcon(index, { active, selected }) {
  const bg = active ? '#f59e0b' : selected ? '#38bdf8' : '#e2e8f0'
  const size = active ? 30 : selected ? 26 : 22
  return L.divIcon({
    className: '',
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${bg};
      border:2px solid #0b1020;box-shadow:0 1px 6px rgba(0,0,0,.6);display:flex;
      align-items:center;justify-content:center;font:700 ${
        size > 24 ? 12 : 10
      }px system-ui;color:#0b1020">${index + 1}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}

export default function LeafletMapView({
  photos,
  selectedIds,
  activeId,
  mapType = 'satellite',
  placingId = null,
  onSelect,
  onMove,
  onPlace,
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const [map, setMap] = useState(null)
  const markersRef = useRef(new Map())
  const fittedRef = useRef(0) // nº de fotos ubicadas ya encuadradas
  const fitTimerRef = useRef(null)
  const [fallbackFor, setFallbackFor] = useState(null)

  // Los callbacks se leen desde refs: si fueran dependencias de los efectos, cada
  // render del padre con una función nueva destruiría y recrearía el mapa (y con
  // él se perdía la capa base, que solo se añadía al cambiar de tipo de mapa).
  const cbRef = useRef({ onSelect, onMove, onPlace, placingId })
  cbRef.current = { onSelect, onMove, onPlace, placingId }
  const photosRef = useRef(photos)
  photosRef.current = photos

  useEffect(() => {
    if (!containerRef.current) return undefined
    const m = L.map(containerRef.current, {
      zoomControl: false,
      attributionControl: true,
      maxZoom: MAP_MAX_ZOOM,
      minZoom: 2,
      worldCopyJump: true,
    }).setView([-33.45, -70.66], 4)
    // Abajo a la derecha, como en Google Maps, para no chocar con el selector de capas.
    L.control.zoom({ position: 'bottomright' }).addTo(m)
    m.createPane('labels')
    m.getPane('labels').style.zIndex = 350
    m.getPane('labels').style.pointerEvents = 'none'
    m.on('click', (ev) => {
      const { placingId: pid, onPlace: place } = cbRef.current
      if (pid) place?.(pid, ev.latlng.lat, ev.latlng.lng)
    })
    mapRef.current = m
    setMap(m)

    // El contenedor cambia de tamaño (paneles, ventana, modales): sin
    // invalidateSize Leaflet deja zonas grises sin teselas.
    let raf = 0
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        if (mapRef.current === m) m.invalidateSize({ pan: false })
      })
    })
    ro.observe(containerRef.current)
    // Al volver a la pestaña se fuerza un repintado de las teselas pendientes.
    const onVisible = () => {
      if (document.visibilityState === 'visible' && mapRef.current === m) {
        m.invalidateSize({ pan: false })
        m.eachLayer((l) => l instanceof L.TileLayer && l.redraw?.())
      }
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      // Se limpian las referencias antes de destruir el mapa: si quedan marcadores
      // de una instancia anterior (React StrictMode remonta los efectos), Leaflet
      // falla al reposicionarlos sobre un mapa ya eliminado.
      ro.disconnect()
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', onVisible)
      markersRef.current.clear()
      fittedRef.current = 0
      clearTimeout(fitTimerRef.current)
      mapRef.current = null
      setMap(null)
      m.remove()
    }
  }, [])

  // Capa base: depende del mapa *y* del tipo, así se vuelve a añadir siempre que
  // haya una instancia nueva.
  useEffect(() => {
    if (!map) return undefined
    const base = LAYERS[mapType] || LAYERS.satellite
    const useFallback = fallbackFor === mapType && base.fallback
    const cfg = useFallback ? base.fallback : base
    const layers = []
    const baseLayer = makeTileLayer(cfg, {
      onTooManyErrors: () => {
        if (base.fallback && !useFallback) setFallbackFor(mapType)
      },
    }).addTo(map)
    baseLayer.bringToBack()
    layers.push(baseLayer)
    if (base.labels) {
      layers.push(
        makeTileLayer({ url: base.labels, maxNativeZoom: 18 }, { pane: 'labels' }).addTo(map)
      )
    }
    return () => layers.forEach((l) => l.remove())
  }, [map, mapType, fallbackFor])

  useEffect(() => {
    const el = containerRef.current
    if (el) el.style.cursor = placingId ? 'crosshair' : ''
  }, [placingId])

  useEffect(() => {
    if (!map) return
    const seen = new Set()
    photos.forEach((p, index) => {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return
      seen.add(p.id)
      const state = { active: activeId === p.id, selected: selectedIds.includes(p.id) }
      let marker = markersRef.current.get(p.id)
      if (!marker) {
        marker = L.marker([p.lat, p.lon], {
          icon: markerIcon(index, state),
          draggable: true,
          title: p.title || p.name,
        }).addTo(map)
        marker.on('click', () => cbRef.current.onSelect?.(p.id))
        marker.on('dragend', (ev) => {
          const ll = ev.target.getLatLng()
          cbRef.current.onMove?.(p.id, ll.lat, ll.lng)
        })
        markersRef.current.set(p.id, marker)
      } else {
        marker.setLatLng([p.lat, p.lon])
        marker.setIcon(markerIcon(index, state))
      }
      marker.setZIndexOffset(state.active ? 1000 : state.selected ? 500 : 0)
    })
    markersRef.current.forEach((marker, id) => {
      if (!seen.has(id)) {
        map.removeLayer(marker)
        markersRef.current.delete(id)
      }
    })

    // Encuadre: al cargar y cada vez que una importación añade fotos ubicadas
    // (con un pequeño retardo para no saltar con cada foto de un lote).
    const located = seen.size
    if (located > fittedRef.current) {
      fittedRef.current = located
      clearTimeout(fitTimerRef.current)
      fitTimerRef.current = setTimeout(() => {
        const b = boundsOf(photosRef.current.map((p) => ({ lat: p.lat, lon: p.lon })))
        if (!b || mapRef.current !== map) return
        if (b.north === b.south && b.east === b.west) map.setView([b.north, b.east], 16)
        else map.fitBounds([[b.south, b.west], [b.north, b.east]], { padding: [48, 48], maxZoom: 17 })
      }, 350)
    } else if (located < fittedRef.current) {
      fittedRef.current = located
    }
  }, [map, photos, selectedIds, activeId])

  // Centrado sobre la foto activa: solo cuando cambia la foto activa (no en cada
  // edición de metadatos) y sin animación si queda lejos, para no pedir teselas
  // de todo el trayecto.
  useEffect(() => {
    if (!map || !activeId) return
    const p = photosRef.current.find((x) => x.id === activeId)
    if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return
    const target = L.latLng(p.lat, p.lon)
    if (map.getBounds().pad(-0.15).contains(target)) return
    const far = !map.getBounds().pad(1).contains(target)
    map.panTo(target, { animate: !far })
  }, [map, activeId])

  return <div ref={containerRef} className="h-full w-full" />
}
