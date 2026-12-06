import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Button } from "../../../../Button.ts"
import { FormField, Input, Textarea } from "../../../../FormControls.ts"
import { AgentMark } from "../../../../Glyph.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Switch } from "../../../../Switch.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, elevation, font, space, stroke } from "../../../../tokens.stylex.ts"
import { frame, PageBar, FrameIcon } from "../../../../AppFrame.ts"
import { type AssistantSettings, SettingsTag, SettingSwitch } from "../../domain/Team.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ReloadTeam } from "../../queries/ReloadTeam.ts"
import { homeHref, SIDEBAR } from "../../routes.ts"
import { Team, TeamLive } from "../../services/Team.ts"
import { localeSource } from "../../../../Locale.ts"

// `/settings`: what the team's agent is called, what it's told, and what it may do. A switch saves
// at once; the name and instructions save together, with a bar that says what's unsaved.

export const SettingsPageMessage = UiSchema.TaggedEnum({
	ToggledSetting: { field: SettingSwitch, on: Schema.Boolean },
	EditedName: { text: Schema.String },
	EditedInstructions: { text: Schema.String },
	ClickedSave: {},
	ClickedDiscard: {},
	ClickedRetry: {},
	SucceededSaveSettings: { request: Schema.Number },
	FailedSaveSettings: { request: Schema.Number, reason: Schema.String },
})

export class SaveSettings extends Command.Service<SaveSettings>()("team-assistant/SaveSettings", {
	args: { request: Schema.Number, name: Schema.String, instructions: Schema.String, mentionsOnly: Schema.Boolean, askBeforeChanges: Schema.Boolean, privateReplies: Schema.Boolean },
	success: SettingsPageMessage,
	mode: "queue",
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => ({ request, ...settings }) =>
		team.saveSettings(settings).pipe(Effect.match({
			onSuccess: () => SettingsPageMessage.SucceededSaveSettings({ request }),
			onFailure: ({ reason }) => SettingsPageMessage.FailedSaveSettings({ request, reason }),
		}))))
}

const SettingsPageModel = Schema.Struct({
	/** the name and instructions as edited, before Save */
	name: Schema.NullOr(Schema.String),
	instructions: Schema.NullOr(Schema.String),
	/** switches turned and not saved yet */
	switches: Schema.Record(Schema.String, Schema.Boolean),
	saving: Schema.NullOr(Schema.Number),
	request: Schema.Number,
	notice: Schema.NullOr(Schema.Struct({ tone: Schema.Literals(["saved", "error"]), text: Schema.String })),
})
type SettingsPageModel = typeof SettingsPageModel.Type

