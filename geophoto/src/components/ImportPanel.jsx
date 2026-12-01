import { useRef, useState } from 'react'
import { AlertTriangle, FileArchive, FileText, FolderUp, Link2, Loader2, Upload } from 'lucide-react'

/** Separa un texto pegado en URLs individuales. */
function parsePastedUrls(text) {
  return (text || '')
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter((s) => /^https?:\/\//i.test(s))
}

export default function ImportPanel({ onFiles, onUrls, corsProxy, progress, onOpenSettings }) {
  const fileRef = useRef(null)
  const linkedRef = useRef(null)
  const folderRef = useRef(null)
  const [dragging, setDragging] = useState(false)
  const [tab, setTab] = useState('local')
  const [pasted, setPasted] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  const runImport = async (files) => {
    setMsg(null)
    const res = await onFiles(files)
    if (!res) return
    const { added = [], errors = [], sidecarGeo = 0, linkedFound = 0 } = res
    if (!added.length && !errors.length) return
    setMsg({
      kind: errors.length ? (added.length ? 'warn' : 'error') : 'ok',
      text:
        (linkedFound ? `${linkedFound} fotos referenciadas en el archivo. ` : '') +
        `${added.length} fotos importadas` +
        (sidecarGeo ? `, ${sidecarGeo} con coordenadas recuperadas del .json de Google` : '') +
        (errors.length ? `, ${errors.length} con error` : '') +
        '.',
      detail: errors.slice(0, 4).join('\n'),
    })
  }

  const handleDrop = (e) => {
    e.preventDefault()
    setDragging(false)
    if (e.dataTransfer.files?.length) runImport(e.dataTransfer.files)
  }

  const importPasted = async () => {
    const urls = parsePastedUrls(pasted)
    if (!urls.length) {
      setMsg({ kind: 'error', text: 'No se detectaron URLs válidas.' })
      return
    }
    setBusy(true)
    setMsg(null)
    try {
      const { added, errors } = await onUrls(urls, { origin: 'url' })
      setMsg({
        kind: errors.length ? 'warn' : 'ok',
        text: `${added.length} importadas${errors.length ? `, ${errors.length} con error` : ''}.`,
        detail: errors.slice(0, 4).join('\n'),
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card p-3">
      <div className="mb-3 flex flex-wrap gap-1 text-xs">
        {[
          ['local', 'Desde el PC'],
          ['linked', 'StraboSpot / archivo'],
          ['urls', 'URLs'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-md px-2.5 py-1.5 transition ${
              tab === id ? 'bg-sky-600 text-white' : 'text-slate-300 hover:bg-ink-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'local' && (
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center transition ${
            dragging ? 'border-sky-500 bg-sky-950/40' : 'border-ink-500 bg-ink-900/40'
          }`}
        >
          <Upload size={22} className="text-slate-400" />
          <p className="text-xs text-slate-400">
            Arrastra fotos o un <b className="text-slate-200">.zip</b> aquí. Se lee el EXIF (GPS,
            rumbo, focal) al importarlas.
          </p>
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary" onClick={() => fileRef.current?.click()}>
              <Upload size={13} /> Elegir archivos
            </button>
            <button type="button" className="btn" onClick={() => folderRef.current?.click()}>
              <FolderUp size={13} /> Carpeta
            </button>
          </div>
          <div className="flex items-start gap-2 rounded-md border border-sky-800/60 bg-sky-950/40 p-2 text-left text-[11px] leading-relaxed text-sky-200">
            <FileArchive size={14} className="mt-0.5 shrink-0" />
            <div>
              <b>Fotos descargadas de Google Photos o Takeout:</b> suelta el <code>.zip</code> aquí tal
              cual. Si las fotos vienen sin EXIF, se leen las coordenadas del <code>.json</code> que
              Google incluye junto a cada una.
            </div>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,.zip,application/zip,.json,.geojson,.kml,.kmz,.csv,.tsv,.txt"
            multiple
            className="hidden"
            onChange={(e) => {
              runImport(e.target.files)
              e.target.value = ''
            }}
          />
          <input
            ref={folderRef}
            type="file"
            webkitdirectory=""
            directory=""
            multiple
            className="hidden"
            onChange={(e) => {
              runImport(e.target.files)
              e.target.value = ''
            }}
          />
        </div>
      )}

      {tab === 'linked' && (
        <div className="space-y-2">
          <button type="button" className="btn btn-primary w-full justify-center" onClick={() => linkedRef.current?.click()}>
            <FileText size={13} /> Elegir archivo (.json, .geojson, .kml, .kmz, .csv, .txt)
          </button>
          <input
            ref={linkedRef}
            type="file"
            accept=".json,.geojson,.kml,.kmz,.csv,.tsv,.txt,application/json,application/geo+json,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz,text/csv,text/plain"
            multiple
            className="hidden"
            onChange={(e) => {
              runImport(e.target.files)
              e.target.value = ''
            }}
          />
          <div className="rounded-md border border-ink-600 bg-ink-900/50 p-2 text-[11px] leading-relaxed text-slate-400">
            Importa fotos <b className="text-slate-200">referenciadas</b> por un archivo de texto: se
            descarga cada imagen y, si no trae GPS en el EXIF, se ubica con las coordenadas del
            archivo (el spot de StraboSpot, el placemark del KML o las columnas lat/lon del CSV).
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              <li><b>GeoJSON/JSON</b> (StraboSpot): toma <code>properties.images</code> de cada spot; si solo hay ids, usa la plantilla de Ajustes.</li>
              <li><b>KMZ</b>: usa las imágenes empaquetadas dentro del archivo (sin descargas).</li>
              <li><b>KML</b>: las <code>&lt;img src&gt;</code> y enlaces a imágenes de cada globo.</li>
              <li><b>CSV/TXT</b>: cualquier columna con URLs, o una URL por línea; columnas lat/lon opcionales.</li>
            </ul>
          </div>
          <div className="flex items-start gap-2 rounded-md border border-amber-700/50 bg-amber-950/40 p-2 text-[11px] leading-relaxed text-amber-200">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <div>
              Las imágenes de proyectos privados de StraboSpot requieren iniciar sesión y el servidor
              puede no permitir descargas desde el navegador (CORS): en ese caso configura un proxy en
              Ajustes o usa el <b>KMZ</b>, que trae las fotos dentro.
              {!corsProxy && (
                <button type="button" className="btn btn-ghost ml-1 py-0" onClick={onOpenSettings}>
                  Ajustes
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'urls' && (
        <div className="space-y-2">
          <label className="label">Una URL por línea</label>
          <textarea
            className="input h-24 resize-y font-mono"
            placeholder={'https://ejemplo.com/foto1.jpg\nhttps://ejemplo.com/foto2.jpg'}
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
          />
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] text-slate-500">
              Si el servidor bloquea la descarga (CORS), configura un proxy en Ajustes.
            </p>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={importPasted}>
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Link2 size={13} />}
              Importar
            </button>
          </div>
        </div>
      )}

      {progress && (
        <div className="mt-2 text-[11px] text-sky-300">
          <Loader2 size={11} className="mr-1 inline animate-spin" />
          {progress.done + 1}/{progress.total} — {progress.label}
        </div>
      )}
      {msg && (
        <div
          className={`mt-2 whitespace-pre-wrap rounded-md px-2 py-1.5 text-[11px] ${
            msg.kind === 'error'
              ? 'bg-rose-950/60 text-rose-200'
              : msg.kind === 'warn'
                ? 'bg-amber-950/60 text-amber-200'
                : 'bg-emerald-950/60 text-emerald-200'
          }`}
        >
          {msg.text}
          {msg.detail ? `\n${msg.detail}` : ''}
        </div>
      )}
    </div>
  )
}
