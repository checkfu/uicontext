import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../Button.ts"
import { FormField, Select } from "../../../FormControls.ts"
import { Switch } from "../../../Switch.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, corner, font, leading, space, stroke, weight } from "../../../tokens.stylex.ts"
import { AgentChoice, choiceWords, defaultOf, Effort, effortName, effortsOf, hasFast, startingChoice, tuned } from "../../../domain/AgentDefault.ts"
import { editsActions } from "../domain/Settings.ts"
import { harnesses, type ModelInfo, models } from "../domain/Workspace.ts"
import { GetSettings } from "../queries/GetSettings.ts"
import { ListModels } from "../queries/ListModels.ts"
import { ListRepos } from "../queries/ListRepos.ts"
import { SaveDefaultAgent } from "../queries/SaveDefaultAgent.ts"
import { WorkspacesLive } from "../services/Workspaces.ts"

// Settings' "Where a new workspace starts": your own agent and model, and each repository's. A new
// workspace starts on yours, else its repository's, else the first model. A repository's is set by
// its owners and admins; a member reads it.

const Scope = Schema.Literals(["person", "repo"])
const Editing = Schema.Struct({ scope: Scope, repo: Schema.NullOr(Schema.String), choice: AgentChoice })
type Editing = typeof Editing.Type

const Message = UiSchema.TaggedEnum({
	ClickedEdit: { scope: Scope, repo: Schema.NullOr(Schema.String) },
	Picked: { field: Schema.Literals(["harness", "model", "effort"]), value: Schema.String },
	ToggledFast: { on: Schema.Boolean },
	ClickedSave: { clear: Schema.Boolean },
	ClickedCancel: {},
	Saved: {},
	Refused: { reason: Schema.String },
})

const styles = stylex.create({
	section: { display: "flex", flexDirection: "column", gap: space.lg },
	head: { display: "flex", flexDirection: "column", gap: space.xs },
	heading: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	note: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: leading.body },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	row: { display: "flex", flexDirection: "column", gap: space.md, paddingBlock: space.md, paddingInline: space.lg, borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line },
	line: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	text: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	name: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflowWrap: "anywhere" },
	value: { margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	unset: { color: color.faint },
	form: { display: "flex", flexDirection: "column", gap: space.md },
	fields: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: space.md },
	footer: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: space.sm },
	problem: { marginInlineEnd: "auto", fontSize: font.sm, color: color.danger },
})

const modelNamed = (list: ReadonlyArray<ModelInfo>) => (id: string) => list.find((m) => m.id === id)?.name ?? id
const harnessNamed = (id: string) => harnesses.find((x) => x.id === id)?.name ?? id

