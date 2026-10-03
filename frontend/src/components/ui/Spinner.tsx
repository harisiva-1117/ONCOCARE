/** Loading indicators, including skeleton placeholders that avoid layout shift. */

export function Spinner({ label }: { label?: string }) {
  return <span className="spinner" role="status" aria-label={label ?? 'Loading'} />
}

export function FullPageSpinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="full-page">
      <span className="spinner" aria-hidden="true" />
      <p className="small">{label}</p>
    </div>
  )
}

export function SkeletonLine({ width = '100%', height = 12 }: { width?: string; height?: number }) {
  return <div className="skeleton" style={{ width, height }} />
}

/** Table-shaped placeholder so loading rows keep the column widths stable. */
export function SkeletonTable({ rows = 5, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <div className="stack-sm" aria-hidden="true">
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <div className="row" key={rowIndex} style={{ gap: 12 }}>
          {Array.from({ length: columns }).map((__, colIndex) => (
            <div
              className="skeleton"
              key={colIndex}
              style={{ height: 14, flex: colIndex === 0 ? '2 1 0%' : '1 1 0%' }}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

export function SkeletonStats({ count = 4 }: { count?: number }) {
  return (
    <div className="kpi-grid" aria-hidden="true">
      {Array.from({ length: count }).map((_, index) => (
        <div className="kpi" key={index} style={{ cursor: 'default' }}>
          <SkeletonLine width="55%" height={11} />
          <SkeletonLine width="40%" height={26} />
        </div>
      ))}
    </div>
  )
}