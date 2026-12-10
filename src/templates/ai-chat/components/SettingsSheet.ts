import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../Button.ts"
import { ModelPicker } from "../../../chat/ModelPicker.ts"
import { formatNumber } from "../../../domain/Format.ts"
import { Textarea } from "../../../FormControls.ts"
import { QueryView } from "../../../QueryView.ts"
import { SegmentedControl } from "../../../SegmentedControl.ts"
import { Sheet } from "../../../Sheet.ts"
import { Switch } from "../../../Switch.ts"
import { sx } from "../../../Sx.ts"
import { color, font, leading, space, weight } from "../../../tokens.stylex.ts"
import { type ChatSettings, SettingsTag, Theme } from "../domain/Chat.ts"
import { GetSettings } from "../queries/GetSettings.ts"
import { ReloadChats } from "../queries/ReloadChats.ts"
import { Chats, ChatsLive } from "../services/Chats.ts"
import { only } from "../../../Emit.ts"
import { localeSource } from "../../../Locale.ts"

// The settings sheet: how the app looks, the model new chats start with, what the assistant is told
// about the person, and whether it remembers across chats. A switch or a pick saves at once; the
// instructions save with their own button, so half a sentence is never sent with the next chat.

const LIMIT = 1_500

export const SettingsSheetMessage = UiSchema.TaggedEnum({
	PickedTheme: { theme: Theme },
	PickedDefaultModel: { model: Schema.String },
	ToggledMemory: { on: Schema.Boolean },
	EditedInstructions: { text: Schema.String },
	ClickedSaveInstructions: {},
	ClickedClose: {},
	ClickedRetry: {},
	SucceededSaveSettings: { instructions: Schema.Boolean },
	FailedSaveSettings: { reason: Schema.String },
})

export const SettingsSheetEvents = UiSchema.TaggedEnum({ RequestedClose: {} })

export class SaveSettings extends Command.Service<SaveSettings>()("ai-chat/SaveSettings", {
	args: { theme: Theme, defaultModel: Schema.String, instructions: Schema.String, memory: Schema.Boolean, fromInstructions: Schema.Boolean },
	success: SettingsSheetMessage,
	mode: "queue",
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ fromInstructions, ...settings }) =>
		chats.saveSettings(settings).pipe(Effect.match({
			onSuccess: () => SettingsSheetMessage.SucceededSaveSettings({ instructions: fromInstructions }),
			onFailure: ({ reason }) => SettingsSheetMessage.FailedSaveSettings({ reason }),
		}))))
}

const styles = stylex.create({
	body: { display: "grid", gap: space.xxl },
	section: { display: "grid", gap: space.md },
	label: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	hint: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	row: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	count: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	over: { color: color.danger },
	saved: { color: color.success, fontSize: font.sm },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	instructions: { minHeight: 120 },
})

const SettingsSheetModel = Schema.Struct({
	/** the instructions as typed, before Save; null while they match what's saved */
	draft: Schema.NullOr(Schema.String),
	saving: Schema.Boolean,
	notice: Schema.NullOr(Schema.Struct({ tone: Schema.Literals(["saved", "error"]), text: Schema.String })),
	/** picks saved and not back from the server yet */
	pending: Schema.NullOr(Schema.Struct({ theme: Theme, defaultModel: Schema.String, memory: Schema.Boolean })),
})
type SettingsSheetModel = typeof SettingsSheetModel.Type

/** A pick that saves at once: what shows until the server answers, and what to save. Instructions keep their saved text. */
const picked = (model: SettingsSheetModel, saved: ChatSettings | undefined, change: Partial<Pick<ChatSettings, "theme" | "defaultModel" | "memory">>) => {
	if (saved === undefined) return undefined
	const next = { ...settingsOf(model, saved), ...change }
	return {
		pending: { theme: next.theme, defaultModel: next.defaultModel, memory: next.memory },
		args: { theme: next.theme, defaultModel: next.defaultModel, memory: next.memory, instructions: saved.instructions, fromInstructions: false },
	}
}

const settingsOf = (model: SettingsSheetModel, saved: ChatSettings): ChatSettings => ({ ...saved, ...(model.pending ?? {}) })

