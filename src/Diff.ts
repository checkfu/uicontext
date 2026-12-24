import { Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { VirtualList, VirtualListScrollTo } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { contract } from "./agent/Agent.ts"
import { buttonStyle } from "./Button.ts"
import { sx, liveRegion } from "./Sx.ts"
import { formatNumber } from "./domain/Format.ts"
import { type Change, Decision, type DiffLine, type Hunk, type Op, applyDecisions, diff, diffLines, diffWords, firstChangedLine, hunks, words, DiffSide, ViewedState } from "./domain/Diff.ts"
import { type CodeToken, type CodeTokenKind, languageOfPath, paintLine, tokenLines } from "./domain/Syntax.ts"
import { CopyButton } from "./CopyButton.ts"
import { touchArea } from "./touch.stylex.ts"
import { tint } from "./tints.stylex.ts"
import { choice, color, corner, density, elevation, font, leading, motion, space, stroke, weight, family } from "./tokens.stylex.ts"
import { iconStroke } from "./IconStroke.ts"
import { only } from "./Emit.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { diffLabels } from "./locale/en/diff.ts"

const { t } = labels(diffLabels)

export { type Change, Decision, type DiffLine, type Hunk, type Op, applyDecisions, diff, diffLines, diffWords, hunks, words, DiffSide }

// Diff: before and after, for text or code. Lines are compared with Myers' algorithm and the words
// inside a changed line with it again, so a one-word edit reads as one word. Removed text is a real
// `<del>`, added text an `<ins>`. Hunks (each change with a few lines around it) are keyed by where
// they start, and can be accepted or rejected one by one where the product has that: the decisions
// are the app's (controlled), and with `final` an agent's decision is consequential.
//
//   Diff(h, { key: "change", props: { id: "step-3", before, after, title: "Step 3: Filter" },
//     onEmit: { RequestedDecide: ..., RequestedDecideAll: ... } })
//
// `InlineDiff(h, { before, after })` is the word-level view on its own, for prose (an AI rewrite).

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

// the diff's own width decides its density: side by side folds to one column when it can't fit
/** Below this width, side by side shows as one column. */
export const SPLIT_MIN = 600
const tiny = "@container diff (max-width: 420px)"
const coarse = "@media (pointer: coarse)"

const styles = stylex.create({
	// quiet beside Copy path: muted, inks on hover, a finger gets 44px around it
	download: { position: "relative", "::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach }, height: { default: 22, "@media (pointer: coarse)": 32 }, paddingInline: space.xs, color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } } },
	frame: {
		containerName: "diff",
		containerType: "inline-size",
		display: "flex",
		flexDirection: "column",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		overflow: "clip",
		fontSize: font.sm,
		minWidth: 0,
	},
	head: {
		display: "flex",
		alignItems: "center",
		flexWrap: "wrap",
		columnGap: space.md,
		rowGap: space.xs,
		minHeight: 44,
		boxSizing: "border-box",
		paddingBlock: space.sm,
		paddingInline: { default: space.lg, [tiny]: space.md },
		backgroundColor: color.panel,
	},
	headOneLine: { flexWrap: "nowrap" },
	headRule: { borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	fold: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: { default: 24, [coarse]: density.control },
		height: { default: 24, [coarse]: density.control },
		marginInlineStart: { default: `calc(-1 * ${space.xs})`, [coarse]: `calc(-1 * ${space.lg})` },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	chevron: { transitionProperty: "transform", transitionDuration: motion.move, transitionTimingFunction: motion.easeOut },
	chevronFolded: { transform: { default: "rotate(-90deg)", ":dir(rtl)": "rotate(90deg)" } },
	title: {
		margin: 0,
		minWidth: 0,
		flexShrink: 1,
		fontFamily: family.mono,
		fontVariantLigatures: "none",
		fontSize: font.sm,
		fontWeight: weight.medium,
		color: color.fg,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		direction: "rtl",
		textAlign: "start",
	},
	// keeps a path's start readable when the title is cut from the left
	titleText: { direction: "ltr", unicodeBidi: "isolate" },
	counts: {
		display: "inline-flex",
		gap: space.sm,
		flexShrink: 0,
		// "+19 −7", signs first, in any page
		direction: "ltr",
		fontFamily: family.mono,
		fontVariantLigatures: "none",
		fontSize: font.xs,
		fontWeight: weight.medium,
		fontVariantNumeric: "tabular-nums",
	},
	plus: { color: color.success },
	minus: { color: color.danger },
	stale: { color: color.danger, fontSize: font.xs, fontWeight: weight.medium },
	changedSince: { color: color.warning, fontSize: font.xs, fontWeight: weight.medium, whiteSpace: "nowrap" },
	// the mark sits at the header's end, a box and its word, as a reviewer ticks off each file
	viewed: {
		display: "inline-flex", alignItems: "center", gap: space.xs, flexShrink: 0, marginInlineStart: "auto",
		minBlockSize: { default: 24, "@media (pointer: coarse)": density.control }, paddingInline: space.sm, borderRadius: corner.tag,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		color: color.muted, fontSize: font.xs, fontWeight: weight.medium, cursor: "pointer", userSelect: "none",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
	},
	viewedOn: { color: color.fg, backgroundColor: color.selected, borderColor: "transparent" },
	viewedBox: { margin: 0, accentColor: color.accent, cursor: "pointer" },
	spacer: { flexGrow: 1 },
	actions: { display: "inline-flex", gap: space.xs, marginInlineStart: "auto" },
	body: { overflowX: "auto" },
	table: { width: "100%", borderCollapse: "collapse", tableLayout: "fixed" },
	// code in a phone-wide box keeps its lines and scrolls sideways, as an editor does
	codeTable: { width: { default: "100%", [tiny]: "max-content" }, minWidth: "100%", tableLayout: { default: "fixed", [tiny]: "auto" } },
	// code reads left to right in any page; the columns still run the page's way
	codeLine: { direction: "ltr", textAlign: "start", whiteSpace: { default: "pre-wrap", [tiny]: "pre" }, overflowWrap: { default: "anywhere", [tiny]: "normal" } },
	// the gutter stays put while the code scrolls sideways: opaque, with the line's own wash
	gutter: { position: { default: "relative", [tiny]: "sticky" }, zIndex: { default: null, [tiny]: 1 }, backgroundColor: { default: null, [tiny]: color.panel } },
	// offsets only where it's sticky: on a relative cell they'd push the gutter over the code
	gutter0: { insetInlineStart: { default: null, [tiny]: 0 } },
	gutter1: { insetInlineStart: { default: null, [tiny]: 34 } },
	gutter2: { insetInlineStart: { default: null, [tiny]: 68 } },
	gutterAdded: { backgroundImage: { default: null, [tiny]: `linear-gradient(${tint.successWash}, ${tint.successWash})` } },
	gutterRemoved: { backgroundImage: { default: null, [tiny]: `linear-gradient(${tint.dangerWash}, ${tint.dangerWash})` } },
	// a tap on a line shows its comment button, on touch where there's no hover
	tappable: { cursor: { default: null, [coarse]: "pointer" } },
	// code reads character by character here: `===` must not become one glyph
	mono: { fontFamily: family.mono, fontSize: { default: font.sm, [tiny]: font.xs }, lineHeight: leading.prose, fontVariantLigatures: "none" },
	prose: { fontFamily: family.sans, fontSize: font.base, lineHeight: leading.prose },
	num: {
		position: "relative",
		paddingInline: { default: space.sm, [tiny]: space.xs },
		textAlign: "end",
		color: color.faint,
		userSelect: "none",
		verticalAlign: "top",
		fontFamily: family.mono,
		fontVariantLigatures: "none",
		fontSize: font.xs,
		fontVariantNumeric: "tabular-nums",
		// eslint-disable-next-line leading/role -- the code's line (font.sm at leading.prose, 20.8px), so the gutter's smaller numbers line up with the code
		lineHeight: "20.8px",
	},
	sign: { position: "relative", textAlign: "center", userSelect: "none", verticalAlign: "top", color: color.faint },
	code: { paddingInlineEnd: { default: space.lg, [tiny]: space.sm }, whiteSpace: "pre-wrap", overflowWrap: "anywhere", verticalAlign: "top" },
	added: { backgroundColor: tint.successWash },
	removed: { backgroundColor: tint.dangerWash },
	addedWord: {
		backgroundColor: tint.successStrong,
		textDecoration: "none",
		borderRadius: `calc(${corner.tag} - 4px)`,
		color: "inherit",
	},
	removedWord: {
		backgroundColor: tint.dangerStrong,
		textDecorationLine: "line-through",
		textDecorationColor: `color-mix(in srgb, ${color.danger} 60%, transparent)`,
		borderRadius: `calc(${corner.tag} - 4px)`,
		color: "inherit",
	},
	plain: { textDecoration: "none", color: "inherit", backgroundColor: "transparent" },
	// syntax colors, the same as a code block's
	synComment: { color: color.faint, fontStyle: "italic" },
	synString: { color: choice.green },
	synNumber: { color: choice.orange },
	synKeyword: { color: choice.purple },
	synType: { color: choice.blue },
	synFunction: { color: choice.indigo },
	synProperty: { color: choice.blue },
	// on a changed word's strong tint the same colors, pulled toward the text color so they keep their contrast
	synCommentOnTint: { color: `color-mix(in srgb, ${color.faint} 60%, ${color.fg})`, fontStyle: "italic" },
	synStringOnTint: { color: `color-mix(in srgb, ${choice.green} 60%, ${color.fg})` },
	synNumberOnTint: { color: `color-mix(in srgb, ${choice.orange} 60%, ${color.fg})` },
	synKeywordOnTint: { color: `color-mix(in srgb, ${choice.purple} 60%, ${color.fg})` },
	synTypeOnTint: { color: `color-mix(in srgb, ${choice.blue} 60%, ${color.fg})` },
	synFunctionOnTint: { color: `color-mix(in srgb, ${choice.indigo} 60%, ${color.fg})` },
	synPropertyOnTint: { color: `color-mix(in srgb, ${choice.blue} 60%, ${color.fg})` },
	// the path opens the file at its first change
	titleOpen: {
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		font: "inherit",
		color: "inherit",
		cursor: "pointer",
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		textUnderlineOffset: 3,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		borderRadius: corner.tag,
	},
	colNum: { width: { default: 48, [tiny]: 34 } },
	colSign: { width: 20 },
	hunkCell: {
		padding: 0,
		borderBlockWidth: stroke.hairline,
		borderBlockStyle: "solid",
		borderBlockColor: color.line,
	},
	hunkHead: {
		display: "flex",
		alignItems: "center",
		flexWrap: "wrap",
		gap: space.sm,
		minHeight: 36,
		boxSizing: "border-box",
		paddingBlock: space.xs,
		paddingInline: { default: space.lg, [tiny]: space.md },
		backgroundColor: color.raised,
		color: color.faint,
		fontFamily: family.mono,
		fontVariantLigatures: "none",
		fontSize: font.xs,
	},
	decided: { fontFamily: family.sans, fontWeight: weight.medium },
	accepted: { color: color.success },
	rejected: { color: color.muted },
	// quieter ink, not opacity, so dimmed lines still read at 4.5:1
	dim: { color: color.faint },
	gap: {
		paddingBlock: 0,
		paddingInline: { default: space.lg, [tiny]: space.md },
		color: color.faint,
		fontSize: font.xs,
		fontFamily: family.sans,
		backgroundColor: color.raised,
	},
	gapRow: { display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: space.md, minHeight: `calc(${density.row} - 4px)` },
	more: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minHeight: { default: `calc(${density.control} - 4px)`, [coarse]: density.control },
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: "inherit",
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transitionProperty: "color, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	gapCount: { fontVariantNumeric: "tabular-nums" },
	same: { margin: 0, padding: space.lg, color: color.faint },
	large: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.md, margin: 0, padding: space.lg, color: color.muted },
	inline: { whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: leading.prose },
	empty: { backgroundColor: color.raised },
	// a line's comment button: shown on the row's hover or focus, always on touch
	addComment: {
		position: "absolute",
		insetBlockStart: 0,
		insetInlineEnd: 0,
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: 20,
		height: 20.8,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: color.info,
		color: color.panel,
		cursor: "pointer",
		opacity: { default: 0, ":focus-visible": 1, [coarse]: 0.7 },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	markers: { display: "inline-flex", gap: space.xs, marginInlineStart: space.sm, verticalAlign: "top" },
	marker: {
		display: "inline-flex",
		alignItems: "center",
		gap: 3,
		height: 20,
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		borderRadius: corner.pill,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: family.sans,
		fontSize: font.xs,
		fontWeight: weight.medium,
		fontVariantNumeric: "tabular-nums",
		cursor: "pointer",
		verticalAlign: "top",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		// a finger gets 44px around the small pill
		position: { default: null, [coarse]: "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	markerOpen: { borderColor: color.info, color: color.info },
	markerResolved: { opacity: 0.6 },
	threadCell: {
		paddingBlock: space.md,
		paddingInline: { default: space.lg, [tiny]: space.sm },
		borderBlockWidth: stroke.hairline,
		borderBlockStyle: "solid",
		borderBlockColor: color.line,
		backgroundColor: color.raised,
		fontFamily: family.sans,
		fontSize: font.base,
		whiteSpace: "normal",
	},
	// the discussion under a line stays the box's width while the code beside it scrolls
	thread: { position: { default: null, [tiny]: "sticky" }, insetInlineStart: 0, maxInlineSize: { default: null, [tiny]: `calc(100cqi - 2 * ${space.sm})` } },
})

// a row's comment button shows while the pointer is over the row or focus is in it
const addVisible = stylex.create({
	on: {
		opacity: {
			default: 0,
			":focus-visible": 1,
			[stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 },
			[stylex.when.ancestor(":focus-within")]: 1,
			// on touch, none until a tap on the line: a mark on every line is noise
			[coarse]: 0,
		},
		pointerEvents: { default: null, [coarse]: "none" },
	},
	tapped: { opacity: 1, pointerEvents: "auto" },
})

const wordsView = <M>(h: Html.H<M>, changes: ReadonlyArray<Change<string>>) =>
	changes.map((c) =>
		c.op === "equal"
			? c.value
			: c.op === "insert"
				? h.ins.attrs(sx(styles.addedWord)).children(c.value)
				: h.del.attrs(sx(styles.removedWord)).children(c.value),
	)

/** A word-level diff of prose, inline: removed words struck through, added ones highlighted. */
export const InlineDiff = <M>(h: Html.H<M>, options: {
	/** the text before the change */
	readonly before: string
	/** the text after the change */
	readonly after: string
	/** what changed, for screen readers; "Changes" by default */
	readonly label?: string | undefined
}) =>
	h.div
		.attrs({ role: "group", "aria-label": options.label ?? t(h, "diff.changes"), ...sx(styles.inline) })
		.children(...wordsView(h, diffWords(options.before, options.after)))

// The missing final newline is worth a note only when it is the difference: when one side ends
// with a newline and the other doesn't. A value with no newline on either side is just a value.
const endsWithNewline = (text: string) => text.endsWith("\n")
export const newlineDiffers = (before: string, after: string) => endsWithNewline(before) !== endsWithNewline(after)

const synStyle: Readonly<Record<Exclude<CodeTokenKind, "plain">, stylex.StyleXStyles>> = {
	comment: styles.synComment,
	string: styles.synString,
	number: styles.synNumber,
	keyword: styles.synKeyword,
	type: styles.synType,
	function: styles.synFunction,
	property: styles.synProperty,
}

const synStyleOnTint: Readonly<Record<Exclude<CodeTokenKind, "plain">, stylex.StyleXStyles>> = {
	comment: styles.synCommentOnTint,
	string: styles.synStringOnTint,
	number: styles.synNumberOnTint,
	keyword: styles.synKeywordOnTint,
	type: styles.synTypeOnTint,
	function: styles.synFunctionOnTint,
	property: styles.synPropertyOnTint,
}

const runView = <M>(h: Html.H<M>, run: { readonly kind: CodeTokenKind; readonly text: string }, onTint = false) =>
	run.kind === "plain" ? run.text : h.span.attrs(sx((onTint ? synStyleOnTint : synStyle)[run.kind])).children(run.text)

/** A line's text, its changed words marked and, with `tokens`, its code colored. */
const lineText = <M>(h: Html.H<M>, line: DiffLine, noteEnd: boolean, tokens: ReadonlyArray<CodeToken> | null = null) => {
	const colored = tokens !== null && tokens.length > 0
	const content =
		line.words === undefined
			? colored && tokens.map((t) => t.text).join("") === line.text ? tokens.map((t) => runView(h, t)) : [line.text === "" ? " " : line.text]
			: !colored
				? wordsView(h, line.words)
				: paintLine(tokens, line.words.map((c) => ({ text: c.value, mark: c.op }))).map((runs, i) => {
						const op = line.words![i]!.op
						const painted = runs.map((r) => runView(h, r, op !== "equal"))
						return op === "equal" ? h.span.children(...painted) : op === "insert" ? h.ins.attrs(sx(styles.addedWord)).children(...painted) : h.del.attrs(sx(styles.removedWord)).children(...painted)
					})
	const annotation = noteEnd && line.terminator === "" && h.small.children(" ", t(h, "diff.noNewlineAtEnd"))
	if (line.op === "insert") return h.span.children(h.ins.attrs(sx(styles.plain)).children(...content), annotation)
	if (line.op === "delete") return h.span.children(h.del.attrs(sx(styles.plain)).children(...content), annotation)
	return h.span.children(...content)
}

const Chevron = <M>(h: Html.H<M>, folded: boolean) =>
	h.svg
		.attrs({ width: "12", height: "12", viewBox: "0 0 12 12", "aria-hidden": "true", ...sx(styles.chevron, folded && styles.chevronFolded) })
		.children(h.path.attrs({ d: "M3 4.5 6 7.5 9 4.5", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }))

// saves the file as it reads after the change, named as in the repository; a plain link, so it works before scripts load
const downloadLink = <M>(h: Html.H<M>, path: string, text: string) => {
	const name = path.split("/").at(-1) ?? path
	return h.a
		.attrs({ href: `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`, download: name, "aria-label": t(h, "diff.downloadOf", { path }), title: t(h, "diff.download"), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true }), styles.download) })
		.children(h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 16 16", "aria-hidden": "true" })
			.children(h.path.attrs({ d: "M8 2.5v8M4.75 7.25 8 10.5l3.25-3.25M3 13h10", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) })))
}

const CommentGlyph = <M>(h: Html.H<M>) =>
	h.svg
		.attrs({ width: "11", height: "11", viewBox: "0 0 16 16", "aria-hidden": "true" })
		.children(h.path.attrs({ d: "M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linejoin": "round", ...sx(iconStroke.w150) }))

// ---------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------


/** A discussion on one line of a change. */
export const DiffComment = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** which text the line number counts in: `after` for added and unchanged lines, `before` for removed ones */
	side: DiffSide,
	/** 1-based */
	line: Schema.Number,
	/** how many comments the thread has, shown on its marker; 1 by default */
	count: Schema.optional(Schema.Number),
	/** a resolved thread's marker is quieter */
	resolved: Schema.optional(Schema.Boolean),
})
export type DiffComment = typeof DiffComment.Type

