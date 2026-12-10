import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { accepted, Outcome, pending, pendingOf, refused } from "../../../domain/Outcome.ts"
import { localeOf, localeSource } from "../../../Locale.ts"
import { NotificationPermission, notificationPermission, RequestNotifications } from "../../../Notifications.ts"
import { RadioGroup } from "../../../RadioGroup.ts"
import { SegmentedControl } from "../../../SegmentedControl.ts"
import { Switch } from "../../../Switch.ts"
import { sx } from "../../../Sx.ts"
import { color, font, leading, space, weight } from "../../../tokens.stylex.ts"
import { Bot, checkIns, modelOf, type SettingChange } from "../domain/Bot.ts"
import { BotsLive } from "../services/Bots.ts"
import { alertsHint, alertsState, checkInHint, fallbackChoices, modelChoices, modelNote } from "../settings.ts"
import { ChangeSettings } from "../writes.ts"

// A bot's own settings, in its profile: keep it at the top of the sidebar, let its messages reach
// this device as alerts, how often it checks in, and the model it runs on with its fallback. Turning alerts on asks the browser first; a
// browser that blocks them, or has none, says so instead of pretending.

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.lg },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	setting: { display: "flex", flexDirection: "column", gap: space.xs },
	label: { fontSize: font.sm, fontWeight: weight.medium },
	hint: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	warn: { color: color.warning },
	refusal: { margin: 0, color: color.danger, fontSize: font.sm },
})

/** What the browser allows now; "unsupported" where it has no notifications. */
const ReadPermission = Command.make("bot-console/ReadPermission", { args: {} }, () => Effect.sync(() => notificationPermission()))

const BotSettingsMessage = UiSchema.TaggedEnum({
	ReadPermission: { permission: NotificationPermission },
	RequestedChange: { change: Schema.Unknown },
	ToggledAlerts: { on: Schema.Boolean },
	AnsweredPermission: { permission: NotificationPermission },
	SucceededChange: { request: Schema.String },
	FailedChange: { request: Schema.String, reason: Schema.String },
})

const change = (bot: string, c: SettingChange) => {
	const request = c._tag
	return ChangeSettings.make({ bot, change: c }).pipe(Command.match({
		onSuccess: () => BotSettingsMessage.SucceededChange({ request }),
		onFailure: (e) => BotSettingsMessage.FailedChange({ request, reason: e.reason }),
	}))
}

export const BotSettingsNoDeps = Html.component({
	name: "BotSettings",
	props: Schema.Struct({ bot: Bot, where: Schema.String }),
	model: Schema.Struct({ permission: Schema.NullOr(NotificationPermission), outcome: Schema.NullOr(Outcome) }),
	message: BotSettingsMessage,
	reads: { locale: localeSource },
	restore: () => ({ permission: null, outcome: null }),
}).make({
	init: ($) => $.set({ permission: null, outcome: null }).run(ReadPermission.make({}).pipe(Command.map((permission) => BotSettingsMessage.ReadPermission({ permission })))),
	update: {
		ReadPermission: ($, { permission }) => $.evolve({ permission }),
		RequestedChange: ($, { change: c }) => {
			const setting = c as SettingChange
			return $.evolve({ outcome: pending(setting._tag) }).run(change($.props.bot.id, setting))
		},
		// turning alerts on asks the browser first; off needs no one's leave
		ToggledAlerts: ($, { on }) => on
			? $.evolve({ outcome: pending("Alerts") }).run(RequestNotifications.make({}).pipe(Command.map((permission) => BotSettingsMessage.AnsweredPermission({ permission }))))
			: $.evolve({ outcome: pending("Alerts") }).run(change($.props.bot.id, { _tag: "Alerts", on: false })),
		AnsweredPermission: ($, { permission }) => permission === "granted" || permission === "default"
			? $.evolve({ permission }).run(change($.props.bot.id, { _tag: "Alerts", on: true }))
			: $.evolve({ permission, outcome: null }),
		SucceededChange: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		FailedChange: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
	},
	view: (h, model) => {
		const { bot, where } = h.props
		const busy = pendingOf(model.outcome)
		const alerts = alertsState(bot, model.permission)
		const set = (c: SettingChange) => BotSettingsMessage.RequestedChange({ change: c })
		const refusal = model.outcome?._tag === "Refused" ? model.outcome.reason : null
		const id = `settings-${where}`
		return h.section.attrs({ "aria-labelledby": id, ...sx(styles.root) }).children(
			h.h3.attrs({ id, ...sx(styles.title) }).children("Settings"),
			h.div.attrs(sx(styles.setting)).children(
				Switch(h, { key: "pin", checked: bot.pinned === true, disabled: busy === "Pin", label: "Pin to sidebar", onToggle: (on) => set({ _tag: "Pin", on }) }),
			),
			h.div.attrs(sx(styles.setting)).children(
				Switch(h, {
					key: "alerts", checked: alerts === "on", disabled: busy === "Alerts" || alerts === "unsupported", label: "Alerts on this device",
					onToggle: (on) => BotSettingsMessage.ToggledAlerts({ on }),
				}),
				h.p.attrs(sx(styles.hint, alerts === "blocked" && styles.warn)).children(alertsHint(bot, alerts)),
			),
			h.div.attrs(sx(styles.setting)).children(
				h.span.attrs({ id: `checkin-${where}`, ...sx(styles.label) }).children("Check in"),
				SegmentedControl(h, {
					key: "checkin", label: "Check in", value: bot.checkIn ?? "off", fullWidth: true, size: "sm",
					options: checkIns.map((c) => ({ value: c.value, label: c.label })),
					onChange: (value) => set({ _tag: "CheckIn", rhythm: checkIns.find((c) => c.value === value)?.value ?? "off" }),
				}),
				h.p.attrs({ role: "status", ...sx(styles.hint) }).children(checkInHint(bot, localeOf(h, undefined) ?? "en-US")),
			),
			h.div.attrs(sx(styles.setting)).children(
				RadioGroup(h, {
					id: `model-${where}`, key: "model", label: "Model", value: modelOf(bot), disabled: busy === "Model",
					options: modelChoices(), onChange: (model) => set({ _tag: "Model", model }),
				}),
				h.p.attrs({ role: "status", ...sx(styles.hint) }).children(modelNote(bot)),
			),
			h.div.attrs(sx(styles.setting)).children(
				RadioGroup(h, {
					id: `fallback-${where}`, key: "fallback", label: "When it's busy, try", value: bot.fallback ?? "", disabled: busy === "Fallback",
					options: fallbackChoices(bot), onChange: (model) => set({ _tag: "Fallback", model }),
				}),
			),
			refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
		)
	},
})

export const BotSettings = BotSettingsNoDeps.pipe(Component.provide(ChangeSettings.layer.pipe(Layer.provide(BotsLive))))
