import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Button } from "../../../../Button.ts"
import { field } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Chip, ChipList } from "../../../../Chip.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { apps } from "../../domain/Apps.ts"
import type { Folder, WorkflowTemplate } from "../../domain/Workflow.ts"
import { ALL, matchesTemplate, TEAM, templateMeta } from "../../templateCards.ts"
import { RemoveTemplate, UseTemplate } from "../../writes.ts"
import { ListFolders } from "../../queries/ListFolders.ts"
import { ListTemplates } from "../../queries/ListTemplates.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { homeHref, SIDEBAR, WorkflowRoute } from "../../routes.ts"
import { WorkflowsLive } from "../../services/Workflows.ts"
import { formatNumber } from "../../../../domain/Format.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/templates`: workflows to start from, by category, searchable by name or app. Use template makes
// a draft with the template's steps in the chosen folder and opens it: each step still needs its
// test before the draft can be published.

export const TemplatesPageMessage = UiSchema.TaggedEnum({
	UpdatedQuery: { query: Schema.String },
	PickedCategory: { category: Schema.String },
	PickedFolder: { folder: Schema.String },
	ClickedUseTemplate: { id: Schema.String },
	ClickedRemove: { id: Schema.String },
	ClickedKeep: {},
	ConfirmedRemove: { id: Schema.String },
	SettledRemove: { id: Schema.String, refusal: Schema.NullOr(Schema.String) },
	SucceededUseTemplate: { id: Schema.String },
	ClickedRetry: {},
})
type TemplatesPageMessage = typeof TemplatesPageMessage.Type

const narrow = "@container (max-width: 639px)"
const hover = "@media (hover: hover) and (pointer: fine)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 1120, marginInline: "auto", display: "grid", gap: space.xl, padding: { default: space.xl, [narrow]: space.lg } },
	intro: { display: "grid", gap: space.xs },
	tools: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	search: { flexGrow: 1, flexBasis: "16rem", minWidth: 0, height: density.field },
	folder: { width: { default: "auto", [narrow]: "100%" }, height: density.field, fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" } },
	grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 17rem), 1fr))", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	card: { display: "flex", flexDirection: "column", gap: space.md, padding: space.lg, borderRadius: corner.card, backgroundColor: color.panel,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: { default: color.line, [hover]: { default: color.line, ":hover": color.lineStrong } },
		transitionProperty: "border-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut, minWidth: 0 },
	marks: { display: "flex", gap: space.xs },
	mark: { display: "grid", placeItems: "center", width: density.control, height: density.control, borderRadius: corner.control, backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	desc: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: leading.body, flexGrow: 1 },
	team: { justifySelf: "start", marginBlockStart: `calc(-1 * ${space.sm})`, fontSize: font.xs, fontWeight: weight.medium, color: color.muted },
	confirm: { display: "inline-flex", gap: space.xs, marginInlineStart: "auto" },
	notice: { fontSize: font.sm, color: color.muted, minHeight: 0, ":empty": { display: "none" } },
	meta: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm, fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
})

const TemplatesPageModel = Schema.Struct({
	query: Schema.String, category: Schema.String, folder: Schema.NullOr(Schema.String), using: Schema.NullOr(Schema.String),
	/** the team template asked to be removed, until it's confirmed or kept; then whether it's going */
	removing: Schema.optional(Schema.NullOr(Schema.Struct({ id: Schema.String, sending: Schema.Boolean }))),
	notice: Schema.optional(Schema.NullOr(Schema.String)),
})
type TemplatesPageModel = typeof TemplatesPageModel.Type

const TemplatesPageAgent = Agent.contract({
	component: "TemplatesPage",
	message: TemplatesPageMessage,
	id: () => "templates",
	label: () => "Workflow templates",
	snapshot: {
		schema: Schema.Struct({ query: Schema.String, category: Schema.String, using: Schema.NullOr(Schema.String) }),
		from: (model: TemplatesPageModel) => ({ query: model.query, category: model.category, using: model.using }),
	},
	actions: {
		UpdatedQuery: { description: "Show templates whose name, description or apps contain this text" },
		PickedCategory: { description: "Show one category of templates; empty for all" },
		ClickedUseTemplate: { description: "Make a draft workflow from a template, by id, and open it" },
	},
})

