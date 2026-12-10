import * as Native from "@effect/ui-native/Native"
import { CodeBlockLogic, CodeBlockMessage, shownCode } from "../CodeBlock.core.ts"
import { type CodeTokenKind, tokenize } from "../domain/Syntax.ts"
import { labels } from "../locale/labels.ts"
import { codeBlockLabels } from "../locale/en/codeBlock.ts"
import { Button } from "./Button.ts"
import { CopyButton } from "./CopyButton.ts"
import { TabRow } from "./Tabs.ts"
import { type Theme, themed, themeOf } from "./Theme.ts"

// The code block on a phone, as in the browser's (../CodeBlock.ts): code to read and copy, colored,
// scrolling sideways unless it wraps, a long file folded behind "Show all", and versions of the same
// code (a command per platform) behind tabs, Copy taking the one showing. The text is selectable.
//
//   CodeBlock(h, { props: { language: "sh", tabs: [{ label: "macOS", code: "brew install acme" }, { label: "Windows", code: "winget install acme" }] } })

export { CodeBlockEvents, CodeBlockProps, CodeBlockTab } from "../CodeBlock.core.ts"

const { t } = labels(codeBlockLabels)

const styles = themed((t) => ({
	root: { borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.card, backgroundColor: t.color.raised, overflow: "hidden" },
	head: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.md,
		minHeight: t.density.header,
		paddingStart: t.space.lg,
		paddingEnd: t.space.xs,
		borderBottomWidth: t.stroke.hairline,
		borderColor: t.color.line,
	},
	tabHead: { paddingStart: t.space.xs, paddingEnd: t.space.xs, minHeight: t.density.header, justifyContent: "center", borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	filename: { ...t.type.code, flex: 1, minWidth: 0, color: t.color.muted },
	floating: { position: "absolute", top: t.space.xs, end: t.space.xs, zIndex: 1 },
	body: { paddingVertical: t.space.lg },
	// room for the floating Copy button beside the first line
	bodyTight: { paddingEnd: t.space.xxl * 3 },
	line: { flexDirection: "row" },
	marked: { backgroundColor: t.color.hover, borderStartWidth: 2, borderColor: t.choice.blue },
	number: { ...t.type.code, minWidth: t.space.xxl, paddingHorizontal: t.space.lg, textAlign: "right", color: t.color.faint, fontVariant: ["tabular-nums"] },
	gutter: { width: t.space.lg },
	text: { ...t.type.code, color: t.color.fg, paddingEnd: t.space.lg },
	textWrap: { flex: 1, minWidth: 0 },
	fold: { alignItems: "center", paddingVertical: t.space.sm, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
} as const))

const tokenColor = (theme: Theme, kind: CodeTokenKind): string | undefined =>
	({ comment: theme.color.faint, string: theme.choice.green, number: theme.choice.orange, keyword: theme.choice.purple, type: theme.choice.blue, function: theme.choice.indigo, property: theme.choice.blue, plain: undefined })[kind]

export const CodeBlock = Native.component(CodeBlockLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const { code, language, tab } = shownCode(props, model.tab)
		const tabs = props.tabs ?? []
		const lines = tokenize(code, language)
		const fold = props.fold ?? 24
		// a fold that would hide only a few lines isn't worth the button
		const long = fold > 0 && lines.length > fold + 4
		const shown = long && !model.expanded ? lines.slice(0, fold) : lines
		const marked = new Set(props.highlight ?? [])
		const name = props.filename ?? ((props.language ?? language) === "sh" ? "Command" : "Code")
		const wrap = props.wrap === true
		const tight = props.filename === undefined && tabs.length === 0
		const copy = CopyButton(h, { key: "copy", props: { value: code, label: t(h, "codeBlock.copy"), accessibleName: `Copy ${props.filename ?? name.toLowerCase()}${tab === null ? "" : ` (${tab})`}` } })
		const rows = h.view.key(tab ?? "code").style({ ...s.body, ...(tight ? s.bodyTight : {}) }).children(
			shown.map((line, i) =>
				h.view.key(String(i)).style({ ...s.line, ...(marked.has(i + 1) ? s.marked : {}) }).children(
					props.lineNumbers === true
						? h.text.style(s.number).prop("importantForAccessibility", "no").children(String(i + 1))
						: h.view.style(s.gutter),
					h.text.style({ ...s.text, ...(wrap ? s.textWrap : {}) }).prop("selectable", true).children(
						line.length === 0 ? " " : line.map((p, j) => {
							const c = tokenColor(theme, p.kind)
							return c === undefined ? p.text : h.text.key(String(j)).style(p.kind === "comment" ? { color: c, fontStyle: "italic" } : { color: c }).children(p.text)
						}),
					),
				)),
		)
		return h.view.style(s.root).prop("accessibilityLabel", name).children(
			tabs.length > 0 && tab !== null
				? h.view.style(s.tabHead).children(
					TabRow(h, {
						label: name,
						value: tab,
						items: tabs.map((x) => ({ value: x.label, label: x.label })),
						onChange: (label) => CodeBlockMessage.PickedTab({ label }),
						variant: "pills",
						actions: copy,
					}),
				)
				: props.filename !== undefined
					? h.view.style(s.head).children(h.text.style(s.filename).prop("numberOfLines", 1).children(props.filename), copy)
					: h.view.style(s.floating).children(copy),
			wrap ? rows : h.scroll.horizontal().prop("showsHorizontalScrollIndicator", false).children(rows),
			long && h.view.style(s.fold).children(
				Button(h, {
					size: "sm",
					emphasis: "ghost",
					label: model.expanded ? t(h, "codeBlock.showLess") : t(h, "codeBlock.showAllFormatLines", { format: new Intl.NumberFormat().format(lines.length) }),
					onPress: model.expanded ? CodeBlockMessage.ClickedShowLess() : CodeBlockMessage.ClickedShowAll(),
				}),
			),
		)
	},
})