export const SettingsSheetNoDeps = Html.component({
	name: "SettingsSheet",
	props: Schema.Struct({ open: Schema.Boolean }),
	model: SettingsSheetModel,
	message: SettingsSheetMessage,
	events: SettingsSheetEvents,
	reads: { locale: localeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) } },
	restore: (model) => ({ ...model, saving: false, notice: null, pending: null }),
}).make({
	init: () => ({ draft: null, saving: false, notice: null, pending: null }),
	update: {
		PickedTheme: ($, { theme }) => {
			const next = picked($.model, AsyncResult.getOrElse($.queries.settings, () => undefined)?.settings, { theme })
			return next === undefined ? $.model : $.evolve({ pending: next.pending }).run(SaveSettings.make(next.args))
		},
		PickedDefaultModel: ($, { model }) => {
			const next = picked($.model, AsyncResult.getOrElse($.queries.settings, () => undefined)?.settings, { defaultModel: model })
			return next === undefined ? $.model : $.evolve({ pending: next.pending }).run(SaveSettings.make(next.args))
		},
		ToggledMemory: ($, { on }) => {
			const next = picked($.model, AsyncResult.getOrElse($.queries.settings, () => undefined)?.settings, { memory: on })
			return next === undefined ? $.model : $.evolve({ pending: next.pending }).run(SaveSettings.make(next.args))
		},
		EditedInstructions: ($, { text }) => $.evolve({ draft: text, notice: null }),
		ClickedSaveInstructions: ($) => {
			const saved = AsyncResult.getOrElse($.queries.settings, () => undefined)
			if (saved === undefined || $.model.draft === null || $.model.saving) return $.model
			if ($.model.draft.length > LIMIT) return $.evolve({ notice: { tone: "error", text: `Keep it under ${formatNumber(LIMIT)} characters.` } })
			const next = { ...settingsOf($.model, saved.settings), instructions: $.model.draft.trim() }
			return $.evolve({ saving: true, notice: null }).run(SaveSettings.make({ ...next, fromInstructions: true }))
		},
		ClickedClose: ($) => $.emit(SettingsSheetEvents.RequestedClose()),
		ClickedRetry: ($) => $.run(ReloadChats.make()),
		SucceededSaveSettings: ($, { instructions }) =>
			instructions ? $.evolve({ saving: false, draft: null, notice: { tone: "saved", text: "Saved. New messages use them." } }) : $.evolve({ pending: null }),
		FailedSaveSettings: ($, { reason }) => $.evolve({ saving: false, pending: null, notice: { tone: "error", text: reason } }),
	},
	view: (h, model) => {
		const loaded = AsyncResult.getOrElse(h.queries.settings, () => undefined)
		const settings = loaded === undefined ? undefined : settingsOf(model, loaded.settings)
		const draft = model.draft ?? settings?.instructions ?? ""
		const over = draft.length > LIMIT
		return Sheet(h, {
			open: h.props.open,
			title: "Settings",
			onOpenChange: () => SettingsSheetMessage.ClickedClose(),
			children: settings === undefined || loaded === undefined ? [h.div.children(QueryView(h, h.queries.settings, {
				label: "Loading settings",
				loading: () => h.p.attrs(sx(styles.hint)).children("Loading…"),
				copy: { Unreachable: "Couldn’t load your settings." },
				retry: SettingsSheetMessage.ClickedRetry(),
				ready: () => null,
			}))] : [
				h.div.attrs(sx(styles.body)).children(
					h.section.attrs({ "aria-label": "Appearance", ...sx(styles.section) }).children(
						h.h3.attrs(sx(styles.label)).children("Appearance"),
						SegmentedControl(h, {
							label: "Theme",
							value: settings.theme,
							fullWidth: true,
							options: [{ value: "system", label: "System" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }],
							onChange: (value) => SettingsSheetMessage.PickedTheme({ theme: value === "light" || value === "dark" ? value : "system" }),
						}),
					),
					h.section.attrs({ "aria-label": "Default model", ...sx(styles.section) }).children(
						h.div.attrs(sx(styles.row)).children(
							h.h3.attrs(sx(styles.label)).children("Default model"),
							ModelPicker(h, {
								props: { models: loaded.models, value: settings.defaultModel, label: "Default model", agentId: "ai-chat-default-model", align: "end" },
								onEmit: only({ RequestedChange: ({ model: picked }) => SettingsSheetMessage.PickedDefaultModel({ model: picked }) }),
							}),
						),
						h.p.attrs(sx(styles.hint)).children("New chats start with it. Each chat keeps the model you pick in it."),
					),
					h.section.attrs({ "aria-label": "Custom instructions", ...sx(styles.section) }).children(
						h.h3.attrs(sx(styles.label)).children("Custom instructions"),
						h.p.attrs(sx(styles.hint)).children("What should the assistant know about you, and how should it answer?"),
						Textarea(h, { style: styles.instructions })
							.attrs({ "aria-label": "Custom instructions", rows: "5", placeholder: "I'm a nurse in Lisbon. Keep answers short and use metric units." })
							.value(draft)
							.on("input", ({ value }) => SettingsSheetMessage.EditedInstructions({ text: value })),
						h.div.attrs(sx(styles.row)).children(
							h.span.attrs({ "aria-live": "polite", ...sx(styles.count, over && styles.over) }).children(`${formatNumber(draft.length)} / ${formatNumber(LIMIT)}`),
							model.notice !== null && h.span.attrs({ role: model.notice.tone === "error" ? "alert" : "status", ...sx(model.notice.tone === "error" ? styles.error : styles.saved) }).children(model.notice.text),
							Button(h, { size: "sm", tone: "primary" })
								.disabled(model.draft === null || model.saving || over)
								.on("click", SettingsSheetMessage.ClickedSaveInstructions())
								.children(model.saving ? "Saving…" : "Save"),
						),
					),
					h.section.attrs({ "aria-label": "Memory", ...sx(styles.section) }).children(
						Switch(h, { checked: settings.memory, label: "Remember things across chats", onToggle: (on) => SettingsSheetMessage.ToggledMemory({ on }) }),
						h.p.attrs(sx(styles.hint)).children(settings.memory
							? "The assistant keeps facts you share, such as your role or your team's stack, and uses them in new chats."
							: "Each chat starts fresh. Nothing carries over."),
					),
				),
			],
		})
	},
})

export const SettingsSheet = SettingsSheetNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetSettings.layer, SaveSettings.layer).pipe(Layer.provide(ChatsLive)),
))