/** One line of a change: a side and a 1-based line number. */
export const DiffLineRef = /* @__PURE__ */ Schema.Struct({ side: DiffSide, line: Schema.Number })
export type DiffLineRef = typeof DiffLineRef.Type

export const DiffProps = /* @__PURE__ */ Schema.Struct({
	/** this diff's id for agents, unique on the page; `diff:<id>` by default */
	agentId: Schema.optional(Schema.String),
	/** names this change in the events it sends */
	id: Schema.String,
	/** the text before the change */
	before: Schema.String,
	/** the text after the change */
	after: Schema.String,
	/** the file, step or field this changes */
	title: Schema.optional(Schema.String),
	/** code (monospace, line numbers) or text (prose, no numbers) */
	kind: Schema.optional(Schema.Literals(["code", "text"])),
	/** colors the code: "ts", "json" or "sh"; uncolored without one */
	language: Schema.optional(Schema.String),
	/** the file's path, for Copy path and Open; the title by default */
	path: Schema.optional(Schema.String),
	/** `unified` shows one column, `split` shows before and after side by side (one column when the box is narrow); `unified` by default */
	layout: Schema.optional(Schema.Literals(["unified", "split"])),
	/** unchanged lines shown around each change; 3 by default */
	context: Schema.optional(Schema.Number),
	/** offers accept and reject per hunk and for all */
	perHunk: Schema.optional(Schema.Boolean),
	/** each hunk's decision, by key (controlled) */
	decisions: Schema.optional(Schema.Record(Schema.String, Decision)),
	/** decisions apply for real (a publish, a commit): an agent's are consequential */
	final: Schema.optional(Schema.Boolean),
	/** the change is no longer current: decisions are closed */
	stale: Schema.optional(Schema.Boolean),
	/** a button on the header folds the diff away, for a list of files */
	collapsible: Schema.optional(Schema.Boolean),
	/** folded away (controlled: the button sends `RequestedFold`); the diff keeps its own when left out */
	folded: Schema.optional(Schema.Boolean),
	/** lines (both sides together) past which the diff waits for "Load the diff"; 4,000 by default */
	largeLines: Schema.optional(Schema.Number),
	/** discussions on lines: a marker with its count on each */
	comments: Schema.optional(Schema.Array(DiffComment)),
	/** the line whose thread shows under it, in the `thread` slot */
	openComment: Schema.optional(Schema.NullOr(DiffLineRef)),
	/** "comment" offers a button on each line to start a discussion; "view" a Viewed mark on the header; "open" makes the path open the file at its first change; "copy" a button that copies the path; "download" a link that saves the after text as the file */
	can: Schema.optional(Schema.Array(Schema.Literals(["comment", "view", "open", "copy", "download"]))),
	/** the person's mark: viewed as it reads now, or changed since they viewed it */
	viewed: Schema.optional(ViewedState),
})
export type DiffProps = typeof DiffProps.Type

