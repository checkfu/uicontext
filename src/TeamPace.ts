import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { BarList } from "./BarList.ts"
import { Stat } from "./charts/Stat.ts"
import { formatRange } from "./dates/DateMath.ts"
import type { PaceSpan, TeamPace as Pace } from "./domain/TeamPace.ts"
import { labels, localeOf } from "./Locale.ts"
import { teamPaceLabels } from "./locale/en/teamPace.ts"
import { sx } from "./Sx.ts"
import { color, corner, font, space, stroke, weight } from "./tokens.stylex.ts"

export { daysToDone, medianOf, type PaceLoad, type PaceRecord, type PaceSpan, type PaceState, type PaceWeek, paceOf, spanOf, type TeamPace as TeamPaceData } from "./domain/TeamPace.ts"

const { t } = labels(teamPaceLabels)

// Team Pace: how a team's work moves. Size closed in the last 7 days against the 7 before, the median
// days from started to done, what's open, then three cards: open work per person, cycle time in four
// spans, and size closed per week. The rules are src/domain/TeamPace.ts; the app maps its records.
//
//   TeamPace(h, { pace: paceOf(issues.map(toPaceRecord), now), sizeLabel: "Points", countLabel: "Issues" })

export interface TeamPaceOptions {
	readonly pace: Pace
	/** what a record's size is, as a column heading: "Points"; "Size" by default */
	readonly sizeLabel?: string | undefined
	/** what the records are, as a column heading: "Issues"; "Count" by default */
	readonly countLabel?: string | undefined
	/** the cards' heading level, 2 by default */
	readonly headingLevel?: 2 | 3 | undefined
	readonly locale?: string | undefined
}

const narrow = "@container (max-width: 760px)"
const styles = stylex.create({
	// a size container takes no width from its content, so it fills the space it's given
	root: { containerType: "inline-size", inlineSize: "100%", display: "grid", gap: space.md, minWidth: 0 },
	stats: { display: "grid", gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", [narrow]: "minmax(0, 1fr)" }, gap: space.md },
	grid: { display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", [narrow]: "minmax(0, 1fr)" }, gap: space.md },
	card: { display: "grid", gap: space.md, alignContent: "start", minWidth: 0, padding: space.lg, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	// beside the two shorter cards, on a wide page
	tall: { gridRow: { default: "span 2", [narrow]: "auto" }, alignSelf: "start" },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg },
	head: { display: "grid", gap: space.xxs },
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
})

const days = { style: "unit", unit: "day", digits: 1 } as const
const spanKey = { day: "teamPace.span.day", days: "teamPace.span.days", week: "teamPace.span.week", longer: "teamPace.span.longer" } as const satisfies Record<PaceSpan, string>

export const TeamPace = <M>(h: Html.H<M>, options: TeamPaceOptions) => {
	const { pace } = options
	const locale = localeOf(h, options.locale)
	const heading = options.headingLevel === 3 ? h.h3 : h.h2
	const size = options.sizeLabel ?? t(h, "teamPace.size")
	const count = options.countLabel ?? t(h, "teamPace.count")
	const n = pace.weeks.length
	const thisWeek = pace.weeks.at(-1)
	const lastWeek = pace.weeks.at(-2)
	const closed = pace.spans.reduce((sum, s) => sum + s.count, 0)

	const card = (id: string, title: string, hint: string, body: View.Content<M>, tall = false) => {
		const titleId = h.id(`team-pace-${id}`)
		return h.section.key(id).attrs({ "aria-labelledby": titleId, ...sx(styles.card, tall && styles.tall) }).children(
			h.div.attrs(sx(styles.head)).children(
				heading.attrs({ id: titleId, ...sx(styles.title) }).children(title),
				h.p.attrs(sx(styles.hint)).children(hint),
			),
			body,
		)
	}

	return h.div.attrs(sx(styles.root)).children(
		h.div.attrs(sx(styles.stats)).children(
			Stat(h, {
				label: t(h, "teamPace.closed"),
				value: thisWeek?.size ?? 0,
				...(thisWeek === undefined || lastWeek === undefined ? {} : { change: { value: thisWeek.size - lastWeek.size, period: t(h, "teamPace.vsWeekBefore"), as: "absolute" as const } }),
				trend: pace.weeks.map((w) => w.size),
				...(locale === undefined ? {} : { locale }),
			}),
			Stat(h, {
				label: t(h, "teamPace.cycleTime"),
				value: pace.cycleTime,
				format: days,
				good: "down",
				...(pace.cycleTime === null || pace.cycleTimeBefore === null ? {} : { change: { value: pace.cycleTime - pace.cycleTimeBefore, period: t(h, "teamPace.vsWeeksBefore", { n }), as: "absolute" as const } }),
				...(locale === undefined ? {} : { locale }),
			}),
			Stat(h, { label: t(h, "teamPace.open"), value: pace.open, locale }),
		),
		h.div.attrs(sx(styles.grid)).children(
			card("workload", t(h, "teamPace.workload"), t(h, "teamPace.workloadHint"), BarList(h, {
				label: t(h, "teamPace.workload"),
				items: pace.workload.map((l) => ({ id: l.id ?? "", label: l.name ?? t(h, "teamPace.noOne"), value: l.size, columns: [String(l.count)] })),
				headings: [t(h, "teamPace.person"), size, count],
				...(locale === undefined ? {} : { locale }),
			}), true),
			card("spans", t(h, "teamPace.spans"), closed === 0 ? t(h, "teamPace.noneClosed", { n }) : t(h, "teamPace.spansHint", { n }), BarList(h, {
				label: t(h, "teamPace.spans"),
				items: pace.spans.map((s) => ({ id: s.span, label: t(h, spanKey[s.span]), value: s.count })),
				sorted: false,
				...(locale === undefined ? {} : { locale }),
			})),
			card("weeks", t(h, "teamPace.weeks"), t(h, "teamPace.weeksHint"), BarList(h, {
				label: t(h, "teamPace.weeks"),
				items: pace.weeks.map((w) => ({ id: w.start, label: formatRange(w, locale, { month: "short", day: "numeric" }), value: w.size, columns: [String(w.count)] })),
				headings: [t(h, "teamPace.week"), size, count],
				sorted: false,
				...(locale === undefined ? {} : { locale }),
			})),
		),
	)
}
