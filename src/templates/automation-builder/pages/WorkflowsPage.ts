import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html, HtmlFiles } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../agent/Agent.ts"
import { Button, buttonStyle } from "../../../Button.ts"
import { field } from "../../../FormControls.ts"
import { Dialog } from "../../../Dialog.ts"
import { FormField, Input } from "../../../FormControls.ts"
import { QueryView } from "../../../QueryView.ts"
import { EmptyState } from "../../../States.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { formatDateTime } from "../../../domain/Time.ts"
import { sx } from "../../../Sx.ts"
import { tint } from "../../../tints.stylex.ts"
import { color, corner, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { since, timeZone } from "../../shared/clock.ts"
import { frame, PageBar, FrameIcon } from "../../../AppFrame.ts"
import { builder, type Folder, FolderChange, FoldersTag, mayEdit, readWorkflowFile, statusLabel, viewOnlyReason, type WorkflowSummary, WorkflowsTag } from "../domain/Workflow.ts"
import { MakeWorkflow, ShareFolder } from "../writes.ts"
import { Share } from "../../../Share.ts"
import { folderChangeOf, folderShareProps } from "../folderSharing.ts"
import { Dropzone } from "../../../upload/Dropzone.ts"
import { only } from "../../../Emit.ts"
import { ListFolders } from "../queries/ListFolders.ts"
import { ListWorkflows } from "../queries/ListWorkflows.ts"
import { ReloadWorkflows } from "../queries/Reload.ts"
import { historyHref, homeHref, SIDEBAR, workflowHref, WorkflowRoute } from "../routes.ts"
import { Workflows, WorkflowsLive } from "../services/Workflows.ts"
import { formatNumber } from "../../../domain/Format.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// `/` and `/?folder=…`: every workflow, by folder, with its status and version, the apps it touches,
// how its last run went and who owns it. Failed runs nobody has replayed are called out at the top.
// New workflow makes a draft in the folder on show and opens its editor; each row can move to
// another folder, and New folder adds one.

export const WorkflowsPageMessage = UiSchema.TaggedEnum({
	ClickedNewWorkflow: {},
	SucceededCreateWorkflow: { id: Schema.String },
	UpdatedQuery: { query: Schema.String },
	ClickedNewFolder: {},
	UpdatedFolderName: { name: Schema.String },
	SubmittedFolder: {},
	ClosedFolder: {},
	SucceededCreateFolder: { id: Schema.String },
	PickedFolder: { id: Schema.String, folder: Schema.String },
	SucceededMoveWorkflow: {},
	ClickedRetry: {},
	ClickedImport: {},
	ClosedImport: {},
	PickedImportFile: { file: Schema.instanceOf(File) },
	ReadImportFile: { text: Schema.String },
	FailedReadImportFile: {},
	SucceededImport: { id: Schema.String },
	ToggledShare: { open: Schema.Boolean },
	RequestedShareChange: { change: FolderChange },
	SettledShare: { error: Schema.NullOr(Schema.String) },
})

/** Reads a chosen file's text. */
const ReadWorkflowFile = Command.make("automation-builder/ReadWorkflowFile", { args: { file: Schema.instanceOf(File) } }, ({ file }) =>
	HtmlFiles.readAsText(file).pipe(Effect.match({
		onSuccess: (text) => WorkflowsPageMessage.ReadImportFile({ text }),
		onFailure: () => WorkflowsPageMessage.FailedReadImportFile(),
	})))

export class CreateWorkflow extends Command.Service<CreateWorkflow>()("automation-builder/CreateWorkflow", {
	args: { title: Schema.String, folder: Schema.optional(Schema.String) },
	success: WorkflowsPageMessage,
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ title, folder }) =>
		Effect.map(workflows.create({ title, folder }), ({ id }) => WorkflowsPageMessage.SucceededCreateWorkflow({ id }))))
}

