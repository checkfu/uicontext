import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, corner, font, space, stroke, weight } from "./tokens.stylex.ts"

// DateDivider: the line that splits a feed by day: "Today", "Yesterday", "Monday", "3 December",
// "28 December 2025". `dayLabel` names a day against `now`, which the caller passes in (so a view
// stays pure and a test can fix the date), in the reader's time zone; `groupByDay` cuts a sorted
// list into those days. The divider is a separator with the day as its name.
//
//   groupByDay(messages, (m) => m.sentAt, { now, timeZone }).map(({ label, items }) => [
//     DateDivider(h, { label }), ...items.map(row) ])

const DAY = 86_400_000
const dayKeys = new Map<string, Intl.DateTimeFormat>()

/** The calendar day of an instant in a time zone, as "2026-12-04". */
export const dayKey = (iso: string, timeZone?: string): string => {
	const key = timeZone ?? ""
	let format = dayKeys.get(key)
	if (format === undefined) {
		format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
		dayKeys.set(key, format)
	}
	return format.format(new Date(iso))
}

export interface DayOptions {
	/** The instant it is now, ISO: days are counted back from its day. */
	readonly now: string
	/** The reader's IANA time zone, such as "Europe/London": it decides which day an instant falls on. */
	readonly timeZone?: string | undefined
	/** Writes weekdays and dates in this language. */
	readonly locale?: string | undefined
}

/** "Today", "Yesterday", a weekday within the week, then a date, with the year once it isn't this one. */
export const dayLabel = (iso: string, options: DayOptions): string => {
	const today = dayKey(options.now, options.timeZone)
	const day = dayKey(iso, options.timeZone)
	const days = Math.round((Date.parse(today) - Date.parse(day)) / DAY)
	if (days === 0) return "Today"
	if (days === 1) return "Yesterday"
	if (days === -1) return "Tomorrow"
	const zone = options.timeZone === undefined ? {} : { timeZone: options.timeZone }
	if (days > 1 && days < 7) return new Intl.DateTimeFormat(options.locale, { ...zone, weekday: "long" }).format(new Date(iso))
	const sameYear = day.slice(0, 4) === today.slice(0, 4)
	return new Intl.DateTimeFormat(options.locale, { ...zone, day: "numeric", month: "long", ...(sameYear ? {} : { year: "numeric" }) }).format(new Date(iso))
}

/** Items in order, cut into days: each day once, with its label, in the order they came. */
export const groupByDay = <A>(items: ReadonlyArray<A>, dateOf: (item: A) => string, options: DayOptions): ReadonlyArray<{ readonly key: string; readonly label: string; readonly items: ReadonlyArray<A> }> => {
	const groups: Array<{ key: string; label: string; items: Array<A> }> = []
	for (const item of items) {
		const iso = dateOf(item)
		const key = dayKey(iso, options.timeZone)
		const same = groups.find((group) => group.key === key)
		if (same !== undefined) same.items.push(item)
		else groups.push({ key, label: dayLabel(iso, options), items: [item] })
	}
	return groups
}

const styles = stylex.create({
	root: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		paddingBlock: space.sm,
		fontSize: font.xs,
		fontWeight: weight.medium,
		color: color.muted,
		fontVariantNumeric: "tabular-nums",
		whiteSpace: "nowrap",
		"::before": { content: "''", flexGrow: 1, blockSize: stroke.hairline, backgroundColor: color.line },
		"::after": { content: "''", flexGrow: 1, blockSize: stroke.hairline, backgroundColor: color.line },
	},
	start: { "::before": { content: "none" } },
	sticky: { position: "sticky", insetBlockStart: 0, zIndex: 1 },
	pill: {
		paddingBlock: space.xxs,
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: "transparent",
		borderRadius: corner.pill,
	},
	pillSticky: { borderColor: color.line, backgroundColor: color.panel },
})

export interface DateDividerOptions {
	/** The day: from `dayLabel`, or any words. */
	readonly label: string
	/** The label at the start of the line rather than in the middle. */
	readonly align?: "center" | "start" | undefined
	/** Sticks to the top of its scrolling feed, on a pill, while the day's items pass under it. */
	readonly sticky?: boolean | undefined
	readonly style?: Style | undefined
}

/** A line across a feed with the day in it: a separator named for the day. */
export const DateDivider = <M>(h: Html.H<M>, options: DateDividerOptions): View.Content<M> =>
	h.div.attrs({ role: "separator", "aria-label": options.label, ...sx(styles.root, options.align === "start" && styles.start, options.sticky && styles.sticky, options.style) }).children(
		h.span.attrs({ "aria-hidden": "true", ...sx(styles.pill, options.sticky && styles.pillSticky) }).children(options.label),
	)
