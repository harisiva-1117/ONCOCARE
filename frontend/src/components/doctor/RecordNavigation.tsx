import type { ReactNode } from 'react'

export interface RecordTab {
  id: string
  label: string
  icon: ReactNode
  /** Real record count from the API; `null` while unknown. */
  count?: number | null
  to?: string
}

/**
 * Record switcher for the patient page.
 *
 * Tabs either swap the panel below (when `to` is absent) or navigate to the
 * full filtered list. The list is exposed as a tablist so arrow-key and
 * Home/End navigation work, which a row of plain buttons would not give.
 */
export function RecordNavigation({
  tabs,
  activeId,
  onSelect,
  label = 'Patient records',
}: {
  tabs: RecordTab[]
  activeId: string
  onSelect: (id: string) => void
  label?: string
}) {
  function onKeyDown(event: React.KeyboardEvent) {
    const currentIndex = tabs.findIndex((tab) => tab.id === activeId)
    if (currentIndex < 0) return

    let nextIndex: number | null = null
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % tabs.length
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = tabs.length - 1
    }

    if (nextIndex === null) return
    const next = tabs[nextIndex]
    if (!next) return
    event.preventDefault()
    onSelect(next.id)
    // Move focus with the selection so the keyboard user stays on the active tab.
    document.getElementById(`record-tab-${next.id}`)?.focus()
  }

  return (
    <div className="record-tabs" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map((tab) => {
        const isActive = tab.id === activeId
        return (
          <button
            key={tab.id}
            id={`record-tab-${tab.id}`}
            type="button"
            role="tab"
            className="record-tab"
            aria-selected={isActive}
            aria-controls="record-panel"
            tabIndex={isActive ? 0 : -1}
            onClick={() => onSelect(tab.id)}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {typeof tab.count === 'number' ? (
              <span className="record-tab__count">{tab.count}</span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
