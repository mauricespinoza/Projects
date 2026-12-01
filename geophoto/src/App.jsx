import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Images, Loader2, Settings, Trash2, Upload, UploadCloud, Waypoints } from 'lucide-react'
import ImportPanel from './components/ImportPanel'
import MapPanel from './components/MapPanel'
import PhotoList from './components/PhotoList'
import PreviewPanel from './components/PreviewPanel'
import SidePanel from './components/SidePanel'
import DetailsPanel from './components/DetailsPanel'
import SettingsModal from './components/SettingsModal'
import KmlExportModal from './components/KmlExportModal'
import EditorModal from './components/editor/EditorModal'
import { usePhotoLibrary } from './lib/store'
import { loadSettings, saveSettings, storageEstimate } from './lib/db'

// Disposición de paneles (plegado y reparto mapa/vista previa), por navegador.
const LAYOUT_KEY = 'geophoto.layout'
function loadLayout() {
  const narrow = typeof window !== 'undefined' && window.innerWidth < 1024
  const base = { listCollapsed: narrow, importCollapsed: narrow, split: 0.5 }
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}') }
  } catch {
    return base
  }
}

function useMediaQuery(query) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setMatch(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return match
}

export default function App() {
  const lib = usePhotoLibrary()
  const [settings, setSettings] = useState(loadSettings)
  const [selectedIds, setSelectedIds] = useState([])
  const [activeId, setActiveId] = useState(null)
  const [placingId, setPlacingId] = useState(null)
  const [editor, setEditor] = useState(null) // { id, tab }
  const [layout, setLayout] = useState(loadLayout)
  const wide = useMediaQuery('(min-width: 1024px)')
  const splitRef = useRef(null)
  const [showSettings, setShowSettings] = useState(false)
  const [showKml, setShowKml] = useState(false)
  const [storage, setStorage] = useState(null)
  const [dropActive, setDropActive] = useState(false)

  // Importación de archivos con las opciones de red actuales (proxy, plantilla).
  const importFiles = useCallback(
    (files) => lib.addFiles(files, { corsProxy: settings.corsProxy, template: settings.straboTemplate }),
    [lib, settings.corsProxy, settings.straboTemplate]
  )
  const importFilesRef = useRef(importFiles)
  importFilesRef.current = importFiles

  useEffect(() => {
    storageEstimate().then(setStorage)
  }, [lib.photos.length])

  // Soltar archivos o .zip en cualquier parte de la ventana los importa.
  useEffect(() => {
    let depth = 0
    const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files')
    const onEnter = (e) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth += 1
      setDropActive(true)
    }
    const onOver = (e) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const onLeave = (e) => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDropActive(false)
    }
    const onDrop = (e) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setDropActive(false)
      if (e.dataTransfer.files?.length) importFilesRef.current(e.dataTransfer.files)
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [lib])

  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout))
    } catch {
      /* almacenamiento no disponible: la disposición no se recuerda */
    }
  }, [layout])

  const openEditor = useCallback((id, tab = 'style') => {
    if (id) setEditor({ id, tab })
  }, [])
  const openAdjust = useCallback((id) => openEditor(id, 'image'), [openEditor])

  // Arrastre del divisor entre el mapa y la vista previa.
  const startSplit = useCallback(
    (e) => {
      e.preventDefault()
      const box = splitRef.current?.getBoundingClientRect()
      if (!box) return
      const move = (ev) => {
        const r = wide ? (ev.clientX - box.left) / box.width : (ev.clientY - box.top) / box.height
        setLayout((l) => ({ ...l, split: Math.min(0.85, Math.max(0.15, r)) }))
      }
      const up = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        document.body.style.userSelect = ''
      }
      document.body.style.userSelect = 'none'
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
    },
    [wide]
  )

  const persistSettings = useCallback((next) => {
    setSettings(next)
    saveSettings(next)
  }, [])

  const activePhoto = useMemo(
    () => lib.photos.find((p) => p.id === activeId) || null,
    [lib.photos, activeId]
  )
  const editorPhoto = useMemo(
    () => lib.photos.find((p) => p.id === editor?.id) || null,
    [lib.photos, editor]
  )
  const activeIndex = activePhoto ? lib.photos.indexOf(activePhoto) : -1
  const step = useCallback(
    (d) => {
      const next = lib.photos[activeIndex + d]
      if (next) setActiveId(next.id)
    },
    [lib.photos, activeIndex]
  )

  const toggle = useCallback((id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }, [])

  const toggleAll = useCallback((ids, on) => {
    setSelectedIds((prev) => (on ? [...new Set([...prev, ...ids])] : prev.filter((x) => !ids.includes(x))))
  }, [])

  const handlePlace = useCallback(
    (id, lat, lon) => {
      lib.updateMeta(id, { lat, lon, manualLocation: true })
      setPlacingId(null)
    },
    [lib]
  )

  const handleMove = useCallback(
    (id, lat, lon) => lib.updateMeta(id, { lat, lon, manualLocation: true }),
    [lib]
  )

  const handleDelete = useCallback(
    async (id) => {
      const p = lib.photos.find((x) => x.id === id)
      if (!p) return
      if (!window.confirm(`¿Eliminar «${p.title || p.name}» de la biblioteca local?`)) return
      await lib.remove(id)
      setSelectedIds((prev) => prev.filter((x) => x !== id))
      if (activeId === id) setActiveId(null)
    },
    [lib, activeId]
  )

  const deleteSelected = useCallback(async () => {
    if (!selectedIds.length) return
    if (!window.confirm(`¿Eliminar ${selectedIds.length} fotos de la biblioteca local?`)) return
    await lib.remove(selectedIds)
    setSelectedIds([])
  }, [lib, selectedIds])

  const saveAnnotations = useCallback(
    (id, annotations) => lib.updateMeta(id, { annotations }),
    [lib]
  )

  const exportSelection = selectedIds.length
    ? lib.photos.filter((p) => selectedIds.includes(p.id))
    : lib.photos

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b border-ink-600 bg-ink-800 px-4 py-2.5">
        <Camera size={18} className="text-sky-400" />
        <div>
          <h1 className="text-sm font-semibold text-slate-100">GeoPhoto Studio</h1>
          <p className="text-[10px] text-slate-500">
            Fotos geolocalizadas · mapa · KML/KMZ · anotación vectorial
          </p>
        </div>

        <div className="ml-auto flex items-center gap-2">
          {lib.loading && <Loader2 size={14} className="animate-spin text-slate-400" />}
          <span className="chip">{lib.photos.length} fotos</span>
          {selectedIds.length > 0 && (
            <button type="button" className="btn btn-danger" onClick={deleteSelected}>
              <Trash2 size={13} /> Eliminar ({selectedIds.length})
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={!lib.photos.length}
            onClick={() => setShowKml(true)}
          >
            <Waypoints size={13} /> Exportar KML{selectedIds.length ? ` (${selectedIds.length})` : ''}
          </button>
          <button type="button" className="btn" onClick={() => setShowSettings(true)}>
            <Settings size={13} /> Ajustes
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <SidePanel
          title="Fotos"
          icon={Images}
          badge={lib.photos.length}
          width="w-72"
          collapsed={layout.listCollapsed}
          onToggle={() => setLayout((l) => ({ ...l, listCollapsed: !l.listCollapsed }))}
        >
          <PhotoList
            photos={lib.photos}
            thumbUrls={lib.thumbUrls}
            selectedIds={selectedIds}
            activeId={activeId}
            compassPoints={settings.compassPoints}
            onToggle={toggle}
            onToggleAll={toggleAll}
            onActivate={setActiveId}
            onEdit={openEditor}
            onAdjust={openAdjust}
            onPlace={setPlacingId}
            onDelete={handleDelete}
          />
        </SidePanel>

        <SidePanel
          title="Importar y metadata"
          icon={UploadCloud}
          width="w-80"
          collapsed={layout.importCollapsed}
          onToggle={() => setLayout((l) => ({ ...l, importCollapsed: !l.importCollapsed }))}
        >
          <div className="flex flex-col gap-3 p-3">
            <ImportPanel
              onFiles={importFiles}
              onUrls={(urls, opts) => lib.addUrls(urls, { ...opts, corsProxy: settings.corsProxy })}
              corsProxy={settings.corsProxy}
              progress={lib.progress}
              onOpenSettings={() => setShowSettings(true)}
            />
            <DetailsPanel
              photo={activePhoto}
              thumbUrl={activePhoto ? lib.thumbUrls[activePhoto.id] : null}
              compassPoints={settings.compassPoints}
              onUpdateMeta={lib.updateMeta}
              onEdit={openEditor}
              onAdjust={openAdjust}
              onPlace={setPlacingId}
            />
          </div>
        </SidePanel>

        <main ref={splitRef} className={`flex min-h-0 min-w-0 flex-1 ${wide ? 'flex-row' : 'flex-col'}`}>
          <div className="min-h-0 min-w-0" style={{ flex: `${layout.split} 1 0` }}>
            <MapPanel
              photos={lib.photos}
              selectedIds={selectedIds}
              activeId={activeId}
              activePhoto={activePhoto}
              apiKey={settings.googleMapsApiKey}
              mapType={settings.mapType}
              onMapType={(mapType) => persistSettings({ ...settings, mapType })}
              placingId={placingId}
              onCancelPlacing={() => setPlacingId(null)}
              onSelect={setActiveId}
              onMove={handleMove}
              onPlace={handlePlace}
              onAdjust={openAdjust}
            />
          </div>
          <div
            role="separator"
            aria-orientation={wide ? 'vertical' : 'horizontal'}
            title="Arrastra para cambiar el tamaño · doble clic = mitad y mitad"
            onPointerDown={startSplit}
            onDoubleClick={() => setLayout((l) => ({ ...l, split: 0.5 }))}
            className={`shrink-0 bg-ink-600 transition hover:bg-sky-600 ${
              wide ? 'w-1.5 cursor-col-resize' : 'h-1.5 cursor-row-resize'
            }`}
          />
          <div className="min-h-0 min-w-0" style={{ flex: `${1 - layout.split} 1 0` }}>
            <PreviewPanel
              photo={activePhoto}
              index={activeIndex}
              total={lib.photos.length}
              thumbUrl={activePhoto ? lib.thumbUrls[activePhoto.id] : null}
              getFull={lib.getFull}
              getAnnotated={lib.getAnnotated}
              onPrev={() => step(-1)}
              onNext={() => step(1)}
              onEdit={() => openEditor(activeId)}
              onAdjust={() => openAdjust(activeId)}
            />
          </div>
        </main>
      </div>

      {dropActive && (
        <div className="pointer-events-none fixed inset-0 z-[120] flex items-center justify-center bg-ink-900/80 backdrop-blur-sm">
          <div className="rounded-2xl border-2 border-dashed border-sky-500 bg-ink-800/90 px-10 py-8 text-center">
            <Upload size={34} className="mx-auto mb-2 text-sky-400" />
            <p className="text-sm font-semibold text-slate-100">Suelta para importar</p>
            <p className="mt-1 text-xs text-slate-400">
              Fotos sueltas, carpetas o un .zip descargado de Google Photos
            </p>
          </div>
        </div>
      )}

      <SettingsModal
        open={showSettings}
        settings={settings}
        storage={storage}
        onClose={() => setShowSettings(false)}
        onSave={persistSettings}
      />

      <KmlExportModal
        open={showKml}
        photos={exportSelection}
        compassPoints={settings.compassPoints}
        defaultFov={settings.defaultFov}
        onClose={() => setShowKml(false)}
        getFull={lib.getFull}
        getThumb={lib.getThumb}
        getAnnotated={lib.getAnnotated}
      />

      {editorPhoto && (
        <EditorModal
          key={editorPhoto.id}
          photo={editorPhoto}
          initialTab={editor.tab}
          settings={settings}
          getFull={lib.getFull}
          onSaveAnnotations={saveAnnotations}
          onSaveAnnotatedRender={lib.saveAnnotatedRender}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  )
}