const Reveal = /* @__PURE__ */ Schema.Struct({ start: Schema.Number, end: Schema.Number })

const DiffModel = /* @__PURE__ */ Schema.Struct({
	/** unchanged lines opened in each fold, by its index: from its start and from its end */
	revealed: Schema.Record(Schema.String, Reveal),
	/** how many lines are drawn before "Show more" */
	limit: Schema.Number,
	/** a large diff the person asked to see */
	loaded: Schema.Boolean,
	folded: Schema.Boolean,
	/** the line whose comment button takes Tab: `${side}:${line}` */
	cursor: Schema.NullOr(Schema.String),
	/** the diff's box is too narrow for side by side (measured) */
	narrow: Schema.Boolean,
	/** the line a tap picked, `${side}:${line}`: its comment button shows */
	tapped: Schema.optional(Schema.NullOr(Schema.String)),
})
type DiffModel = typeof DiffModel.Type

export const DiffMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedAccept: { hunk: Schema.String },
	ClickedReject: { hunk: Schema.String },
	/** the person pressed the button: the same decision, and focus moves on (an agent's doesn't move it) */
	PressedDecision: { hunk: Schema.String, decision: Decision },
	ClickedAcceptAll: {},
	ClickedRejectAll: {},
	/** shows every unchanged line of a fold */
	ClickedExpand: { gap: Schema.Number },
	/** shows more unchanged lines above the next change */
	ClickedExpandUp: { gap: Schema.Number },
	/** shows more unchanged lines below the change before */
	ClickedExpandDown: { gap: Schema.Number },
	ClickedShowMore: {},
	ClickedShowAll: {},
	ClickedLoad: {},
	ClickedFold: {},
	ClickedViewed: {},
	ClickedOpen: {},
	ClickedAddComment: { side: DiffSide, line: Schema.Number },
	ClickedComment: { comment: Schema.String },
	PressedCommentKey: { key: Schema.String, side: DiffSide, line: Schema.Number },
	/** a tap on a line, which shows its comment button */
	TappedLine: { side: DiffSide, line: Schema.Number },
	MeasuredWidth: { narrow: Schema.Boolean },
})

/** Reports whether the diff's box is too narrow for side by side, as it resizes. */
const MeasureWidth = /* @__PURE__ */ Mount.makeStream("Diff.MeasureWidth", {}, (node: HTMLElement) =>
	Stream.callback<boolean>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const observer = new ResizeObserver(() => {
					Queue.offerUnsafe(queue, node.getBoundingClientRect().width < SPLIT_MIN)
				})
				observer.observe(node)
				return observer
			}),
			(observer) => Effect.sync(() => observer.disconnect()),
		),
	).pipe(
		Stream.changes,
		Stream.map((narrow) => DiffMessage.MeasuredWidth({ narrow })),
	),
)

export const DiffEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person accepted or rejected one hunk */
	RequestedDecide: { id: Schema.String, hunk: Schema.String, decision: Decision },
	/** the person accepted or rejected every hunk at once */
	RequestedDecideAll: { id: Schema.String, decision: Decision },
	/** start a discussion on a line: open a comment box there (`openComment` and the `thread` slot) */
	RequestedComment: { id: Schema.String, side: DiffSide, line: Schema.Number },
	/** a line's comment marker was clicked: show its thread */
	RequestedOpenComment: { id: Schema.String, comment: Schema.String },
	/** the fold button was pressed, with `folded` set: fold the diff away or open it */
	RequestedFold: { id: Schema.String, folded: Schema.Boolean },
	/** the Viewed mark was pressed: mark the change viewed as it reads now, or take the mark off */
	RequestedViewed: { id: Schema.String, viewed: Schema.Boolean },
	/** the path was pressed: open the file at `line`, where the change starts (1-based, in the after text) */
	RequestedOpen: { id: Schema.String, line: Schema.Number },
})

/** A thread opened under a line takes focus, so the person types the comment at once. */
const FocusThread = /* @__PURE__ */ Mount.make("Diff.FocusThread", { args: {} }, (node: HTMLElement) =>
	Effect.sync(() => {
		requestAnimationFrame(() => node.querySelector<HTMLElement>("textarea, input, [contenteditable=true]")?.focus())
	}).pipe(Effect.as(Component.noop)),
)

/** Lines drawn at first, and added by each "Show more". */
export const DIFF_PAGE = 500
/** Unchanged lines one "Show more above" or "below" opens. */
export const EXPAND_STEP = 20

// Diffing is the expensive part and a view runs often (every hover, every agent snapshot): keep the
// results of the last thousand, enough for every file of a large change, keyed by the exact texts.
type Computed = { readonly lines: ReadonlyArray<DiffLine>; readonly hunks: ReadonlyArray<Hunk>; readonly added: number; readonly removed: number }
type Memo = { readonly before: string; readonly context: number; readonly value: Computed }
const memo = new Map<string, ReadonlyArray<Memo>>()
let memoSize = 0
const MEMO_LIMIT = 1000
export const computeDiff = (before: string, after: string, context = 3): Computed => {
	const known = memo.get(after)
	const hit = known?.find((m) => m.context === context && m.before === before)
	if (hit !== undefined) return hit.value
	const lines = diffLines(before, after)
	let added = 0
	let removed = 0
	for (const l of lines) {
		if (l.op === "insert") added += 1
		else if (l.op === "delete") removed += 1
	}
	const value = { lines, hunks: hunks(lines, context), added, removed }
	if (memoSize >= MEMO_LIMIT) {
		// the oldest text goes first: a Map keeps the order texts came in
		const oldest = memo.keys().next().value
		if (oldest !== undefined) {
			memoSize -= memo.get(oldest)?.length ?? 0
			memo.delete(oldest)
		}
	}
	memo.set(after, [...(known ?? []), { before, context, value }])
	memoSize += 1
	return value
}

const computed = (props: DiffProps) => computeDiff(props.before, props.after, props.context ?? 3)

const lineCount = (text: string) => (text === "" ? 0 : (text.match(/\n/gu)?.length ?? 0) + (text.endsWith("\n") ? 0 : 1))

/** The diff is past `largeLines` and the person hasn't asked to see it. */
const waiting = (props: DiffProps, model: DiffModel) =>
	!model.loaded && lineCount(props.before) + lineCount(props.after) > (props.largeLines ?? 4000)

const open = (props: DiffProps) => props.perHunk === true && props.stale !== true
const canComment = (props: DiffProps) => (props.can ?? []).includes("comment")

/** What the table draws, in order: lines (or pairs of lines side by side), hunk heads and folds. */
type Row =
	| { readonly _tag: "Line"; readonly key: string; readonly line: DiffLine; readonly dim: boolean }
	| { readonly _tag: "Pair"; readonly key: string; readonly left: DiffLine | null; readonly right: DiffLine | null; readonly dim: boolean }
	| { readonly _tag: "Head"; readonly key: string; readonly hunk: Hunk }
	| {
			readonly _tag: "Fold"
			readonly key: string
			readonly gap: number
			readonly hidden: number
			readonly up: boolean
			readonly down: boolean
			/** the first line after the fold, and the last before it, for labels */
			readonly next: number | undefined
			readonly previous: number | undefined
	  }

const pairUp = (body: ReadonlyArray<DiffLine>, dim: boolean, prefix: string): ReadonlyArray<Row> => {
	const rows: Array<Row> = []
	let i = 0
	let j = 0
	while (i < body.length) {
		const line = body[i]!
		if (line.op === "equal") {
			rows.push({ _tag: "Pair", key: `${prefix}:${j++}`, left: line, right: line, dim })
			i += 1
			continue
		}
		const dels: Array<DiffLine> = []
		const ins: Array<DiffLine> = []
		while (i < body.length && body[i]!.op === "delete") dels.push(body[i++]!)
		while (i < body.length && body[i]!.op === "insert") ins.push(body[i++]!)
		for (let n = 0; n < Math.max(dels.length, ins.length); n += 1) {
			rows.push({ _tag: "Pair", key: `${prefix}:${j++}`, left: dels[n] ?? null, right: ins[n] ?? null, dim })
		}
	}
	return rows
}

const lineRows = (body: ReadonlyArray<DiffLine>, dim: boolean, prefix: string, split: boolean): ReadonlyArray<Row> =>
	split ? pairUp(body, dim, prefix) : body.map((line, j) => ({ _tag: "Line" as const, key: `${prefix}:${j}`, line, dim }))

const numberOf = (line: DiffLine | undefined) => line?.after ?? line?.before

