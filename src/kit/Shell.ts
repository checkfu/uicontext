import { UiSchema, type View } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Button } from "../Button.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { Empty, Skeleton } from "./States.ts"
import { NoticeView, StatusBadge } from "./Status.ts"

// K-SHELL-PANE: a session's workspace as panes: the shell's output (`Terminal`), the files
// (`FileTree`), one file (`FileEditor`), and a switcher between panes (`PaneSwitcher`).
//
// - `Terminal` is a read-only log of commands and their output. The scroll box is `column-reverse`,
//   so the browser keeps it at the newest line while the person is at the bottom, and leaves it
//   alone once they scroll up. No script.
// - `FileTree` nests native <details> for folders; a file is a button that asks the app to open it.
// - `FileEditor` is a <textarea> with a draft the person saves (⌘S or Ctrl+S, or Save), or, read-only,
//   a <pre> with line numbers from CSS counters.

const mono = stylex.create({
	block: { fontFamily: font.mono, fontSize: font.sm, lineHeight: 1.55, tabSize: 4 },
})

// ---------------------------------------------------------------------------
// Terminal
// ---------------------------------------------------------------------------

export const TerminalEntry = Schema.Struct({
	id: Schema.String,
	/** what was run; leave out for output with no command (a banner, a log line) */
	command: Schema.optional(Schema.String),
	cwd: Schema.optional(Schema.String),
	/** in order; `error` marks standard error */
	output: Schema.Array(Schema.Struct({ text: Schema.String, error: Schema.optional(Schema.Boolean) })),
	/** null while it runs */
	exitCode: Schema.optional(Schema.NullOr(Schema.Number)),
})
export type TerminalEntry = typeof TerminalEntry.Type

