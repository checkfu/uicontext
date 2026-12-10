import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { Button, ButtonLabel } from "../../../Button.ts"
import { CopyButton } from "../../../CopyButton.ts"
import { ConfirmDialog } from "../../../Dialog.ts"
import { formatDateTime } from "../../../domain/Time.ts"
import { accepted, Outcome, pending, pendingOf, refused } from "../../../domain/Outcome.ts"
import { localeOf, localeSource } from "../../../Locale.ts"
import { ShownOnce } from "../../../Secret.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, family, font, leading, space, stroke, weight } from "../../../tokens.stylex.ts"
import { Routine, timeZone } from "../domain/Bot.ts"
import { BotsLive } from "../services/Bots.ts"
import { ChangeWebhook } from "../writes.ts"

// A routine's webhook, under its editor: another app runs the routine by sending a POST to an
// address with a key. The key shows once, as it's made; after that only a new key helps, and the
// old one stops working. Removing the webhook asks first.

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.md, paddingTop: space.lg, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	hint: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	address: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	url: {
		flexGrow: 1, minWidth: 0, paddingBlock: space.xs, paddingInline: space.sm, borderRadius: corner.control, overflowWrap: "anywhere",
		fontFamily: family.mono, fontSize: font.xs, backgroundColor: color.raised, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
	},
	actions: { display: "flex", gap: space.sm, flexWrap: "wrap", alignItems: "center" },
	refusal: { margin: 0, color: color.danger, fontSize: font.sm },
})

const Change = Schema.Literals(["Create", "Rotate", "Remove"])

const RoutineWebhookMessage = UiSchema.TaggedEnum({
	ClickedChange: { change: Change },
	ClickedCancel: {},
	ConfirmedChange: {},
	SucceededChange: { change: Change, key: Schema.NullOr(Schema.Redacted(Schema.String)) },
	FailedChange: { change: Change, reason: Schema.String },
	ClickedDone: {},
})

const run = (routine: string, change: typeof Change.Type) =>
	ChangeWebhook.make({ routine, change }).pipe(Command.match({
		onSuccess: (made) => RoutineWebhookMessage.SucceededChange({ change, key: made === null ? null : made.key }),
		onFailure: (e) => RoutineWebhookMessage.FailedChange({ change, reason: e.reason }),
	}))

export const RoutineWebhookNoDeps = Html.component({
	name: "RoutineWebhook",
	props: Schema.Struct({ routine: Routine }),
	model: Schema.Struct({
		/** the key just made, shown until Done */
		shown: Schema.NullOr(Schema.Redacted(Schema.String)),
		/** a new key or removal waiting for the person's OK */
		confirming: Schema.NullOr(Change),
		outcome: Schema.NullOr(Outcome),
	}),
	message: RoutineWebhookMessage,
	reads: { locale: localeSource },
	// the key never outlives the view that showed it
	restore: () => ({ shown: null, confirming: null, outcome: null }),
}).make({
	init: () => ({ shown: null, confirming: null, outcome: null }),
	update: {
		ClickedChange: ($, { change }) => {
			if (pendingOf($.model.outcome) !== null) return $.model
			if (change !== "Create") return $.evolve({ confirming: change })
			return $.evolve({ outcome: pending(change), shown: null }).run(run($.props.routine.id, change))
		},
		ClickedCancel: ($) => $.evolve({ confirming: null }),
		ConfirmedChange: ($) => {
			const change = $.model.confirming
			return change === null ? $.model : $.evolve({ confirming: null, outcome: pending(change), shown: null }).run(run($.props.routine.id, change))
		},
		SucceededChange: ($, { change, key }) => $.evolve({ outcome: accepted(change), shown: key }),
		FailedChange: ($, { change, reason }) => $.evolve({ outcome: refused(change, reason) }),
		ClickedDone: ($) => $.evolve({ shown: null }),
	},
	view: (h, model) => {
		const { routine } = h.props
		const hook = routine.webhook
		const busy = pendingOf(model.outcome)
		const where = { timeZone, locale: localeOf(h, undefined) ?? "en-US" }
		const refusal = model.outcome?._tag === "Refused" ? model.outcome.reason : null
		const id = `webhook-${routine.id}`
		return h.section.attrs({ "aria-labelledby": id, ...sx(styles.root) }).children(
			h.h3.attrs({ id, ...sx(styles.title) }).children("Webhook"),
			...(hook === undefined
				? [
					h.p.key("none").attrs(sx(styles.hint)).children("Let another app run this routine by calling an address, such as when a form is sent or an order comes in."),
					h.div.key("add").attrs(sx(styles.actions)).children(
						Button(h, { size: "sm", emphasis: "outline" }).disabled(busy !== null).on("click", RoutineWebhookMessage.ClickedChange({ change: "Create" }))
							.children(ButtonLabel(h, busy === "Create", "Add webhook", "Adding…")),
					),
				]
				: [
					h.div.key("address").attrs(sx(styles.address)).children(
						h.code.attrs(sx(styles.url)).children(hook.url),
						CopyButton(h, { key: `copy-${routine.id}`, props: { value: hook.url, label: "Copy", accessibleName: "Copy the webhook address" } }),
					),
					h.p.key("how").attrs(sx(styles.hint)).children(
						`Send a POST with the key in an X-Webhook-Key header. Made ${formatDateTime(hook.madeAt, where)}`,
						hook.lastCalledAt === undefined ? "; not called yet." : `; last called ${formatDateTime(hook.lastCalledAt, where)}.`,
					),
					model.shown !== null && ShownOnce(h, {
						key: `key-${routine.id}`,
						props: {
							label: "Webhook key",
							value: model.shown,
							description: "Keep it in the app that calls this routine.",
							doneLabel: "Done",
							agentId: `bot-console-webhook-key:${routine.id}`,
						},
						onEmit: { RequestedDone: () => RoutineWebhookMessage.ClickedDone() },
					}),
					h.div.key("actions").attrs(sx(styles.actions)).children(
						Button(h, { size: "sm", emphasis: "outline" }).disabled(busy !== null).on("click", RoutineWebhookMessage.ClickedChange({ change: "Rotate" }))
							.children(ButtonLabel(h, busy === "Rotate", "New key", "Making a key…")),
						Button(h, { size: "sm", emphasis: "ghost" }).disabled(busy !== null).on("click", RoutineWebhookMessage.ClickedChange({ change: "Remove" }))
							.children(ButtonLabel(h, busy === "Remove", "Remove webhook", "Removing…")),
					),
				]),
			refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
			ConfirmDialog(h, {
				open: model.confirming !== null,
				title: model.confirming === "Remove" ? `Remove the webhook from “${routine.name}”?` : "Make a new key?",
				description: model.confirming === "Remove"
					? "Apps that call its address stop running this routine. A new webhook gets a new address."
					: "The old key stops working at once. Apps using it stop running this routine until you give them the new one.",
				confirmLabel: model.confirming === "Remove" ? "Remove webhook" : "Make new key",
				onCancel: RoutineWebhookMessage.ClickedCancel(),
				onConfirm: RoutineWebhookMessage.ConfirmedChange(),
			}),
		)
	},
})

export const RoutineWebhook = RoutineWebhookNoDeps.pipe(Component.provide(ChangeWebhook.layer.pipe(Layer.provide(BotsLive))))