/** Every row of the diff with folds open as the person left them, before the page limit. */
const allRows = (props: DiffProps, model: DiffModel, split: boolean): ReadonlyArray<Row> => {
	const { lines, hunks: all } = computed(props)
	const decisions = props.decisions ?? {}
	const rows: Array<Row> = []
	const lineIndex = new Map(lines.map((l, i) => [l, i]))
	const fold = (gap: number, hidden: ReadonlyArray<DiffLine>, first: boolean, last: boolean) => {
		if (hidden.length === 0) return
		const reveal = model.revealed[String(gap)] ?? { start: 0, end: 0 }
		const start = first ? 0 : Math.min(reveal.start, hidden.length)
		const end = last ? 0 : Math.min(reveal.end, hidden.length - start)
		if (start + end >= hidden.length || (reveal.start >= hidden.length && !first) || (reveal.end >= hidden.length && !last)) {
			rows.push(...lineRows(hidden, false, `gap${gap}`, split))
			return
		}
		rows.push(...lineRows(hidden.slice(0, start), false, `gap${gap}s`, split))
		rows.push({
			_tag: "Fold",
			key: `fold:${gap}`,
			gap,
			hidden: hidden.length - start - end,
			// before the first change there's only a change below; after the last, only one above
			up: !last,
			down: !first,
			next: numberOf(hidden[hidden.length - end]) ?? numberOf(lines[(lineIndex.get(hidden.at(-1)!) ?? 0) + 1]),
			previous: numberOf(hidden[start - 1]) ?? numberOf(lines[(lineIndex.get(hidden[0]!) ?? 0) - 1]),
		})
		rows.push(...lineRows(hidden.slice(hidden.length - end), false, `gap${gap}e`, split))
	}
	let cursor = 0
	all.forEach((hunk, n) => {
		const start = lineIndex.get(hunk.lines[0]!) ?? 0
		fold(n, lines.slice(cursor, start), n === 0, false)
		if (props.perHunk === true || all.length > 1) rows.push({ _tag: "Head", key: `head:${hunk.key}`, hunk })
		rows.push(...lineRows(hunk.lines, decisions[hunk.key] === "rejected", hunk.key, split))
		cursor = start + hunk.lines.length
	})
	if (all.length > 0) fold(all.length, lines.slice(cursor), false, true)
	return rows
}

const isLineRow = (row: Row) => row._tag === "Line" || row._tag === "Pair"

/** The rows drawn now: everything up to the page limit, and how many lines wait past it. */
export const visibleRows = (props: DiffProps, model: DiffModel, split: boolean) => {
	const rows = allRows(props, model, split)
	let count = 0
	let cut = rows.length
	for (let i = 0; i < rows.length; i += 1) {
		if (!isLineRow(rows[i]!)) continue
		count += 1
		if (count > model.limit) {
			cut = i
			break
		}
	}
	const shown = rows.slice(0, cut)
	const rest = rows.slice(cut).filter(isLineRow).length
	return { rows: shown, rest }
}

const lineKey = (ref: DiffLineRef) => `${ref.side}:${ref.line}`

/** Where a unified row's comments and new comments go: the after text, or the before text for a removed line. */
const unifiedRef = (line: DiffLine): DiffLineRef | null =>
	line.op === "delete" ? (line.before === undefined ? null : { side: "before", line: line.before }) : line.after === undefined ? null : { side: "after", line: line.after }

/** The lines that take a comment, in reading order: what arrows move through. */
const commentTargets = (props: DiffProps, model: DiffModel): ReadonlyArray<DiffLineRef> => {
	const out: Array<DiffLineRef> = []
	for (const row of visibleRows(props, model, props.layout === "split" && !model.narrow).rows) {
		if (row._tag === "Line") {
			const ref = unifiedRef(row.line)
			if (ref !== null) out.push(ref)
		} else if (row._tag === "Pair") {
			if (row.left?.before !== undefined) out.push({ side: "before", line: row.left.before })
			if (row.right?.after !== undefined) out.push({ side: "after", line: row.right.after })
		}
	}
	return out
}

const CommentCursor = /* @__PURE__ */ Html.ref("Diff.commentCursor", "button")
const AcceptButton = /* @__PURE__ */ Html.ref("Diff.accept", "button")
const RejectButton = /* @__PURE__ */ Html.ref("Diff.reject", "button")

/**
 * Where focus goes after a decision: the pressed button turns disabled with it, so focus moves on to
 * the next change still to decide, or to the other choice on this one, instead of dropping to the page.
 */
const afterDecision = (props: DiffProps, hunk: string, decision: Decision) => {
	const hunks = computed(props).hunks
	const at = hunks.findIndex((h) => h.key === hunk)
	const decisions: Readonly<Record<string, Decision>> = { ...(props.decisions ?? {}), [hunk]: decision }
	const next = [...hunks.slice(at + 1), ...hunks.slice(0, Math.max(0, at))].find((h) => decisions[h.key] === undefined)
	const target = next !== undefined ? AcceptButton.at(next.key) : decision === "accepted" ? RejectButton.at(hunk) : AcceptButton.at(hunk)
	return HtmlCommand.focus(target, () => Component.noop)
}

const DiffAgent = contract({
	component: "Diff",
	message: DiffMessage,
	id: (props: DiffProps) => props.agentId ?? `diff:${props.id}`,
	label: (_model: DiffModel, props) => props.title ?? "Changes",
	snapshot: {
		schema: Schema.Struct({
			hunks: Schema.Array(
				Schema.Struct({ key: Schema.String, added: Schema.Number, removed: Schema.Number, decision: Schema.NullOr(Schema.String), preview: Schema.String }),
			),
			comments: Schema.Array(Schema.Struct({ id: Schema.String, side: Schema.String, line: Schema.Number, count: Schema.Number })),
			stale: Schema.Boolean,
		}),
		from: (_model, props) => ({
			hunks: computed(props)
				.hunks.slice(0, 12)
				.map((h) => ({
					key: h.key,
					added: h.added,
					removed: h.removed,
					decision: props.decisions?.[h.key] ?? null,
					preview: h.lines
						.flatMap((l) => (l.op === "equal" ? [] : [`${l.op === "insert" ? "+" : "-"}${l.text.slice(0, 60)}`]))
						.slice(0, 4)
						.join("\n"),
				})),
			comments: (props.comments ?? []).map((c) => ({ id: c.id, side: c.side, line: c.line, count: c.count ?? 1 })),
			stale: props.stale === true,
		}),
	},
	choices: (_model, props) => computed(props).hunks.map((h) => ({ value: h.key, label: t(h, "diff.addedRemovedAtLine", { added: h.added, removed: h.removed, afterStart: h.afterStart }) })),
	actions: {
		ClickedAccept: {
			description: "Accept one change (hunk) by its key",
			enabled: (_model, props) => open(props),
			check: (_model, props, m: { readonly hunk: string }) =>
				computed(props).hunks.some((h) => h.key === m.hunk) ? undefined : `No change ${m.hunk}.`,
			settled: (_model, props, m: { readonly hunk: string }) => props.decisions?.[m.hunk] === "accepted",
		},
		ClickedReject: {
			description: "Reject one change (hunk) by its key",
			enabled: (_model, props) => open(props),
			check: (_model, props, m: { readonly hunk: string }) =>
				computed(props).hunks.some((h) => h.key === m.hunk) ? undefined : `No change ${m.hunk}.`,
			settled: (_model, props, m: { readonly hunk: string }) => props.decisions?.[m.hunk] === "rejected",
		},
		ClickedAcceptAll: { description: "Accept every change", enabled: (_model, props) => open(props) },
		ClickedRejectAll: { description: "Reject every change", enabled: (_model, props) => open(props) },
		ClickedAddComment: {
			description: "Start a discussion on a line: side `after` for added and unchanged lines, `before` for removed ones",
			enabled: (_model, props) => canComment(props),
		},
		ClickedComment: { description: "Open a line's discussion by its comment id", enabled: (_model, props) => (props.comments ?? []).length > 0 },
	},
})

/** With `final`, deciding is consequential and names the texts it decides on. */
const FinalDiffAgent = contract({
	component: "Diff",
	message: DiffMessage,
	id: (props: DiffProps) => props.agentId ?? `diff:${props.id}`,
	label: (_model: DiffModel, props) => props.title ?? "Changes",
	snapshot: {
		schema: Schema.Struct({ hunks: Schema.Array(Schema.String), decisions: Schema.Record(Schema.String, Schema.String), stale: Schema.Boolean }),
		from: (_model, props) => ({
			hunks: computed(props).hunks.map((h) => h.key),
			decisions: { ...props.decisions },
			stale: props.stale === true,
		}),
	},
	choices: (_model, props) => computed(props).hunks.map((h) => ({ value: h.key, label: t(h, "diff.addedRemovedAtLine", { added: h.added, removed: h.removed, afterStart: h.afterStart }) })),
	actions: {
		ClickedAccept: {
			description: "Accept one change by key; this applies it for real",
			enabled: (_model, props) => open(props),
			consequential: true,
			target: (_model, props) => ({ id: props.id, decisions: { ...props.decisions } }),
		},
		ClickedReject: {
			description: "Reject one change by key",
			enabled: (_model, props) => open(props),
			consequential: true,
			target: (_model, props) => ({ id: props.id, decisions: { ...props.decisions } }),
		},
		ClickedAcceptAll: {
			description: "Accept every change; this applies them for real",
			enabled: (_model, props) => open(props),
			consequential: true,
			target: (_model, props) => ({ id: props.id, decisions: { ...props.decisions } }),
		},
		ClickedRejectAll: {
			description: "Reject every change",
			enabled: (_model, props) => open(props),
			consequential: true,
			target: (_model, props) => ({ id: props.id, decisions: { ...props.decisions } }),
		},
	},
})


const revealIn = (model: DiffModel, gap: number, change: (r: { readonly start: number; readonly end: number }) => { readonly start: number; readonly end: number }) => ({
	...model.revealed,
	[String(gap)]: change(model.revealed[String(gap)] ?? { start: 0, end: 0 }),
})

