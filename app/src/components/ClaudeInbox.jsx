import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, ChevronUp, Inbox, Loader2, RefreshCw, Settings, X } from 'lucide-react'
import {
  DEFAULT_INBOX_PATH,
  clearInboxConfig,
  fetchInbox,
  getInboxConfig,
  inboxItemToTask,
  isValidRepo,
  matchProject,
  pendingInboxItems,
  saveInboxConfig,
} from '../claudeInbox.js'
import { QUADRANTS, formatDateOnly, quadrantOf } from '../model.js'

// Panel sobre la matriz de Eisenhower con las tareas que dejó la rutina
// "Revisión de prioridades". Nada entra a los datos de la app sin que el
// usuario presione "Agregar" (o "Agregar todas").
export function ClaudeInbox({ tasks, projects, handledIds, dispatchAndPersist }) {
  const [config, setConfig] = useState(getInboxConfig)
  const [showSettings, setShowSettings] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [items, setItems] = useState([])
  const [generatedAt, setGeneratedAt] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const refresh = useCallback(async () => {
    if (!config) return
    setLoading(true)
    setError(null)
    try {
      const result = await fetchInbox(config)
      if (!result.ok) throw new Error(result.error)
      setItems(result.items)
      setGeneratedAt(result.generatedAt)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [config])

  useEffect(() => {
    refresh()
  }, [refresh])

  const pending = useMemo(() => {
    const list = pendingInboxItems(items, tasks, handledIds)
    const rank = (it) => QUADRANTS.indexOf(quadrantOf(it))
    return [...list].sort((a, b) => rank(a) - rank(b) || (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999'))
  }, [items, tasks, handledIds])

  // Una sola acción para uno o varios ítems: dispatchAndPersist calcula el
  // siguiente estado desde el render actual, así que no se encadenan llamadas.
  const accept = (list) =>
    dispatchAndPersist(
      {
        type: 'ACCEPT_INBOX_ITEMS',
        payload: { items: list.map((item) => ({ externalId: item.id, overrides: inboxItemToTask(item, projects) })) },
      },
      ['tasks', 'projects', 'meta'],
    )

  const dismiss = (ids) => dispatchAndPersist({ type: 'DISMISS_INBOX_ITEMS', payload: { ids } }, ['meta'])

  if (!config && !showSettings) {
    return (
      <div className="mb-4 flex items-center justify-between rounded-lg border border-dashed border-violet-300 bg-violet-50/50 px-3 py-2 text-xs text-violet-900">
        <span className="flex items-center gap-1.5">
          <Inbox size={14} /> Bandeja de Claude: conecta el repositorio donde la revisión deja tus tareas.
        </span>
        <button
          type="button"
          onClick={() => setShowSettings(true)}
          className="rounded-md bg-violet-600 px-2.5 py-1 font-medium text-white hover:bg-violet-700"
        >
          Configurar
        </button>
      </div>
    )
  }

  return (
    <section className="mb-4 rounded-lg border border-violet-200 bg-white">
      <header className="flex items-center justify-between gap-2 border-b border-violet-100 px-3 py-2">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="flex items-center gap-1.5 text-sm font-semibold text-violet-900"
        >
          <Inbox size={15} />
          Bandeja de Claude
          {pending.length > 0 && (
            <span className="rounded-full bg-violet-600 px-1.5 text-xs font-medium text-white">{pending.length}</span>
          )}
          {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </button>
        <div className="flex items-center gap-1">
          {generatedAt && (
            <span className="hidden text-[11px] text-gray-400 sm:inline">
              revisión: {new Date(generatedAt).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })}
            </span>
          )}
          <button type="button" onClick={refresh} title="Actualizar" className="rounded p-1 text-gray-500 hover:bg-gray-100">
            {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          </button>
          <button
            type="button"
            onClick={() => setShowSettings((s) => !s)}
            title="Configurar la bandeja"
            className="rounded p-1 text-gray-500 hover:bg-gray-100"
          >
            <Settings size={14} />
          </button>
        </div>
      </header>

      {showSettings && (
        <InboxSettings
          config={config}
          onSave={(next) => {
            saveInboxConfig(next)
            setConfig(getInboxConfig())
            setShowSettings(false)
          }}
          onClear={() => {
            clearInboxConfig()
            setConfig(null)
            setItems([])
            setShowSettings(false)
          }}
          onCancel={() => setShowSettings(false)}
        />
      )}

      {!collapsed && config && (
        <div className="px-3 py-2">
          {error && <p className="mb-2 text-xs text-red-600">{error}</p>}
          {!error && pending.length === 0 && !loading && (
            <p className="text-xs text-gray-400">No hay tareas nuevas de la revisión.</p>
          )}
          {pending.length > 0 && (
            <>
              <ul className="divide-y divide-gray-100">
                {pending.map((item) => {
                  const q = quadrantOf(item)
                  const project = matchProject(item, projects)
                  return (
                    <li key={item.id} className="flex items-start justify-between gap-2 py-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-900">{item.name}</p>
                        {item.description && <p className="text-xs text-gray-600">{item.description}</p>}
                        <p className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-gray-500">
                          <span className={`rounded border px-1 ${q.classes.header}`}>{q.subtitle}</span>
                          {item.deadline && <span>vence {formatDateOnly(item.deadline)}</span>}
                          {item.project && (
                            <span title={project ? '' : 'No hay un proyecto activo con ese nombre: entrará como tarea suelta'}>
                              {project ? project.name : `${item.project} (sin proyecto)`}
                              {project && item.activity ? ` · ${item.activity}` : ''}
                            </span>
                          )}
                          {item.addToCalendar && <span>· sugerida para el calendario</span>}
                          {item.origin && <span className="italic">{item.origin}</span>}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => accept([item])}
                          title="Agregar como tarea"
                          className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-2 py-1 text-xs font-medium text-white hover:bg-violet-700"
                        >
                          <Check size={12} /> Agregar
                        </button>
                        <button
                          type="button"
                          onClick={() => dismiss([item.id])}
                          title="Descartar"
                          className="rounded-md border border-gray-300 p-1 text-gray-500 hover:bg-gray-100"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
              {pending.length > 1 && (
                <div className="mt-2 flex justify-end gap-2 text-xs">
                  <button type="button" onClick={() => dismiss(pending.map((i) => i.id))} className="text-gray-500 hover:underline">
                    Descartar todas
                  </button>
                  <button type="button" onClick={() => accept(pending)} className="font-medium text-violet-700 hover:underline">
                    Agregar todas
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  )
}

function InboxSettings({ config, onSave, onClear, onCancel }) {
  const [repo, setRepo] = useState(config?.repo ?? '')
  const [path, setPath] = useState(config?.path ?? DEFAULT_INBOX_PATH)
  const [token, setToken] = useState('')
  const canSave = isValidRepo(repo) && (token.trim() || config?.token)

  return (
    <div className="space-y-2 border-b border-violet-100 bg-violet-50/40 px-3 py-3 text-xs text-gray-700">
      <p>
        La revisión deja tus tareas en un archivo de un repositorio <strong>privado</strong> de GitHub. Crea en GitHub
        una clave <em>fine-grained</em> con acceso solo a ese repositorio y permiso <em>Contents: Read-only</em>. Se
        guarda únicamente en este dispositivo.
      </p>
      <label className="block">
        Repositorio (dueño/nombre)
        <input
          value={repo}
          onChange={(e) => setRepo(e.target.value)}
          placeholder="mauricespinoza/gestor-academico-datos"
          className="mt-0.5 w-full rounded border border-gray-300 px-2 py-1"
        />
      </label>
      <label className="block">
        Archivo
        <input value={path} onChange={(e) => setPath(e.target.value)} className="mt-0.5 w-full rounded border border-gray-300 px-2 py-1" />
      </label>
      <label className="block">
        Clave de GitHub (solo lectura){config?.token ? ' — deja vacío para conservar la actual' : ''}
        <input
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          autoComplete="off"
          className="mt-0.5 w-full rounded border border-gray-300 px-2 py-1"
        />
      </label>
      <div className="flex justify-between">
        {config ? (
          <button type="button" onClick={onClear} className="text-red-600 hover:underline">
            Desconectar
          </button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="rounded-md border border-gray-300 px-2.5 py-1 hover:bg-gray-100">
            Cancelar
          </button>
          <button
            type="button"
            disabled={!canSave}
            onClick={() => onSave({ repo, path, token: token.trim() || config.token })}
            className="rounded-md bg-violet-600 px-2.5 py-1 font-medium text-white hover:bg-violet-700 disabled:opacity-40"
          >
            Guardar
          </button>
        </div>
      </div>
    </div>
  )
}
