/**
 * Recharts wrappers.
 *
 * The dashboard payloads are untyped dictionaries on the backend, so the
 * `shape` helpers below read values defensively: a missing or null counter
 * renders as 0 instead of `NaN` or a crash.
 */
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatDate } from '@/utils/formatters'

/*
  Chart colours are CSS custom properties rather than hex literals.

  Recharts passes these straight into SVG `fill` / `stroke`, and browsers resolve
  var() references in presentation attributes, so the palette follows the active
  skin (dark doctor portal / light patient portal) with no JS and no re-render on
  theme change.

  This also fixes an accessibility bug: Recharts paints legend label text with
  the series colour, so a dark-skin-unaware teal fell to 3.01:1 on the dark
  surface. --chart-1 and friends clear 4.5:1 as text in both skins.
*/
const AXIS = {
  stroke: 'var(--chart-axis)',
  fontSize: 11,
  tickLine: false,
  axisLine: false,
} as const

const GRID = 'var(--chart-grid)'

export interface SeriesPoint {
  label: string
  value: number
  secondary?: number
}

const SERIES_COLOR = 'var(--chart-1)'
const SERIES_COLOR_2 = 'var(--chart-2)'

const PIE_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
]

/** Coerce any dashboard value to a finite number for charting. */
function safeNumber(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function ChartTooltip({
  active,
  payload,
  label,
  formatter,
}: {
  active?: boolean
  payload?: { name?: string; value?: number; color?: string }[]
  label?: string
  formatter?: (name: string) => string
}) {
  if (!active || !payload || payload.length === 0) return null

  return (
    <div className="chart-tooltip">
      {label ? <p className="chart-tooltip__label">{label}</p> : null}
      {payload.map((entry, index) => (
        <p className="chart-tooltip__value" key={index} style={{ color: entry.color }}>
          {formatter ? formatter(entry.name ?? '') : `${entry.name}: ${safeNumber(entry.value)}`}
        </p>
      ))}
    </div>
  )
}

/** Follow-up volume over time as an area chart. */
export function FollowupTrendChart({ data }: { data: SeriesPoint[] }) {
  if (data.length === 0) return <ChartEmpty message="No follow-up history yet" />

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
        <defs>
          <linearGradient id="fillFollowups" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={SERIES_COLOR} stopOpacity={0.28} />
            <stop offset="100%" stopColor={SERIES_COLOR} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" {...AXIS} />
        <YAxis allowDecimals={false} {...AXIS} width={44} />
        <Tooltip content={<ChartTooltip />} cursor={{ stroke: 'var(--chart-axis)' }} />
        <Area
          type="monotone"
          dataKey="value"
          name="Follow-ups"
          stroke={SERIES_COLOR}
          strokeWidth={2}
          fill="url(#fillFollowups)"
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

/** Grouped comparison, e.g. completed vs pending. */
export function ComparisonBarChart({
  data,
  primaryName = 'Completed',
  secondaryName = 'Pending',
}: {
  data: SeriesPoint[]
  primaryName?: string
  secondaryName?: string
}) {
  if (data.length === 0) return <ChartEmpty message="No data available" />

  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" {...AXIS} />
        <YAxis allowDecimals={false} {...AXIS} width={44} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--chart-grid)' }} />
        <Legend
          verticalAlign="top"
          height={28}
          iconType="circle"
          iconSize={8}
          wrapperStyle={{ fontSize: 11, color: 'var(--chart-label)' }}
        />
        <Bar dataKey="value" name={primaryName} fill={SERIES_COLOR} radius={[4, 4, 0, 0]} maxBarSize={28} />
        {data.some((point) => point.secondary !== undefined) ? (
          <Bar dataKey="secondary" name={secondaryName} fill={SERIES_COLOR_2} radius={[4, 4, 0, 0]} maxBarSize={28} />
        ) : null}
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Single-series line, used for patient progress. */
export function TrendLineChart({
  data,
  seriesName = 'Value',
  color = SERIES_COLOR,
}: {
  data: SeriesPoint[]
  seriesName?: string
  color?: string
}) {
  if (data.length === 0) return <ChartEmpty message="Not enough measurements yet" />

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" {...AXIS} />
        <YAxis {...AXIS} width={44} />
        <Tooltip content={<ChartTooltip />} />
        <Line
          type="monotone"
          dataKey="value"
          name={seriesName}
          stroke={color}
          strokeWidth={2}
          dot={{ r: 3, strokeWidth: 0, fill: color }}
          activeDot={{ r: 5 }}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}

export interface DonutSlice {
  label: string
  value: number
}

/** Status breakdown. Renders a legend list so the colours are readable. */
export function StatusDonutChart({ data }: { data: DonutSlice[] }) {
  const slices = data.filter((slice) => safeNumber(slice.value) > 0)

  if (slices.length === 0) return <ChartEmpty message="No records to summarise" />

  return (
    <div className="stack">
      <div style={{ width: '100%', height: 200 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="label"
              innerRadius={52}
              outerRadius={82}
              paddingAngle={2}
              stroke="#fff"
              strokeWidth={2}
            >
              {slices.map((slice, index) => (
                <Cell key={slice.label} fill={PIE_COLORS[index % PIE_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip content={<ChartTooltip />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="list-reset stack-sm">
        {slices.map((slice, index) => (
          <li className="spread" key={slice.label}>
            <span className="row-sm">
              <span
                className="chart-legend__swatch"
                style={{ background: PIE_COLORS[index % PIE_COLORS.length] }}
              />
              <span className="small">{slice.label}</span>
            </span>
            <span className="small strong">{safeNumber(slice.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ChartEmpty({ message }: { message: string }) {
  return (
    <div
      className="muted small"
      style={{
        display: 'grid',
        placeItems: 'center',
        height: '100%',
        minHeight: 120,
        textAlign: 'center',
      }}
    >
      {message}
    </div>
  )
}

/* ---------------------------------------------------- payload shape helpers */

/**
 * Normalises the doctor's `followups_by_month` map into chart-ready points.
 * Accepts either an object map or an already-shaped array.
 */
export function normaliseMonthMap(
  input: unknown,
  limit = 6,
): SeriesPoint[] {
  if (Array.isArray(input)) {
    return input
      .map((item) => ({
        label: String((item as Record<string, unknown>)?.month ?? ''),
        value: safeNumber((item as Record<string, unknown>)?.count),
      }))
      .slice(-limit)
  }

  if (input && typeof input === 'object') {
    return Object.entries(input as Record<string, unknown>)
      .map(([month, count]) => ({ label: month, value: safeNumber(count) }))
      .sort((a, b) => a.label.localeCompare(b.label))
      .slice(-limit)
  }

  return []
}

/** Normalises a per-day count list returned by some dashboard endpoints. */
export function normaliseDaySeries(
  items: { followup_date?: string | null; count?: number }[] | null | undefined,
): SeriesPoint[] {
  if (!Array.isArray(items)) return []
  return items.map((item) => ({
    label: formatDate(item.followup_date),
    value: safeNumber(item.count),
  }))
}