import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { ListBookings } from "../../queries/ListBookings.ts"
import { ListEventTypes } from "../../queries/ListEventTypes.ts"
import { reasonOf } from "../commands.ts"
import { dayOf, spanOf } from "../time.ts"
import { ReloadScheduling } from "../../queries/ReloadScheduling.ts"
import { CancelBooking } from "../../writes.ts"

// Cancelling a booking: what it is, a reason the guest will read, and the button. It frees the
// time and goes back.

const CancelMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	ChangedReason: { value: Schema.String },
	PressedCancel: {},
	SucceededCancel: { name: Schema.String },
	FailedCancel: { reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.lg },
	head: { gap: t.space.xs },
	title: { ...t.type.section, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

export const Cancel = Native.component({
	name: "SchedulingCancel",
	props: Schema.Struct({ id: Schema.String }),
	model: Schema.Struct({ reason: Schema.String, error: Schema.NullOr(Schema.String), busy: Schema.Boolean }),
	message: CancelMessage,
	reads: { theme: themeSource },
	queries: {
		bookings: { query: ListBookings, args: () => ({}) },
		types: { query: ListEventTypes, args: () => ({}) },
	},
}).make({
	init: () => ({ reason: "", error: null, busy: false }),
	update: {
		PressedRetry: ($) => $.run(ReloadScheduling.make()),
		ChangedReason: ($, { value }) => $.evolve({ reason: value }),
		PressedCancel: ($) =>
			$.model.busy
				? $.model
				: $.evolve({ busy: true, error: null }).run(
					CancelBooking.make({ id: $.props.id, reason: $.model.reason.trim() }).pipe(Command.match({
						onSuccess: (b) => CancelMessage.SucceededCancel({ name: b.details.name }),
						onFailure: (e) => CancelMessage.FailedCancel({ reason: reasonOf(e) }),
					})),
				),
		SucceededCancel: ($, { name }) =>
			$.evolve({ busy: false })
				.send(ToastProvider, showToast({ id: `cancelled:${$.props.id}`, title: `Cancelled ${name}`, variant: "success" }))
				.run(Router.Back.make().pipe(Command.asNoop)),
		FailedCancel: ($, { reason }) => $.evolve({ busy: false, error: reason }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		if (!AsyncResult.isSuccess(h.queries.bookings)) return h.view.style(s.screen).children(QueryView(h, h.queries.bookings, { label: "Loading the booking", fill: true, retry: CancelMessage.PressedRetry(), ready: () => null }))
		const booking = AsyncResult.getOrElse(h.queries.bookings, () => []).find((b) => b.id === h.props.id)
		if (booking === undefined) return h.view.style(s.screen).children(EmptyState(h, { title: "This booking is gone", hint: "It may have been removed." }))
		if (booking.status === "cancelled") return h.view.style(s.screen).children(EmptyState(h, { title: "Already cancelled", hint: "Nothing more to do." }))
		const type = AsyncResult.getOrElse(h.queries.types, () => []).find((t) => t.id === booking.type)?.title ?? "Booking"
		const heading = `${type} with ${booking.details.name}`
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
			h.view.style(s.head).children(
				h.view.prop("accessible", true).prop("role", "heading").prop("accessibilityLabel", heading).children(h.text.style(s.title).children(heading)),
				h.text.style(s.meta).children(`${dayOf(booking.start)}, ${spanOf(booking.start, booking.end)}`),
			),
			TextField(h, { key: "reason", label: "Reason", optional: true, multiline: true, value: model.reason, description: `${booking.details.name.split(" ")[0]} will see it.`, onChange: (value) => CancelMessage.ChangedReason({ value }), testID: "cancel-reason" }),
			model.error !== null && h.view.prop("accessible", true).prop("role", "alert").prop("accessibilityLabel", model.error).children(h.text.style(s.error).children(model.error)),
			Button(h, { label: "Cancel booking", tone: "danger", busy: model.busy, busyLabel: "Cancelling…", onPress: CancelMessage.PressedCancel(), testID: "cancel-submit" }),
		)
	},
})