const termStyles = stylex.create({
	// the scroll box: column-reverse keeps it at the bottom with no script
	scroll: {
		display: "flex",
		flexDirection: "column-reverse",
		overflowY: "auto",
		minHeight: 0,
		maxHeight: "100%",
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderRadius: radius.lg,
		// A terminal is dark in both schemes. `color-scheme: dark` makes every light-dark() token inside
		// resolve to its dark value, so the text colors are the theme's own dark ones, whose contrast on
		// these surfaces the token contrast test already checks, in every theme.
		colorScheme: "dark",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.app,
		color: color.fg,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	log: { display: "flex", flexDirection: "column", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	entry: { display: "flex", flexDirection: "column", gap: space.xxs },
	prompt: { display: "flex", alignItems: "baseline", gap: space.sm, margin: 0, overflowWrap: "anywhere" },
	cwd: { color: color.info },
	dollar: { color: color.faint, userSelect: "none" },
	command: { color: color.fg, fontWeight: 600 },
	out: { margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: color.muted },
	err: { color: color.danger },
	exit: { display: "flex", gap: space.sm, alignItems: "center" },
	cursor: {
		display: "inline-block",
		width: 7,
		height: 14,
		backgroundColor: color.fg,
		verticalAlign: "text-bottom",
		animationName: { default: stylex.keyframes({ "0%": { opacity: 1 }, "50%": { opacity: 0 }, "100%": { opacity: 1 } }), "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "1s",
		animationIterationCount: "infinite",
		animationTimingFunction: "steps(1)",
	},
})

/**
 * The shell's output, newest at the bottom. Read-only: it shows what the agent ran.
 * `tabindex=0` lets a keyboard user scroll it; `role=log` announces new lines politely.
 */
export const Terminal = <M>(
	h: Html.H<M>,
	options: {
		readonly label: string
		readonly entries: ReadonlyArray<TerminalEntry>
		readonly status?: "loading" | "ready"
		readonly empty?: { readonly title: string; readonly hint?: string }
		/** lines are still arriving */
		readonly streaming?: boolean
	},
) =>
	options.status === "loading"
		? Skeleton(h, { label: `Loading ${options.label.toLowerCase()}`, shape: "rows", count: 6 })
		: options.entries.length === 0 && options.streaming !== true
			? Empty(h, options.empty ?? { title: "Nothing has run yet" })
			: h.div
					.attrs({
						role: "log",
						"aria-label": options.label,
						"aria-busy": options.streaming === true ? "true" : undefined,
						tabindex: "0",
						...sx(termStyles.scroll, mono.block),
					})
					.children(
						h.ol.attrs(sx(termStyles.log)).children(
							...options.entries.map((e, i) => {
								const last = i === options.entries.length - 1
								const running = e.exitCode === null
								return h.li.key(e.id).attrs(sx(termStyles.entry)).children(
									e.command !== undefined &&
										h.p
											.attrs(sx(termStyles.prompt))
											.children(
												e.cwd !== undefined && h.span.attrs(sx(termStyles.cwd)).children(e.cwd),
												h.span.attrs({ "aria-hidden": "true", ...sx(termStyles.dollar) }).children("$"),
												h.code.attrs(sx(termStyles.command)).children(e.command),
											),
									e.output.length > 0 &&
										h.pre.attrs(sx(termStyles.out, mono.block)).children(
											...e.output.map((o, j) =>
												o.error === true
													? h.span.key(`${j}`).attrs(sx(termStyles.err)).children(o.text)
													: h.span.key(`${j}`).children(o.text),
											),
										),
									running &&
										last &&
										options.streaming === true &&
										h.span.attrs({ "aria-hidden": "true", ...sx(termStyles.cursor) }),
									e.exitCode !== undefined &&
										e.exitCode !== null &&
										e.exitCode !== 0 &&
										h.div
											.attrs(sx(termStyles.exit))
											.children(StatusBadge(h, { tone: "danger", label: `Exited with ${e.exitCode}` })),
								)
							}),
						),
					)

// ---------------------------------------------------------------------------
// FileTree
// ---------------------------------------------------------------------------

export interface FileNode {
	/** unique: the path from the workspace root */
	readonly path: string
	readonly name: string
	readonly kind: "file" | "dir"
	/** changed in this session */
	readonly status?: "added" | "modified" | "deleted" | undefined
	readonly children?: ReadonlyArray<FileNode> | undefined
}
export const FileNode: Schema.Codec<FileNode> = Schema.Struct({
	path: Schema.String,
	name: Schema.String,
	kind: Schema.Literals(["file", "dir"]),
	status: Schema.optional(Schema.Literals(["added", "modified", "deleted"])),
	children: Schema.optional(Schema.Array(Schema.suspend((): Schema.Codec<FileNode> => FileNode))),
})

export const FileTreeProps = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	nodes: Schema.Array(FileNode),
	status: Schema.optional(Schema.Literals(["loading", "ready"])),
	/** the open file */
	selected: Schema.optional(Schema.NullOr(Schema.String)),
	/** folders open at first; default the top level */
	defaultOpen: Schema.optional(Schema.Array(Schema.String)),
	agentId: Schema.optional(Schema.String),
})
export type FileTreeProps = typeof FileTreeProps.Type

const FileTreeModel = Schema.Struct({ open: Schema.Array(Schema.String) })
type FileTreeModel = typeof FileTreeModel.Type

const FileTreeMessage = UiSchema.TaggedEnum({
	ToggledFolder: { path: Schema.String, open: Schema.Boolean },
	ClickedFile: { path: Schema.String },
})

export const FileTreeEvents = UiSchema.TaggedEnum({
	RequestedOpenFile: { path: Schema.String },
})

const walk = (nodes: ReadonlyArray<FileNode>): ReadonlyArray<FileNode> =>
	nodes.flatMap((n) => [n, ...walk(n.children ?? [])])
const nodeAt = (p: FileTreeProps, path: string) => walk(p.nodes).find((n) => n.path === path)

const statusMark = { added: "A", modified: "M", deleted: "D" } as const
const statusWords = { added: "added", modified: "modified", deleted: "deleted" } as const

/** Agents list the files (page_query), open folders and open a file. */
const FileTreeAgent = Agent.contract({
	component: "FileTree",
	message: FileTreeMessage,
	id: (props: FileTreeProps) => props.agentId ?? `files:${props.id}`,
	label: (_model: FileTreeModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			selected: Schema.NullOr(Schema.String),
			files: Schema.Number,
			changed: Schema.Array(Schema.String),
		}),
		from: (_m, p) => {
			const all = walk(p.nodes)
			return {
				selected: p.selected ?? null,
				files: all.filter((n) => n.kind === "file").length,
				changed: all.flatMap((n) => (n.status === undefined ? [] : [`${statusMark[n.status]} ${n.path}`])).slice(0, 20),
			}
		},
	},
	choices: (_m: FileTreeModel, p: FileTreeProps) =>
		walk(p.nodes).map((n) => ({ value: n.path, label: n.kind === "dir" ? `${n.path}/` : n.path })),
	actions: {
		ToggledFolder: {
			description: "Open or close a folder by its path",
			check: (_m, p, message: { readonly path: string }) =>
				nodeAt(p, message.path)?.kind === "dir" ? undefined : `${message.path} isn't a folder here.`,
		},
		ClickedFile: {
			description: "Open a file by its path",
			check: (_m, p, message: { readonly path: string }) =>
				nodeAt(p, message.path)?.kind === "file" ? undefined : `${message.path} isn't a file here.`,
		},
	},
})

