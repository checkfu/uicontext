import { Component, Mount, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { VirtualList } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Button, ButtonLabel } from "./Button.ts"
import { blinking } from "./Loop.ts"
import { sx } from "./Sx.ts"
import { CopyButton } from "./CopyButton.ts"
import { choice, color, corner, density, elevation, font, leading, motion, space, stroke, weight, family } from "./tokens.stylex.ts"
import { EmptyState } from "./EmptyState.ts"
import { SkeletonList } from "./Skeleton.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { Outcome, pendingOf, refusalOf } from "./domain/Outcome.ts"
import { type AnsiStyle, TerminalEntry, type TerminalPiece, type TerminalRow, terminalRows, terminalText } from "./domain/Terminal.ts"
import { iconStroke } from "./IconStroke.ts"
import { Callout } from "./Callout.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { shellLabels } from "./locale/en/shell.ts"

const { t } = labels(shellLabels)

// Shell Pane: a session's workspace as panes: the shell's output (`Terminal`), the files
// (`FileTree`), one file (`FileEditor`), and a switcher between panes (`PaneSwitcher`).
//
// - `Terminal` is a read-only log of commands and their output. It keeps to the newest line while the
//   person is at the bottom and leaves it alone once they scroll up. Only the lines near the view
//   are drawn, so a log of any length stays light.
// - `FileTree` nests native <details> for folders; a file is a button that asks the app to open it.
// - `FileEditor` is a <textarea> with a draft the person saves (⌘S or Ctrl+S, or Save), or, read-only,
//   a <pre> with line numbers from CSS counters.

