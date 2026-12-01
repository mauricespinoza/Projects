// Importación desde archivos que *referencian* fotos en vez de contenerlas:
// exportaciones de StraboSpot (JSON/GeoJSON, KML/KMZ, CSV/TXT), o cualquier
// tabla/lista con URLs de imágenes y, opcionalmente, coordenadas.
//
// Cada entrada devuelta tiene { name, url | getBlob, lat, lon, altitude, takenAt,
// title, description }. Las coordenadas del archivo se usan solo si la foto no
// trae GPS en su EXIF.

import JSZip from 'jszip'

export const DEFAULT_STRABO_TEMPLATE = 'https://strabospot.org/db/image/{id}'

const LINKED_RE = /\.(json|geojson|kml|kmz|csv|tsv|txt)$/i
const IMG_EXT_RE = /\.(jpe?g|png|tiff?|webp|gif|bmp|heic|heif)(\?|#|$)/i
const URL_RE = /https?:\/\/[^\s"'<>]+/gi

export function isLinkedFile(file) {
  return LINKED_RE.test(file?.name || '')
}

const num = (v) => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : Number(v)
  return Number.isFinite(n) ? n : null
}

function validLatLon(lat, lon) {
  return lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0)
}

function fileNameFromUrl(url, fallback) {
  try {
    const last = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || '')
    if (last) return IMG_EXT_RE.test(last) ? last : `${last}.jpg`
  } catch {
    /* URL inválida */
  }
  return fallback
}

/** Centroide simple de cualquier geometría GeoJSON. */
function centroid(geom) {
  if (!geom) return null
  const pts = []
  const walk = (c) => {
    if (!Array.isArray(c)) return
    if (typeof c[0] === 'number') pts.push(c)
    else c.forEach(walk)
  }
  if (geom.type === 'GeometryCollection') geom.geometries?.forEach((g) => walk(g.coordinates))
  else walk(geom.coordinates)
  if (!pts.length) return null
  const lon = pts.reduce((a, p) => a + p[0], 0) / pts.length
  const lat = pts.reduce((a, p) => a + p[1], 0) / pts.length
  const alt = pts[0].length > 2 ? num(pts[0][2]) : null
  return validLatLon(lat, lon) ? { lat, lon, altitude: alt } : null
}

// --- GeoJSON / JSON de StraboSpot ---------------------------------------------

