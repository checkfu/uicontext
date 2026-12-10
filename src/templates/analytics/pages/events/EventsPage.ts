import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Chart } from "../../../../charts/Chart.ts"
import { Sparkline } from "../../../../charts/Sparkline.ts"
import { DateRange, daysBetween } from "../../../../dates/DateMath.ts"
import { Input } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { tint } from "../../../../tints.stylex.ts"
import { color, corner, density, font, motion, space, stroke, tracking, weight, family } from "../../../../tokens.stylex.ts"
import { frame } from "../../../../AppFrame.ts"
import { compact, dateTime, number, signedPercent } from "../../components/format.ts"
import { Dimension, dimensionLabel, Segment } from "../../domain/Analytics.ts"
import { GetEvent } from "../../queries/GetEvent.ts"
import { ListEvents } from "../../queries/ListEvents.ts"
import { ReloadReports } from "../../queries/ReloadReports.ts"
import { eventHref, userHref } from "../../routes.ts"
import { AnalyticsLive } from "../../services/Analytics.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/events` and `/events/:name`: every event the product sends, with its count and trend in the
// period; pick one to see it by day against the period before, who sends it, and its latest
// occurrences. A day on the chart or a row of a breakdown narrows every report to it.

export const EventsPageEvents = UiSchema.TaggedEnum({
	RequestedDrillToDay: { date: Schema.String },
	RequestedDrillToValue: { dimension: Dimension, value: Schema.String },
})

const EventsPageMessage = UiSchema.TaggedEnum({
	SearchedEvents: { query: Schema.String },
	SelectedDay: { x: Schema.Union([Schema.String, Schema.Number]) },
	ClickedBreakdown: { dimension: Dimension, value: Schema.String },
	ClickedRetry: {},
})

