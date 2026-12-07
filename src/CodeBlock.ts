import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { CopyButton } from "./CopyButton.ts"
import { sx } from "./Sx.ts"
import { choice, color, corner, density, font, space, stroke, typography } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { codeBlockLabels } from "./locale/en/codeBlock.ts"

const { t } = labels(codeBlockLabels)

// CodeBlock: code to read and copy: an install command, an API example, a config file, the snippet
// an agent wrote. It colors TypeScript, JavaScript, JSON and shell, numbers the lines of a whole
// file, marks the lines a step talks about, and folds a long file behind "Show all 120 lines".
//
//   CodeBlock(h, { props: { code: "npm install effect", language: "sh" } })
//   CodeBlock(h, { props: { code: source, language: "ts", filename: "server.ts", lineNumbers: true, highlight: [4, 5] } })
//
// Code always reads left to right, in right-to-left pages too, and scrolls sideways rather than
// wrapping unless `wrap` is set. Copy puts the whole code on the clipboard, folded lines included.

export type CodeTokenKind = "comment" | "string" | "number" | "keyword" | "type" | "function" | "property" | "plain"
export interface CodeToken {
	readonly kind: CodeTokenKind
	readonly text: string
}

const keywords = new Set([
	"as", "async", "await", "break", "case", "catch", "class", "const", "continue", "default", "else", "export", "extends", "false",
	"for", "from", "function", "if", "import", "in", "instanceof", "interface", "let", "new", "null", "of", "readonly", "return",
	"satisfies", "static", "switch", "this", "throw", "true", "try", "type", "typeof", "undefined", "var", "while", "yield",
])
const shellWords = new Set(["cd", "export", "if", "then", "fi", "for", "do", "done", "sudo"])

