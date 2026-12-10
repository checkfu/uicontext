import type * as Native from "@effect/ui-native/Native"
import { formatRange } from "../dates/DateMath.ts"
import type { PaceSpan, TeamPace as Pace } from "../domain/TeamPace.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { teamPaceLabels } from "../locale/en/teamPace.ts"
import { BarList } from "./BarList.ts"
import { StatTile } from "./StatTile.ts"
import { themed, themeOf } from "./Theme.ts"
import { TileRow } from "./TileRow.ts"

export type { PaceRecord } from "../domain/TeamPace.ts"

const { t: say } = labels(teamPaceLabels)

// Team Pace on a phone: size closed in the last 7 days and the median cycle time as two tiles that
// wrap to the width, then open work per person, cycle time in four spans and size closed per week. The
// rules are src/domain/TeamPace.ts; the app maps its records.
//
//   TeamPace(h, { pace: paceOf(issues.map(toPaceRecord), now), width: pageWidth(layoutOf(h)), sizeLabel: "Points" })

export interface TeamPaceOptions {
	readonly pace: Pace
	/** what a record's size is, as a column heading: "Points"; "Size" by default */
	readonly sizeLabel?: string | undefined
	/** what the records are, as a column heading: "Issues"; "Count" by default */
	readonly countLabel?: string | undefined
	/** about the width it has in points, so the tiles wrap; a phone's page (343) by default */
	readonly width?: number | undefined
	readonly locale?: string | undefined
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	section: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	head: { gap: t.space.xxs },
	heading: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold },
	hint: { ...t.type.meta, color: t.color.muted },
} as const))

const days = { style: "unit", unit: "day", digits: 1 } as const
const spanKey = { day: "teamPace.span.day", days: "teamPace.span.days", week: "teamPace.span.week", longer: "teamPace.span.longer" } as const satisfies Record<PaceSpan, string>

export const TeamPace = <M>(h: Native.H<M>, options: TeamPaceOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const { pace } = options
	const locale = options.locale ?? localeRead(h)?.locale
	const withLocale = locale === undefined ? {} : { locale }
	const size = options.sizeLabel ?? say(h, "teamPace.size")
	const count = options.countLabel ?? say(h, "teamPace.count")
	const n = pace.weeks.length
	const thisWeek = pace.weeks.at(-1)
	const lastWeek = pace.weeks.at(-2)
	const closed = pace.spans.reduce((sum, sp) => sum + sp.count, 0)

	const section = (key: string, title: string, hint: string, body: Native.NoTextInput<M>) =>
		h.view.key(key).style(s.section).children(
			h.view.style(s.head).children(
				h.text.style(s.heading).prop("role", "heading").children(title),
				h.text.style(s.hint).children(hint),
			),
			body,
		)

	return h.view.style(s.root).prop("testID", options.testID).children(
		TileRow(h, { label: say(h, "teamPace.closed"), width: options.width ?? 343, min: 140, tiles: [
			StatTile(h, {
				label: say(h, "teamPace.closed"),
				value: thisWeek?.size ?? 0,
				...(thisWeek === undefined || lastWeek === undefined ? {} : { change: { value: thisWeek.size - lastWeek.size, period: say(h, "teamPace.vsWeekBefore"), as: "absolute" as const } }),
				trend: pace.weeks.map((w) => w.size),
				...withLocale,
			}),
			StatTile(h, {
				label: say(h, "teamPace.cycleTime"),
				value: pace.cycleTime,
				format: days,
				good: "down",
				...(pace.cycleTime === null || pace.cycleTimeBefore === null ? {} : { change: { value: pace.cycleTime - pace.cycleTimeBefore, period: say(h, "teamPace.vsWeeksBefore", { n }), as: "absolute" as const } }),
				...withLocale,
			}),
		] }),
		section("workload", say(h, "teamPace.workload"), say(h, "teamPace.workloadHint"), BarList(h, {
			label: say(h, "teamPace.workload"),
			items: pace.workload.map((l) => ({ id: l.id ?? "", label: l.name ?? say(h, "teamPace.noOne"), value: l.size, columns: [String(l.count)] })),
			headings: [say(h, "teamPace.person"), size, count],
			...withLocale,
		})),
		section("spans", say(h, "teamPace.spans"), closed === 0 ? say(h, "teamPace.noneClosed", { n }) : say(h, "teamPace.spansHint", { n }), BarList(h, {
			label: say(h, "teamPace.spans"),
			items: pace.spans.map((sp) => ({ id: sp.span, label: say(h, spanKey[sp.span]), value: sp.count })),
			sorted: false,
			...withLocale,
		})),
		section("weeks", say(h, "teamPace.weeks"), say(h, "teamPace.weeksHint"), BarList(h, {
			label: say(h, "teamPace.weeks"),
			items: pace.weeks.map((w) => ({ id: w.start, label: formatRange(w, locale, { month: "short", day: "numeric" }), value: w.size, columns: [String(w.count)] })),
			headings: [say(h, "teamPace.week"), size, count],
			sorted: false,
			...withLocale,
		})),
	)
}
