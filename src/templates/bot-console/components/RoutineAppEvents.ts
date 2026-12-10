import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { Button, ButtonLabel } from "../../../Button.ts"
import { CopyButton } from "../../../CopyButton.ts"
import { ConfirmDialog } from "../../../Dialog.ts"
import { Select } from "../../../FormControls.ts"
import { formatDateTime } from "../../../domain/Time.ts"
import { accepted, Outcome, pending, pendingOf, refused } from "../../../domain/Outcome.ts"
import { localeOf, localeSource } from "../../../Locale.ts"
import { ShownOnce } from "../../../Secret.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, family, font, leading, space, stroke, weight } from "../../../tokens.stylex.ts"
import { EventApp, eventAppName, eventApps, Routine, timeZone } from "../domain/Bot.ts"
import { BotsLive } from "../services/Bots.ts"
import { type AppEventChange, ChangeAppEvent } from "../writes.ts"

// A routine started by another app's events, under its webhook: pick the app (code host, issue
// tracker, error tracker, on-call or another app), give it the address and the signing secret,
// shown once. A new secret, or another app, stops the old secret at once, so both ask first.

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
	pick: { flexGrow: 1, flexBasis: "10rem", minWidth: 0, maxWidth: "16rem" },
	refusal: { margin: 0, color: color.danger, fontSize: font.sm },
})

const Message = UiSchema.TaggedEnum({
	PickedApp: { app: EventApp },
	ClickedChange: { change: Schema.Literals(["Listen", "Rotate", "Stop"]) },
	ClickedCancel: {},
	ConfirmedChange: {},
	SucceededChange: { change: Schema.String, key: Schema.NullOr(Schema.Redacted(Schema.String)) },
	FailedChange: { change: Schema.String, reason: Schema.String },
	ClickedDone: {},
})

const run = (routine: string, change: AppEventChange) =>
	ChangeAppEvent.make({ routine, change }).pipe(Command.match({
		onSuccess: (made) => Message.SucceededChange({ change: change._tag, key: made === null ? null : made.key }),
		onFailure: (e) => Message.FailedChange({ change: change._tag, reason: e.reason }),
	}))