export const DefaultAgentsNoDeps = Html.component({
	name: "DefaultAgents",
	props: Schema.Struct({}),
	model: Schema.Struct({ editing: Schema.NullOr(Editing), saving: Schema.Boolean, problem: Schema.NullOr(Schema.String) }),
	message: Message,
	queries: {
		settings: { query: GetSettings, args: () => ({}) },
		repos: { query: ListRepos, args: () => ({}) },
		models: { query: ListModels, args: () => ({}) },
	},
	restore: false,
}).make({
	init: () => ({ editing: null, saving: false, problem: null }),
	update: (($, message) => {
		const list = AsyncResult.getOrElse($.queries.models, () => models)
		const defaults = AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value.defaults ?? [] : []
		const editing = $.model.editing
		const change = (next: Partial<AgentChoice>) => {
			if (editing === null) return $.model
			const choice = { ...editing.choice, ...next }
			return $.evolve({ editing: { ...editing, choice: { ...choice, ...tuned(list, choice.model, choice.effort, choice.fast) } }, problem: null })
		}
		return Message.match(message, {
			// opens on what's set, else on the first model
			ClickedEdit: ({ scope, repo }) => {
				const set = defaultOf(defaults, scope, repo ?? undefined)
				const { from: _, ...first } = startingChoice([], list, harnesses.map((x) => x.id), undefined)
				const choice: AgentChoice = set === undefined ? first : { harness: set.harness, model: set.model, effort: set.effort, fast: set.fast }
				return $.evolve({ editing: { scope, repo, choice }, problem: null })
			},
			Picked: ({ field, value }) => field === "effort" ? (Schema.is(Effort)(value) ? change({ effort: value }) : $.model) : change({ [field]: value }),
			ToggledFast: ({ on }) => change({ fast: on }),
			ClickedSave: ({ clear }) => editing === null || $.model.saving ? $.model
				: $.evolve({ saving: true, problem: null }).run(SaveDefaultAgent.make({ scope: editing.scope, ...(editing.repo === null ? {} : { repo: editing.repo }), choice: clear ? null : editing.choice }).pipe(Command.match({
					onSuccess: () => Message.Saved(),
					onFailure: ({ reason }) => Message.Refused({ reason }),
				}))),
			ClickedCancel: () => $.evolve({ editing: null, problem: null }),
			Saved: () => $.evolve({ editing: null, saving: false, problem: null }),
			Refused: ({ reason }) => $.evolve({ saving: false, problem: reason }),
		})
	}),
	view: (h, model) => {
		if (!AsyncResult.isSuccess(h.queries.settings)) return h.section.attrs({ hidden: "" })
		const settings = h.queries.settings.value
		const list = AsyncResult.getOrElse(h.queries.models, () => models)
		const names = AsyncResult.getOrElse(h.queries.repos, () => [])
		const defaults = settings.defaults ?? []
		const words = (choice: AgentChoice) => choiceWords(choice, { model: modelNamed(list), ...(harnesses.length > 1 ? { harness: harnessNamed } : {}) })
		const first = startingChoice([], list, harnesses.map((x) => x.id), undefined)
		const rows: ReadonlyArray<{ readonly scope: "person" | "repo"; readonly repo: string | null; readonly name: string; readonly editable: boolean }> = [
			{ scope: "person", repo: null, name: "You", editable: true },
			...settings.repos.map((r) => ({ scope: "repo" as const, repo: r.repo, name: names.find((n) => n.id === r.repo)?.name ?? r.repo, editable: editsActions(r) })),
		]
		const form = (e: Editing, isSet: boolean) => {
			const efforts = effortsOf(list, e.choice.model)
			const id = (field: string) => `default-${e.repo ?? "you"}-${field}`
			return h.form.attrs({ "aria-label": "Default agent", novalidate: "", ...sx(styles.form) }).on("submit", Message.ClickedSave({ clear: false }), { preventDefault: true }).children(
				h.div.attrs(sx(styles.fields)).children(
					harnesses.length > 1 && FormField(h, { id: id("agent"), label: "Agent" }, (attrs) =>
						Select(h).attrs(attrs).on("change", ({ value }) => Message.Picked({ field: "harness", value })).children(
							harnesses.map((x) => h.option.key(x.id).attrs({ value: x.id, selected: x.id === e.choice.harness ? "" : undefined }).children(x.name)))),
					FormField(h, { id: id("model"), label: "Model" }, (attrs) =>
						Select(h).attrs(attrs).on("change", ({ value }) => Message.Picked({ field: "model", value })).children(
							list.map((m) => h.option.key(m.id).attrs({ value: m.id, selected: m.id === e.choice.model ? "" : undefined }).children(m.name)))),
					efforts.length > 1 && FormField(h, { id: id("effort"), label: "Effort" }, (attrs) =>
						Select(h).attrs(attrs).on("change", ({ value }) => Message.Picked({ field: "effort", value })).children(
							efforts.map((x) => h.option.key(x).attrs({ value: x, selected: x === e.choice.effort ? "" : undefined }).children(effortName[x])))),
				),
				hasFast(list, e.choice.model) && Switch(h, { key: "fast", checked: e.choice.fast, label: "Fast mode", size: "sm", onToggle: (on) => Message.ToggledFast({ on }) }),
				h.div.attrs(sx(styles.footer)).children(
					h.p.attrs({ role: "alert", ...sx(liveRegion.quiet, styles.problem) }).children(model.problem),
					Button(h, { size: "sm", emphasis: "ghost" }).attrs({ type: "button" }).on("click", Message.ClickedCancel()).children("Cancel"),
					isSet && Button(h, { size: "sm", emphasis: "outline" }).attrs({ type: "button" }).disabled(model.saving).on("click", Message.ClickedSave({ clear: true })).children("Clear"),
					Button(h, { size: "sm", tone: "primary", emphasis: "solid" }).attrs({ type: "submit" }).disabled(model.saving).children(model.saving ? "Saving…" : "Save"),
				),
			)
		}
		return h.section.attrs({ "aria-labelledby": "settings-defaults", ...sx(styles.section) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h2.attrs({ id: "settings-defaults", ...sx(styles.heading) }).children("Where a new workspace starts"),
				h.p.attrs(sx(styles.note)).children(`Yours wins, then the repository’s, then ${modelNamed(list)(first.model)}.`),
			),
			h.ul.attrs(sx(styles.list)).children(rows.map((r) => {
				const set = defaultOf(defaults, r.scope, r.repo ?? undefined)
				const editing = model.editing !== null && model.editing.scope === r.scope && model.editing.repo === r.repo ? model.editing : null
				return h.li.key(`${r.scope}:${r.repo ?? ""}`).attrs({ "aria-label": r.name, ...sx(styles.row) }).children(
					h.div.attrs(sx(styles.line)).children(
						h.div.attrs(sx(styles.text)).children(
							h.p.attrs(sx(styles.name)).children(r.name),
							h.p.attrs(sx(styles.value, set === undefined && styles.unset)).children(
								set !== undefined ? words(set) : r.scope === "person" ? "Not set: each repository’s, else the first model" : "Not set",
								!r.editable && " · Set by its owners and admins",
							),
						),
						r.editable && editing === null && Button(h, { size: "sm", emphasis: "outline" })
							.attrs({ type: "button", "aria-label": `${set === undefined ? "Set" : "Change"} the default for ${r.scope === "person" ? "you" : r.name}` })
							.disabled(model.editing !== null)
							.on("click", Message.ClickedEdit({ scope: r.scope, repo: r.repo }))
							.children(set === undefined ? "Set" : "Change"),
					),
					editing !== null && form(editing, set !== undefined),
				)
			})),
		)
	},
})

export const DefaultAgents = DefaultAgentsNoDeps.pipe(Component.provide(Layer.mergeAll(Layer.mergeAll(GetSettings.layer, ListRepos.layer, SaveDefaultAgent.layer).pipe(Layer.provide(WorkspacesLive)), ListModels.layer)))