const code = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(\b\d[\d_]*(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)|(\s+)|([\s\S])/gu
const shell = /(#[^\n]*)|("(?:\\.|[^"\\\n])*"|'[^'\n]*')|(\s--?[\w-]+)|([^\s"'#]+)|(\s+)/gu

/** Splits source into lines of colored tokens: TypeScript, JavaScript and JSON share a grammar; `sh` has its own. */
export const tokenize = (source: string, language: string): ReadonlyArray<ReadonlyArray<CodeToken>> => {
	const tokens: Array<CodeToken> = []
	if (language === "sh" || language === "bash" || language === "shell") {
		let first = true
		for (const [text, comment, string, flag] of source.matchAll(shell)) {
			const kind: CodeTokenKind = comment !== undefined ? "comment" : string !== undefined ? "string" : flag !== undefined ? "property" : /^\s+$/u.test(text) ? "plain" : first || shellWords.has(text) ? "function" : "plain"
			if (!/^\s+$/u.test(text)) first = false
			if (text.includes("\n")) first = true
			tokens.push({ kind, text })
		}
	} else if (language === "text" || language === "") {
		tokens.push({ kind: "plain", text: source })
	} else {
		const json = language === "json"
		let previous = ""
		for (const match of source.matchAll(code)) {
			const [text, comment, string, number, word] = match
			let kind: CodeTokenKind = "plain"
			if (comment !== undefined) kind = "comment"
			// a JSON key is a string followed by a colon
			else if (string !== undefined) kind = json && /^\s*:/u.test(source.slice((match.index ?? 0) + text.length)) ? "property" : "string"
			else if (number !== undefined) kind = "number"
			else if (word !== undefined) {
				const next = source.slice((match.index ?? 0) + text.length).match(/^\s*(.)/u)?.[1]
				kind = keywords.has(word) ? "keyword" : previous === "." ? "property" : next === "(" ? "function" : /^[A-Z]/u.test(word) ? "type" : "plain"
			}
			if (!/^\s+$/u.test(text)) previous = text
			tokens.push({ kind, text })
		}
	}
	// split tokens that hold line breaks into lines
	const lines: Array<Array<CodeToken>> = [[]]
	for (const token of tokens) {
		token.text.split("\n").forEach((part, i) => {
			if (i > 0) lines.push([])
			if (part !== "") lines.at(-1)!.push({ kind: token.kind, text: part })
		})
	}
	if (lines.length > 1 && lines.at(-1)!.length === 0) lines.pop()
	return lines
}

const styles = stylex.create({
	root: {
		position: "relative",
		minInlineSize: 0,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.raised,
		overflow: "hidden",
	},
	head: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minBlockSize: 40,
		paddingInlineStart: space.lg,
		paddingInlineEnd: space.xs,
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
		fontSize: font.sm,
		color: color.muted,
	},
	filename: { flexGrow: 1, minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: typography.codeFamily },
	floatingCopy: { position: "absolute", insetBlockStart: space.xs, insetInlineEnd: space.xs, zIndex: 1 },
	pre: {
		margin: 0,
		paddingBlock: space.lg,
		overflowX: "auto",
		fontFamily: typography.codeFamily,
		fontSize: typography.codeSize,
		lineHeight: typography.codeLineHeight,
		color: color.fg,
		tabSize: 2,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	// room for the copy button on the first line when there's no head
	preTight: { paddingInlineEnd: 72 },
	code: { display: "grid", minInlineSize: "max-content", fontFamily: "inherit" },
	codeWrap: { minInlineSize: 0 },
	line: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", paddingInlineEnd: space.lg },
	marked: { backgroundColor: `color-mix(in srgb, ${choice.blue} 10%, transparent)`, boxShadow: `inset 2px 0 0 ${choice.blue}` },
	number: { minInlineSize: "2ch", paddingInline: space.lg, textAlign: "end", color: color.faint, userSelect: "none", fontVariantNumeric: "tabular-nums" },
	noNumber: { inlineSize: space.lg },
	text: { whiteSpace: "pre" },
	textWrap: { whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	comment: { color: color.faint, fontStyle: "italic" },
	string: { color: choice.green },
	number_: { color: choice.orange },
	keyword: { color: choice.purple },
	type: { color: choice.blue },
	function: { color: choice.indigo },
	property: { color: choice.blue },
	plain: {},
	fold: {
		display: "flex",
		justifyContent: "center",
		paddingBlock: space.sm,
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
	},
	foldButton: {
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.lg,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
})

const tokenStyle: Readonly<Record<CodeTokenKind, stylex.StyleXStyles>> = {
	comment: styles.comment,
	string: styles.string,
	number: styles.number_,
	keyword: styles.keyword,
	type: styles.type,
	function: styles.function,
	property: styles.property,
	plain: styles.plain,
}

export const CodeBlockProps = /* @__PURE__ */ Schema.Struct({
	code: Schema.String,
	/** "ts", "tsx", "js", "json", "sh" or "text"; "ts" by default */
	language: Schema.optional(Schema.String),
	/** a file name over the code, which also names it for screen readers and the Copy button */
	filename: Schema.optional(Schema.String),
	/** numbers in the margin, for a whole file */
	lineNumbers: Schema.optional(Schema.Boolean),
	/** lines to mark, counted from 1: the ones a step talks about */
	highlight: Schema.optional(Schema.Array(Schema.Number)),
	/** wrap long lines instead of scrolling sideways */
	wrap: Schema.optional(Schema.Boolean),
	/** lines shown before the rest folds behind "Show all"; 0 never folds, 24 by default */
	fold: Schema.optional(Schema.Number),
})
export type CodeBlockProps = typeof CodeBlockProps.Type

const Message = /* @__PURE__ */ UiSchema.TaggedEnum({ ClickedShowAll: {}, ClickedShowLess: {} })

export const CodeBlock = /* @__PURE__ */ Html.component({
	name: "CodeBlock",
	props: CodeBlockProps,
	model: Schema.Struct({ expanded: Schema.Boolean }),
	message: Message,
	reads: { locale: localeSource },
}).make({
	init: () => ({ expanded: false }),
	update: {
		ClickedShowAll: ($) => $.evolve({ expanded: true }),
		ClickedShowLess: ($) => $.evolve({ expanded: false }),
	},
	view: (h, model) => {
		const props = h.props
		const language = props.language ?? "ts"
		const lines = tokenize(props.code, language)
		const fold = props.fold ?? 24
		// a fold that would hide only a few lines isn't worth the button
		const long = fold > 0 && lines.length > fold + 4
		const shown = long && !model.expanded ? lines.slice(0, fold) : lines
		const marked = new Set(props.highlight ?? [])
		const name = props.filename ?? (language === "sh" ? "Command" : "Code")
		const copy = CopyButton(h, { key: "copy", props: { value: props.code, label: t(h, "codeBlock.copy"), accessibleName: `Copy ${props.filename ?? name.toLowerCase()}` } })
		return h.div.attrs({ dir: "ltr", ...sx(styles.root) }).children(
			props.filename === undefined
				? h.div.attrs(sx(styles.floatingCopy)).children(copy)
				: h.div.attrs(sx(styles.head)).children(h.span.attrs({ title: props.filename, ...sx(styles.filename) }).children(props.filename), copy),
			h.pre
				.attrs({ tabindex: "0", role: "region", "aria-label": name, ...sx(styles.pre, props.filename === undefined && styles.preTight) })
				.children(
					h.code.attrs(sx(styles.code, props.wrap && styles.codeWrap)).children(
						shown.map((line, i) =>
							h.span.key(String(i)).attrs({ "data-line": String(i + 1), ...sx(styles.line, marked.has(i + 1) && styles.marked) }).children(
								props.lineNumbers === true
									? h.span.attrs({ "aria-hidden": "true", ...sx(styles.number) }).children(String(i + 1))
									: h.span.attrs({ "aria-hidden": "true", ...sx(styles.noNumber) }),
								h.span.attrs(sx(props.wrap === true ? styles.textWrap : styles.text)).children(
									line.length === 0 ? "\n" : [...line.map((t, j) => (t.kind === "plain" ? t.text : h.span.key(String(j)).attrs(sx(tokenStyle[t.kind])).children(t.text))), "\n"],
								),
							)),
					),
				),
			long
				? h.div.attrs(sx(styles.fold)).children(
						h.button
							.attrs({ type: "button", "aria-expanded": model.expanded ? "true" : "false", ...sx(styles.foldButton) })
							.on("click", model.expanded ? Message.ClickedShowLess() : Message.ClickedShowAll())
							.children(model.expanded ? t(h, "codeBlock.showLess") : t(h, "codeBlock.showAllFormatLines", { format: new Intl.NumberFormat().format(lines.length) })),
					)
				: null,
		)
	},
})