export const Diff = /* @__PURE__ */ Html.component({
	name: "Diff",
	props: DiffProps,
	model: DiffModel,
	message: DiffMessage,
	events: DiffEvents,
	reads: { locale: localeSource },
	slots: ["thread"],
	// folds, pages and loads are cheap to redo and depend on texts that may change while away
	restore: (model) => ({ ...model, cursor: null, narrow: false, tapped: null }),
}).make({
	init: () => ({ revealed: {}, limit: DIFF_PAGE, loaded: false, folded: false, cursor: null, narrow: false }),
	subscriptions: ($) => [$.props.final === true ? FinalDiffAgent($) : DiffAgent($)],
	update: {
		ClickedAccept: ($, { hunk }) =>
			open($.props) && computed($.props).hunks.some((h) => h.key === hunk)
				? $.emit(DiffEvents.RequestedDecide({ id: $.props.id, hunk, decision: "accepted" }))
				: $.model,
		ClickedReject: ($, { hunk }) =>
			open($.props) && computed($.props).hunks.some((h) => h.key === hunk)
				? $.emit(DiffEvents.RequestedDecide({ id: $.props.id, hunk, decision: "rejected" }))
				: $.model,
		PressedDecision: ($, { hunk, decision }) =>
			open($.props) && computed($.props).hunks.some((h) => h.key === hunk)
				? $.emit(DiffEvents.RequestedDecide({ id: $.props.id, hunk, decision })).run(afterDecision($.props, hunk, decision))
				: $.model,
		ClickedAcceptAll: ($) => (open($.props) ? $.emit(DiffEvents.RequestedDecideAll({ id: $.props.id, decision: "accepted" })) : $.model),
		ClickedRejectAll: ($) => (open($.props) ? $.emit(DiffEvents.RequestedDecideAll({ id: $.props.id, decision: "rejected" })) : $.model),
		ClickedExpand: ($, { gap }) => $.evolve({ revealed: revealIn($.model, gap, () => ({ start: Number.MAX_SAFE_INTEGER, end: 0 })) }),
		ClickedExpandUp: ($, { gap }) => $.evolve({ revealed: revealIn($.model, gap, (r) => ({ start: r.start, end: r.end + EXPAND_STEP })) }),
		ClickedExpandDown: ($, { gap }) => $.evolve({ revealed: revealIn($.model, gap, (r) => ({ start: r.start + EXPAND_STEP, end: r.end })) }),
		ClickedShowMore: ($) => $.evolve({ limit: (n) => n + DIFF_PAGE }),
		ClickedShowAll: ($) => $.evolve({ limit: Number.MAX_SAFE_INTEGER }),
		ClickedLoad: ($) => $.evolve({ loaded: true }),
		MeasuredWidth: ($, { narrow }) => $.evolve({ narrow }),
		TappedLine: ($, ref) => (canComment($.props) && $.props.stale !== true ? $.evolve({ tapped: lineKey(ref), cursor: lineKey(ref) }) : $.model),
		// a file that changed since it was viewed is marked again as it reads now
		ClickedViewed: ($) => ($.props.can ?? []).includes("view") ? $.emit(DiffEvents.RequestedViewed({ id: $.props.id, viewed: $.props.viewed !== "viewed" })) : $.model,
		ClickedOpen: ($) =>
			($.props.can ?? []).includes("open") ? $.emit(DiffEvents.RequestedOpen({ id: $.props.id, line: firstChangedLine(computed($.props).lines) })) : $.model,
		ClickedFold: ($) =>
			$.props.collapsible !== true ? $.model
				: $.props.folded !== undefined ? $.emit(DiffEvents.RequestedFold({ id: $.props.id, folded: !$.props.folded }))
				: $.evolve({ folded: (f) => !f }),
		ClickedAddComment: ($, ref) =>
			canComment($.props) ? $.evolve({ cursor: lineKey(ref) }).emit(DiffEvents.RequestedComment({ id: $.props.id, ...ref })) : $.model,
		ClickedComment: ($, { comment }) =>
			($.props.comments ?? []).some((c) => c.id === comment) ? $.emit(DiffEvents.RequestedOpenComment({ id: $.props.id, comment })) : $.model,
		// one comment button takes Tab; the arrows move it from line to line
		PressedCommentKey: ($, { key, side, line }) => {
			const targets = commentTargets($.props, $.model)
			const here = targets.findIndex((t) => t.side === side && t.line === line)
			const to =
				key === "ArrowDown" ? here + 1 : key === "ArrowUp" ? here - 1 : key === "Home" ? 0 : key === "End" ? targets.length - 1 : -1
			const target = targets[to]
			if (key !== "ArrowDown" && key !== "ArrowUp" && key !== "Home" && key !== "End") return $.model
			return target === undefined ? $.model : $.evolve({ cursor: lineKey(target) }).run(HtmlCommand.focus(CommentCursor, () => Component.noop))
		},
	},
	view: (h, model) => {
		const p = h.props
		const code = p.kind !== "text"
		const split = p.layout === "split" && !model.narrow
		const noteEnd = newlineDiffers(p.before, p.after)
		const pending = waiting(p, model)
		const diffed = pending ? null : computed(p)
		const decisions = p.decisions ?? {}
		const small = { size: "sm" as const }
		const commenting = canComment(p) && p.stale !== true
		const comments = new Map<string, Array<DiffComment>>()
		for (const c of p.comments ?? []) comments.set(lineKey(c), [...(comments.get(lineKey(c)) ?? []), c])
		const opened = p.openComment === undefined || p.openComment === null ? null : lineKey(p.openComment)
		const targets = commenting && diffed !== null ? commentTargets(p, model) : []
		// each side's text colored whole, so a line inside a block comment or a template string reads as one
		const colored = code && diffed !== null && p.language !== undefined
		const beforeTokens = colored ? tokenLines(p.before, p.language!) : null
		const afterTokens = colored ? tokenLines(p.after, p.language!) : null
		const tokensOf = (line: DiffLine) =>
			line.op === "delete"
				? (line.before === undefined ? null : beforeTokens?.[line.before - 1] ?? null)
				: (line.after === undefined ? null : afterTokens?.[line.after - 1] ?? null)
		const cursor = targets.some((t) => lineKey(t) === model.cursor) ? model.cursor : targets[0] === undefined ? null : lineKey(targets[0])

		const addButton = (ref: DiffLineRef) => {
			if (!commenting) return false
			const current = lineKey(ref) === cursor
			const button = h.button
				.attrs({
					type: "button",
					tabindex: current ? "0" : "-1",
					"aria-label": ref.side === "before" ? t(h, "diff.commentOnOldLine", { line: ref.line }) : t(h, "diff.commentOnLine", { line: ref.line }),
					title: t(h, "diff.commentOnThisLine"),
					"data-small-target": "one on every code line, and lines sit 21px apart",
					...sx(styles.addComment, addVisible.on, lineKey(ref) === model.tapped && addVisible.tapped),
				})
				.on("click", DiffMessage.ClickedAddComment(ref))
				.on(
					"keydown",
					({ key }) => (key === "ArrowDown" || key === "ArrowUp" || key === "Home" || key === "End" ? DiffMessage.PressedCommentKey({ key, ...ref }) : undefined),
					{ preventDefault: true },
				)
				.children("+")
			return current ? button.ref(CommentCursor) : button
		}

		const markers = (ref: DiffLineRef | null) => {
			if (ref === null) return false
			const here = comments.get(lineKey(ref)) ?? []
			if (here.length === 0) return false
			return h.span.attrs(sx(styles.markers)).children(
				...here.map((c) => {
					const count = c.count ?? 1
					return h.button
						.key(c.id)
						.attrs({
							type: "button",
							"aria-label": t(h, c.resolved === true ? "diff.resolvedCommentsOnLine" : "diff.commentsOnLine", { comments: countLabel(h, count, "comment"), line: c.line }),
							"aria-expanded": opened === lineKey(c) ? "true" : "false",
							...sx(styles.marker, opened === lineKey(c) && styles.markerOpen, c.resolved && styles.markerResolved),
						})
						.on("click", DiffMessage.ClickedComment({ comment: c.id }))
						.children(CommentGlyph(h), String(count))
				}),
			)
		}

		const threadRow = (keys: ReadonlyArray<string>, key: string, cols: number) =>
			opened !== null &&
			keys.includes(opened) &&
			h.tr
				.key(`thread:${key}`)
				.children(h.td.attrs({ colspan: String(cols), ...sx(styles.threadCell) }).onMount(FocusThread({})).children(h.div.attrs(sx(styles.thread)).children(h.slots.thread)))

		const unifiedRow = (line: DiffLine, dim: boolean, key: string) => {
			const ref = unifiedRef(line)
			const wash = line.op === "insert" ? styles.gutterAdded : line.op === "delete" ? styles.gutterRemoved : null
			const row = h.tr
				.key(key)
				.attrs(sx(line.op === "insert" && styles.added, line.op === "delete" && styles.removed, dim && styles.dim, commenting && ref !== null && styles.tappable, stylex.defaultMarker()))
			return (commenting && ref !== null ? row.on("click", DiffMessage.TappedLine(ref)) : row)
				.children(
					code && h.td.attrs(sx(styles.num, styles.gutter, styles.gutter0, wash)).children(line.before === undefined ? "" : String(line.before)),
					code && h.td.attrs(sx(styles.num, styles.gutter, styles.gutter1, wash)).children(line.after === undefined ? "" : String(line.after)),
					h.td
						.attrs(sx(styles.sign, code && styles.gutter, code && styles.gutter2, code && wash, line.op === "insert" && styles.plus, line.op === "delete" && styles.minus))
						.children(
							h.span.attrs({ "aria-hidden": "true" }).children(line.op === "insert" ? "+" : line.op === "delete" ? "−" : ""),
							ref !== null && addButton(ref),
						),
					h.td.attrs(sx(styles.code, code && styles.codeLine)).children(lineText(h, line, noteEnd, tokensOf(line)), markers(ref), line.op === "equal" && line.before !== line.after && markers(line.before === undefined ? null : { side: "before", line: line.before })),
				)
		}

		const splitSide = (line: DiffLine | null, which: DiffSide) => {
			const n = line?.[which]
			const ref = line === null || n === undefined ? null : { side: which, line: n }
			const tint = line?.op === "insert" ? styles.added : line?.op === "delete" ? styles.removed : line === null ? styles.empty : null
			return [
				code && h.td.attrs(sx(styles.num, tint)).children(n === undefined ? "" : String(n)),
				h.td
					.attrs(sx(styles.sign, tint, line?.op === "insert" && styles.plus, line?.op === "delete" && styles.minus))
					.children(
						h.span.attrs({ "aria-hidden": "true" }).children(line?.op === "insert" ? "+" : line?.op === "delete" ? "−" : ""),
						ref !== null && addButton(ref),
					),
				(commenting && ref !== null ? h.td.on("click", DiffMessage.TappedLine(ref)) : h.td).attrs(sx(styles.code, code && styles.codeLine, tint, commenting && ref !== null && styles.tappable)).children(line === null ? "" : lineText(h, line, noteEnd, tokensOf(line)), markers(ref)),
			]
		}

		const hunkHeader = (hunk: Hunk, cols: number) => {
			const decision = decisions[hunk.key]
			return h.tr.key(`head:${hunk.key}`).children(
				h.td.attrs({ colspan: String(cols), ...sx(styles.hunkCell) }).children(
					h.div.attrs(sx(styles.hunkHead)).children(
						h.span.attrs({ dir: "ltr" }).children(`@@ −${hunk.beforeStart} +${hunk.afterStart} @@`),
						h.span.attrs(sx(styles.spacer)),
						h.span
								.attrs({ role: "status", ...sx(liveRegion.quiet, styles.decided, decision === "accepted" ? styles.accepted : styles.rejected) })
								.children(decision !== undefined ? decision === "accepted" ? t(h, "diff.accepted") : t(h, "diff.rejected") : null),
						open(p) &&
							h.button
								.ref(RejectButton.at(hunk.key))
								.attrs({ type: "button", "aria-label": t(h, "diff.rejectTheChangeAt", { afterStart: hunk.afterStart }), ...sx(...buttonStyle({ ...small, emphasis: "ghost" })) })
								.disabled(decision === "rejected")
								.on("click", DiffMessage.PressedDecision({ hunk: hunk.key, decision: "rejected" }))
								.children(t(h, "diff.reject")),
						open(p) &&
							h.button
								.ref(AcceptButton.at(hunk.key))
								.attrs({
									type: "button",
									"aria-label": t(h, "diff.acceptTheChangeAt", { afterStart: hunk.afterStart }),
									...sx(...buttonStyle({ ...small, tone: "success", emphasis: "soft" })),
								})
								.disabled(decision === "accepted")
								.on("click", DiffMessage.PressedDecision({ hunk: hunk.key, decision: "accepted" }))
								.children(t(h, "diff.accept")),
					),
				),
			)
		}

		const foldRow = (row: Extract<Row, { _tag: "Fold" }>, cols: number) => {
			const many = row.hidden > EXPAND_STEP
			const arrow = (d: string) => h.span.attrs({ "aria-hidden": "true" }).children(d)
			return h.tr.key(row.key).children(
				h.td.attrs({ colspan: String(cols), ...sx(styles.gap) }).children(
					h.div.attrs(sx(styles.gapRow)).children(
						many &&
							row.down &&
							h.button
								.attrs({
									type: "button",
									"aria-label": t(h, "diff.showExpandstepMoreLines", { expandStep: EXPAND_STEP, previous: (row.previous ?? 0) }),
									...sx(styles.more),
								})
								.on("click", DiffMessage.ClickedExpandDown({ gap: row.gap }))
								.children(arrow("↓"), t(h, "diff.expandstepMore", { expandStep: EXPAND_STEP })),
						many &&
							row.up &&
							h.button
								.attrs({
									type: "button",
									"aria-label": t(h, "diff.showExpandstepMoreLines2", { expandStep: EXPAND_STEP, next: (row.next ?? 1) }),
									...sx(styles.more),
								})
								.on("click", DiffMessage.ClickedExpandUp({ gap: row.gap }))
								.children(arrow("↑"), t(h, "diff.expandstepMore", { expandStep: EXPAND_STEP })),
						h.button
							.attrs({ type: "button", ...sx(styles.more) })
							.on("click", DiffMessage.ClickedExpand({ gap: row.gap }))
							.children(
								many ? t(h, "diff.showAllPlural", { plural: countLabel(h, row.hidden, "unchangedLine") }) : t(h, "diff.showPlural", { plural: countLabel(h, row.hidden, "unchangedLine") }),
							),
					),
				),
			)
		}

		const table = (asSplit: boolean) => {
			const cols = asSplit ? (code ? 6 : 4) : code ? 4 : 2
			const { rows, rest } = visibleRows(p, model, asSplit)
			const out = rows.flatMap((row) => {
				switch (row._tag) {
					case "Head":
						return [hunkHeader(row.hunk, cols)]
					case "Fold":
						return [foldRow(row, cols)]
					case "Line": {
						const ref = unifiedRef(row.line)
						const keys = ref === null ? [] : [lineKey(ref)]
						if (row.line.op === "equal" && row.line.before !== undefined) keys.push(lineKey({ side: "before", line: row.line.before }))
						return [unifiedRow(row.line, row.dim, row.key), threadRow(keys, row.key, cols)]
					}
					case "Pair": {
						const keys = [
							row.left?.before === undefined ? null : lineKey({ side: "before", line: row.left.before }),
							row.right?.after === undefined ? null : lineKey({ side: "after", line: row.right.after }),
						].filter((k): k is string => k !== null)
						return [
							h.tr
								.key(row.key)
								.attrs(sx(row.dim && styles.dim, stylex.defaultMarker()))
								.children(...splitSide(row.left, "before"), ...splitSide(row.right, "after")),
							threadRow(keys, row.key, cols),
						]
					}
				}
			})
			return h.table
				.key(asSplit ? "split" : "unified")
				.attrs(sx(styles.table, code ? styles.mono : styles.prose, code && styles.codeTable))
				.children(
					h.colgroup.children(
						...(asSplit
							? [code && h.col.attrs(sx(styles.colNum)), h.col.attrs(sx(styles.colSign)), h.col, code && h.col.attrs(sx(styles.colNum)), h.col.attrs(sx(styles.colSign)), h.col]
							: [code && h.col.attrs(sx(styles.colNum)), code && h.col.attrs(sx(styles.colNum)), h.col.attrs(sx(styles.colSign)), h.col]),
					),
					h.tbody.children(
						...out,
						rest > 0 &&
							h.tr.key("more").children(
								h.td.attrs({ colspan: String(cols), ...sx(styles.gap) }).children(
									h.div.attrs(sx(styles.gapRow)).children(
										h.span.attrs(sx(styles.gapCount)).children(t(h, "diff.pluralInThisChange", { plural: countLabel(h, rest, "moreLine") })),
										h.button
											.attrs({ type: "button", ...sx(styles.more) })
											.on("click", DiffMessage.ClickedShowMore())
											.children(t(h, "diff.showFormatnumberMore", { formatNumber: formatNumber(Math.min(rest, DIFF_PAGE)) })),
										rest > DIFF_PAGE &&
											h.button.attrs({ type: "button", ...sx(styles.more) }).on("click", DiffMessage.ClickedShowAll()).children(t(h, "diff.showAll")),
									),
								),
							),
					),
				)
		}

		const folded = p.collapsible === true && (p.folded ?? model.folded)
		const bodyId = `diff-${p.id.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}-body`
		const multi = (diffed?.hunks.length ?? 0) > 1
		const frame = h.section.attrs({ "aria-label": p.title ?? t(h, "diff.changes"), ...sx(styles.frame) })
		return (p.layout === "split" ? frame.onMount(MeasureWidth()) : frame).children(
			// with a Viewed mark the path gives way, so the mark stays on the header's row
			h.header.attrs(sx(styles.head, !folded && styles.headRule, (p.can ?? []).includes("view") && p.viewed !== "changed" && styles.headOneLine)).children(
				p.collapsible === true &&
					h.button
						.attrs({
							type: "button",
							"aria-expanded": folded ? "false" : "true",
							"aria-controls": bodyId,
							"aria-label": `${(folded ? t(h, "diff.show") : t(h, "diff.hide"))} ${(p.title ?? t(h, "diff.theChanges"))}`,
							...sx(styles.fold),
						})
						.on("click", DiffMessage.ClickedFold())
						.children(Chevron(h, folded)),
				p.title !== undefined && h.h3.attrs({ title: p.title, ...sx(styles.title) }).children(
					(p.can ?? []).includes("open")
						? h.button
								.attrs({ type: "button", "aria-label": t(h, "diff.openAtLine", { path: p.path ?? p.title, line: diffed === null ? 1 : firstChangedLine(diffed.lines) }), ...sx(styles.titleText, styles.titleOpen) })
								.on("click", DiffMessage.ClickedOpen())
								.children(p.title)
						: h.span.attrs(sx(styles.titleText)).children(p.title),
				),
				(p.can ?? []).includes("copy") && (p.path ?? p.title) !== undefined &&
					CopyButton(h, { props: { value: p.path ?? p.title ?? "", label: t(h, "diff.copyPath"), accessibleName: t(h, "diff.copyPathOf", { path: p.path ?? p.title ?? "" }), emphasis: "ghost", iconOnly: true } }),
				(p.can ?? []).includes("download") && (p.path ?? p.title) !== undefined && downloadLink(h, p.path ?? p.title ?? "", p.after),
				diffed !== null &&
					h.span
						.attrs(sx(styles.counts))
						.children(
							h.span.attrs({ role: "img", "aria-label": t(h, "diff.addedAdded", { added: diffed.added }), ...sx(styles.plus) }).children(`+${diffed.added.toLocaleString("en-US")}`),
							h.span.attrs({ role: "img", "aria-label": t(h, "diff.removedRemoved", { removed: diffed.removed }), ...sx(styles.minus) }).children(`−${diffed.removed.toLocaleString("en-US")}`),
						),
				p.stale && h.span.attrs(sx(styles.stale)).children(t(h, "diff.noLongerCurrent")),
				p.viewed === "changed" && h.span.attrs(sx(styles.changedSince)).children(t(h, "diff.changedSinceViewed")),
				(p.can ?? []).includes("view") && h.label.attrs(sx(styles.viewed, p.viewed === "viewed" && styles.viewedOn)).children(
					h.input.attrs({ type: "checkbox", "aria-label": p.title === undefined ? t(h, "diff.viewed") : `${t(h, "diff.viewed")}, ${p.title}`, ...sx(styles.viewedBox) }).checked(p.viewed === "viewed").on("change", DiffMessage.ClickedViewed()),
					t(h, "diff.viewed"),
				),
				open(p) &&
					multi &&
					!folded &&
					h.span.attrs(sx(styles.actions)).children(
						h.button
							.attrs({ type: "button", ...sx(...buttonStyle({ ...small, emphasis: "ghost" })) })
							.on("click", DiffMessage.ClickedRejectAll())
							.children(t(h, "diff.rejectAll")),
						h.button
							.attrs({ type: "button", ...sx(...buttonStyle({ ...small, tone: "success", emphasis: "soft" })) })
							.on("click", DiffMessage.ClickedAcceptAll())
							.children(t(h, "diff.acceptAll")),
					),
			),
			!folded &&
				(diffed === null
					? h.p.attrs({ id: bodyId, ...sx(styles.large) }).children(
							t(h, "diff.aLargeChangePlural", { plural: countLabel(h, lineCount(p.before) + lineCount(p.after), "line") }),
							h.button.attrs({ type: "button", ...sx(...buttonStyle(small)) }).on("click", DiffMessage.ClickedLoad()).children(t(h, "diff.loadTheDiff")),
						)
					: diffed.hunks.length === 0
						? h.p.attrs({ id: bodyId, ...sx(styles.same) }).children(t(h, "diff.noChanges"))
						: h.div
								// code that scrolls sideways takes a Tab stop when no comment button gives it one, so keys can scroll it
								.attrs({ id: bodyId, ...(commenting ? {} : { tabindex: "0" }), ...sx(styles.body) })
								.children(table(split))),
		)
	},
})