const treeStyles = stylex.create({
	tree: { margin: 0, paddingBlock: space.xs, paddingInline: 0, listStyle: "none", fontSize: font.sm, color: color.fg },
	nested: { margin: 0, paddingInlineStart: space.lg, listStyle: "none" },
	row: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		width: "100%",
		height: 28,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		color: "inherit",
		font: "inherit",
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
		listStyle: "none",
		"::-webkit-details-marker": { display: "none" },
	},
	selected: { backgroundColor: color.selected, fontWeight: 500 },
	name: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	chevron: {
		flexShrink: 0,
		width: 10,
		color: color.faint,
		transitionProperty: "rotate",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	chevronOpen: { rotate: "90deg" },
	icon: { flexShrink: 0, width: 10, color: color.faint },
	mark: { flexShrink: 0, width: 12, fontFamily: font.mono, fontSize: font.xs, fontWeight: 600, textAlign: "center" },
	added: { color: color.success },
	modified: { color: color.warning },
	deleted: { color: color.danger },
	gone: { color: color.faint, textDecoration: "line-through" },
})

/** A workspace's files. Folders are native <details>; a file asks the app to open it. */
export const FileTree = Html.component({
	name: "FileTree",
	props: FileTreeProps,
	model: FileTreeModel,
	message: FileTreeMessage,
	events: FileTreeEvents,
}).make({
	init: ({ props }) => ({
		open: props.defaultOpen ?? props.nodes.flatMap((n) => (n.kind === "dir" ? [n.path] : [])),
	}),
	subscriptions: ($) => [FileTreeAgent($)],
	update: {
		ToggledFolder: ($, { path, open }) =>
			$.evolve({ open: (o) => (open ? (o.includes(path) ? o : [...o, path]) : o.filter((x) => x !== path)) }),
		ClickedFile: ($, { path }) =>
			nodeAt($.props, path)?.kind === "file" ? $.emit(FileTreeEvents.RequestedOpenFile({ path })) : $.model,
	},
	view: (h, model) => {
		const p = h.props
		if (p.status === "loading") return Skeleton(h, { label: `Loading ${p.label.toLowerCase()}`, shape: "rows", count: 6 })
		if (p.nodes.length === 0) return Empty(h, { title: "No files yet" })
		const mark = (n: FileNode) =>
			n.status === undefined
				? h.span.attrs({ "aria-hidden": "true", ...sx(treeStyles.mark) })
				: h.span
						.attrs({ title: statusWords[n.status], ...sx(treeStyles.mark, treeStyles[n.status]) })
						.children(h.span.attrs({ "aria-hidden": "true" }).children(statusMark[n.status]))
		const level = (nodes: ReadonlyArray<FileNode>, top: boolean): View.Content<typeof FileTreeMessage.Type> =>
			h.ul.attrs(sx(top ? treeStyles.tree : treeStyles.nested)).children(
				...nodes.map((n) => {
					const label = `${n.name}${n.status === undefined ? "" : `, ${statusWords[n.status]}`}`
					if (n.kind === "dir") {
						const open = model.open.includes(n.path)
						return h.li.key(n.path).children(
							h.details
								.open(open)
								.on("toggle", ({ open: now }) => FileTreeMessage.ToggledFolder({ path: n.path, open: now }))
								.children(
									h.summary.attrs({ "aria-label": label, ...sx(treeStyles.row) }).children(
										h.svg
											.attrs({
												width: "10",
												height: "10",
												viewBox: "0 0 10 10",
												"aria-hidden": "true",
												...sx(treeStyles.chevron, open && treeStyles.chevronOpen),
											})
											.children(
												h.path.attrs({ d: "M3.5 2l3 3-3 3", fill: "none", stroke: "currentColor", "stroke-width": "1.3" }),
											),
										h.span.attrs(sx(treeStyles.name, n.status === "deleted" && treeStyles.gone)).children(n.name),
										mark(n),
									),
									level(n.children ?? [], false),
								),
						)
					}
					const selected = p.selected === n.path
					return h.li.key(n.path).children(
						h.button
							.attrs({
								type: "button",
								"aria-label": label,
								"aria-current": selected ? "true" : undefined,
								...sx(treeStyles.row, selected && treeStyles.selected),
							})
							.on("click", FileTreeMessage.ClickedFile({ path: n.path }))
							.children(
								h.span.attrs({ "aria-hidden": "true", ...sx(treeStyles.icon) }),
								h.span.attrs(sx(treeStyles.name, n.status === "deleted" && treeStyles.gone)).children(n.name),
								mark(n),
							),
					)
				}),
			)
		return h.nav.attrs({ "aria-label": p.label }).children(level(p.nodes, true))
	},
})

