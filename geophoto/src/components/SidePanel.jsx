import { ChevronsLeft, ChevronsRight } from 'lucide-react'

/**
 * Panel lateral colapsable. Plegado queda como una franja estrecha con el
 * icono y el título en vertical; un clic en cualquier parte lo despliega.
 */
export default function SidePanel({ title, icon: Icon, collapsed, onToggle, width = 'w-80', badge, children }) {
  if (collapsed) {
    return (
      <button
        type="button"
        onClick={onToggle}
        title={`Mostrar ${title.toLowerCase()}`}
        className="flex w-9 shrink-0 flex-col items-center gap-2 border-r border-ink-600 bg-ink-800 py-2 text-slate-400 transition hover:bg-ink-700 hover:text-slate-100"
      >
        <ChevronsRight size={14} />
        {Icon && <Icon size={15} className="text-sky-400" />}
        {badge != null && <span className="chip px-1.5">{badge}</span>}
        <span className="text-[11px] font-medium tracking-wide [writing-mode:vertical-rl]">{title}</span>
      </button>
    )
  }
  return (
    <aside className={`flex ${width} min-w-0 shrink-0 flex-col border-r border-ink-600 bg-ink-900`}>
      <div className="flex items-center gap-2 border-b border-ink-600 bg-ink-800 px-2.5 py-1.5">
        {Icon && <Icon size={13} className="text-sky-400" />}
        <span className="text-xs font-semibold text-slate-200">{title}</span>
        {badge != null && <span className="chip">{badge}</span>}
        <button
          type="button"
          onClick={onToggle}
          title="Plegar panel"
          className="ml-auto flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-ink-600 hover:text-slate-100"
        >
          <ChevronsLeft size={14} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </aside>
  )
}