function imageUrlFrom(img, template) {
  if (typeof img === 'string') return /^https?:\/\//i.test(img) ? img : template.replace('{id}', img)
  if (!img || typeof img !== 'object') return null
  for (const k of ['url', 'src', 'href', 'uri', 'link', 'image_url', 'imageUrl']) {
    if (typeof img[k] === 'string' && /^https?:\/\//i.test(img[k])) return img[k]
  }
  if (img.id != null) return template.replace('{id}', String(img.id))
  if (typeof img.self === 'string' && /^https?:\/\//i.test(img.self)) return img.self
  return null
}

function parseJson(text, template) {
  const data = JSON.parse(text)
  const items = []
  const seenFeatures = new Set()

  const fromFeature = (f) => {
    if (seenFeatures.has(f)) return
    seenFeatures.add(f)
    const props = f.properties || {}
    const pos = centroid(f.geometry)
    const spotName = props.name || props.Name || props.title || ''
    const notes = props.notes || props.description || ''
    const takenAt = props.date || props.time || props.modified_timestamp || null
    const images = Array.isArray(props.images) ? props.images : []
    const urls = images.map((img) => ({ img, url: imageUrlFrom(img, template) })).filter((x) => x.url)
    // Además, cualquier propiedad de texto que sea una URL de imagen.
    Object.values(props).forEach((v) => {
      if (typeof v === 'string' && /^https?:\/\//i.test(v) && IMG_EXT_RE.test(v)) urls.push({ img: null, url: v })
    })
    urls.forEach(({ img, url }, i) => {
      const caption = (img && typeof img === 'object' && (img.caption || img.title)) || ''
      items.push({
        url,
        name: fileNameFromUrl(url, `${spotName || 'spot'}_${i + 1}.jpg`),
        title: [spotName, caption].filter(Boolean).join(' · ') || '',
        description: [caption && caption !== spotName ? caption : '', notes].filter(Boolean).join('\n'),
        takenAt: toIso(takenAt),
        ...(pos || {}),
      })
    })
  }

  // Recorre todo el JSON: sirve para FeatureCollection, listas de spots o
  // estructuras anidadas de proyecto/dataset.
  const walk = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 12) return
    if (Array.isArray(node)) {
      node.forEach((n) => walk(n, depth + 1))
      return
    }
    if (node.type === 'Feature' || (node.geometry && node.properties)) {
      fromFeature(node)
      return
    }
    Object.values(node).forEach((v) => walk(v, depth + 1))
  }
  walk(data)
  return items
}

function toIso(v) {
  if (!v) return null
  const d = typeof v === 'number' ? new Date(v > 1e12 ? v : v * 1000) : new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

// --- KML / KMZ ----------------------------------------------------------------

function parseKml(text, zip = null) {
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('El KML no es XML válido.')
  const items = []
  const placemarks = [...doc.getElementsByTagNameNS('*', 'Placemark')]
  placemarks.forEach((pm, pi) => {
    const get = (tag) => pm.getElementsByTagNameNS('*', tag)[0]?.textContent?.trim() || ''
    const name = get('name')
    const descHtml = get('description')
    const coordsText = get('coordinates')
    let pos = null
    if (coordsText) {
      const pts = coordsText.split(/\s+/).filter(Boolean).map((t) => t.split(',').map(Number))
      pos = centroid({ type: 'LineString', coordinates: pts })
    }
    const refs = new Set()
    // <img src> y <a href> del globo, ExtendedData y cualquier URL suelta.
    const html = new DOMParser().parseFromString(descHtml, 'text/html')
    html.querySelectorAll('img[src]').forEach((el) => refs.add(el.getAttribute('src')))
    html.querySelectorAll('a[href]').forEach((el) => {
      const h = el.getAttribute('href')
      if (IMG_EXT_RE.test(h)) refs.add(h)
    })
    ;[...pm.getElementsByTagNameNS('*', 'value')].forEach((v) => {
      const t = v.textContent.trim()
      if (/^https?:\/\//i.test(t) && IMG_EXT_RE.test(t)) refs.add(t)
    })
    const plain = html.body?.textContent || ''
    ;[...refs].forEach((ref, i) => {
      if (!ref) return
      const base = {
        name: `${name || `placemark_${pi + 1}`}_${i + 1}.jpg`,
        title: name,
        description: plain.trim().slice(0, 2000),
        ...(pos || {}),
      }
      if (/^https?:\/\//i.test(ref)) {
        items.push({ ...base, url: ref, name: fileNameFromUrl(ref, base.name) })
      } else if (zip) {
        const path = decodeURIComponent(ref.replace(/^\.?\//, ''))
        const entry = zip.file(path) || zip.file(Object.keys(zip.files).find((k) => k.endsWith(path)) || '')
        if (entry) {
          items.push({
            ...base,
            name: path.split('/').pop(),
            getBlob: async () => {
              const b = await entry.async('blob')
              return new Blob([b], { type: mimeFor(path) })
            },
          })
        }
      }
    })
  })
  return items
}

function mimeFor(name) {
  const ext = (name.split('.').pop() || '').toLowerCase()
  if (ext === 'png') return 'image/png'
  if (ext === 'webp') return 'image/webp'
  if (ext === 'gif') return 'image/gif'
  if (ext === 'tif' || ext === 'tiff') return 'image/tiff'
  return 'image/jpeg'
}

// --- CSV / TSV / TXT ----------------------------------------------------------

const COLS = {
  lat: /^(lat|latitude|latitud|y|lat_dd|gps_lat)$/i,
  lon: /^(lon|lng|long|longitude|longitud|x|lon_dd|gps_lon)$/i,
  alt: /^(alt|altitude|altitud|elevation|elev|z)$/i,
  name: /^(name|nombre|spot|spot_name|title|titulo|título)$/i,
  desc: /^(notes|description|descripcion|descripción|caption|comment)$/i,
  date: /^(date|fecha|time|datetime|timestamp)$/i,
  imageId: /^(image_?id|images?|image_ids|foto_?id)$/i,
}

function splitRow(line, delim) {
  const out = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"'
        i++
      } else q = !q
    } else if (c === delim && !q) {
      out.push(cur)
      cur = ''
    } else cur += c
  }
  out.push(cur)
  return out.map((s) => s.trim())
}

function parseDelimited(text, template) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim())
  if (!lines.length) return []
  const delim = ['\t', ';', ','].reduce((best, d) =>
    lines[0].split(d).length > lines[0].split(best).length ? d : best
  , ',')
  const head = splitRow(lines[0], delim)
  const idx = Object.fromEntries(Object.entries(COLS).map(([k, re]) => [k, head.findIndex((h) => re.test(h))]))
  const hasHeader = Object.values(idx).some((i) => i >= 0) || head.every((h) => !/^https?:\/\//i.test(h))
  const rows = (hasHeader ? lines.slice(1) : lines).map((l) => splitRow(l, delim))

  const items = []
  rows.forEach((cells, r) => {
    const val = (k) => (idx[k] >= 0 ? cells[idx[k]] : '')
    let lat = num(val('lat'))
    let lon = num(val('lon'))
    if (!validLatLon(lat, lon)) {
      lat = null
      lon = null
    }
    const urls = []
    cells.forEach((c) => (c.match(URL_RE) || []).forEach((u) => urls.push(u)))
    if (!urls.length && val('imageId')) {
      val('imageId')
        .split(/[\s|;,]+/)
        .filter(Boolean)
        .forEach((id) => urls.push(template.replace('{id}', id)))
    }
    const name = val('name')
    urls.forEach((url, i) =>
      items.push({
        url,
        name: fileNameFromUrl(url, `${name || `fila_${r + 1}`}_${i + 1}.jpg`),
        title: name,
        description: val('desc'),
        takenAt: toIso(val('date')),
        lat,
        lon,
        altitude: num(val('alt')),
      })
    )
  })
  return items
}

// --- Punto de entrada -----------------------------------------------------------

/**
 * Lee un archivo vinculado y devuelve las fotos que referencia.
 * `template` construye la URL a partir de un id de imagen (StraboSpot).
 */
export async function parseLinkedFile(file, { template = DEFAULT_STRABO_TEMPLATE } = {}) {
  const name = file.name || ''
  let items = []
  if (/\.kmz$/i.test(name)) {
    const zip = await JSZip.loadAsync(file)
    const kmlName = Object.keys(zip.files).find((k) => /\.kml$/i.test(k))
    if (!kmlName) throw new Error('El KMZ no contiene ningún .kml.')
    items = parseKml(await zip.file(kmlName).async('text'), zip)
  } else {
    const text = await file.text()
    if (/\.kml$/i.test(name)) items = parseKml(text)
    else if (/\.(geo)?json$/i.test(name)) items = parseJson(text, template)
    else items = parseDelimited(text, template)
  }
  // Sin duplicados (la misma foto referenciada dos veces).
  const seen = new Set()
  return items.filter((it) => {
    const key = it.url || `${it.name}|${it.lat}|${it.lon}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