const narrow = "@container (max-width: 860px)"
const styles = stylex.create({
	split: { display: "grid", gap: space.lg, alignItems: "start", width: "100%", maxWidth: 1280, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl,
		paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg },
		gridTemplateColumns: { default: "minmax(16rem, 22rem) minmax(0, 1fr)", [narrow]: "minmax(0, 1fr)" } },
	listCard: { display: "grid", gap: space.sm, minWidth: 0 },
	list: { listStyle: "none", margin: 0, padding: 0, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, overflow: "hidden" },
	row: { borderTopWidth: { default: 1, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line },
	link: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) 72px", gridTemplateRows: "auto auto", columnGap: space.md, padding: space.md, color: color.fg, textDecoration: "none",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})` },
	current: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	name: { fontFamily: family.mono, fontSize: font.xs, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	meta: { display: "flex", gap: space.sm, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	spark: { gridRowStart: "1", gridRowEnd: "3", gridColumnStart: "2", alignSelf: "center" },
	up: { color: color.success },
	down: { color: color.danger },
	detail: { display: "grid", gap: space.lg, minWidth: 0 },
	card: { display: "grid", gap: space.md, alignContent: "start", minWidth: 0, padding: { default: space.xl, "@container (max-width: 639px)": space.lg }, borderWidth: stroke.hairline, borderStyle: "solid",
		borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	title: { margin: 0, fontFamily: family.mono, fontSize: font.lg, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	sub: { margin: 0, fontSize: font.sm, color: color.muted },
	figures: { display: "flex", gap: space.xl, flexWrap: "wrap" },
	figure: { display: "grid", gap: space.xxs },
	figureLabel: { fontSize: font.xs, color: color.muted },
	figureValue: { fontSize: font.xl, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums", letterSpacing: tracking.title },
	breakdowns: { display: "grid", gap: space.lg, gridTemplateColumns: "repeat(auto-fit, minmax(12rem, 1fr))" },
	breakdown: { display: "grid", gap: space.xs, alignContent: "start" },
	breakdownTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	bar: { position: "relative", display: "flex", justifyContent: "space-between", gap: space.sm, width: "100%", minHeight: density.menuRow, paddingInline: space.sm, alignItems: "center", borderWidth: 0,
		borderRadius: corner.control, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", fontSize: font.sm, cursor: "pointer", isolation: "isolate",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, transform: { default: "none", ":active": `scale(calc((1 + ${motion.press}) / 2))` },
		transitionProperty: "transform", transitionDuration: motion.fast, transitionTimingFunction: motion.ease },
	fill: { position: "absolute", insetBlock: 3, insetInlineStart: 0, zIndex: -1, borderRadius: corner.tag, backgroundColor: { default: tint.accentSoft, ":is(button:hover *)": { default: null, "@media (hover: hover) and (pointer: fine)": tint.accentStrong } } },
	share: (size: string) => ({ inlineSize: size }),
	barValue: { fontVariantNumeric: "tabular-nums", color: color.muted },
	recent: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
	occurrence: { display: "flex", alignItems: "baseline", gap: space.md, paddingBlock: space.sm, borderTopWidth: { default: 1, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line, fontSize: font.sm, minWidth: 0 },
	person: { color: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.accent } }, textDecoration: "none", fontWeight: weight.medium, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "12rem" },
	what: { flexGrow: 1, minWidth: 0, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	when: { flexShrink: 0, color: color.faint, fontSize: font.xs },
})

const EventsProps = Schema.Struct({ range: DateRange, compare: Schema.Boolean, segment: Segment, now: Schema.String, event: Schema.NullOr(Schema.String) })

const EventsAgent = Agent.contract({
	component: "EventsPage",
	message: EventsPageMessage,
	id: () => "analytics-events",
	label: () => "Events",
	snapshot: { schema: Schema.Struct({ search: Schema.String }), from: (model: { readonly query: string }) => ({ search: model.query }) },
	actions: {
		SearchedEvents: { description: "Search events by name" },
		ClickedBreakdown: { description: "Narrow the segment to one value of a dimension, such as device Mobile" },
	},
})

export const EventsPageNoDeps = Html.component({
	name: "EventsPage",
	props: EventsProps,
	model: Schema.Struct({ query: Schema.String }),
	message: EventsPageMessage,
	events: EventsPageEvents,
	reads: { locale: localeSource },
	queries: {
		events: { query: ListEvents, args: ({ props }) => ({ range: props.range, segment: props.segment }) },
		event: { query: GetEvent, args: ({ props, queries }) => {
			const name = props.event ?? (AsyncResult.isSuccess(queries.events) ? queries.events.value[0]?.name : undefined)
			return name === undefined ? undefined : { name, range: props.range, segment: props.segment }
		} },
	},
}).make({
	init: () => ({ query: "" }),
	subscriptions: ($) => [EventsAgent($)],
	update: {
		SearchedEvents: ($, { query }) => $.evolve({ query }),
		SelectedDay: ($, { x }) => $.emit(EventsPageEvents.RequestedDrillToDay({ date: typeof x === "number" ? new Date(x).toISOString().slice(0, 10) : x.slice(0, 10) })),
		ClickedBreakdown: ($, { dimension, value }) => $.emit(EventsPageEvents.RequestedDrillToValue({ dimension, value })),
		ClickedRetry: ($) => $.run(ReloadReports.make()),
	},
	view: (h, model) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const { compare, range } = h.props
		const list = AsyncResult.getOrElse(h.queries.events, () => [])
		const needle = model.query.trim().toLowerCase()
		const shown = list.filter((e) => needle === "" || `${e.name} ${e.description}`.toLowerCase().includes(needle))
		const selected = h.props.event ?? list[0]?.name ?? null
		const detail = h.queries.event
		const change = (now: number, before: number) => (before === 0 ? null : (now - before) / before)
		const single = daysBetween(range) === 1
		const missing = AsyncResult.isFailure(detail) && Option.exists(AsyncResult.error(detail), (e) => e._tag === "AnalyticsNotFound")
		const retry = EventsPageMessage.ClickedRetry()
		return h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.split)).children(
			h.div.attrs(sx(styles.listCard)).children(
				Input(h, { style: frame.control }).attrs({ type: "search", "aria-label": "Search events", placeholder: "Search events…" }).value(model.query)
					.on("input", ({ value }) => EventsPageMessage.SearchedEvents({ query: value })),
				QueryView(h, h.queries.events, {
					label: "Loading events",
					fill: true,
					loading: () => SkeletonList(h, { label: "Loading events", shape: "rows", count: 8 }),
					copy: { Unreachable: "Couldn’t load events." },
					retry,
					ready: () => shown.length === 0
						? EmptyState(h, { title: list.length === 0 ? "No events yet" : "No events match", hint: list.length === 0 ? "Events your product sends show here." : "Try part of the name, such as signed." })
						: h.ul.attrs({ "aria-label": "Events", ...sx(styles.list) }).children(shown.map((e) => {
							const c = change(e.count, e.previous)
							return h.li.key(e.name).attrs(sx(styles.row)).children(h.a.attrs({ href: eventHref(e.name), "aria-current": e.name === selected ? "page" : undefined, ...sx(styles.link, e.name === selected && styles.current) }).children(
								h.span.attrs(sx(styles.name)).children(e.name),
								h.span.attrs(sx(styles.meta)).children(compact(e.count, locale), compare && c !== null && h.span.attrs(sx(c >= 0 ? styles.up : styles.down)).children(signedPercent(c, locale))),
								h.span.attrs(sx(styles.spark)).children(Sparkline(h, { values: e.trend, label: `${e.name} by day`, width: 72, height: 28 })),
							))
						})),
				}),
			),
			selected === null ? null : h.div.attrs({ "aria-busy": detail.waiting ? "true" : undefined, ...sx(styles.detail) }).children(missing ? EmptyState(h, { headingLevel: 2, title: "This event isn’t tracked", hint: "Pick one from the list." }) : QueryView(h, detail, {
				label: "Loading the event",
				fill: true,
				loading: () => h.div.attrs(sx(styles.card)).children(SkeletonList(h, { label: "Loading the event", shape: "block" })),
				copy: { Unreachable: "Couldn’t load this event." },
				retry,
				ready: (value) => {
					const c = change(value.summary.count, value.summary.previous)
					const max = Math.max(1, ...value.breakdown.flatMap((b) => b.rows.map((r) => r.count)))
					return h.div.attrs(sx(styles.detail)).children(
						h.section.attrs({ "aria-labelledby": "event-title", ...sx(styles.card) }).children(
							h.h2.attrs({ id: "event-title", ...sx(styles.title) }).children(value.summary.name),
							h.p.attrs(sx(styles.sub)).children(value.summary.description),
							h.div.attrs(sx(styles.figures)).children(
								h.div.attrs(sx(styles.figure)).children(h.span.attrs(sx(styles.figureLabel)).children("Times"), h.span.attrs(sx(styles.figureValue)).children(number(value.summary.count, locale))),
								h.div.attrs(sx(styles.figure)).children(h.span.attrs(sx(styles.figureLabel)).children("People"), h.span.attrs(sx(styles.figureValue)).children(number(value.summary.users, locale))),
								compare && c !== null && h.div.attrs(sx(styles.figure)).children(h.span.attrs(sx(styles.figureLabel)).children("vs the period before"),
									h.span.attrs(sx(styles.figureValue, c >= 0 ? styles.up : styles.down)).children(signedPercent(c, locale))),
							),
							Chart(h, { key: `event:${value.summary.name}`, props: {
								type: "bar", label: `${value.summary.name} by day`, x: { kind: "time", unit: "day" }, height: 240, status: detail.waiting ? "refreshing" : "ready", locale: localeOf(h, undefined) ?? "en-US",
								series: [
									{ id: "count", label: "This period", points: value.days.map((d) => ({ x: d.date, y: d.count })) },
									...(compare && !single ? [{ id: "previous", label: "Period before", color: "quiet" as const, points: value.days.map((d) => ({ x: d.date, y: d.previous })) }] : []),
								],
							}, onEmit: only({ RequestedSelect: ({ x }) => EventsPageMessage.SelectedDay({ x }) }) }),
						),
						h.section.attrs({ "aria-label": "Breakdown", ...sx(styles.card, styles.breakdowns) }).children(value.breakdown.map((b) => h.div.key(b.dimension).attrs(sx(styles.breakdown)).children(
							h.h3.attrs(sx(styles.breakdownTitle)).children(`By ${dimensionLabel(b.dimension).toLowerCase()}`),
							b.rows.slice(0, 6).map((r) => h.button.key(r.value).attrs({ type: "button", "aria-label": `${r.value}: ${number(r.count, locale)}. Filter by it`, ...sx(styles.bar) })
								.on("click", EventsPageMessage.ClickedBreakdown({ dimension: b.dimension, value: r.value })).children(
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.fill, styles.share(`${(r.count / max) * 100}%`)) }),
									h.span.children(r.value),
									h.span.attrs(sx(styles.barValue)).children(compact(r.count, locale)),
								)),
						))),
						h.section.attrs({ "aria-labelledby": "event-recent", ...sx(styles.card) }).children(
							h.h3.attrs({ id: "event-recent", ...sx(styles.breakdownTitle) }).children("Latest"),
							value.recent.length === 0 ? h.p.attrs(sx(styles.sub)).children("None yet.") : h.ul.attrs(sx(styles.recent)).children(value.recent.map((o) => h.li.key(o.id).attrs(sx(styles.occurrence)).children(
								h.a.attrs({ href: userHref(o.user), ...sx(styles.person) }).children(o.userName),
								h.span.attrs(sx(styles.what)).children(o.detail),
								h.time.attrs({ datetime: o.at, ...sx(styles.when) }).children(dateTime(o.at, locale)),
							))),
						),
					)
				},
			})),
		))
	},
})

export const EventsPage = EventsPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListEvents.layer, GetEvent.layer).pipe(Layer.provide(AnalyticsLive))))