export const RoutineAppEventsNoDeps = Html.component({
	name: "RoutineAppEvents",
	props: Schema.Struct({ routine: Routine }),
	model: Schema.Struct({
		/** the app picked for listening, or to switch to */
		app: EventApp,
		/** the secret just made, shown until Done */
		shown: Schema.NullOr(Schema.Redacted(Schema.String)),
		/** a change that stops the old secret, waiting for the person's OK */
		confirming: Schema.NullOr(Schema.Literals(["Listen", "Rotate", "Stop"])),
		outcome: Schema.NullOr(Outcome),
	}),
	message: Message,
	reads: { locale: localeSource },
	// the secret never outlives the view that showed it
	restore: (model) => ({ ...model, shown: null, confirming: null, outcome: null }),
}).make({
	init: ({ props }) => ({ app: props.routine.appEvent?.app ?? "code", shown: null, confirming: null, outcome: null }),
	update: {
		PickedApp: ($, { app }) => $.evolve({ app }),
		ClickedChange: ($, { change }) => {
			if (pendingOf($.model.outcome) !== null) return $.model
			const listening = $.props.routine.appEvent
			// the first app needs no OK; anything that replaces a secret does
			if (change === "Listen" && listening === undefined) return $.evolve({ outcome: pending(change), shown: null }).run(run($.props.routine.id, { _tag: "Listen", app: $.model.app }))
			if (change === "Listen" && listening?.app === $.model.app) return $.model
			return $.evolve({ confirming: change })
		},
		ClickedCancel: ($) => $.evolve({ confirming: null }),
		ConfirmedChange: ($) => {
			const change = $.model.confirming
			if (change === null) return $.model
			const ask: AppEventChange = change === "Listen" ? { _tag: "Listen", app: $.model.app } : change === "Rotate" ? { _tag: "Rotate" } : { _tag: "Stop" }
			return $.evolve({ confirming: null, outcome: pending(change), shown: null }).run(run($.props.routine.id, ask))
		},
		SucceededChange: ($, { change, key }) => $.evolve({ outcome: accepted(change), shown: key }),
		FailedChange: ($, { change, reason }) => $.evolve({ outcome: refused(change, reason) }),
		ClickedDone: ($) => $.evolve({ shown: null }),
	},
	view: (h, model) => {
		const { routine } = h.props
		const on = routine.appEvent
		const busy = pendingOf(model.outcome)
		const where = { timeZone, locale: localeOf(h, undefined) ?? "en-US" }
		const refusal = model.outcome?._tag === "Refused" ? model.outcome.reason : null
		const id = `app-events-${routine.id}`
		const name = on === undefined ? "" : eventAppName(on.app)
		const sends = eventApps.find((a) => a.app === on?.app)?.sends ?? "it sends an event"
		const picker = Select(h, { size: "sm", style: styles.pick }).attrs({ "aria-label": "App" }).value(model.app)
			.on("change", ({ value }) => {
				const app = eventApps.find((a) => a.app === value)?.app
				return app === undefined ? undefined : Message.PickedApp({ app })
			})
			.children(...eventApps.map((a) => h.option.attrs({ value: a.app }).children(a.name)))
		return h.section.attrs({ "aria-labelledby": id, ...sx(styles.root) }).children(
			h.h3.attrs({ id, ...sx(styles.title) }).children("App events"),
			...(on === undefined
				? [
					h.p.key("none").attrs(sx(styles.hint)).children("Run this routine when another app has news, such as a new issue, an error or an incident."),
					h.div.key("add").attrs(sx(styles.actions)).children(
						picker,
						Button(h, { size: "sm", emphasis: "outline" }).disabled(busy !== null).on("click", Message.ClickedChange({ change: "Listen" }))
							.children(ButtonLabel(h, busy === "Listen", "Run on its events", "Setting up…")),
					),
				]
				: [
					h.p.key("on").attrs(sx(styles.hint)).children(
						`Runs when ${sends} in ${name}. Set up ${formatDateTime(on.madeAt, where)}`,
						on.lastEventAt === undefined ? "; no events yet." : `; last event ${formatDateTime(on.lastEventAt, where)}.`,
					),
					h.div.key("address").attrs(sx(styles.address)).children(
						h.code.attrs({ "aria-label": "Event address", ...sx(styles.url) }).children(on.url),
						CopyButton(h, { key: `copy-${routine.id}`, props: { value: on.url, label: "Copy", accessibleName: "Copy the event address" } }),
					),
					model.shown !== null && ShownOnce(h, {
						key: `secret-${routine.id}`,
						props: {
							label: "Signing secret",
							value: model.shown,
							description: `In ${name}'s webhook settings, give it this address and this secret. It isn't shown again.`,
							doneLabel: "Done",
							agentId: `bot-console-event-secret:${routine.id}`,
						},
						onEmit: { RequestedDone: () => Message.ClickedDone() },
					}),
					h.div.key("actions").attrs(sx(styles.actions)).children(
						Button(h, { size: "sm", emphasis: "outline" }).disabled(busy !== null).on("click", Message.ClickedChange({ change: "Rotate" }))
							.children(ButtonLabel(h, busy === "Rotate", "New secret", "Making a secret…")),
						Button(h, { size: "sm", emphasis: "ghost" }).disabled(busy !== null).on("click", Message.ClickedChange({ change: "Stop" }))
							.children(ButtonLabel(h, busy === "Stop", "Stop", "Stopping…")),
					),
					h.div.key("switch").attrs(sx(styles.actions)).children(
						picker,
						Button(h, { size: "sm", emphasis: "ghost" }).disabled(busy !== null || model.app === on.app).on("click", Message.ClickedChange({ change: "Listen" }))
							.children(ButtonLabel(h, busy === "Listen", "Switch app", "Switching…")),
					),
				]),
			refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
			ConfirmDialog(h, {
				open: model.confirming !== null,
				title: model.confirming === "Stop" ? `Stop running “${routine.name}” on ${name} events?` : model.confirming === "Rotate" ? "Make a new secret?" : `Switch to ${eventAppName(model.app)}?`,
				description: model.confirming === "Stop"
					? `Events from ${name} stop running this routine.`
					: `The old secret stops working at once. ${name} can't run this routine until it has the new one.`,
				confirmLabel: model.confirming === "Stop" ? "Stop" : model.confirming === "Rotate" ? "Make new secret" : "Switch app",
				onCancel: Message.ClickedCancel(),
				onConfirm: Message.ConfirmedChange(),
			}),
		)
	},
})

export const RoutineAppEvents = RoutineAppEventsNoDeps.pipe(Component.provide(ChangeAppEvent.layer.pipe(Layer.provide(BotsLive))))