// ---------------------------------------------------------------------------
// Changed files
// ---------------------------------------------------------------------------

/** One file of a change set. */
export const ChangedFile = /* @__PURE__ */ Schema.Struct({
	/** "src/checkout.ts" */
	path: Schema.String,
	before: Schema.String,
	after: Schema.String,
	/** added, removed or renamed; modified by default */
	status: Schema.optional(Schema.Literals(["added", "removed", "modified", "renamed"])),
	/** the path it had before a rename */
	from: Schema.optional(Schema.String),
	/** discussions on its lines */
	comments: Schema.optional(Schema.Array(DiffComment)),
	/** the person's mark: viewed folds it away; changed says it reads differently since */
	viewed: Schema.optional(ViewedState),
})
export type ChangedFile = typeof ChangedFile.Type

/** A line of one file, for the open thread. */
export const FileLineRef = /* @__PURE__ */ Schema.Struct({ path: Schema.String, side: DiffSide, line: Schema.Number })
export type FileLineRef = typeof FileLineRef.Type

export const ChangedFilesProps = /* @__PURE__ */ Schema.Struct({
	/** this view's id for agents, unique on the page; `files:<id>` by default */
	agentId: Schema.optional(Schema.String),
	/** names this change set in the events it sends */
	id: Schema.String,
	/** what the set is: "Changes in #482" */
	label: Schema.optional(Schema.String),
	files: Schema.Array(ChangedFile),
	/** one column or side by side, for every file (controlled: the switch sends `RequestedLayout`) */
	layout: Schema.optional(Schema.Literals(["unified", "split"])),
	/** unchanged lines around each change; 3 by default */
	context: Schema.optional(Schema.Number),
	/** "comment" offers a button on each line; "view" a Viewed mark on each file; "open" makes each path open its file at the first change; "copy" a button that copies each path; "download" a link that saves each file as it reads after */
	can: Schema.optional(Schema.Array(Schema.Literals(["comment", "view", "open", "copy", "download"]))),
	/** the line whose thread shows under it, in the `thread` slot */
	openComment: Schema.optional(Schema.NullOr(FileLineRef)),
})
export type ChangedFilesProps = typeof ChangedFilesProps.Type

