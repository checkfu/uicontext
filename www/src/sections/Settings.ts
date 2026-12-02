import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../src/Button.ts"
import { SettingItem, SettingList } from "../../../src/kit/SettingList.ts"
import { SettingsBody, SettingsSection } from "../../../src/kit/Settings.ts"
import { sx } from "../../../src/Sx.ts"
import { color, radius } from "../../../src/tokens.stylex.ts"
import { Section } from "../Section.ts"

// K-SETTINGS: a settings page with two sections. Each switch or choice asks; here the answer comes back
// at once, except that the model can't be "Deep" while exports are off (a pretend rule, refused).

const Message = UiSchema.TaggedEnum({
	RequestedSwitch: { id: Schema.String, on: Schema.Boolean },
	RequestedChoice: { id: Schema.String, value: Schema.String },
})

const start: ReadonlyArray<SettingItem> = [
	{
		id: "dm",
		label: "Direct messages",
		description: "People can message the agent directly.",
		whenOff: "Messages sent to it directly are refused.",
		on: true,
	},
	{
		id: "model",
		label: "Model",
		description: "Used for every reply unless a channel picks another.",
		options: [
			{ value: "fast", label: "Fast" },
			{ value: "deep", label: "Deep" },
		],
		value: "fast",
	},
	{ id: "exports", label: "Exports", description: "Let members export conversations.", on: false },
]

const styles = stylex.create({
	frame: {
		overflow: "hidden",
		display: "flex",
		flexDirection: "column",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.app,
	},
})

export const SettingsPageSection = Html.component({
	name: "SettingsPageSection",
	model: Schema.Struct({ items: Schema.Array(SettingItem) }),
	message: Message,
}).make({
	init: () => ({ items: start }),
	update: {
		RequestedSwitch: ($, { id, on }) =>
			$.evolve({ items: (all) => all.map((i) => (i.id === id ? { ...i, on, outcome: undefined } : i)) }),
		RequestedChoice: ($, { id, value }) =>
			$.evolve({
				items: (all) =>
					all.map((i) =>
						i.id !== id
							? i
							: value === "deep" && all.find((x) => x.id === "exports")?.on !== true
								? { ...i, outcome: { _tag: "Refused", request: id, reason: "Deep needs exports turned on first." } }
								: { ...i, value, outcome: undefined },
					),
			}),
	},
	view: (h, model) =>
		Section(h, {
			title: "Settings page and setting rows",
			children: [
				h.div.attrs(sx(styles.frame)).children(
					SettingsBody(h, {
						title: "Agent settings",
						lead: "How the agent works in this workspace. Changes apply to new conversations.",
						children: [
							SettingsSection(h, {
								title: "Behavior",
								description: "What it may do, and with which model.",
								aside: [Button(h, { size: "sm" }).children("Reset")],
								children: [
									SettingList(h, {
										key: "behavior",
										props: { label: "Behavior", agentId: "gallery-settings", items: model.items },
										onEmit: {
											RequestedSwitch: ({ id, on }) => Message.RequestedSwitch({ id, on }),
											RequestedChoice: ({ id, value }) => Message.RequestedChoice({ id, value }),
										},
									}),
								],
							}),
							SettingsSection(h, {
								title: "Organization",
								description: "Set by the Owner.",
								children: [
									SettingList(h, {
										key: "organization",
										props: {
											label: "Organization",
											agentId: "gallery-settings-org",
											readOnly: "Only the Owner can change these.",
											items: [{ id: "retention", label: "Keep conversations for a year", on: true }],
										},
										onEmit: { RequestedSwitch: () => undefined, RequestedChoice: () => undefined },
									}),
								],
							}),
						],
					}),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