const mono = stylex.create({
	block: { fontFamily: family.mono, fontVariantLigatures: "none", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" }, lineHeight: leading.body, tabSize: 4 },
})

// ---------------------------------------------------------------------------
// Terminal
// ---------------------------------------------------------------------------

export { TerminalEntry }

export { type AnsiColor, type AnsiSegment, type AnsiStyle, parseAnsi, stripAnsi, terminalText } from "./domain/Terminal.ts"

const ansiStyles = stylex.create({
	black: { color: color.faint },
	gray: { color: color.faint },
	red: { color: choice.red },
	green: { color: choice.green },
	yellow: { color: choice.yellow },
	blue: { color: choice.blue },
	magenta: { color: choice.purple },
	cyan: { color: `color-mix(in oklab, ${choice.blue}, ${choice.green})` },
	white: { color: color.fg },
	bold: { fontWeight: weight.bold },
	dim: { opacity: 0.8 },
	italic: { fontStyle: "italic" },
	underline: { textDecorationLine: "underline", textUnderlineOffset: 2 },
	bgblack: { backgroundColor: color.raised },
	bggray: { backgroundColor: color.selected },
	bgred: { backgroundColor: `color-mix(in oklab, ${choice.red} 30%, transparent)` },
	bggreen: { backgroundColor: `color-mix(in oklab, ${choice.green} 30%, transparent)` },
	bgyellow: { backgroundColor: `color-mix(in oklab, ${choice.yellow} 30%, transparent)` },
	bgblue: { backgroundColor: `color-mix(in oklab, ${choice.blue} 30%, transparent)` },
	bgmagenta: { backgroundColor: `color-mix(in oklab, ${choice.purple} 30%, transparent)` },
	bgcyan: { backgroundColor: `color-mix(in oklab, color-mix(in oklab, ${choice.blue}, ${choice.green}) 30%, transparent)` },
	bgwhite: { backgroundColor: `color-mix(in oklab, ${color.fg} 20%, transparent)` },
})

const plain = (style: AnsiStyle) =>
	style.fg === undefined && style.bg === undefined && style.bold !== true && style.dim !== true && style.italic !== true && style.underline !== true

const termStyles = stylex.create({
	scroll: {
		display: "block",
		overflowY: "auto",
		overscrollBehavior: "contain",
		minHeight: 0,
		maxHeight: "100%",
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderRadius: corner.card,
		// A terminal is dark in both schemes. `color-scheme: dark` makes every light-dark() token inside
		// resolve to its dark value, so the text colors are the theme's own dark ones, whose contrast on
		// these surfaces the token contrast test already checks, in every theme.
		colorScheme: "dark",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.app,
		color: color.fg,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	log: { margin: 0, padding: 0 },
	// the space between one command and the next
	entryStart: { paddingBlockStart: space.md },
	// a command too long for the line starts on its own line under the folder, not in a sliver beside it
	prompt: { display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: space.sm, flexGrow: 1, minWidth: 0, margin: 0, overflowWrap: "anywhere" },
	cwd: { color: color.info, whiteSpace: "nowrap" },
	dollar: { color: color.faint, userSelect: "none" },
	command: { color: color.fg, fontWeight: weight.semibold },
	out: { margin: 0, minBlockSize: "1lh", whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: color.muted },
	err: { color: color.danger },
	exit: { display: "flex", gap: space.sm, alignItems: "center", paddingBlockStart: space.xxs },
	// the copy button sits at the end of the prompt line; it shows on hover and focus with a fine
	// pointer, and always on touch, where there is no hover
	head: { display: "flex", alignItems: "flex-start", gap: space.sm, minWidth: 0 },
	copy: {
		// shrinks to the button on a narrow screen, so "Copied" wraps under it instead of overflowing
		flexShrink: 1,
		display: "flex",
		justifyContent: "flex-end",
		marginBlock: `calc(-1 * ${space.xxs})`,
		opacity: { default: 0, ":focus-within": 1, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, "@media (hover: none)": 1 },
		transitionProperty: "opacity",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	earlier: { color: color.faint },
	earlierSummary: {
		cursor: "pointer",
		width: "fit-content",
		borderRadius: corner.tag,
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	earlierText: { margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: color.muted },
	cursor: {
		display: "inline-block",
		width: 7,
		height: 14,
		backgroundColor: color.fg,
		verticalAlign: "text-bottom",
	},
})

/**
 * The shell's output, newest at the bottom. Read-only: it shows what the agent ran, in its ANSI
 * colors, and each command copies with its output. It opens at the newest line and follows new
 * lines while the reader is there, and stays put once they scroll up. Only the lines near the view
 * are drawn. `role=log` announces new lines politely.
 */
export const Terminal = <M>(
	h: Html.H<M>,
	options: {
		/** the log's accessible name: "Terminal" */
		readonly label: string
		/** the commands and their output, oldest first */
		readonly entries: ReadonlyArray<TerminalEntry>
		/** "loading" shows a placeholder; "ready" by default */
		readonly status?: "loading" | "ready" | undefined
		/** what shows before anything has run; "Nothing has run yet" when left out */
		readonly empty?: { readonly title: string; readonly hint?: string } | undefined
		/** lines are still arriving */
		readonly streaming?: boolean | undefined
		/** lines of one command's output shown before the rest fold away; all of them by default */
		readonly maxLines?: number | undefined
		/** a Copy button on each command, for its prompt and output; true by default */
		readonly copy?: boolean | undefined
	},
) => {
	if (options.status === "loading") return SkeletonList(h, { label: t(h, "shell.loadingLabel", { label: options.label.toLowerCase() }), shape: "rows", count: 6 })
	if (options.entries.length === 0 && options.streaming !== true) return EmptyState(h, options.empty ?? { title: t(h, "shell.nothingHasRunYet") })
	const rows = terminalRows(options.entries, { maxLines: options.maxLines ?? Number.POSITIVE_INFINITY, copy: options.copy !== false })
	const lastEntry = options.entries.at(-1)
	const cursor = options.streaming === true && (lastEntry === undefined || lastEntry.exitCode === null)
	const piece = (p: TerminalPiece, key: string) =>
		p.error || !plain(p.style)
			? h.span
					.key(key)
					.attrs(
						sx(
							p.error && p.style.fg === undefined && termStyles.err,
							p.style.fg !== undefined && ansiStyles[p.style.fg],
							p.style.bg !== undefined && ansiStyles[`bg${p.style.bg}`],
							p.style.bold === true && ansiStyles.bold,
							p.style.dim === true && ansiStyles.dim,
							p.style.italic === true && ansiStyles.italic,
							p.style.underline === true && ansiStyles.underline,
						),
					)
					.children(p.text)
			: p.text
	const rowView = (row: TerminalRow, last: boolean) => {
		switch (row._tag) {
			case "Head": {
				const e = row.entry
				return [
					h.div.attrs(sx(termStyles.head, stylex.defaultMarker())).children(
						h.p.attrs(sx(termStyles.prompt)).children(
							e.command !== undefined && [
								e.cwd !== undefined && h.span.attrs(sx(termStyles.cwd)).children(e.cwd),
								h.span.attrs({ "aria-hidden": "true", ...sx(termStyles.dollar) }).children("$"),
								h.code.attrs(sx(termStyles.command)).children(e.command),
							],
						),
						options.copy !== false && h.span.attrs(sx(termStyles.copy)).children(
							CopyButton(h, {
								key: `copy-${e.id}`,
								props: { value: terminalText([e]), label: t(h, "shell.copy"), accessibleName: e.command === undefined ? "Copy output" : `Copy ${e.command} and its output` },
							}),
						),
					),
				]
			}
			case "Earlier":
				return [
					// earlier lines as one plain text node: cheap to build however long the output grows
					h.details.attrs(sx(termStyles.earlier)).children(
						h.summary.attrs(sx(termStyles.earlierSummary)).children(countLabel(h, row.lines.length, "earlierLine")),
						h.pre.attrs({ dir: "ltr", ...sx(termStyles.earlierText, mono.block) }).children(row.lines.map((line) => line.map((p) => p.text).join("")).join("\n")),
					),
				]
			case "Line":
				return [
					h.pre.attrs({ dir: "ltr", ...sx(termStyles.out, mono.block) }).children(
						...row.line.map((p, j) => piece(p, String(j))),
						// an empty line keeps its height
						row.line.length === 0 && "\n",
						last && cursor && h.span.attrs({ "aria-hidden": "true", ...sx(termStyles.cursor, blinking) }),
					),
				]
			case "Exit":
				return [h.div.attrs(sx(termStyles.exit)).children(StatusBadge(h, { tone: "danger", label: t(h, "shell.exitedWithExitcode", { exitCode: row.code }) }))]
		}
	}
	const keys = rows.map((r) => r.key)
	return VirtualList(h, {
		key: `terminal:${options.label}`,
		props: { keys, itemSize: 20, initialCount: 60, overscan: 20, followEnd: { threshold: 24 }, scrollTo: { target: { _tag: "End" } } },
		view: (list) =>
			list
				.viewport(h.div)
				.attrs({ role: "log", "aria-label": options.label, "aria-busy": options.streaming === true ? "true" : undefined, ...sx(termStyles.scroll, mono.block) })
				.children(
					list.list(h.div).attrs(sx(termStyles.log)).children(
						...list.items.map((index) => {
							const row = rows[index]!
							const last = index === rows.length - 1
							return list.item({ element: h.div.key(row.key), index }).attrs(sx(row.first && index > 0 && termStyles.entryStart)).children(...rowView(row, last))
						}),
					),
					// a command that has printed nothing yet still shows the cursor
					(rows.length === 0 || rows.at(-1)?._tag !== "Line") && cursor && h.span.attrs({ "aria-hidden": "true", ...sx(termStyles.cursor, blinking) }),
				),
	})
}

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
export const FileNode: Schema.Codec<FileNode> = /* @__PURE__ */ Schema.Struct({
	path: Schema.String,
	name: Schema.String,
	kind: Schema.Literals(["file", "dir"]),
	status: Schema.optional(Schema.Literals(["added", "modified", "deleted"])),
	children: Schema.optional(Schema.Array(Schema.suspend((): Schema.Codec<FileNode> => FileNode))),
})

export const FileTreeProps = /* @__PURE__ */ Schema.Struct({
	/** identifies the tree for agents */
	id: Schema.String,
	/** the tree's accessible name: "Files" */
	label: Schema.String,
	/** the files and folders at the top level, each folder with its children */
	nodes: Schema.Array(FileNode),
	/** "loading" shows a placeholder; "ready" by default */
	status: Schema.optional(Schema.Literals(["loading", "ready"])),
	/** the open file */
	selected: Schema.optional(Schema.NullOr(Schema.String)),
	/** folders open at first; default the top level */
	defaultOpen: Schema.optional(Schema.Array(Schema.String)),
	/** the id agents see this tree by; `files:<id>` when left out */
	agentId: Schema.optional(Schema.String),
})
export type FileTreeProps = typeof FileTreeProps.Type

const FileTreeModel = /* @__PURE__ */ Schema.Struct({ open: Schema.Array(Schema.String) })
type FileTreeModel = typeof FileTreeModel.Type

const FileTreeMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ToggledFolder: { path: Schema.String, open: Schema.Boolean },
	ClickedFile: { path: Schema.String },
})

export const FileTreeEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person picked a file to open */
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
		height: `calc(${density.row} - 8px)`,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		color: "inherit",
		font: "inherit",
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		listStyle: "none",
		"::-webkit-details-marker": { display: "none" },
	},
	selected: { backgroundColor: color.selected, fontWeight: weight.medium },
	name: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	chevron: {
		flexShrink: 0,
		width: 10,
		color: color.faint,
		// a closed chevron points toward the end of the line
		rotate: { default: "0deg", ":dir(rtl)": "180deg" },
		transitionProperty: "rotate",
		transitionDuration: motion.move,
		transitionTimingFunction: motion.easeOut,
	},
	chevronOpen: { rotate: "90deg" },
	icon: { flexShrink: 0, width: 10, color: color.faint },
	mark: { flexShrink: 0, width: 12, fontFamily: family.mono, fontVariantLigatures: "none", fontSize: font.xs, fontWeight: weight.semibold, textAlign: "center" },
	added: { color: color.success },
	modified: { color: color.warning },
	deleted: { color: color.danger },
	gone: { color: color.faint, textDecoration: "line-through" },
})