const ChangedFilesModel = /* @__PURE__ */ Schema.Struct({
	/** the file the tree last jumped to */
	selected: Schema.NullOr(Schema.String),
	/** the tree, on a narrow screen */
	treeOpen: Schema.Boolean,
	/** the files folded away, by path: kept here, as a file scrolled far away isn't drawn */
	folded: Schema.Array(Schema.String),
	/** the last jump from the tree, for the list to scroll to */
	scroll: Schema.NullOr(VirtualListScrollTo),
	jumps: Schema.Number,
})

export const ChangedFilesMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedFile: { path: Schema.String },
	ClickedLayout: { layout: Schema.Literals(["unified", "split"]) },
	ToggledTree: {},
	RequestedCommentFile: { path: Schema.String, side: DiffSide, line: Schema.Number },
	OpenedCommentFile: { path: Schema.String, comment: Schema.String },
	RequestedFoldFile: { path: Schema.String, folded: Schema.Boolean },
	RequestedViewedFile: { path: Schema.String, viewed: Schema.Boolean },
	RequestedOpenFile: { path: Schema.String, line: Schema.Number },
	CompletedFocusFile: { found: Schema.Boolean, retry: Schema.Number },
	CompletedWaitForPaint: { retry: Schema.Number },
})

export const ChangedFilesEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person switched between one column and side by side */
	RequestedLayout: { id: Schema.String, layout: Schema.Literals(["unified", "split"]) },
	/** start a discussion on a file's line: open a comment box there with `openComment` */
	RequestedComment: { id: Schema.String, path: Schema.String, side: DiffSide, line: Schema.Number },
	/** a comment marker was clicked: show its thread */
	RequestedOpenComment: { id: Schema.String, path: Schema.String, comment: Schema.String },
	/** a file's Viewed mark was pressed: mark it viewed as it reads now, or take the mark off */
	RequestedViewed: { id: Schema.String, path: Schema.String, viewed: Schema.Boolean },
	/** a path was pressed: open its file at `line`, where its change starts */
	RequestedOpen: { id: Schema.String, path: Schema.String, line: Schema.Number },
})

const treeNarrow = "@container files (max-width: 760px)"

