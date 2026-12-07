import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Badge } from "../../../../native/Badge.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { ReloadScheduling } from "../../queries/ReloadScheduling.ts"
import { type EventTypeRecord, me } from "../../domain/Scheduling.ts"
import { ListEventTypes } from "../../queries/ListEventTypes.ts"
import { SchedulingRoute } from "../../routes.ts"

// Your booking pages: each event type with its length and where it happens. A row opens the page
// a visitor sees, to book a time on it.

const BookingPagesMessage = UiSchema.TaggedEnum({ PressedType: { host: Schema.String, slug: Schema.String }, PressedRetry: {} })

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingVertical: t.space.lg },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + t.space.lg, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: 2 },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
} as const))

const lengths = (type: EventTypeRecord) => type.durations.map((d) => `${d} min`).join(" or ")

export const BookingPages = Native.component({
	name: "SchedulingBookingPages",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: BookingPagesMessage,
	reads: { theme: themeSource },
	queries: { types: { query: ListEventTypes, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadScheduling.make()),
		PressedType: ($, { host, slug }) => $.run(Router.push(SchedulingRoute, SchedulingRoute.Book({ params: { host, type: slug } })).pipe(Command.asNoop)),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		if (!AsyncResult.isSuccess(h.queries.types)) return h.view.style(s.screen).children(QueryView(h, h.queries.types, { label: "Loading booking pages", fill: true, retry: BookingPagesMessage.PressedRetry(), ready: () => null }))
		const types = AsyncResult.getOrElse(h.queries.types, () => []).filter((t) => t.host === me)
		if (types.length === 0) return h.view.style(s.screen).children(EmptyState(h, { title: "No booking pages yet", hint: "Make one in the browser, then share its link." }))
		return h.scroll.style(s.screen).contentContainerStyle(s.content).children(
			types.map((type) =>
				Pressable(h, { onPress: BookingPagesMessage.PressedType({ host: type.host, slug: type.slug }), props: { pressedStyle: s.rowPressed } })
					.key(type.id)
					.style(s.row)
					.prop("role", "button")
					.prop("accessibilityLabel", [type.title, lengths(type), type.location, type.active ? undefined : "Paused"].filter((x) => x !== undefined).join(". "))
					.prop("testID", `type-${type.slug}`)
					.children(
						h.view.style(s.text).children(
							h.text.style(s.title).prop("numberOfLines", 1).children(type.title),
							h.text.style(s.meta).prop("numberOfLines", 1).children(`${lengths(type)} · ${type.location}`),
						),
						!type.active && Badge(h, { label: "Paused", size: "sm" }),
					)),
		)
	},
})