const styles = stylex.create({
	body: { display: "grid", gap: space.xl, width: "100%", maxWidth: 680, marginInline: "auto", padding: { default: space.xl, "@container (max-width: 640px)": space.lg } },
	card: { display: "grid", gap: space.lg, padding: space.xl, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		backgroundColor: color.panel, boxShadow: elevation.card },
	identity: { display: "flex", alignItems: "center", gap: space.lg },
	mark: { display: "grid", placeItems: "center", flexShrink: 0, width: 44, height: 44, borderRadius: `calc(${corner.card} + 1px)`, backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.lineStrong}`, color: color.fg },
	cardTitle: { margin: 0, fontSize: font.base, fontWeight: 600 },
	switches: { display: "grid", gap: space.md },
	note: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.55 },
	footer: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: space.sm },
	status: { marginInlineEnd: "auto", color: color.muted, fontSize: font.sm },
	error: { color: color.danger },
})

const SettingsAgent = Agent.contract({
	component: "AssistantSettings",
	message: SettingsPageMessage,
	id: () => "team-assistant-settings",
	label: () => "Assistant settings",
	snapshot: {
		schema: Schema.Struct({ unsaved: Schema.Boolean }),
		from: (model: SettingsPageModel) => ({ unsaved: model.name !== null || model.instructions !== null }),
	},
	actions: {
		ToggledSetting: { description: "Turn a behavior on or off: mentionsOnly, askBeforeChanges or privateReplies", consequential: true, reversible: true,
			targetOf: (_model, _props, message: { readonly field: string; readonly on: boolean }) => ({ field: message.field, on: message.on }) },
		EditedInstructions: { description: "Rewrite the assistant's instructions (then ClickedSave)" },
		ClickedSave: { description: "Save the edited name and instructions", consequential: true, reversible: true },
	},
})

const effective = (model: SettingsPageModel, saved: AssistantSettings): AssistantSettings => ({
	...saved,
	...model.switches,
	name: model.name ?? saved.name,
	instructions: model.instructions ?? saved.instructions,
})

export const SettingsPageNoDeps = Html.component({
	name: "SettingsPage",
	model: SettingsPageModel,
	message: SettingsPageMessage,
	reads: { locale: localeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) } },
	restore: (model) => ({ ...model, saving: null, notice: null, switches: {} }),
}).make({
	init: () => ({ name: null, instructions: null, switches: {}, saving: null, request: 0, notice: null }),
	subscriptions: ($) => [SettingsAgent($)],
	update: {
		ToggledSetting: ($, { field, on }) => {
			if (!AsyncResult.isSuccess($.queries.settings)) return $.model
			const saved = $.queries.settings.value
			const request = $.model.request + 1
			// a switch saves on its own, with the saved name and instructions
			return $.evolve({ switches: (all) => ({ ...all, [field]: on }), request, notice: null })
				.run(SaveSettings.make({ request, ...saved, ...$.model.switches, [field]: on }).pipe(Command.afterRefetch("3 seconds")))
		},
		EditedName: ($, { text }) => $.evolve({ name: text, notice: null }),
		EditedInstructions: ($, { text }) => $.evolve({ instructions: text, notice: null }),
		ClickedDiscard: ($) => $.evolve({ name: null, instructions: null, notice: null }),
		ClickedRetry: ($) => $.run(ReloadTeam.make()),
		ClickedSave: ($) => {
			if (!AsyncResult.isSuccess($.queries.settings) || $.model.saving !== null) return $.model
			const request = $.model.request + 1
			return $.evolve({ saving: request, request, notice: null })
				.run(SaveSettings.make({ request, ...effective($.model, $.queries.settings.value) }).pipe(Command.afterRefetch("3 seconds")))
		},
		SucceededSaveSettings: ($, { request }) => $.model.saving === request
			? $.evolve({ saving: null, name: null, instructions: null, notice: { tone: "saved" as const, text: "Saved. The agent uses these settings from its next reply." } })
			: request === $.model.request ? $.evolve({ switches: {} }) : $.model,
		FailedSaveSettings: ($, { request, reason }) => $.evolve({
			saving: (s) => (s === request ? null : s),
			switches: (all) => (request === $.model.request ? {} : all),
			notice: { tone: "error" as const, text: reason },
		}),
	},
	view: (h, model) => {
		const result = h.queries.settings
		const ready = (saved: AssistantSettings) => {
			const settings = effective(model, saved)
			const unsaved = model.name !== null && model.name !== saved.name || model.instructions !== null && model.instructions !== saved.instructions
			const settingSwitch = (field: SettingSwitch, label: string) =>
				Switch(h, { key: field, checked: settings[field], label, onToggle: (on) => SettingsPageMessage.ToggledSetting({ field, on }) })
			return h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.section.attrs({ "aria-label": "Identity", ...sx(styles.card) }).children(
					h.div.attrs(sx(styles.identity)).children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children(AgentMark(h, 26)),
						h.div.children(
							h.h2.attrs(sx(styles.cardTitle)).children(settings.name || "Unnamed agent"),
							h.p.attrs(sx(styles.note)).children(`Answers when mentioned in a channel. Members can mention it with @${settings.name || "its name"}.`),
						),
					),
					FormField(h, { id: "assistant-name", label: "Name" }, (attrs) =>
						Input(h).attrs(attrs).value(settings.name).on("input", ({ value }) => SettingsPageMessage.EditedName({ text: value }))),
					FormField(h, { id: "assistant-instructions", label: "Instructions", description: "What it does for this team, in plain words." }, (attrs) =>
						Textarea(h).attrs({ ...attrs, rows: "4" }).value(settings.instructions).on("input", ({ value }) => SettingsPageMessage.EditedInstructions({ text: value }))),
					h.div.attrs(sx(styles.footer)).children(
						model.notice !== null && h.span.attrs({ role: model.notice.tone === "error" ? "alert" : "status", ...sx(styles.status, model.notice.tone === "error" && styles.error) })
							.children(model.notice.text),
						model.notice === null && unsaved && h.span.attrs({ role: "status", ...sx(styles.status) }).children("Unsaved changes"),
						Button(h, { size: "sm" }).attrs({ disabled: !unsaved || model.saving !== null ? "" : undefined }).on("click", SettingsPageMessage.ClickedDiscard()).children("Discard"),
						Button(h, { tone: "primary", size: "sm" }).attrs({ disabled: !unsaved || model.saving !== null ? "" : undefined }).on("click", SettingsPageMessage.ClickedSave())
							.children(model.saving !== null ? "Saving…" : "Save changes"),
					),
				),
				h.section.attrs({ "aria-label": "Behavior", ...sx(styles.card) }).children(
					h.h2.attrs(sx(styles.cardTitle)).children("Behavior"),
					h.div.attrs(sx(styles.switches)).children(
						settingSwitch("mentionsOnly", "Only answer when mentioned"),
						settingSwitch("askBeforeChanges", "Ask before changing issues"),
						settingSwitch("privateReplies", "Reply privately when only one person needs to know"),
					),
					h.p.attrs(sx(styles.note)).children(
						FrameIcon(h, "check", 13), " Changes to issues always show an approval card in the channel while “Ask before changing issues” is on.",
					),
				),
			))
		}
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Commons", href: homeHref() }, { label: AsyncResult.isSuccess(result) ? `${result.value.name} settings` : "Assistant settings" }] }),
			QueryView(h, result, {
				label: "Loading settings",
				fill: true,
				loading: () => h.div.attrs(sx(styles.body)).children(SkeletonList(h, { label: "Loading settings", shape: "block" })),
				copy: { Unreachable: "Couldn’t load the assistant’s settings." },
				retry: SettingsPageMessage.ClickedRetry(),
				ready,
			}),
		)
	},
})

export const SettingsPage = SettingsPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetSettings.layer, SaveSettings.layer).pipe(Layer.provide(TeamLive))))