// ---------------------------------------------------------------------------
// FileEditor
// ---------------------------------------------------------------------------

export const FileEditorProps = Schema.Struct({
	id: Schema.String,
	path: Schema.String,
	value: Schema.String,
	/** "TypeScript", shown in the status bar */
	language: Schema.optional(Schema.String),
	/** why it can't be edited: "The agent is working in this file" */
	readOnly: Schema.optional(Schema.String),
	/** "Save", "Save draft"; leave `can` without "save" to hide it */
	saveLabel: Schema.optional(Schema.String),
	can: Schema.Array(Schema.Literals(["save"])),
	pending: Schema.optional(Schema.NullOr(Schema.Literals(["save"]))),
	refusal: Schema.optional(Schema.NullOr(Schema.String)),
	agentId: Schema.optional(Schema.String),
})
export type FileEditorProps = typeof FileEditorProps.Type

const FileEditorModel = Schema.Struct({
	/** what the person typed; null is untouched */
	draft: Schema.NullOr(Schema.String),
	/** the value when they started, to tell when it changed elsewhere */
	base: Schema.NullOr(Schema.String),
	sent: Schema.Boolean,
	line: Schema.Number,
	column: Schema.Number,
})
type FileEditorModel = typeof FileEditorModel.Type

const FileEditorMessage = UiSchema.TaggedEnum({
	UpdatedText: { text: Schema.String, caret: Schema.optional(Schema.NullOr(Schema.Number)) },
	MovedCaret: { caret: Schema.NullOr(Schema.Number) },
	SubmittedSave: {},
	ClickedDiscard: {},
})

export const FileEditorEvents = UiSchema.TaggedEnum({
	RequestedSave: { id: Schema.String, path: Schema.String, value: Schema.String },
})

const editable = (p: FileEditorProps) => p.readOnly === undefined
const liveDraft = (m: FileEditorModel, p: FileEditorProps) =>
	m.draft !== null && m.draft !== p.value && (!m.sent || p.pending === "save" || (p.refusal ?? null) !== null)
const text = (m: FileEditorModel, p: FileEditorProps) => (liveDraft(m, p) ? (m.draft ?? "") : p.value)
const canSave = (m: FileEditorModel, p: FileEditorProps) =>
	editable(p) && p.can.includes("save") && (p.pending ?? null) === null && liveDraft(m, p)
const position = (value: string, caret: number | null | undefined) => {
	if (caret === null || caret === undefined) return undefined
	const before = value.slice(0, caret).split("\n")
	return { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 }
}

/** Agents read the file (first part), replace its text and save it. */
const FileEditorAgent = Agent.contract({
	component: "FileEditor",
	message: FileEditorMessage,
	id: (props: FileEditorProps) => props.agentId ?? `file:${props.id}`,
	label: (_model: FileEditorModel, props: FileEditorProps) => `File: ${props.path}`,
	snapshot: {
		schema: Schema.Struct({
			path: Schema.String,
			text: Schema.String,
			lines: Schema.Number,
			unsaved: Schema.Boolean,
			readOnly: Schema.NullOr(Schema.String),
			refusal: Schema.NullOr(Schema.String),
		}),
		from: (m, p) => {
			const value = text(m, p)
			return {
				path: p.path,
				text: value.length > 800 ? `${value.slice(0, 800)}…` : value,
				lines: value.split("\n").length,
				unsaved: liveDraft(m, p),
				readOnly: p.readOnly ?? null,
				refusal: p.refusal ?? null,
			}
		},
	},
	actions: {
		UpdatedText: { description: "Replace the file's whole text (saved with SubmittedSave)", enabled: (_m, p) => editable(p) },
		SubmittedSave: { description: "Save the edited file", enabled: (m, p) => canSave(m, p) },
		ClickedDiscard: { description: "Throw away unsaved edits", enabled: (m, p) => liveDraft(m, p) },
	},
})

