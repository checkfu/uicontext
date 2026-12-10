import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { BarButtons } from "../../../../native/BarActions.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { type AssistantSettings, SettingSwitch } from "../../domain/Team.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ReloadTeam } from "../../queries/ReloadTeam.ts"
import { Loaded } from "../Loaded.ts"
import { SaveSettings } from "../../writes.ts"

// Scout's settings on a phone: what it's called, what it's told, and what it may do. A switch
// saves at once; the name and instructions save together with Save, in the bar.

const SettingsMessage = UiSchema.TaggedEnum({
	ToggledSetting: { field: SettingSwitch, on: Schema.Boolean },
	EditedName: { text: Schema.String },
	EditedInstructions: { text: Schema.String },
	PressedSave: {},
	PressedDiscard: {},
	PressedRetry: {},
	Saved: { request: Schema.Number },
	FailedSave: { request: Schema.Number, reason: Schema.String },
})

const SettingsModel = Schema.Struct({
	/** the name and instructions as edited, before Save */
	name: Schema.NullOr(Schema.String),
	instructions: Schema.NullOr(Schema.String),
	/** switches turned and not saved yet */
	switches: Schema.Record(Schema.String, Schema.Boolean),
	saving: Schema.NullOr(Schema.Number),
	request: Schema.Number,
	error: Schema.NullOr(Schema.String),
})
type SettingsModel = typeof SettingsModel.Type

const effective = (model: SettingsModel, saved: AssistantSettings): AssistantSettings => ({
	...saved,
	...model.switches,
	name: model.name ?? saved.name,
	instructions: model.instructions ?? saved.instructions,
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, paddingBottom: t.space.xxl },
	column: { gap: t.space.xl },
	// under a large title, which brings its own inset
	titled: { paddingHorizontal: 0, paddingTop: 0 },
	titledColumn: { paddingHorizontal: t.space.xl },
	section: { gap: t.space.lg, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	heading: { ...t.type.cardTitle, color: t.color.fg },
	note: { ...t.type.meta, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

export const SettingsScreen = Native.component({
	name: "SettingsScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: SettingsModel,
	message: SettingsMessage,
	reads: { theme: themeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) } },
}).make({
	init: () => ({ name: null, instructions: null, switches: {}, saving: null, request: 0, error: null }),
	update: {
		ToggledSetting: ($, { field, on }) => {
			if (!AsyncResult.isSuccess($.queries.settings)) return $.model
			const saved = $.queries.settings.value
			const request = $.model.request + 1
			// a switch saves on its own, with the saved name and instructions
			return $.evolve({ switches: (all) => ({ ...all, [field]: on }), request, error: null }).run(
				SaveSettings.make({ ...saved, ...$.model.switches, [field]: on }).pipe(Command.match({
					onSuccess: () => SettingsMessage.Saved({ request }),
					onFailure: (e) => SettingsMessage.FailedSave({ request, reason: e.reason }),
				})),
			)
		},
		EditedName: ($, { text }) => $.evolve({ name: text, error: null }),
		EditedInstructions: ($, { text }) => $.evolve({ instructions: text, error: null }),
		PressedDiscard: ($) => $.evolve({ name: null, instructions: null, error: null }),
		PressedRetry: ($) => $.run(ReloadTeam.make()),
		PressedSave: ($) => {
			if (!AsyncResult.isSuccess($.queries.settings) || $.model.saving !== null) return $.model
			const request = $.model.request + 1
			return $.evolve({ saving: request, request, error: null }).run(
				SaveSettings.make(effective($.model, $.queries.settings.value)).pipe(Command.match({
					onSuccess: () => SettingsMessage.Saved({ request }),
					onFailure: (e) => SettingsMessage.FailedSave({ request, reason: e.reason }),
				})),
			)
		},
		Saved: ($, { request }) => $.model.saving === request
			? $.evolve({ saving: null, name: null, instructions: null }).send(ToastProvider, showToast({ id: `saved:${request}`, title: "Saved", description: "The agent uses these from its next reply.", variant: "success" }))
			: request === $.model.request ? $.evolve({ switches: {} }) : $.model,
		FailedSave: ($, { request, reason }) => $.evolve({
			saving: (s) => (s === request ? null : s),
			switches: (all) => (request === $.model.request ? {} : all),
			error: reason,
		}),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const page = h.props.page
		const titled = drawsLargeTitle(h, page)
		return h.view.style(s.screen).children(
			!AsyncResult.isSuccess(h.queries.settings) && LargeTitle(h, page),
			Loaded(h, h.queries.settings, {
				label: "Loading settings",
				failed: "Couldn't load the assistant's settings.",
				retry: SettingsMessage.PressedRetry(),
				ready: (saved) => {
					const settings = effective(model, saved)
					const unsaved = (model.name !== null && model.name !== saved.name) || (model.instructions !== null && model.instructions !== saved.instructions)
					const toggle = (field: SettingSwitch, label: string) =>
						Switch(h, { key: field, checked: settings[field], label, onToggle: (on) => SettingsMessage.ToggledSetting({ field, on }) })
					// Discard and Save sit in the bar while the name or instructions differ from what's saved
					return BarButtons(h, {
						key: "bar",
						props: { actions: [
							{ id: "discard", label: "Discard", disabled: !unsaved || model.saving !== null },
							{ id: "save", label: model.saving !== null ? "Saving…" : "Save", tone: "primary", disabled: !unsaved || model.saving !== null },
						] },
						onEmit: { Pressed: ({ action }) => (action === "save" ? SettingsMessage.PressedSave() : SettingsMessage.PressedDiscard()) },
						fill: true,
						view: () => h.scroll.style(s.screen).contentContainerStyle({ ...s.content, ...(titled ? s.titled : {}) }).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, page)).children(
							LargeTitle(h, page),
							h.view.style({ ...s.column, ...(titled ? s.titledColumn : {}) }).children(
								h.view.style(s.section).children(
									h.text.style(s.heading).prop("role", "heading").children("Identity"),
									h.text.style(s.note).children(`Members ask it with @${settings.name || "its name"}.`),
									TextField(h, { key: "name", label: "Name", value: settings.name, onChange: (text) => SettingsMessage.EditedName({ text }), autoCapitalize: "words", testID: "settings-name" }),
									TextField(h, { key: "instructions", label: "Instructions", description: "What it does for this team, in plain words.", value: settings.instructions, onChange: (text) => SettingsMessage.EditedInstructions({ text }), multiline: true, testID: "settings-instructions" }),
									model.error !== null && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(model.error),
								),
								h.view.style(s.section).children(
									h.text.style(s.heading).prop("role", "heading").children("Behavior"),
									toggle("mentionsOnly", "Only answer when mentioned"),
									toggle("askBeforeChanges", "Ask before changing issues"),
									toggle("privateReplies", "Reply privately when only one person needs to know"),
								),
							),
						),
					})
				},
			}),
		)
	},
})