/** A workspace's files. Folders are native <details>; a file asks the app to open it. */
export const FileTree = /* @__PURE__ */ Html.component({
	name: "FileTree",
	props: FileTreeProps,
	model: FileTreeModel,
	message: FileTreeMessage,
	events: FileTreeEvents,
	reads: { locale: localeSource },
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
		if (p.status === "loading") return SkeletonList(h, { label: t(h, "shell.loadingLabel", { label: p.label.toLowerCase() }), shape: "rows", count: 6 })
		if (p.nodes.length === 0) return EmptyState(h, { title: t(h, "shell.noFilesYet") })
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
												h.path.attrs({ d: "M3.5 2l3 3-3 3", fill: "none", stroke: "currentColor", "stroke-width": "1.3", ...sx(iconStroke.w130) }),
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

export const FileEditorProps = /* @__PURE__ */ Schema.Struct({
	/** identifies the editor in the events it sends */
	id: Schema.String,
	/** the file's path, shown as the editor's heading */
	path: Schema.String,
	/** the file's saved text; the person's edits stay a draft until Save */
	value: Schema.String,
	/** "TypeScript", shown in the status bar */
	language: Schema.optional(Schema.String),
	/** why it can't be edited: "The agent is working in this file" */
	readOnly: Schema.optional(Schema.String),
	/** "Save", "Save draft"; leave `can` without "save" to hide it */
	saveLabel: Schema.optional(Schema.String),
	/** "save" when this person may save; read-only without it */
	can: Schema.Array(Schema.Literals(["save"])),
	/** the app's answer to the request in flight; its request is the action's id */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** the id agents see this editor by; `file:<id>` when left out */
	agentId: Schema.optional(Schema.String),
	/** opens at this line, 1-based: scrolled into view and marked (selected when editable) */
	line: Schema.optional(Schema.Number),
})
export type FileEditorProps = typeof FileEditorProps.Type

const FileEditorModel = /* @__PURE__ */ Schema.Struct({
	/** what the person typed; null is untouched */
	draft: Schema.NullOr(Schema.String),
	/** the value when they started, to tell when it changed elsewhere */
	base: Schema.NullOr(Schema.String),
	sent: Schema.Boolean,
	line: Schema.Number,
	column: Schema.Number,
})
type FileEditorModel = typeof FileEditorModel.Type

const FileEditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedText: { text: Schema.String, caret: Schema.optional(Schema.NullOr(Schema.Number)) },
	MovedCaret: { caret: Schema.NullOr(Schema.Number) },
	SubmittedSave: {},
	ClickedDiscard: {},
})

