import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Badge } from "../../../../Badge.ts"
import { buttonStyle } from "../../../../Button.ts"
import { zoneCity } from "../../../../dates/DateMath.ts"
import { EmptyState } from "../../../../States.ts"
import { millis } from "../../../../schedule/Events.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { QueryView } from "../../../../QueryView.ts"
import { type Booking, me, timeZone } from "../../domain/Scheduling.ts"
import { ListBookings } from "../../queries/ListBookings.ts"
import { ListEventTypes } from "../../queries/ListEventTypes.ts"
import { ReloadScheduling } from "../../queries/ReloadScheduling.ts"
import { cancelHref, rescheduleHref, SchedulingRoute, SIDEBAR } from "../../routes.ts"
import { SchedulingLive } from "../../services/Scheduling.ts"
import { formatTime, formatTimeRange } from "../../../../domain/Time.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/bookings`: what people booked on your pages, soonest first, then past and cancelled ones. Each
// says who, which page, when in your zone and theirs, and links to move or cancel it.

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { display: "grid", gap: space.xl, paddingInline: { default: space.xl, [narrow]: space.md }, paddingBlock: space.xl, overflowY: "auto", overscrollBehavior: "contain", minBlockSize: 0, alignContent: "start" },
	heading: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	list: { margin: 0, padding: 0, listStyle: "none", display: "grid", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, overflow: "hidden" },
	row: {
		display: "grid", gridTemplateColumns: { default: "11rem minmax(0, 1fr) auto", [narrow]: "minmax(0, 1fr) auto" }, alignItems: "center", gap: space.md,
		paddingBlock: space.md, paddingInline: space.lg, backgroundColor: color.panel,
		borderBlockStartWidth: { default: 1, ":first-child": 0 }, borderBlockStartStyle: "solid", borderBlockStartColor: color.line,
	},
	when: { display: "grid", fontSize: font.sm, fontVariantNumeric: "tabular-nums", gridColumn: { default: "auto", [narrow]: "1 / -1" } },
	whenDay: { fontWeight: weight.semibold },
	whenTime: { color: color.muted },
	who: { display: "grid", gap: space.xxs, minWidth: 0 },
	name: { fontSize: font.sm, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	meta: { fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	notes: { fontSize: font.xs, color: color.muted, fontStyle: "italic", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	// on a phone the two buttons take a line of their own, so the email beside them keeps its width
	actions: { display: "flex", gap: space.xs, alignItems: "center", gridColumn: { default: "auto", [narrow]: "1 / -1" } },
	past: { opacity: 0.7 },
})

export const BookingsPageMessage = UiSchema.TaggedEnum({ ClickedRetry: {} })

export const BookingsPageNoDeps = Html.component({
	name: "BookingsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({}),
	message: BookingsPageMessage,
	reads: { locale: localeSource },
	queries: { bookings: { query: ListBookings, args: () => ({}) }, types: { query: ListEventTypes, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: { ClickedRetry: ($) => $.run(ReloadScheduling.make()) },
	view: (h) => {
		const loaded = AsyncResult.all({ bookings: h.queries.bookings, types: h.queries.types })
		const all = AsyncResult.getOrElse(h.queries.bookings, () => []).filter((b) => b.host === me)
		const types = AsyncResult.getOrElse(h.queries.types, () => [])
		const now = millis(h.props.now)
		const upcoming = all.filter((b) => b.status === "confirmed" && millis(b.end) >= now).sort((a, b) => millis(a.start) - millis(b.start))
		const rest = all.filter((b) => !upcoming.includes(b)).sort((a, b) => millis(b.start) - millis(a.start))
		const day = (value: string | number | Date) => formatTime(value, { locale: localeOf(h, undefined) ?? "en-US" }, { weekday: "short", month: "short", day: "numeric", timeZone })
		const time = (zone: string) => (value: string | number | Date) => formatTime(value, { locale: localeOf(h, undefined) ?? "en-US" }, { hour: "numeric", minute: "2-digit", timeZone: zone })
		const span = (zone: string, start: number, end: number) => formatTimeRange(start, end, { locale: localeOf(h, undefined) ?? "en-US", timeZone: zone }, { hour: "numeric", minute: "2-digit" })
		const row = (b: Booking) => {
			const type = types.find((t) => t.id === b.type)
			const theirs = b.timeZone === timeZone ? null : `${time(b.timeZone)(millis(b.start))} for them (${zoneCity(b.timeZone).city})`
			const live = b.status === "confirmed" && millis(b.end) >= now
			return h.li.key(b.id).attrs(sx(styles.row, !live && styles.past)).children(
				h.div.attrs(sx(styles.when)).children(h.span.attrs(sx(styles.whenDay)).children(day(millis(b.start))), h.span.attrs(sx(styles.whenTime)).children(span(timeZone, millis(b.start), millis(b.end)))),
				h.div.attrs(sx(styles.who)).children(
					h.span.attrs(sx(styles.name)).children(b.details.name),
					h.span.attrs(sx(styles.meta)).children([type?.title ?? "Booking", b.details.email, theirs].filter((x) => x !== null).join(" · ")),
					b.details.notes !== "" && h.span.attrs({ title: b.details.notes, ...sx(styles.notes) }).children(`“${b.details.notes}”`),
				),
				live
					? h.div.attrs(sx(styles.actions)).children(
						h.a.attrs({ href: rescheduleHref(b.id), "aria-label": `Reschedule ${b.details.name}`, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).children("Reschedule"),
						h.a.attrs({ href: cancelHref(b.id), "aria-label": `Cancel ${b.details.name}`, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).children("Cancel"),
					)
					: Badge(h, { tone: b.status === "cancelled" ? "danger" : "neutral", size: "sm" }).children(b.status === "cancelled" ? "Cancelled" : "Done"),
			)
		}
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Bookings" }] }),
			h.div.attrs(sx(styles.body)).children(
				QueryView(h, loaded, {
					label: "Loading bookings",
					fill: true,
					loading: () => h.p.attrs({ role: "status", ...sx(styles.meta) }).children("Loading…"),
					isEmpty: () => all.length === 0,
					empty: () => EmptyState(h, { headingLevel: 2, title: "No bookings yet", hint: "Share a booking page and what people book shows here.", actions: [h.a.attrs({ href: SchedulingRoute.print(SchedulingRoute.EventTypes()) }).children("Your booking pages")] }),
					copy: { Unreachable: "Couldn’t load your bookings." },
					retry: BookingsPageMessage.ClickedRetry(),
					ready: () => [
						h.h2.key("up").attrs(sx(styles.heading)).children(`Upcoming · ${upcoming.length}`),
						upcoming.length === 0 ? h.p.key("none").attrs(sx(styles.meta)).children("Nothing booked ahead.") : h.ul.key("upcoming").attrs(sx(styles.list)).children(upcoming.map(row)),
						rest.length > 0 && h.h2.key("past").attrs(sx(styles.heading)).children("Past and cancelled"),
						rest.length > 0 && h.ul.key("rest").attrs(sx(styles.list)).children(rest.map(row)),
					],
				}),
			),
		)
	},
})

export const BookingsPage = BookingsPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListBookings.layer, ListEventTypes.layer).pipe(Layer.provide(SchedulingLive))))
