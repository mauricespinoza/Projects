// Bandeja de Claude: tareas que la rutina "Revisión de prioridades" deja en
// un archivo JSON de un repositorio PRIVADO de GitHub (separado de este
// repositorio, que es público). La app solo LEE ese archivo; nunca escribe en
// él, y la rutina nunca escribe en los datos de la app: cada ítem entra como
// tarea únicamente cuando el usuario lo acepta.
//
// Configuración por dispositivo en localStorage (igual que Supabase y Google
// Calendar): repo "dueño/nombre", ruta del archivo y una clave (token) de
// GitHub fine-grained con permiso SOLO de lectura de contenidos sobre ese
// repositorio. La clave nunca se guarda en app:meta, para que no viaje a la
// nube ni a los respaldos JSON.
//
// Formato del archivo (schemaVersion 1):
// {
//   "schemaVersion": 1,
//   "generatedAt": "2026-12-22T10:55:00Z",
//   "items": [{
//     "id": "rev-20261222-...",        // estable entre corridas: evita duplicados
//     "name": "Enviar pauta a Osvaldo",
//     "description": "",
//     "important": true, "urgent": true, // cuadrante de Eisenhower
//     "deadline": "2026-12-23" | null,   // YYYY-MM-DD
//     "startDate": "2026-12-22" | null,  // para la barra del Gantt
//     "project": "Nombre del proyecto" | null, // se asocia por nombre exacto (sin mayúsculas)
//     "activity": "Actividad" | null,    // fila del Gantt dentro del proyecto
//     "origin": "Correo de Osvaldo, 21 dic", // de dónde salió (texto libre)
//     "addToCalendar": false,            // sugerencia de la revisión (solo informativa)
//     "createdAt": "2026-12-22T10:55:00Z"
//   }]
// }

const CONFIG_KEY = 'claude-inbox-config'
export const DEFAULT_INBOX_PATH = 'inbox.json'
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const REPO_RE = /^[\w.-]+\/[\w.-]+$/

export function getInboxConfig() {
  try {
    return JSON.parse(localStorage.getItem(CONFIG_KEY)) ?? null
  } catch {
    return null
  }
}

export function saveInboxConfig({ repo, path, token }) {
  localStorage.setItem(
    CONFIG_KEY,
    JSON.stringify({ repo: repo.trim(), path: (path || DEFAULT_INBOX_PATH).trim(), token: token.trim() }),
  )
}

export function clearInboxConfig() {
  localStorage.removeItem(CONFIG_KEY)
}

export function isValidRepo(repo) {
  return REPO_RE.test((repo ?? '').trim())
}

const dateOrNull = (v) => (typeof v === 'string' && DATE_RE.test(v) ? v : null)
const textOr = (v, fallback = '') => (typeof v === 'string' ? v.trim() : fallback)

// Validación estricta pero tolerante por ítem: un ítem malformado se descarta
// sin invalidar el resto del archivo.
export function parseInbox(rawText) {
  let parsed
  try {
    parsed = JSON.parse(rawText)
  } catch {
    return { ok: false, error: 'El archivo de la bandeja no es JSON válido.' }
  }
  if (!parsed || !Array.isArray(parsed.items)) {
    return { ok: false, error: 'El archivo de la bandeja no tiene la lista "items".' }
  }

  const items = parsed.items
    .filter((it) => it && typeof it.id === 'string' && it.id.trim() && typeof it.name === 'string' && it.name.trim())
    .map((it) => ({
      id: it.id.trim(),
      name: it.name.trim(),
      description: textOr(it.description),
      important: !!it.important,
      urgent: !!it.urgent,
      deadline: dateOrNull(it.deadline),
      startDate: dateOrNull(it.startDate),
      project: textOr(it.project) || null,
      activity: textOr(it.activity) || null,
      origin: textOr(it.origin),
      addToCalendar: !!it.addToCalendar,
      createdAt: textOr(it.createdAt) || null,
    }))

  return { ok: true, generatedAt: textOr(parsed.generatedAt) || null, items }
}

export async function fetchInbox(config) {
  if (!config || !isValidRepo(config.repo) || !config.token) {
    throw new Error('Configura primero el repositorio y la clave de GitHub.')
  }
  const path = (config.path || DEFAULT_INBOX_PATH).split('/').map(encodeURIComponent).join('/')
  const res = await fetch(`https://api.github.com/repos/${config.repo}/contents/${path}`, {
    headers: {
      Authorization: `Bearer ${config.token}`,
      Accept: 'application/vnd.github.raw+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    cache: 'no-store',
  })
  if (res.status === 401) throw new Error('GitHub rechazó la clave: revisa que no haya expirado.')
  if (res.status === 403) throw new Error('La clave no tiene permiso de lectura sobre ese repositorio.')
  if (res.status === 404) throw new Error('No encontré el repositorio o el archivo de la bandeja.')
  if (!res.ok) throw new Error(`GitHub respondió ${res.status}.`)
  return parseInbox(await res.text())
}

// Ítems que aún no se aceptaron ni descartaron en este conjunto de datos.
export function pendingInboxItems(items, tasks, handledIds) {
  const handled = new Set(handledIds ?? [])
  for (const t of tasks) if (t.source?.externalId) handled.add(t.source.externalId)
  return items.filter((it) => !handled.has(it.id))
}

// Proyecto por nombre (sin distinguir mayúsculas ni espacios extremos), solo
// entre proyectos activos. Sin coincidencia, la tarea queda suelta.
export function matchProject(item, projects) {
  if (!item.project) return null
  const target = item.project.toLowerCase()
  return projects.find((p) => !p.archived && p.name.trim().toLowerCase() === target) ?? null
}

// Campos de la tarea nueva (se pasan como overrides de emptyTask).
export function inboxItemToTask(item, projects) {
  const project = matchProject(item, projects)
  return {
    name: item.name,
    description: item.description,
    important: item.important,
    urgent: item.urgent,
    deadline: item.deadline,
    startDate: item.startDate,
    projectId: project?.id ?? null,
    activity: project ? item.activity : null,
    source: { kind: 'claude-inbox', externalId: item.id, origin: item.origin },
  }
}