export const FileEditorEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person saved their draft */
	RequestedSave: { id: Schema.String, path: Schema.String, value: Schema.String },
})

const editable = (p: FileEditorProps) => p.readOnly === undefined
const liveDraft = (m: FileEditorModel, p: FileEditorProps) =>
	m.draft !== null && m.draft !== p.value && (!m.sent || pendingOf(p.outcome) === "save" || refusalOf(p.outcome) !== null)
const text = (m: FileEditorModel, p: FileEditorProps) => (liveDraft(m, p) ? (m.draft ?? "") : p.value)
const canSave = (m: FileEditorModel, p: FileEditorProps) =>
	editable(p) && p.can.includes("save") && pendingOf(p.outcome) === null && liveDraft(m, p)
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
			outcome: Schema.NullOr(Outcome),
		}),
		from: (m, p) => {
			const value = text(m, p)
			return {
				path: p.path,
				text: value.length > 800 ? `${value.slice(0, 800)}…` : value,
				lines: value.split("\n").length,
				unsaved: liveDraft(m, p),
				readOnly: p.readOnly ?? null,
				outcome: p.outcome ?? null,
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
		overflow: "clip",
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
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
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		fontSize: font.sm,
	},
	path: {
		flexGrow: 1,
		minWidth: 0,
		margin: 0,
		fontFamily: family.mono,
		fontVariantLigatures: "none",
		fontSize: font.sm,
		fontWeight: weight.medium,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		// a long path loses its start, not its file name; <bdi> keeps the path itself in order
		direction: "rtl",
		textAlign: "end",
	},
	dot: { width: 6, height: 6, borderRadius: corner.pill, backgroundColor: color.fg, flexShrink: 0 },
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		whiteSpace: "pre",
		overflowWrap: "normal",
		overflowX: "auto",
	},
	// read-only: one <span> per line, numbered by a CSS counter
	pre: {
		margin: 0,
		paddingBlock: space.md,
		overflow: "auto",
		overscrollBehavior: "contain",
		counterReset: "line",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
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
	// the line the editor opened at
	lineAt: { backgroundColor: `color-mix(in srgb, ${choice.blue} 12%, transparent)`, boxShadow: `inset 2px 0 0 ${choice.blue}` },
	foot: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		height: 28,
		paddingInline: space.lg,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		fontSize: font.xs,
		color: color.faint,
	},
	grow: { flexGrow: 1 },
	notice: { paddingInline: space.md, paddingTop: space.md },
})