const fileStyles = stylex.create({
	// the container; its query can't style the container itself, so the grid is the element inside
	frame: { containerName: "files", containerType: "inline-size", minWidth: 0 },
	grid: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(200px, 240px) minmax(0, 1fr)", [treeNarrow]: "minmax(0, 1fr)" },
		alignItems: "start",
		gap: space.xl,
		minWidth: 0,
	},
	bar: {
		gridColumnStart: "1",
		gridColumnEnd: "-1",
		display: "flex",
		alignItems: "center",
		flexWrap: "wrap",
		gap: space.md,
		fontSize: font.sm,
		color: color.muted,
	},
	barTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	treeToggle: { display: { default: "none", [treeNarrow]: "inline-flex" } },
	tree: {
		position: { default: "sticky", [treeNarrow]: "static" },
		insetBlockStart: space.md,
		maxHeight: { default: "calc(100dvh - 32px)", [treeNarrow]: "none" },
		overflowY: "auto",
		overscrollBehavior: "contain",
		margin: 0,
		padding: space.xs,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		listStyle: "none",
		fontSize: font.sm,
	},
	treeHidden: { display: { default: "block", [treeNarrow]: "none" } },
	list: { margin: 0, padding: 0, listStyle: "none" },
	nested: { paddingInlineStart: space.lg },
	folder: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minHeight: 28,
		paddingInline: space.sm,
		color: color.muted,
		fontFamily: family.mono,
		fontVariantLigatures: "none",
		fontSize: font.xs,
		overflowWrap: "anywhere",
	},
	file: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		width: "100%",
		minHeight: { default: 30, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: family.mono,
		fontVariantLigatures: "none",
		fontSize: font.xs,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	fileOn: { backgroundColor: color.selected },
	// a viewed file steps back in the tree, so what's left to read stands out
	fileViewed: { color: color.faint, textDecorationLine: "none" },
	viewedCount: { flexShrink: 0, color: color.muted, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	fileName: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	status: { flexShrink: 0, width: 12, fontWeight: weight.semibold, textAlign: "center" },
	statusAdded: { color: color.success },
	statusRemoved: { color: color.danger },
	statusModified: { color: color.warning },
	statusRenamed: { color: color.info },
	badge: {
		display: "inline-flex",
		alignItems: "center",
		gap: 3,
		flexShrink: 0,
		color: color.info,
		fontFamily: family.sans,
		fontSize: font.xs,
		fontVariantNumeric: "tabular-nums",
	},
	stat: { flexShrink: 0, fontVariantNumeric: "tabular-nums" },
	files: { display: "flex", flexDirection: "column", gap: space.lg, minWidth: 0 },
	anchor: { scrollMarginTop: space.xl, outline: "none", minWidth: 0 },
	segmented: {
		// too narrow for side by side: every file shows one column, so there is nothing to choose
		display: { default: "inline-flex", "@container files (max-width: 639px)": "none" },
		marginInlineStart: "auto",
		padding: space.xxs,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	segment: {
		minHeight: { default: `calc(${density.control} - 6px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	segmentOn: { backgroundColor: color.panel, color: color.fg, boxShadow: elevation.control },
})

type TreeNode = { readonly name: string; readonly path: string; readonly folders: Array<TreeNode>; readonly files: Array<ChangedFile> }

/** Files grouped by folder, with a folder of one folder folded into its name: "src/kit". */
export const fileTree = (files: ReadonlyArray<ChangedFile>): TreeNode => {
	const root: TreeNode = { name: "", path: "", folders: [], files: [] }
	for (const file of files) {
		const parts = file.path.split("/")
		let node = root
		for (const part of parts.slice(0, -1)) {
			let next = node.folders.find((f) => f.name === part)
			if (next === undefined) {
				next = { name: part, path: node.path === "" ? part : `${node.path}/${part}`, folders: [], files: [] }
				node.folders.push(next)
			}
			node = next
		}
		node.files.push(file)
	}
	const squash = (node: TreeNode): TreeNode => {
		const folders = node.folders.map(squash)
		if (node.name !== "" && node.files.length === 0 && folders.length === 1) {
			const only = folders[0]!
			return { ...only, name: `${node.name}/${only.name}` }
		}
		return { ...node, folders }
	}
	return squash(root)
}

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1)
const SelectedFile = /* @__PURE__ */ Html.ref("ChangedFiles.selected", "div")
const focusFile = (retry: number) => HtmlCommand.focus(SelectedFile, ({ found }) => ChangedFilesMessage.CompletedFocusFile({ found, retry }))

// A file's height before it's drawn, from its rows: close enough that the scrollbar doesn't jump.
const HEAD_HEIGHT = 44
const ROW_HEIGHT = 22
const estimateOf = (d: Computed, folded: boolean) =>
	folded ? HEAD_HEIGHT : HEAD_HEIGHT + Math.min(DIFF_PAGE, d.hunks.reduce((n, h) => n + h.lines.length + 1, 0)) * ROW_HEIGHT

const openThreads = (file: ChangedFile) => (file.comments ?? []).filter((c) => c.resolved !== true).reduce((n, c) => n + (c.count ?? 1), 0)

const ChangedFilesAgent = contract({
	component: "ChangedFiles",
	message: ChangedFilesMessage,
	id: (props: ChangedFilesProps) => props.agentId ?? `files:${props.id}`,
	label: (_model: typeof ChangedFilesModel.Type, props) => props.label ?? "Changed files",
	snapshot: {
		schema: Schema.Struct({
			layout: Schema.String,
			files: Schema.Array(Schema.Struct({ path: Schema.String, status: Schema.String, added: Schema.Number, removed: Schema.Number, comments: Schema.Number })),
		}),
		from: (_model, props) => ({
			layout: props.layout ?? "unified",
			files: props.files.map((f) => {
				const d = computeDiff(f.before, f.after, props.context ?? 3)
				return { path: f.path, status: f.status ?? "modified", added: d.added, removed: d.removed, comments: openThreads(f) }
			}),
		}),
	},
	choices: (_model, props) => props.files.map((f) => ({ value: f.path, label: f.path })),
	actions: {
		ClickedFile: { description: "Jump to a file by its path" },
		ClickedLayout: { description: "Show the files in one column (unified) or side by side (split)" },
	},
})

/**
 * Every file of a change, with a tree to jump between them: each file's status, size and open
 * discussions. The tree sits beside the files, and above them in a narrow box behind a button.
 */
export const ChangedFiles = /* @__PURE__ */ Html.component({
	name: "ChangedFiles",
	props: ChangedFilesProps,
	model: ChangedFilesModel,
	message: ChangedFilesMessage,
	events: ChangedFilesEvents,
	reads: { locale: localeSource },
	slots: ["thread"],
}).make({
	init: () => ({ selected: null, treeOpen: false, folded: [], scroll: null, jumps: 0 }),
	subscriptions: ($) => [ChangedFilesAgent($)],
	update: {
		// only the files near the view are drawn: scroll to the file, then focus it once it's there
		ClickedFile: ($, { path }) =>
			$.props.files.some((f) => f.path === path)
				? $.evolve({ selected: path, treeOpen: false, jumps: (n) => n + 1, scroll: { target: { _tag: "Key", key: path }, align: "start", id: $.model.jumps + 1 } }).run(focusFile(0))
				: $.model,
		CompletedFocusFile: ($, { found, retry }) =>
			// a jump far down draws its file a frame later: try again once it's painted
			found || retry >= 3 ? $.model : $.run(HtmlCommand.waitForPaint(() => ChangedFilesMessage.CompletedWaitForPaint({ retry: retry + 1 }))),
		CompletedWaitForPaint: ($, { retry }) => $.run(focusFile(retry)),
		// a file marked viewed folds away, and opens again when the mark comes off
		RequestedViewedFile: ($, { path, viewed }) => $.evolve({ folded: (all) => (viewed ? [...all.filter((p) => p !== path), path] : all.filter((p) => p !== path)) })
			.emit(ChangedFilesEvents.RequestedViewed({ id: $.props.id, path, viewed })),
		RequestedOpenFile: ($, { path, line }) => $.emit(ChangedFilesEvents.RequestedOpen({ id: $.props.id, path, line })),
		RequestedFoldFile: ($, { path, folded }) => $.evolve({ folded: (all) => (folded ? [...all.filter((p) => p !== path), path] : all.filter((p) => p !== path)) }),
		ClickedLayout: ($, { layout }) => ((($.props.layout ?? "unified") === layout) ? $.model : $.emit(ChangedFilesEvents.RequestedLayout({ id: $.props.id, layout }))),
		ToggledTree: ($) => $.evolve({ treeOpen: (o) => !o }),
		RequestedCommentFile: ($, { path, side, line }) => $.emit(ChangedFilesEvents.RequestedComment({ id: $.props.id, path, side, line })),
		OpenedCommentFile: ($, { path, comment }) => $.emit(ChangedFilesEvents.RequestedOpenComment({ id: $.props.id, path, comment })),
	},
	view: (h, model) => {
		const p = h.props
		const layout = p.layout ?? "unified"
		const sizes = new Map(p.files.map((f) => [f.path, computeDiff(f.before, f.after, p.context ?? 3)] as const))
		const folded = new Set(model.folded)
		let added = 0
		let removed = 0
		for (const d of sizes.values()) {
			added += d.added
			removed += d.removed
		}
		const statusGlyph = (file: ChangedFile) => {
			const status = file.status ?? "modified"
			const letter = { added: "A", removed: "D", modified: "M", renamed: "R" }[status]
			const tone = { added: fileStyles.statusAdded, removed: fileStyles.statusRemoved, modified: fileStyles.statusModified, renamed: fileStyles.statusRenamed }[status]
			return h.span.attrs({ title: status, "aria-label": status, role: "img", ...sx(fileStyles.status, tone) }).children(letter)
		}
		const fileRow = (file: ChangedFile) => {
			const d = sizes.get(file.path)
			const threads = openThreads(file)
			return h.li.key(file.path).children(
				h.button
					.attrs({
						type: "button",
						title: file.path,
						"aria-current": model.selected === file.path ? "true" : undefined,
						...sx(fileStyles.file, model.selected === file.path && fileStyles.fileOn),
					})
					.on("click", ChangedFilesMessage.ClickedFile({ path: file.path }))
					.children(
						statusGlyph(file),
						h.span.attrs(sx(fileStyles.fileName, file.viewed === "viewed" && fileStyles.fileViewed)).children(baseName(file.path)),
						threads > 0 &&
							h.span
								.attrs({ "aria-label": countLabel(h, threads, "openComment"), role: "img", ...sx(fileStyles.badge) })
								.children(CommentGlyph(h), String(threads)),
						d !== undefined &&
							h.span.attrs({ "aria-hidden": "true", ...sx(fileStyles.stat) }).children(
								h.span.attrs(sx(styles.plus)).children(`+${d.added}`),
								" ",
								h.span.attrs(sx(styles.minus)).children(`−${d.removed}`),
							),
					),
			)
		}
		const branch = (node: TreeNode): ReadonlyArray<ReturnType<typeof fileRow>> => [
			...node.folders.map((folder) =>
				h.li.key(`dir:${folder.path}`).children(
					h.div.attrs(sx(fileStyles.folder)).children(h.span.attrs({ "aria-hidden": "true" }).children("▾"), `${folder.name}/`),
					h.ul.attrs({ role: "group", ...sx(fileStyles.list, fileStyles.nested) }).children(...branch(folder)),
				),
			),
			...node.files.map(fileRow),
		]
		const navId = `files-${p.id.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}-tree`
		return h.div.attrs({ role: "region", "aria-label": p.label ?? t(h, "diff.changedFiles"), ...sx(fileStyles.frame) }).children(h.div.attrs(sx(fileStyles.grid)).children(
			h.div.attrs(sx(fileStyles.bar)).children(
				h.h2.attrs(sx(fileStyles.barTitle)).children(t(h, "diff.filesChanged", { files: countLabel(h, p.files.length, "file") })),
				h.span.attrs(sx(styles.counts)).children(
					h.span.attrs({ role: "img", "aria-label": t(h, "diff.formatcountAdded", { formatCount: countLabel(h, added, "line") }), ...sx(styles.plus) }).children(`+${formatNumber(added)}`),
					h.span.attrs({ role: "img", "aria-label": t(h, "diff.formatcountRemoved", { formatCount: countLabel(h, removed, "line") }), ...sx(styles.minus) }).children(`−${formatNumber(removed)}`),
				),
				h.span.attrs({ "aria-live": "polite", ...sx(liveRegion.quiet, fileStyles.viewedCount) })
					.children((p.can ?? []).includes("view") && p.files.length > 0 ? t(h, "diff.viewedCount", { viewed: formatNumber(p.files.filter((f) => f.viewed === "viewed").length), files: formatNumber(p.files.length) }) : null),
				h.button
					.attrs({ type: "button", "aria-expanded": model.treeOpen ? "true" : "false", "aria-controls": navId, ...sx(...buttonStyle({ size: "sm", emphasis: "outline" }), fileStyles.treeToggle) })
					.on("click", ChangedFilesMessage.ToggledTree())
					.children(model.treeOpen ? t(h, "diff.hideFiles") : t(h, "diff.showFiles")),
				h.div.attrs({ role: "group", "aria-label": t(h, "diff.layout"), ...sx(fileStyles.segmented) }).children(
					...(["unified", "split"] as const).map((l) =>
						h.button
							.key(l)
							.attrs({ type: "button", "aria-pressed": layout === l ? "true" : "false", ...sx(fileStyles.segment, layout === l && fileStyles.segmentOn) })
							.on("click", ChangedFilesMessage.ClickedLayout({ layout: l }))
							.children(l === "unified" ? t(h, "diff.unified") : t(h, "diff.split")),
					),
				),
			),
			h.nav
				.attrs({ id: navId, "aria-label": t(h, "diff.files"), ...sx(fileStyles.tree, !model.treeOpen && fileStyles.treeHidden) })
				.children(h.ul.attrs({ role: "list", ...sx(fileStyles.list) }).children(...branch(fileTree(p.files)))),
			p.files.length === 0
				? h.p.attrs(sx(styles.same)).children(t(h, "diff.noFilesChanged"))
				: VirtualList(h, {
						key: "files",
						props: {
							keys: p.files.map((f) => f.path),
							itemSize: 400,
							sizes: p.files.map((f) => estimateOf(sizes.get(f.path)!, folded.has(f.path))),
							initialCount: 4,
							overscan: 2,
							scrollContainer: "nearest",
							...(model.scroll === null ? {} : { scrollTo: model.scroll }),
						},
						view: (list) => list.list(h.div).attrs({ role: "list", ...sx(fileStyles.files) }).children(...list.items.map((index) => {
							const file = p.files[index]!
							const anchor = list.item({ element: h.div.key(file.path), index }).attrs({ tabindex: "-1", "aria-label": file.path, ...sx(fileStyles.anchor) })
							return (model.selected === file.path ? anchor.ref(SelectedFile) : anchor).children(
									Diff(h, {
										key: file.path,
										props: {
											id: file.path,
											agentId: `${p.agentId ?? `files:${p.id}`}:${file.path}`,
											title: file.status === "renamed" && file.from !== undefined ? `${file.from} → ${file.path}` : file.path,
											path: file.path,
											...(languageOfPath(file.path) === null ? {} : { language: languageOfPath(file.path)! }),
											before: file.before,
											after: file.after,
											layout,
											context: p.context ?? 3,
											collapsible: true,
											folded: folded.has(file.path),
											comments: file.comments ?? [],
											can: p.can ?? [],
											...(file.viewed === undefined ? {} : { viewed: file.viewed }),
											openComment:
												p.openComment !== undefined && p.openComment !== null && p.openComment.path === file.path
													? { side: p.openComment.side, line: p.openComment.line }
													: null,
										},
										onEmit: only({
											RequestedComment: ({ side, line }) => ChangedFilesMessage.RequestedCommentFile({ path: file.path, side, line }),
											RequestedOpenComment: ({ comment }) => ChangedFilesMessage.OpenedCommentFile({ path: file.path, comment }),
											RequestedFold: ({ folded }) => ChangedFilesMessage.RequestedFoldFile({ path: file.path, folded }),
											RequestedViewed: ({ viewed }) => ChangedFilesMessage.RequestedViewedFile({ path: file.path, viewed }),
											RequestedOpen: ({ line }) => ChangedFilesMessage.RequestedOpenFile({ path: file.path, line }),
										}),
										slots: {
											thread: p.openComment !== undefined && p.openComment !== null && p.openComment.path === file.path ? h.slots.thread : false,
										},
									}),
								)
						})),
					}),
		))
	},
})