export class CreateFolder extends Command.Service<CreateFolder>()("automation-builder/CreateFolder", {
	args: { name: Schema.String },
	success: WorkflowsPageMessage,
	invalidates: () => [FoldersTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ name }) =>
		Effect.map(workflows.createFolder(name), ({ id }) => WorkflowsPageMessage.SucceededCreateFolder({ id }))))
}

export class MoveWorkflow extends Command.Service<MoveWorkflow>()("automation-builder/MoveWorkflow", {
	args: { id: Schema.String, folder: Schema.String },
	success: WorkflowsPageMessage,
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, folder }) =>
		workflows.move(id, folder).pipe(Effect.orDie, Effect.as(WorkflowsPageMessage.SucceededMoveWorkflow()))))
}

const narrow = "@container (max-width: 720px)"
const hover = "@media (hover: hover) and (pointer: fine)"
const columns = "minmax(0, 1fr) 8.5rem 9.5rem 9rem"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 1120, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg },
		display: "grid", gap: space.xl },
	intro: { display: "flex", flexWrap: "wrap", alignItems: "end", justifyContent: "space-between", gap: space.md },
	introText: { display: "grid", gap: space.xs, minWidth: 0 },
	search: { width: { default: 260, [narrow]: "100%" } },
	alert: { display: "grid", gap: space.sm, padding: space.lg, borderRadius: corner.card,
		backgroundColor: `color-mix(in srgb, ${color.danger} 7%, ${color.panel})`, boxShadow: `inset 0 0 0 1px ${tint.dangerStrong}` },
	alertHead: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm },
	alertTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.danger },
	alertList: { margin: 0, paddingInlineStart: space.lg, display: "grid", gap: space.xxs, fontSize: font.sm },
	link: { color: color.fg, textDecoration: "underline", textUnderlineOffset: 3, textDecorationColor: { default: color.lineStrong, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		transitionProperty: "text-decoration-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, borderRadius: `calc(${corner.control} - 2px)` },
	group: { display: "grid", gap: space.sm },
	groupHead: { display: "flex", alignItems: "center", gap: space.sm, margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.muted },
	groupCount: { color: color.faint, fontWeight: weight.medium, fontVariantNumeric: "tabular-nums" },
	list: { display: "grid", margin: 0, padding: 0, listStyle: "none", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		borderRadius: corner.card, overflow: "hidden", backgroundColor: color.panel },
	row: { position: "relative", display: "grid", gridTemplateColumns: { default: columns, [narrow]: "minmax(0, 1fr) auto" }, alignItems: "center",
		gap: space.lg, paddingBlock: space.md, paddingInline: space.lg, color: color.fg,
		borderTopWidth: { default: 1, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line,
		// pressed rows darken on every pointer, hovered ones only where a mouse hovers
		backgroundColor: { default: "transparent", [hover]: { default: "transparent", ":hover": color.hover }, ":active": color.selected },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut },
	name: { display: "grid", gap: space.xxs, minWidth: 0 },
	// the whole row opens the workflow: the title's link stretches over it
	title: { fontWeight: weight.semibold, fontSize: font.base, color: color.fg, textDecoration: "none", overflowWrap: "anywhere",
		display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, borderRadius: corner.tag,
		"::after": { content: "''", position: "absolute", inset: 0 } },
	hint: { color: color.muted, fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	setup: { color: color.warning },
	cell: { display: { default: "flex", [narrow]: "none" }, flexDirection: "column", gap: space.xxs, color: color.muted, fontSize: font.sm, minWidth: 0 },
	status: { display: "inline-flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.fg, fontWeight: weight.medium, whiteSpace: "nowrap" },
	statusPhone: { display: { default: "none", [narrow]: "inline-flex" } },
	dot: { flexShrink: 0, width: 8, height: 8, borderRadius: corner.pill, backgroundColor: color.neutral },
	on: { backgroundColor: color.success },
	draft: { backgroundColor: color.caution },
	failed: { color: color.danger },
	sub: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	// above the stretched link, so it takes its own presses
	move: { position: "relative", zIndex: 1, width: "100%", minWidth: 0, height: 28, fontSize: { default: font.xs, "@media (pointer: coarse)": "1rem" } },
	head: { display: { default: "grid", [narrow]: "none" }, gridTemplateColumns: columns, gap: space.lg,
		paddingBlock: space.sm, paddingInline: space.lg, color: color.faint, fontSize: font.xs, fontWeight: weight.medium, backgroundColor: color.raised,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	label: { display: { default: "inline", "@container (max-width: 639px)": "none" } },
	dialogBody: { paddingInline: space.xxl, paddingBlock: space.xl },
	importBody: { display: "grid", gap: space.md },
	importError: { margin: 0, fontSize: font.sm, color: color.danger },
})

const WorkflowsPageProps = Schema.Struct({
	/** the app's clock, for "2 minutes ago" */
	now: Schema.String,
	/** show one folder's workflows */
	folder: Schema.optional(Schema.String),
})
type WorkflowsPageProps = typeof WorkflowsPageProps.Type
const WorkflowsPageModel = Schema.Struct({
	creating: Schema.Boolean,
	query: Schema.String,
	/** the new folder's name while its dialog is open */
	newFolder: Schema.NullOr(Schema.String),
	/** the import dialog, while open: reading or making the draft, and why the last file didn't work */
	importing: Schema.NullOr(Schema.Struct({ busy: Schema.Boolean, error: Schema.NullOr(Schema.String) })),
	/** the folder's sharing dialog is open, and why the last change didn't take */
	sharing: Schema.Boolean,
	shareError: Schema.NullOr(Schema.String),
})
type WorkflowsPageModel = typeof WorkflowsPageModel.Type

const WorkflowsPageAgent = Agent.contract({
	component: "WorkflowsPage",
	message: WorkflowsPageMessage,
	id: () => "workflows",
	label: () => "Workflows",
	snapshot: {
		schema: Schema.Struct({ creating: Schema.Boolean, query: Schema.String, folder: Schema.NullOr(Schema.String) }),
		from: (model: WorkflowsPageModel, props: WorkflowsPageProps) => ({ creating: model.creating, query: model.query, folder: props.folder ?? null }),
	},
	actions: {
		ClickedNewWorkflow: { description: "Create a draft workflow in the folder on show and open its editor" },
		UpdatedQuery: { description: "Show only workflows whose name, description or apps contain this text" },
		PickedFolder: { description: "Move a workflow to another folder, by workflow id and folder id" },
		ClickedNewFolder: { description: "Open the dialog that adds a folder" },
	},
})

const matches = (query: string) => (w: WorkflowSummary) => {
	const words = query.toLowerCase().split(/\s+/u).filter((x) => x !== "")
	const hay = `${w.title} ${w.description} ${w.apps.join(" ")} ${w.owner}`.toLowerCase()
	return words.every((x) => hay.includes(x))
}
const plural = (n: number, one: string, many: string, locale = "en-US") => `${formatNumber(n, locale)} ${n === 1 ? one : many}`

const Row = <M>(h: Html.H<M>, workflow: WorkflowSummary, folders: ReadonlyArray<Folder>, now: string, move: (folder: string) => M) => {
	const dot = h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, workflow.status === "on" && styles.on, workflow.status === "draft" && styles.draft) })
	const version = workflow.live === null ? "Never published" : `v${workflow.live}${workflow.changed ? " · draft has changes" : ""}`
	return h.li.key(workflow.id).attrs(sx(styles.row)).children(
		h.div.attrs(sx(styles.name)).children(
			h.a.attrs({ href: workflowHref(workflow.id), ...sx(styles.title) }).children(workflow.title),
			h.span.attrs(sx(styles.hint)).children(
				workflow.problems > 0 && h.span.attrs(sx(styles.setup)).children(`${plural(workflow.problems, "step needs", "steps need", localeOf(h, undefined) ?? "en-US")} setup · `),
				workflow.apps.join(", ") || "No apps yet",
			),
			h.span.attrs(sx(styles.status, styles.statusPhone)).children(dot, statusLabel[workflow.status], workflow.failing > 0 && h.span.attrs(sx(styles.failed)).children(` · ${plural(workflow.failing, "failed run", "failed runs", localeOf(h, undefined) ?? "en-US")}`)),
		),
		h.div.attrs(sx(styles.cell)).children(
			h.span.attrs(sx(styles.status)).children(dot, statusLabel[workflow.status]),
			h.span.attrs(sx(styles.sub)).children(version),
		),
		h.div.attrs(sx(styles.cell)).children(
			workflow.lastRun === null
				? h.span.children("Never run")
				: h.span.attrs(sx(workflow.lastRun.status === "failed" && styles.failed)).children(`${workflow.lastRun.status === "failed" ? "Failed" : "Ran"} `,
					h.time.attrs({ datetime: workflow.lastRun.startedAt, title: formatDateTime(workflow.lastRun.startedAt, { timeZone }) }).children(since(workflow.lastRun.startedAt, now, localeOf(h, undefined) ?? "en-US"))),
			h.span.attrs(sx(styles.sub)).children(`${plural(workflow.runs, "run", "runs", localeOf(h, undefined) ?? "en-US")} · ${plural(workflow.tasks, "task", "tasks", localeOf(h, undefined) ?? "en-US")}`),
		),
		h.div.attrs(sx(styles.cell)).children(
			h.select.attrs({ "aria-label": `Folder for ${workflow.title}`, disabled: mayEdit(workflow.access) ? undefined : "", ...sx(field.input, styles.move) }).value(workflow.folder)
				.on("change", ({ value }) => move(value))
				.children(folders.map((f) => h.option.key(f.id).attrs({ value: f.id }).children(f.name))),
			h.span.attrs(sx(styles.sub)).children(workflow.owner),
		),
	)
}

export const WorkflowsPageNoDeps = Html.component({
	name: "WorkflowsPage",
	props: WorkflowsPageProps,
	model: WorkflowsPageModel,
	message: WorkflowsPageMessage,
	reads: { locale: localeSource },
	queries: {
		workflows: { query: ListWorkflows, args: () => ({}) },
		folders: { query: ListFolders, args: () => ({}) },
	},
	restore: (model) => ({ ...model, creating: false, newFolder: null, importing: null }),
}).make({
	init: () => ({ creating: false, query: "", newFolder: null, importing: null, sharing: false, shareError: null }),
	subscriptions: ($) => [WorkflowsPageAgent($)],
	update: {
		ClickedNewWorkflow: ($) => ($.model.creating ? $.model
			: $.evolve({ creating: true }).run(CreateWorkflow.make({ title: "Untitled workflow", ...($.props.folder === undefined ? {} : { folder: $.props.folder }) }).pipe(Command.afterRefetch("3 seconds")))),
		SucceededCreateWorkflow: ($, { id }) => $.evolve({ creating: false }).run(Router.push(WorkflowRoute, WorkflowRoute.Workflow({ params: { id } })).pipe(Command.asNoop)),
		UpdatedQuery: ($, { query }) => $.evolve({ query }),
		ClickedNewFolder: ($) => $.evolve({ newFolder: "" }),
		UpdatedFolderName: ($, { name }) => ($.model.newFolder === null ? $.model : $.evolve({ newFolder: name })),
		SubmittedFolder: ($) => ($.model.newFolder === null || $.model.newFolder.trim() === "" ? $.model
			: $.evolve({ newFolder: null }).run(CreateFolder.make({ name: $.model.newFolder }).pipe(Command.afterRefetch("3 seconds")))),
		ClosedFolder: ($) => $.evolve({ newFolder: null }),
		SucceededCreateFolder: ($, { id }) => $.run(Router.push(WorkflowRoute, WorkflowRoute.Workflows({ search: { folder: id } })).pipe(Command.asNoop)),
		PickedFolder: ($, { id, folder }) => $.run(MoveWorkflow.make({ id, folder }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededMoveWorkflow: ($) => $.model,
		ClickedRetry: ($) => $.run(ReloadWorkflows.make()),
		ClickedImport: ($) => $.evolve({ importing: { busy: false, error: null } }),
		ClosedImport: ($) => $.evolve({ importing: null }),
		PickedImportFile: ($, { file }) => ($.model.importing === null || $.model.importing.busy ? $.model
			: $.evolve({ importing: { busy: true, error: null } }).run(ReadWorkflowFile.make({ file }))),
		FailedReadImportFile: ($) => ($.model.importing === null ? $.model : $.evolve({ importing: { busy: false, error: "That file couldn’t be read." } })),
		ReadImportFile: ($, { text }) => {
			if ($.model.importing === null) return $.model
			const read = readWorkflowFile(text)
			if ("error" in read) return $.evolve({ importing: { busy: false, error: read.error } })
			return $.run(MakeWorkflow.make({ title: read.file.title, description: read.file.description, steps: read.file.steps, ...($.props.folder === undefined ? {} : { folder: $.props.folder }) })
				.pipe(Command.map((w) => WorkflowsPageMessage.SucceededImport({ id: w.id }))))
		},
		ToggledShare: ($, { open }) => $.evolve({ sharing: open, shareError: null }),
		RequestedShareChange: ($, { change }) => ($.props.folder === undefined ? $.model
			: $.evolve({ shareError: null }).run(ShareFolder.make({ id: $.props.folder, change }).pipe(Command.match({
				onSuccess: () => WorkflowsPageMessage.SettledShare({ error: null }),
				onFailure: ({ reason }) => WorkflowsPageMessage.SettledShare({ error: reason }),
			})))),
		SettledShare: ($, { error }) => $.evolve({ shareError: error }),
		SucceededImport: ($, { id }) => $.evolve({ importing: null }).run(Router.push(WorkflowRoute, WorkflowRoute.Workflow({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const result = h.queries.workflows
		const folders = AsyncResult.getOrElse(h.queries.folders, () => [] as ReadonlyArray<Folder>)
		const folder = folders.find((f) => f.id === h.props.folder)
		const all = AsyncResult.getOrElse(result, () => [] as ReadonlyArray<WorkflowSummary>)
		const inScope = folder === undefined ? all : all.filter((w) => w.folder === folder.id)
		const shown = inScope.filter(matches(model.query))
		const failing = inScope.filter((w) => w.failing > 0)
		const failedRuns = failing.reduce((n, w) => n + w.failing, 0)
		const groups = folder !== undefined ? [{ folder, items: shown }] : folders.map((f) => ({ folder: f, items: shown.filter((w) => w.folder === f.id) })).filter((g) => g.items.length > 0)
		const newButton = (label: string) => Button(h, { tone: "primary", size: "sm" }).attrs({ "aria-label": label, disabled: model.creating ? "" : undefined })
			.on("click", WorkflowsPageMessage.ClickedNewWorkflow())
		const table = (items: ReadonlyArray<WorkflowSummary>, label: string) => h.div.children(
			h.div.attrs({ "aria-hidden": "true", ...sx(styles.head) }).children(h.span.children("Workflow"), h.span.children("Status"), h.span.children("Last run"), h.span.children("Folder · owner")),
			h.ul.attrs({ "aria-label": label, ...sx(styles.list) }).children(items.map((w) =>
				Row(h, w, folders, h.props.now, (to) => WorkflowsPageMessage.PickedFolder({ id: w.id, folder: to })))),
		)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR,
				trail: folder === undefined ? [{ label: "Workflows" }] : [{ label: "Workflows", href: homeHref() }, { label: folder.name }],
				actions: [
					folder !== undefined && Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": "Share folder", "aria-haspopup": "dialog" }).on("click", WorkflowsPageMessage.ToggledShare({ open: true }))
						.children(FrameIcon(h, "people"), h.span.attrs(sx(styles.label)).children("Share")),
					Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": "New folder" }).on("click", WorkflowsPageMessage.ClickedNewFolder())
						.children(FrameIcon(h, "folder"), h.span.attrs(sx(styles.label)).children("New folder")),
					Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": "Import" }).on("click", WorkflowsPageMessage.ClickedImport())
						.children(FrameIcon(h, "upload"), h.span.attrs(sx(styles.label)).children("Import")),
					h.a.attrs({ href: WorkflowRoute.print(WorkflowRoute.Templates()), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).children(FrameIcon(h, "grid4"), h.span.attrs(sx(styles.label)).children("Templates")),
					newButton("New workflow").children(FrameIcon(h, "plus"), h.span.attrs(sx(styles.label)).children("New workflow")),
				],
			}),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.intro)).children(
					h.div.attrs(sx(styles.introText)).children(
						h.h1.attrs(sx(frame.title)).children(folder?.name ?? "Workflows"),
						h.p.attrs(sx(frame.hint)).children(folder === undefined
							? "Each workflow starts from a trigger and runs its steps in order. Test every step before you publish."
							: `${plural(inScope.length, "workflow", "workflows", localeOf(h, undefined) ?? "en-US")} in this folder.${folder.access === "viewer" ? ` ${viewOnlyReason(folder)}` : ""}`),
					),
					h.input.attrs({ type: "search", "aria-label": "Search workflows", placeholder: "Search workflows", ...sx(field.input, frame.control, styles.search) })
						.value(model.query).on("input", ({ value }) => WorkflowsPageMessage.UpdatedQuery({ query: value })),
				),
				failing.length > 0 && h.section.key("failing").attrs({ "aria-labelledby": "failing-title", ...sx(styles.alert) }).children(
					h.div.attrs(sx(styles.alertHead)).children(
						h.h2.attrs({ id: "failing-title", ...sx(styles.alertTitle) }).children(
							`${plural(failedRuns, "run", "runs", localeOf(h, undefined) ?? "en-US")} failed and ${failedRuns === 1 ? "hasn’t" : "haven’t"} been replayed`,
						),
						h.a.attrs({ href: historyHref({ status: "failed" }), ...sx(styles.link) }).children("See failed runs"),
					),
					h.ul.attrs(sx(styles.alertList)).children(failing.map((w) => h.li.key(w.id).children(
						h.a.attrs({ href: historyHref({ status: "failed", workflow: w.id }), ...sx(styles.link) }).children(w.title),
						` · ${plural(w.failing, "failed run", "failed runs", localeOf(h, undefined) ?? "en-US")}`,
					))),
				),
				QueryView(h, result, {
					label: "Loading workflows",
					fill: true,
					loading: () => SkeletonList(h, { label: "Loading workflows", shape: "rows", count: 5 }),
					isEmpty: () => inScope.length === 0,
					empty: () => EmptyState(h, { title: folder === undefined ? "No workflows yet" : "This folder is empty",
						hint: "Start from a template, or make one from scratch: a trigger and the steps after it.",
						actions: [newButton("New workflow").children("New workflow"), h.a.attrs({ href: WorkflowRoute.print(WorkflowRoute.Templates()) }).children("Browse templates")] }),
					copy: { Unreachable: "Couldn’t load workflows." },
					retry: WorkflowsPageMessage.ClickedRetry(),
					ready: () => shown.length === 0
						? EmptyState(h, { title: "No workflows match", hint: `Nothing here is called “${model.query.trim()}”, or uses an app by that name.`,
							actions: [Button(h, { size: "sm" }).on("click", WorkflowsPageMessage.UpdatedQuery({ query: "" })).children("Clear search")] })
						: folder !== undefined
							? table(shown, folder.name)
							: groups.map((g) => h.section.key(g.folder.id).attrs({ "aria-labelledby": `folder-${g.folder.id}`, ...sx(styles.group) }).children(
								h.h2.attrs({ id: `folder-${g.folder.id}`, ...sx(styles.groupHead) }).children(FrameIcon(h, "folder", 14), g.folder.name,
									h.span.attrs(sx(styles.groupCount)).children(String(g.items.length))),
								table(g.items, g.folder.name),
							)),
				}),
			)),
			folder !== undefined && Share(h, {
				key: `share:${folder.id}`,
				props: { ...folderShareProps(folder, builder.id), layout: "dialog", open: model.sharing, ...(model.shareError === null ? {} : { note: model.shareError }) },
				onEmit: (event) => {
					if (event._tag === "RequestedClose") return WorkflowsPageMessage.ToggledShare({ open: false })
					const change = folderChangeOf(event)
					return change === null ? undefined : WorkflowsPageMessage.RequestedShareChange({ change })
				},
			}),
			Dialog(h, {
				key: "import", open: model.importing !== null, title: "Import a workflow", size: "sm", onOpenChange: () => WorkflowsPageMessage.ClosedImport(),
				children: [
					h.div.attrs(sx(styles.dialogBody, styles.importBody)).children(
						h.p.attrs(sx(frame.hint)).children("Choose a file exported from a workflow’s menu. It comes in as a draft: pick your accounts, test each step, then publish."),
						Dropzone(h, {
							key: "file",
							props: { label: "Workflow file", prompt: model.importing?.busy === true ? "Reading the file…" : "Drop a workflow file here or choose one",
								accept: { types: [".json", "application/json"], typeLabel: "JSON", typeNoun: "a workflow file", maxSize: 2_000_000, maxFiles: 1 }, multiple: false, locale: localeOf(h, undefined) ?? "en-US" },
							onEmit: only({ RequestedPick: ({ files }) => (files[0] === undefined ? undefined : WorkflowsPageMessage.PickedImportFile({ file: files[0] })) }),
						}),
						model.importing?.error != null && h.p.attrs({ role: "alert", ...sx(styles.importError) }).children(model.importing.error),
					),
				],
				footer: [Button(h).on("click", WorkflowsPageMessage.ClosedImport()).children("Cancel")],
			}),
			Dialog(h, {
				key: "folder", open: model.newFolder !== null, title: "New folder", onSubmit: WorkflowsPageMessage.SubmittedFolder(), size: "sm", onOpenChange: () => WorkflowsPageMessage.ClosedFolder(),
				children: [
					h.div.attrs(sx(styles.dialogBody)).children(FormField(h, { id: "folder-name", label: "Name", description: "Teams usually file workflows by who owns them: Sales, Finance." }, (attrs) =>
							Input(h).attrs({ ...attrs, required: "", autofocus: "", maxlength: "60" }).value(model.newFolder ?? "")
								.on("input", ({ value }) => WorkflowsPageMessage.UpdatedFolderName({ name: value })))),
				],
				footer: [
						Button(h).on("click", WorkflowsPageMessage.ClosedFolder()).children("Cancel"),
						Button(h, { tone: "primary" }).attrs({ type: "submit", disabled: (model.newFolder ?? "").trim() === "" ? "" : undefined }).children("Add folder"),
					],
			}),
		)
	},
})

export const WorkflowsPage = WorkflowsPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListWorkflows.layer, ListFolders.layer, CreateWorkflow.layer, CreateFolder.layer, MoveWorkflow.layer, MakeWorkflow.layer, ShareFolder.layer).pipe(Layer.provide(WorkflowsLive)),
))