const editorStyles = stylex.create({
	wrap: {
		display: "flex",
		flexDirection: "column",
		minWidth: 0,
		minHeight: 0,
		overflow: "hidden",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		color: color.fg,
	},
	head: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		height: 36,
		paddingInline: space.lg,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		fontSize: font.sm,
	},
	path: {
		flexGrow: 1,
		minWidth: 0,
		margin: 0,
		fontFamily: font.mono,
		fontSize: font.sm,
		fontWeight: 500,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		// a long path loses its start, not its file name; <bdi> keeps the path itself in order
		direction: "rtl",
		textAlign: "end",
	},
	dot: { width: 6, height: 6, borderRadius: radius.full, backgroundColor: color.fg, flexShrink: 0 },
	textarea: {
		flexGrow: 1,
		minHeight: 240,
		margin: 0,
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderWidth: 0,
		resize: "vertical",
		backgroundColor: "transparent",
		color: color.fg,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
		whiteSpace: "pre",
		overflowWrap: "normal",
		overflowX: "auto",
	},
	// read-only: one <span> per line, numbered by a CSS counter
	pre: {
		margin: 0,
		paddingBlock: space.md,
		overflow: "auto",
		counterReset: "line",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	line: {
		display: "block",
		paddingInlineEnd: space.lg,
		whiteSpace: "pre",
		counterIncrement: "line",
		"::before": {
			content: "counter(line)",
			display: "inline-block",
			width: "4ch",
			marginInlineEnd: space.lg,
			paddingInlineEnd: space.sm,
			textAlign: "end",
			color: color.faint,
			userSelect: "none",
		},
	},
	foot: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		height: 28,
		paddingInline: space.lg,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		fontSize: font.xs,
		color: color.faint,
	},
	grow: { flexGrow: 1 },
	notice: { paddingInline: space.md, paddingTop: space.md },
})