const short = (n: number, locale: string) => formatNumber(n, locale, { notation: "compact" })

export const TemplatesPageNoDeps = Html.component({
	name: "TemplatesPage",
	props: Schema.Struct({}),
	model: TemplatesPageModel,
	message: TemplatesPageMessage,
	reads: { locale: localeSource },
	queries: {
		templates: { query: ListTemplates, args: () => ({}) },
		folders: { query: ListFolders, args: () => ({}) },
	},
	restore: (model) => ({ ...model, using: null, removing: null, notice: null }),
}).make({
	init: () => ({ query: "", category: ALL, folder: null, using: null, removing: null, notice: null }),
	subscriptions: ($) => [TemplatesPageAgent($)],
	update: ($, message: TemplatesPageMessage) => {
		switch (message._tag) {
			case "UpdatedQuery": return $.evolve({ query: message.query })
			case "PickedCategory": return $.evolve({ category: message.category })
			case "PickedFolder": return $.evolve({ folder: message.folder })
			case "ClickedUseTemplate": {
				const folders = AsyncResult.getOrElse($.queries.folders, () => [] as ReadonlyArray<Folder>)
				const folder = $.model.folder ?? folders[0]?.id ?? ""
				return $.model.using !== null ? $.model : $.evolve({ using: message.id }).run(UseTemplate.make({ template: message.id, folder }).pipe(
					Command.map((made) => TemplatesPageMessage.SucceededUseTemplate({ id: made.id })),
					Command.afterRefetch("3 seconds"),
				))
			}
			case "SucceededUseTemplate":
				return $.evolve({ using: null }).run(Router.push(WorkflowRoute, WorkflowRoute.Workflow({ params: { id: message.id } })).pipe(Command.asNoop))
			case "ClickedRemove": return $.evolve({ removing: { id: message.id, sending: false }, notice: null })
			case "ClickedKeep": return $.evolve({ removing: null })
			case "ConfirmedRemove":
				return $.model.removing?.sending === true ? $.model : $.evolve({ removing: { id: message.id, sending: true } }).run(RemoveTemplate.make({ template: message.id }).pipe(Command.match({
					onSuccess: () => TemplatesPageMessage.SettledRemove({ id: message.id, refusal: null }),
					onFailure: ({ reason }) => TemplatesPageMessage.SettledRemove({ id: message.id, refusal: reason }),
				})))
			case "SettledRemove": return $.evolve({ removing: null, notice: message.refusal ?? "Removed the template. Workflows made from it keep their steps." })
			case "ClickedRetry": return $.run(ReloadWorkflows.make())
		}
	},
	view: (h, model) => {
		const result = h.queries.templates
		const templates = AsyncResult.getOrElse(result, () => [] as ReadonlyArray<WorkflowTemplate>)
		const folders = AsyncResult.getOrElse(h.queries.folders, () => [] as ReadonlyArray<Folder>)
		const categories = [...new Set(templates.map((t) => t.category))]
		const teamCount = templates.filter((t) => t.team !== undefined).length
		const locale = localeOf(h, undefined) ?? "en-US"
		const shown = templates.filter(matchesTemplate(model.query, model.category))
		const markOf = (name: string) => apps.find((a) => a.name === name)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: homeHref() }, { label: "Templates" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.intro)).children(
					h.h1.attrs(sx(frame.title)).children("Start from a template"),
					h.p.attrs(sx(frame.hint)).children("Each template is a working workflow. Choose your accounts, test each step, then publish. Save any workflow as a template from its More menu."),
				),
				h.div.attrs(sx(styles.tools)).children(
					h.input.attrs({ type: "search", "aria-label": "Search templates", placeholder: "Search by name or app", ...sx(field.input, styles.search) })
						.value(model.query).on("input", ({ value }) => TemplatesPageMessage.UpdatedQuery({ query: value })),
					folders.length > 0 && h.select.attrs({ "aria-label": "Add to folder", ...sx(field.input, styles.folder) }).value(model.folder ?? folders[0]!.id)
						.on("change", ({ value }) => TemplatesPageMessage.PickedFolder({ folder: value }))
						.children(folders.map((f) => h.option.key(f.id).attrs({ value: f.id }).children(`Add to ${f.name}`))),
				),
				categories.length > 1 && ChipList(h, { label: "Category" }, [ALL, ...(teamCount > 0 ? [TEAM] : []), ...categories].map((c) =>
					Chip(h, { label: c === ALL ? "All" : c === TEAM ? "From your team" : c, selected: model.category === c, onPress: TemplatesPageMessage.PickedCategory({ category: c }) }))),
				h.div.key("notice").attrs({ role: "status", ...sx(styles.notice) }).children(model.notice ?? ""),
				QueryView(h, result, {
					label: "Loading templates",
					fill: true,
					loading: () => SkeletonList(h, { label: "Loading templates", shape: "rows", count: 4 }),
					copy: { Unreachable: "Couldn’t load templates." },
					retry: TemplatesPageMessage.ClickedRetry(),
					ready: () => shown.length === 0
						? EmptyState(h, { title: "No templates match", hint: "Try an app’s name, such as Help Desk, or start from scratch.",
							actions: [Button(h, { size: "sm" }).on("click", TemplatesPageMessage.UpdatedQuery({ query: "" })).children("Clear search")] })
						: h.ul.attrs({ "aria-label": "Templates", ...sx(styles.grid) }).children(shown.map((t) =>
							h.li.key(t.id).attrs(sx(styles.card)).children(
								h.div.attrs({ "aria-hidden": "true", ...sx(styles.marks) }).children(t.apps.map((name) =>
									h.span.key(name).attrs({ title: name, ...sx(styles.mark) }).children(markOf(name)?.emoji ?? name.slice(0, 1)))),
								h.h2.attrs(sx(styles.title)).children(t.title),
								t.team !== undefined && h.span.attrs(sx(styles.team)).children("Your team"),
								h.p.attrs(sx(styles.desc)).children(t.description),
								h.div.attrs(sx(styles.meta)).children(
									h.span.children(`${t.apps.join(" · ")} · ${t.steps} steps · ${templateMeta(t, (n) => short(n, locale), locale)}`),
									model.removing?.id === t.id
										? h.span.attrs(sx(styles.confirm)).children(
											Button(h, { size: "sm" }).on("click", TemplatesPageMessage.ClickedKeep()).children("Keep"),
											Button(h, { size: "sm", tone: "danger" }).attrs({ "aria-label": `Remove template: ${t.title}`, disabled: model.removing.sending ? "" : undefined })
												.on("click", TemplatesPageMessage.ConfirmedRemove({ id: t.id })).children(model.removing.sending ? "Removing…" : "Remove"))
										: h.span.attrs(sx(styles.confirm)).children(
											t.team?.canRemove === true && Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Remove template: ${t.title}` })
												.on("click", TemplatesPageMessage.ClickedRemove({ id: t.id })).children("Remove…"),
									Button(h, { size: "sm", tone: "primary" }).attrs({ "aria-label": `Use template: ${t.title}`, disabled: model.using !== null ? "" : undefined })
										.on("click", TemplatesPageMessage.ClickedUseTemplate({ id: t.id })).children(model.using === t.id ? "Making…" : "Use template")),
								),
							))),
				}),
			)),
		)
	},
})

export const TemplatesPage = TemplatesPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListTemplates.layer, ListFolders.layer, UseTemplate.layer, RemoveTemplate.layer).pipe(Layer.provide(WorkflowsLive)),
))
