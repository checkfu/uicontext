import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { wallTime } from "../../../../dates/DateMath.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { expandEvents, millis, type Occurrence } from "../../../../schedule/Events.ts"
import { me, timeZone } from "../../domain/Scheduling.ts"
import { ListEvents } from "../../queries/ListEvents.ts"
import { dateOf, spanOf } from "../time.ts"

// Your calendar on a phone: the next two weeks as an agenda, a heading for each day with events
// and a row for each event, with its time, title and where it is.

const DAYS = 14
const HEADING = 40
const ROW = 64

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1 },
	heading: { height: HEADING, justifyContent: "flex-end", paddingHorizontal: t.space.xl, paddingBottom: t.space.xs },
	headingText: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	row: { height: ROW, flexDirection: "row", alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.xl, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	bar: { width: 3, alignSelf: "stretch", marginVertical: t.space.sm, backgroundColor: t.color.accent },
	time: { ...t.type.meta, width: 112, color: t.color.muted, fontVariant: ["tabular-nums"] },
	text: { flex: 1, minWidth: 0, gap: 2 },
	title: { ...t.type.body, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))

type Entry = { readonly _tag: "Day"; readonly date: string; readonly count: number } | { readonly _tag: "Event"; readonly occurrence: Occurrence }

const dayOfOccurrence = (o: Occurrence) => (o.allDay === true ? o.start : wallTime(millis(o.start), timeZone).date)

export const Agenda = Native.component({
	name: "SchedulingAgenda",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({}),
	message: Schema.Never,
	reads: { theme: themeSource },
	queries: { events: { query: ListEvents, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => {
		const s = styles(themeOf(h))
		if (AsyncResult.isInitial(h.queries.events)) {
			return h.view.style(s.screen).children(h.view.style(s.loading).children([0, 1, 2, 3].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 44 })))))
		}
		const now = h.props.now
		const mine = AsyncResult.getOrElse(h.queries.events, () => []).filter((e) => e.calendar === me)
		const occurrences = expandEvents(mine, now, new Date(millis(now) + DAYS * 86_400_000).toISOString())
		if (occurrences.length === 0) return h.view.style(s.screen).children(EmptyState(h, { title: "Nothing in the next two weeks", hint: "Events on your calendar show here." }))
		const byDay = new Map<string, ReadonlyArray<Occurrence>>()
		for (const o of occurrences) byDay.set(dayOfOccurrence(o), [...(byDay.get(dayOfOccurrence(o)) ?? []), o])
		const entries: ReadonlyArray<Entry> = [...byDay].flatMap(([date, list]): ReadonlyArray<Entry> => [
			{ _tag: "Day", date, count: list.length },
			...list.map((occurrence) => ({ _tag: "Event" as const, occurrence })),
		])
		const keys = entries.map((e) => (e._tag === "Day" ? `day:${e.date}` : `event:${e.occurrence.id}`))
		const drawn = (entry: Entry) => {
			if (entry._tag === "Day") {
				return h.view.style(s.heading).prop("accessible", true).prop("role", "heading").prop("accessibilityLabel", `${dateOf(entry.date)}, ${entry.count} ${entry.count === 1 ? "event" : "events"}`).children(
					h.text.style(s.headingText).children(dateOf(entry.date)),
				)
			}
			const o = entry.occurrence
			const when = o.allDay === true ? "All day" : spanOf(o.start, o.end)
			const where = o.location ?? (o.video === undefined ? undefined : "Video call")
			return h.view.style(s.row).prop("accessible", true).prop("accessibilityLabel", [o.title, when, where].filter((x) => x !== undefined).join(". ")).prop("testID", `event-${o.id}`).children(
				h.view.style(s.bar),
				h.text.style(s.time).prop("numberOfLines", 2).children(when),
				h.view.style(s.text).children(
					h.text.style(s.title).prop("numberOfLines", 1).children(o.title),
					where !== undefined && h.text.style(s.meta).prop("numberOfLines", 1).children(where),
				),
			)
		}
		return h.view.style(s.screen).children(
			VirtualList(h, {
				props: { keys, itemSize: ROW, sizes: entries.map((e) => (e._tag === "Day" ? HEADING : ROW)), initialCount: 20, overscan: 6 },
				view: (list) =>
					list
						.list(h.scroll.style(s.list).prop("accessibilityLabel", "Agenda"))
						.children(list.items.map((index) => list.item({ element: drawn(entries[index]!), index }))),
			}),
		)
	},
})