/** One file: edit and save it, or read it with line numbers. Key it by path, so each file keeps its own draft. */
export const FileEditor = Html.component({
	name: "FileEditor",
	props: FileEditorProps,
	model: FileEditorModel,
	message: FileEditorMessage,
	events: FileEditorEvents,
}).make({
	init: () => ({ draft: null, base: null, sent: false, line: 1, column: 1 }),
	subscriptions: ($) => [FileEditorAgent($)],
	update: {
		UpdatedText: ($, { text: value, caret }) => {
			if (!editable($.props)) return $.model
			const at = position(value, caret) ?? { line: $.model.line, column: $.model.column }
			return $.evolve({
				draft: value,
				base: $.model.base !== null && !$.model.sent ? $.model.base : $.props.value,
				sent: false,
				line: at.line,
				column: at.column,
			})
		},
		MovedCaret: ($, { caret }) => {
			const at = position(text($.model, $.props), caret)
			return at === undefined ? $.model : $.evolve(at)
		},
		SubmittedSave: ($) =>
			canSave($.model, $.props)
				? $.evolve({ sent: true }).emit(
						FileEditorEvents.RequestedSave({ id: $.props.id, path: $.props.path, value: text($.model, $.props) }),
					)
				: $.model,
		ClickedDiscard: ($) => $.evolve({ draft: null, base: null, sent: false }),
	},
	view: (h, model) => {
		const p = h.props
		const value = text(model, p)
		const dirty = liveDraft(model, p)
		const elsewhere = dirty && !model.sent && model.base !== null && model.base !== p.value
		return h.section.attrs({ "aria-label": p.path, ...sx(editorStyles.wrap) }).children(
			h.header.key("head").attrs(sx(editorStyles.head)).children(
				h.p.attrs({ title: p.path, ...sx(editorStyles.path) }).children(h.bdi.children(p.path)),
				dirty && h.span.attrs({ role: "img", "aria-label": "Unsaved changes", ...sx(editorStyles.dot) }),
				dirty &&
					Button(h, { size: "sm", emphasis: "ghost" }).on("click", FileEditorMessage.ClickedDiscard()).children("Discard"),
				editable(p) &&
					p.can.includes("save") &&
					Button(h, { size: "sm", tone: "primary" })
						.attrs({ "aria-keyshortcuts": "Meta+S Control+S" })
						.disabled(!canSave(model, p))
						.on("click", FileEditorMessage.SubmittedSave())
						.children(p.pending === "save" ? "Saving…" : (p.saveLabel ?? "Save")),
			),
			(p.refusal ?? null) !== null &&
				h.div.key("refusal").attrs(sx(editorStyles.notice)).children(NoticeView(h, { tone: "danger", text: p.refusal ?? "" })),
			p.readOnly !== undefined &&
				h.div.key("readonly").attrs(sx(editorStyles.notice)).children(NoticeView(h, { tone: "neutral", text: p.readOnly })),
			elsewhere &&
				h.div.key("elsewhere").attrs(sx(editorStyles.notice)).children(
					NoticeView(h, {
						tone: "warning",
						text: "This file changed since you started editing. Saving replaces that change; Discard keeps it.",
					}),
				),
			editable(p)
				? h.textarea
						.key("text")
						.attrs({
							"aria-label": `Contents of ${p.path}`,
							spellcheck: "false",
							autocapitalize: "off",
							autocomplete: "off",
							wrap: "off",
							...sx(editorStyles.textarea, mono.block),
						})
						.value(value)
						.on("input", ({ value: next, selectionStart }) =>
							FileEditorMessage.UpdatedText({ text: next, caret: selectionStart }),
						)
						.on("selectionchange", ({ selectionStart }) => FileEditorMessage.MovedCaret({ caret: selectionStart }))
						.on(
							"keydown",
							({ key, meta, ctrl }) =>
								(meta || ctrl) && key.toLowerCase() === "s" ? FileEditorMessage.SubmittedSave() : undefined,
							{ preventDefault: true },
						)
				: h.pre
						.key("text")
						.attrs({ "aria-label": `Contents of ${p.path}`, tabindex: "0", ...sx(editorStyles.pre, mono.block) })
						.children(...value.split("\n").map((l, i) => h.span.key(`${i}`).attrs(sx(editorStyles.line)).children(l))),
			h.footer
				.key("foot")
				.attrs(sx(editorStyles.foot))
				.children(
					h.span.attrs(sx(editorStyles.grow)).children(p.language ?? ""),
					editable(p) && h.span.children(`Ln ${model.line}, Col ${model.column}`),
					h.span.children(`${value.split("\n").length} lines`),
				),
		)
	},
})

// ---------------------------------------------------------------------------
// PaneSwitcher
// ---------------------------------------------------------------------------

const switchStyles = stylex.create({
	group: {
		display: "inline-flex",
		alignSelf: "flex-start",
		gap: space.xxs,
		padding: 3,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
	},
	button: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: 26,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": color.fg },
		font: "inherit",
		fontSize: font.sm,
		fontWeight: 500,
		cursor: "pointer",
		transitionProperty: "background-color, color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	on: { backgroundColor: color.panel, color: color.fg, boxShadow: `${shadow.sm}, 0 0 0 1px ${color.line}` },
	badge: {
		minWidth: 16,
		height: 16,
		paddingInline: space.xs,
		borderRadius: radius.full,
		backgroundColor: color.selected,
		color: color.fg,
		fontSize: font.xs,
		fontWeight: 500,
		fontVariantNumeric: "tabular-nums",
		lineHeight: "16px",
		textAlign: "center",
	},
})

/**
 * Buttons that pick which workspace pane shows: Shell, Browser, Editor. Each is a native button with
 * `aria-pressed`, so Tab and Space or Enter work with no script. The caller keeps `selected`.
 */
export const PaneSwitcher = <M>(
	h: Html.H<M>,
	options: {
		readonly label: string
		readonly panes: ReadonlyArray<{ readonly id: string; readonly label: string; readonly badge?: string }>
		readonly selected: string
		readonly onSelect: (id: string) => M
	},
) =>
	h.div.attrs({ role: "group", "aria-label": options.label, ...sx(switchStyles.group) }).children(
		...options.panes.map((pane) =>
			h.button
				.key(pane.id)
				.attrs({
					type: "button",
					"aria-pressed": pane.id === options.selected ? "true" : "false",
					...sx(switchStyles.button, pane.id === options.selected && switchStyles.on),
				})
				.on("click", options.onSelect(pane.id))
				.children(pane.label, pane.badge !== undefined && h.span.attrs(sx(switchStyles.badge)).children(pane.badge)),
		),
	)
