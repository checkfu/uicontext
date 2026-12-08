import type { Dashboard } from "./Store.ts"

// How the shop did over the last 7, 14 or 30 days, against the days before, with no host: the
// dashboard's four numbers, each with its trend by day.

export const periods = [{ value: "7", label: "7 days" }, { value: "14", label: "14 days" }, { value: "30", label: "30 days" }] as const
export type Period = (typeof periods)[number]["value"]
export const isPeriod = (days: string): days is Period => periods.some((p) => p.value === days)

type Days = Dashboard["days"]

/** One number now and the same number before; `prior` is null when there's nothing to compare. */
export interface Figure {
	readonly now: number | null
	readonly prior: number | null
	readonly trend: ReadonlyArray<number | null>
}

const sum = (rows: Days, key: "sales" | "orders" | "sessions") => rows.reduce((t, d) => t + d[key], 0)
const ratio = (a: number, b: number) => (b === 0 ? null : a / b)

/** The last `n` days of `data`, the `n` before them, and the four numbers they make; sales in dollars. */
export const salesPeriod = (data: Dashboard | undefined, n: number) => {
	const shown = data?.days.slice(-n) ?? []
	const before = data === undefined || n * 2 > data.days.length ? [] : data.days.slice(-n * 2, -n)
	const compared = before.length > 0
	const sales = sum(shown, "sales") / 100
	const orders = sum(shown, "orders")
	const priorSales = sum(before, "sales") / 100
	const priorOrders = sum(before, "orders")
	const known = data !== undefined
	return {
		shown,
		compared,
		sales: { now: known ? sales : null, prior: compared ? priorSales : null, trend: shown.map((d) => d.sales / 100) } satisfies Figure,
		orders: { now: known ? orders : null, prior: compared ? priorOrders : null, trend: shown.map((d) => d.orders) } satisfies Figure,
		conversion: { now: ratio(orders, sum(shown, "sessions")), prior: ratio(priorOrders, sum(before, "sessions")), trend: shown.map((d) => ratio(d.orders, d.sessions)) } satisfies Figure,
		average: { now: ratio(sales, orders), prior: ratio(priorSales, priorOrders), trend: shown.map((d) => ratio(d.sales / 100, d.orders)) } satisfies Figure,
	}
}

/** The change from `prior` to `now`, as a fraction, or in points for a share; undefined when there's nothing to compare. */
export const changeOf = (f: Figure, kind: "percent" | "absolute" = "percent") =>
	f.now === null || f.prior === null ? undefined : kind === "absolute" ? f.now - f.prior : f.prior === 0 ? undefined : (f.now - f.prior) / f.prior
