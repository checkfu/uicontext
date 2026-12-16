import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { CodeBlockLogic, CodeBlockMessage as Message, shownCode } from "./CodeBlock.core.ts"
import { CopyButton } from "./CopyButton.ts"
import { sx } from "./Sx.ts"
import { Tabs } from "./Tabs.ts"
import { choice, color, corner, density, font, space, stroke, typography } from "./tokens.stylex.ts"
import { labels } from "./Locale.ts"
import { codeBlockLabels } from "./locale/en/codeBlock.ts"

const { t } = labels(codeBlockLabels)

// CodeBlock: code to read and copy: an install command, an API example, a config file, the snippet
// an agent wrote. It colors TypeScript, JavaScript, JSON and shell, numbers the lines of a whole
// file, marks the lines a step talks about, and folds a long file behind "Show all 120 lines".
// Versions of the same code (a command per platform) sit behind tabs, and Copy takes the one showing.
//
//   CodeBlock(h, { props: { code: "npm install effect", language: "sh" } })
//   CodeBlock(h, { props: { code: source, language: "ts", filename: "server.ts", lineNumbers: true, highlight: [4, 5] } })
//   CodeBlock(h, { props: { language: "sh", tabs: [{ label: "macOS", code: "brew install acme" }, { label: "Windows", code: "winget install acme" }] } })
//
// Code always reads left to right, in right-to-left pages too, and scrolls sideways rather than
// wrapping unless `wrap` is set. Copy puts the whole code on the clipboard, folded lines included.

export { type CodeToken, type CodeTokenKind, tokenize } from "./domain/Syntax.ts"
export { CodeBlockEvents, CodeBlockProps, CodeBlockTab, shownCode } from "./CodeBlock.core.ts"
import { type CodeTokenKind, tokenize } from "./domain/Syntax.ts"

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
		minBlockSize: density.header,
		paddingInlineStart: space.lg,
		paddingInlineEnd: space.xs,
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
		fontSize: font.sm,
		color: color.muted,
	},
	// the tab row is the head: tabs at the start, Copy at the end
	tabs: { display: "flex", flexDirection: "column", gap: 0 },
	tabHead: {
		flexWrap: "nowrap",
		gap: space.md,
		minBlockSize: density.header,
		paddingInlineStart: space.xs,
		paddingInlineEnd: space.xs,
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
	},
	tabActions: { marginInlineStart: "auto", display: "flex", alignItems: "center", gap: space.md, minInlineSize: 0 },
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	// room for the copy button on the first line when there's no head
	preTight: { paddingInlineEnd: 72 },
	code: { display: "grid", minInlineSize: "max-content", fontFamily: "inherit" },
	codeWrap: { minInlineSize: 0 },
	line: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", paddingInlineEnd: space.lg },
	marked: { backgroundColor: `color-mix(in srgb, ${choice.blue} 10%, transparent)`, boxShadow: `inset 2px 0 0 ${choice.blue}` },
	// content-box, so the padding doesn't eat the width the digits need
	number: { boxSizing: "content-box", minInlineSize: "2ch", paddingInline: space.lg, textAlign: "end", color: color.faint, userSelect: "none", fontVariantNumeric: "tabular-nums" },
	// each line is its own grid, so every number takes the width of the longest one to keep the code in one column
	digits: (digits: number) => ({ minInlineSize: `${digits}ch` }),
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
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

export const CodeBlock = /* @__PURE__ */ Html.component(CodeBlockLogic).make({
	view: (h, model) => {
		const props = h.props
		const { code, language, tab } = shownCode(props, model.tab)
		const tabs = props.tabs ?? []
		const lines = tokenize(code, language)
		const fold = props.fold ?? 24
		// a fold that would hide only a few lines isn't worth the button
		const long = fold > 0 && lines.length > fold + 4
		const shown = long && !model.expanded ? lines.slice(0, fold) : lines
		const marked = new Set(props.highlight ?? [])
		const name = props.filename ?? ((props.language ?? language) === "sh" ? "Command" : "Code")
		const tight = props.filename === undefined && tabs.length === 0
		const copy = CopyButton(h, { key: "copy", props: { value: code, label: t(h, "codeBlock.copy"), accessibleName: `Copy ${props.filename ?? name.toLowerCase()}${tab === null ? "" : ` (${tab})`}` } })
		const body = [
			h.pre
				.attrs({ tabindex: "0", role: "region", "aria-label": name, ...sx(styles.pre, tight && styles.preTight) })
				.children(
					h.code.attrs(sx(styles.code, props.wrap && styles.codeWrap)).children(
						shown.map((line, i) =>
							h.span.key(String(i)).attrs({ "data-line": String(i + 1), ...sx(styles.line, marked.has(i + 1) && styles.marked) }).children(
								props.lineNumbers === true
									? h.span.attrs({ "aria-hidden": "true", ...sx(styles.number, styles.digits(String(lines.length).length)) }).children(String(i + 1))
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
		]
		if (tabs.length > 0 && tab !== null)
			return h.div.attrs({ dir: "ltr", ...sx(styles.root) }).children(
				Tabs(h, {
					label: name,
					value: tab,
					items: tabs.map((x) => ({ value: x.label, label: x.label })),
					onChange: (label) => Message.PickedTab({ label }),
					panelMode: "shared",
					panel: () => body,
					actions: h.div.attrs(sx(styles.tabActions)).children(
						props.filename !== undefined && h.span.attrs({ title: props.filename, ...sx(styles.filename) }).children(props.filename),
						copy,
					),
					style: styles.tabs,
					toolbarStyle: styles.tabHead,
				}),
			)
		return h.div.attrs({ dir: "ltr", ...sx(styles.root) }).children(
			props.filename === undefined
				? h.div.attrs(sx(styles.floatingCopy)).children(copy)
				: h.div.attrs(sx(styles.head)).children(h.span.attrs({ title: props.filename, ...sx(styles.filename) }).children(props.filename), copy),
			...body,
		)
	},
})