/** Scrolls the file to a line and marks it, when the editor opens and whenever the line changes. */
const AtLine = /* @__PURE__ */ Mount.make("FileEditor.AtLine", { args: { line: Schema.Number } }, (node: HTMLElement, initial, changes) => {
	const go = (line: number) => Effect.sync(() => {
		if (line < 1) return
		requestAnimationFrame(() => {
			const area = node.querySelector("textarea")
			if (area !== null) {
				const lines = area.value.split("\n")
				const at = Math.min(line, lines.length)
				const start = lines.slice(0, at - 1).reduce((n, l) => n + l.length + 1, 0)
				area.setSelectionRange(start, start + (lines[at - 1]?.length ?? 0))
				const height = Number.parseFloat(getComputedStyle(area).lineHeight) || 20
				area.scrollTop = Math.max((at - 1) * height - area.clientHeight / 3, 0)
				return
			}
			node.querySelector("pre")?.children[line - 1]?.scrollIntoView({ block: "center" })
		})
	})
	return go(initial.line).pipe(
		Effect.andThen(Stream.runForEach(changes, ({ line }) => go(line))),
		Effect.as(Component.noop),
	)
})

/** One file: edit and save it, or read it with line numbers. Key it by path, so each file keeps its own draft. */
export const FileEditor = /* @__PURE__ */ Html.component({
	name: "FileEditor",
	props: FileEditorProps,
	model: FileEditorModel,
	message: FileEditorMessage,
	events: FileEditorEvents,
	reads: { locale: localeSource },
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
		const section = h.section.attrs({ "aria-label": p.path, ...sx(editorStyles.wrap) })
		return (p.line === undefined ? section : section.onMount(AtLine({ line: p.line }))).children(
			h.header.key("head").attrs(sx(editorStyles.head)).children(
				h.p.attrs({ title: p.path, ...sx(editorStyles.path) }).children(h.bdi.children(p.path)),
				dirty && h.span.attrs({ role: "img", "aria-label": t(h, "shell.unsavedChanges"), ...sx(editorStyles.dot) }),
				dirty &&
					Button(h, { size: "sm", emphasis: "ghost" }).on("click", FileEditorMessage.ClickedDiscard()).children(t(h, "shell.discard")),
				editable(p) &&
					p.can.includes("save") &&
					Button(h, { size: "sm", tone: "primary" })
						.attrs({ "aria-keyshortcuts": "Meta+S Control+S" })
						.disabled(!canSave(model, p))
						.on("click", FileEditorMessage.SubmittedSave())
						.children(ButtonLabel(h, pendingOf(p.outcome) === "save", (p.saveLabel ?? t(h, "shell.save")), t(h, "shell.saving"))),
			),
			refusalOf(p.outcome) !== null &&
				h.div.key("refusal").attrs(sx(editorStyles.notice)).children(Callout(h, { tone: "danger" }, refusalOf(p.outcome) ?? "")),
			p.readOnly !== undefined &&
				h.div.key("readonly").attrs(sx(editorStyles.notice)).children(Callout(h, { tone: "neutral" }, p.readOnly)),
			elsewhere &&
				h.div.key("elsewhere").attrs(sx(editorStyles.notice)).children(
					Callout(h, { tone: "warning" }, "This file changed since you started editing. Saving replaces that change; Discard keeps it."),
				),
			editable(p)
				? h.textarea
						.key("text")
						.attrs({
							"aria-label": t(h, "shell.contentsOfPath", { path: p.path }),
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
						.attrs({ dir: "ltr", role: "region", "aria-label": t(h, "shell.contentsOfPath", { path: p.path }), tabindex: "0", ...sx(editorStyles.pre, mono.block) })
						.children(...value.split("\n").map((l, i) => h.span.key(`${i}`).attrs({ ...(i + 1 === p.line ? { "aria-current": "true" } : {}), ...sx(editorStyles.line, i + 1 === p.line && editorStyles.lineAt) }).children(l))),
			h.footer
				.key("foot")
				.attrs(sx(editorStyles.foot))
				.children(
					h.span.attrs(sx(editorStyles.grow)).children(p.language ?? ""),
					editable(p) && h.span.children(t(h, "shell.lnLineColColumn", { line: model.line, column: model.column })),
					h.span.children(countLabel(h, value.split("\n").length, "line")),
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
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	button: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: `calc(${density.control} - 6px)`,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		font: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		transitionProperty: "background-color, color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	on: { backgroundColor: color.panel, color: color.fg, boxShadow: `${elevation.control}, 0 0 0 ${stroke.hairline} ${color.line}` },
	badge: {
		minWidth: 16,
		height: 16,
		paddingInline: space.xs,
		borderRadius: corner.pill,
		backgroundColor: color.selected,
		color: color.fg,
		fontSize: font.xs,
		fontWeight: weight.medium,
		fontVariantNumeric: "tabular-nums",
		// eslint-disable-next-line no-restricted-syntax -- the line is the badge's height, so the text sits centered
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
		/** the group's accessible name: "Workspace panes" */
		readonly label: string
		/** the panes to pick from, each with an optional badge: "3" */
		readonly panes: ReadonlyArray<{ readonly id: string; readonly label: string; readonly badge?: string }>
		/** the id of the pane showing */
		readonly current: string
		/** the message for picking a pane */
		readonly onCurrentChange: (id: string) => M
	},
) =>
	h.div.attrs({ role: "group", "aria-label": options.label, ...sx(switchStyles.group) }).children(
		...options.panes.map((pane) =>
			h.button
				.key(pane.id)
				.attrs({
					type: "button",
					"aria-pressed": pane.id === options.current ? "true" : "false",
					...sx(switchStyles.button, pane.id === options.current && switchStyles.on),
				})
				.on("click", options.onCurrentChange(pane.id))
				.children(pane.label, pane.badge !== undefined && h.span.attrs(sx(switchStyles.badge)).children(pane.badge)),
		),
	)
