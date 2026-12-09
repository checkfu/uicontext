import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, pendingOf, refused } from "../../../../domain/Outcome.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { GroupedList, GroupedRow, GroupedSection } from "../../../../native/GroupedList.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { Switch } from "../../../../native/Switch.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type Bot, checkIns, modelOf, SettingChange } from "../../domain/Bot.ts"
import { ReloadBots } from "../../queries/ReloadBots.ts"
import { WatchBots } from "../../queries/WatchBots.ts"
import { alertsHint, alertsState, checkInHint, fallbackChoices, modelChoices, modelNote } from "../../settings.ts"
import { ChangeSettings } from "../../writes.ts"

// A bot's own settings on a phone: pin it to the top of the list, its alerts, how often it checks in,
// and the model it runs on with the one it falls back on. Whether the phone lets the app alert at all is the app's push module's to say; this
// screen keeps the bot's side of it.

const SettingsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	RequestedChange: { change: SettingChange },
	SucceededChange: { request: Schema.String },
	FailedChange: { request: Schema.String, reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.grouped },
	// a control that isn't a row, on the ground between the groups, its words on their margin
	setting: { gap: t.space.sm },
	label: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl },
	hint: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl },
	refusal: { ...t.type.meta, color: t.color.danger, paddingHorizontal: t.space.xl },
	// a card like the grouped rows above it
	choices: { paddingHorizontal: t.space.xl, paddingVertical: t.space.xs, borderRadius: t.corner.card, borderCurve: "continuous", backgroundColor: t.scheme === "dark" ? t.color.raised : t.color.panel },
} as const))

export const SettingsScreen = Native.component({
	name: "SettingsScreen",
	props: Schema.Struct({ bot: Schema.String }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }),
	message: SettingsMessage,
	reads: { theme: themeSource },
	queries: { bots: { query: WatchBots, args: () => ({}) } },
}).make({
	init: () => ({ outcome: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadBots.make()),
		RequestedChange: ($, { change }) => {
			const request = change._tag
			return $.evolve({ outcome: pending(request) }).run(ChangeSettings.make({ bot: $.props.bot, change }).pipe(Command.match({
				onSuccess: () => SettingsMessage.SucceededChange({ request }),
				onFailure: (e) => SettingsMessage.FailedChange({ request, reason: e.reason }),
			})))
		},
		SucceededChange: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		FailedChange: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		if (!AsyncResult.isSuccess(h.queries.bots)) return h.view.style(s.screen).children(QueryView(h, h.queries.bots, { label: "Loading the bot", fill: true, retry: SettingsMessage.PressedRetry(), ready: () => null }))
		const bot: Bot | undefined = h.queries.bots.value.find((b) => b.id === h.props.bot)
		if (bot === undefined) return h.view.style(s.screen).children(h.text.style(s.hint).children("This bot doesn't exist."))
		const busy = pendingOf(model.outcome)
		const alerts = alertsState(bot, null)
		const set = (change: SettingChange) => SettingsMessage.RequestedChange({ change })
		return GroupedList(h, {
			label: `${bot.name} settings`,
			children: [
				GroupedSection(h, {
					key: "pin",
					note: `${bot.name} stays above the others in your bots.`,
					rows: [GroupedRow(h, { label: "Pin to the top", end: Switch(h, { key: "pin", checked: bot.pinned === true, disabled: busy === "Pin", ariaLabel: "Pin to the top", onToggle: (on) => set({ _tag: "Pin", on }), testID: "setting-pin" }) })],
				}),
				GroupedSection(h, {
					key: "alerts",
					note: alertsHint(bot, alerts).replace("this device", "your phone"),
					rows: [GroupedRow(h, { label: "Alerts", end: Switch(h, { key: "alerts", checked: alerts === "on", disabled: busy === "Alerts", ariaLabel: "Alerts", onToggle: (on) => set({ _tag: "Alerts", on }), testID: "setting-alerts" }) })],
				}),
				h.view.key("checkin").style(s.setting).children(
					h.text.style(s.label).prop("role", "heading").children("Check in"),
					SegmentedControl(h, {
						key: "checkin", label: "Check in", value: bot.checkIn ?? "off", fullWidth: true,
						options: checkIns.map((c) => ({ value: c.value, label: c.label })),
						onChange: (value) => set({ _tag: "CheckIn", rhythm: checkIns.find((c) => c.value === value)?.value ?? "off" }),
					}),
					h.text.style(s.hint).prop("accessibilityLiveRegion", "polite").children(checkInHint(bot)),
				),
				// the model it thinks with, and the one a step tries when that one is busy
				h.view.key("model").style(s.setting).children(
					h.text.style(s.label).prop("role", "heading").children("Model"),
					h.view.style(s.choices).children(RadioGroup(h, { key: "model", ariaLabel: "Model", value: modelOf(bot), disabled: busy === "Model", options: modelChoices(), onChange: (value) => set({ _tag: "Model", model: value }), testID: "setting-model" })),
					h.text.style(s.hint).prop("accessibilityLiveRegion", "polite").children(modelNote(bot)),
				),
				h.view.key("fallback").style(s.setting).children(
					h.text.style(s.label).prop("role", "heading").children("When it's busy, try"),
					h.view.style(s.choices).children(RadioGroup(h, { key: "fallback", ariaLabel: "When it's busy, try", value: bot.fallback ?? "", disabled: busy === "Fallback", options: fallbackChoices(bot), onChange: (value) => set({ _tag: "Fallback", model: value }), testID: "setting-fallback" })),
				),
				model.outcome?._tag === "Refused" && h.text.key("refusal").style(s.refusal).prop("role", "alert").children(model.outcome.reason),
			],
		})
	},
})
