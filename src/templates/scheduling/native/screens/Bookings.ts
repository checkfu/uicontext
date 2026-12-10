import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { millis } from "../../../../schedule/Events.ts"
import { type Booking, me } from "../../domain/Scheduling.ts"
import { ListBookings } from "../../queries/ListBookings.ts"
import { ListEventTypes } from "../../queries/ListEventTypes.ts"
import { SchedulingRoute } from "../../routes.ts"
import { ReloadScheduling } from "../../queries/ReloadScheduling.ts"
import { dayOf, spanOf } from "../time.ts"

// What people booked on your pages: upcoming soonest first, then past and cancelled ones. Each row
// says who, which page and when, and an upcoming one can be moved or cancelled.

const HEADING = 44
const ROW = 92

const BookingsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedReschedule: { id: Schema.String },
	PressedCancel: { id: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1 },
	heading: { height: HEADING, justifyContent: "flex-end", paddingHorizontal: t.space.xl, paddingBottom: t.space.xs },
	headingText: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	row: { height: ROW, justifyContent: "center", gap: t.space.xs, paddingHorizontal: t.space.xl, backgroundColor: t.color.panel },
	past: { opacity: 0.7 },
	top: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold },
	meta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	actions: { flexDirection: "row", gap: t.space.xs },
} as const))

type Entry = { readonly _tag: "Heading"; readonly label: string } | { readonly _tag: "Row"; readonly booking: Booking; readonly live: boolean }

export const Bookings = Native.component({
	name: "SchedulingBookings",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: BookingsMessage,
	reads: { theme: themeSource },
	queries: {
		bookings: { query: ListBookings, args: () => ({}) },
		types: { query: ListEventTypes, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadScheduling.make()),
		PressedReschedule: ($, { id }) => $.run(Router.push(SchedulingRoute, SchedulingRoute.Reschedule({ params: { id } })).pipe(Command.asNoop)),
		PressedCancel: ($, { id }) => $.run(Router.push(SchedulingRoute, SchedulingRoute.Cancel({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const page = h.props.page
		if (!AsyncResult.isSuccess(h.queries.bookings)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.bookings, { label: "Loading bookings", fill: true, retry: BookingsMessage.PressedRetry(), ready: () => null }))
		const all = AsyncResult.getOrElse(h.queries.bookings, () => []).filter((b) => b.host === me)
		if (all.length === 0) return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "No bookings yet", hint: "Share a booking page and what people book shows here." }))
		const types = AsyncResult.getOrElse(h.queries.types, () => [])
		const now = millis(h.props.now)
		const upcoming = all.filter((b) => b.status === "confirmed" && millis(b.end) >= now).sort((a, b) => millis(a.start) - millis(b.start))
		const rest = all.filter((b) => !upcoming.includes(b)).sort((a, b) => millis(b.start) - millis(a.start))
		const entries: ReadonlyArray<Entry> = [
			{ _tag: "Heading", label: upcoming.length === 0 ? "Nothing booked ahead" : `Upcoming · ${upcoming.length}` },
			...upcoming.map((booking) => ({ _tag: "Row" as const, booking, live: true })),
			...(rest.length === 0 ? [] : [{ _tag: "Heading" as const, label: "Past and cancelled" }, ...rest.map((booking) => ({ _tag: "Row" as const, booking, live: false }))]),
		]
		const drawn = (entry: Entry, last: boolean) => {
			if (entry._tag === "Heading") return h.view.style(s.heading).prop("accessible", true).prop("role", "heading").prop("accessibilityLabel", entry.label).children(h.text.style(s.headingText).children(entry.label))
			const b = entry.booking
			const type = types.find((t) => t.id === b.type)?.title ?? "Booking"
			const when = `${dayOf(b.start)}, ${spanOf(b.start, b.end)}`
			const status = b.status === "cancelled" ? "Cancelled" : entry.live ? undefined : "Done"
			return h.view.style(entry.live ? s.row : { ...s.row, ...s.past }).prop("testID", `booking-${b.id}`).children(
				h.view.style(s.top).prop("accessible", true).prop("accessibilityLabel", [b.details.name, type, when, status].filter((x) => x !== undefined).join(". ")).children(
					h.view.style(s.text).children(
						h.text.style(s.name).prop("numberOfLines", 1).children(b.details.name),
						h.text.style(s.meta).prop("numberOfLines", 1).children(`${type} · ${when}`),
					),
					status !== undefined && Badge(h, { label: status, size: "sm", tone: b.status === "cancelled" ? "danger" : "neutral" }),
				),
				entry.live && h.view.style(s.actions).children(
					Button(h, { label: "Reschedule", size: "sm", emphasis: "ghost", onPress: BookingsMessage.PressedReschedule({ id: b.id }), testID: `reschedule-${b.id}` }),
					Button(h, { label: "Cancel", size: "sm", emphasis: "ghost", onPress: BookingsMessage.PressedCancel({ id: b.id }), testID: `cancel-${b.id}` }),
				),
				!last && RowSeparator(h),
			)
		}
		return h.view.style(s.screen).children(
			VirtualList(h, {
				props: {
					keys: entries.map((e, i) => (e._tag === "Heading" ? `heading:${i}` : e.booking.id)),
					itemSize: ROW,
					sizes: entries.map((e) => (e._tag === "Heading" ? HEADING : ROW)),
					initialCount: 20,
					overscan: 6,
				},
				view: (list) =>
					list
						.list(h.scroll.style(s.list).prop("accessibilityLabel", "Bookings").pipe(pageScroll(h, page)))
						.children(LargeTitle(h, page), list.items.map((index) => list.item({ element: drawn(entries[index]!, entries[index + 1]?._tag !== "Row"), index }))),
			}),
		)
	},
})
