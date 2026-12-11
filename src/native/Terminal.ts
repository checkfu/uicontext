import type * as Native from "@effect/ui-native/Native"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import { type AnsiColor, type AnsiStyle, type TerminalEntry, type TerminalPiece, terminalLines, terminalRows, terminalText } from "../domain/Terminal.ts"
import { countLabel, labels } from "../locale/labels.ts"
import { shellLabels } from "../locale/en/shell.ts"
import { CopyButton } from "./CopyButton.ts"
import { EmptyState } from "./EmptyState.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { alpha, type Theme, themed, themeOf } from "./Theme.ts"

export type { TerminalEntry }

const { t } = labels(shellLabels)

// The shell's output on a phone, as in the browser's Terminal (../Shell.ts): each command with its
// prompt, its output in its ANSI colors, and a badge when it exits with an error. Read-only, newest
// at the bottom; long output folds its earlier lines into a count. Copy needs the app's clipboard
// (see CopyButton.ts), so it's off unless asked for.
//
//   Terminal(h, { label: "Terminal", entries: session.terminal, streaming: session.running })

export interface TerminalOptions {
	/** the log's accessible name: "Terminal" */
	readonly label: string
	/** the commands and their output, oldest first */
	readonly entries: ReadonlyArray<TerminalEntry>
	/** "loading" says so; "ready" by default */
	readonly status?: "loading" | "ready" | undefined
	/** what shows before anything has run; "Nothing has run yet" when left out */
	readonly empty?: { readonly title: string; readonly hint?: string } | undefined
	/** lines are still arriving */
	readonly streaming?: boolean | undefined
	/** lines of one command's output shown before the rest fold away; 200 by default */
	readonly maxLines?: number | undefined
	/** a Copy button on each command; off by default, as it needs the app's clipboard */
	readonly copy?: boolean | undefined
	/**
	 * The log is its own scroll, filling its parent: it opens at the newest line, follows new lines
	 * while the reader is there, and draws only the lines near the view, so any length stays light.
	 * Off by default, for a log inside a screen that scrolls.
	 */
	readonly scroll?: boolean | undefined
}

const styles = themed((t) => ({
	log: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, backgroundColor: t.color.raised },
	entry: { gap: t.space.xxs },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	prompt: { ...t.type.code, flex: 1, minWidth: 0, color: t.color.fg },
	cwd: { color: t.color.faint },
	dollar: { color: t.color.muted },
	line: { ...t.type.code, color: t.color.fg },
	err: { color: t.color.danger },
	earlier: { ...t.type.meta, color: t.color.faint },
	cursor: { width: 7, height: 14, backgroundColor: t.color.muted },
	loading: { ...t.type.meta, color: t.color.muted },
	scroll: { flex: 1, borderRadius: t.corner.card, backgroundColor: t.color.raised },
	scrollBody: { padding: t.space.lg },
	entryStart: { paddingTop: t.space.md },
	exitRow: { alignItems: "flex-start", paddingTop: t.space.xxs },
} as const))

const fgOf = (theme: Theme, c: AnsiColor) =>
	({ black: theme.color.faint, gray: theme.color.faint, red: theme.choice.red, green: theme.choice.green, yellow: theme.choice.yellow, blue: theme.choice.blue, magenta: theme.choice.purple, cyan: theme.choice.blue, white: theme.color.fg })[c]

const styleOf = (theme: Theme, style: AnsiStyle, error: boolean) => ({
	...(style.fg !== undefined ? { color: fgOf(theme, style.fg) } : error ? { color: theme.color.danger } : {}),
	...(style.bg !== undefined ? { backgroundColor: alpha(fgOf(theme, style.bg), 0.3) } : {}),
	...(style.bold === true ? { fontWeight: theme.weight.bold } : {}),
	...(style.dim === true ? { opacity: 0.8 } : {}),
	...(style.italic === true ? { fontStyle: "italic" as const } : {}),
	...(style.underline === true ? { textDecorationLine: "underline" as const } : {}),
})

export const Terminal = <M>(h: Native.H<M>, options: TerminalOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	if (options.status === "loading") return h.text.style(s.loading).prop("accessibilityLiveRegion", "polite").children(t(h, "shell.loadingLabel", { label: options.label.toLowerCase() }))
	if (options.entries.length === 0 && options.streaming !== true) return EmptyState(h, options.empty ?? { title: t(h, "shell.nothingHasRunYet") })
	if (options.scroll === true) return scrolling(h, options)
	const maxLines = options.maxLines ?? 200
	return h.view.style(s.log).prop("accessibilityLabel", options.label).prop("accessibilityLiveRegion", "polite").children(
		...options.entries.map((e, i) => {
			const lines = e.output.length === 0 ? [] : terminalLines(e)
			const hidden = Math.max(0, lines.length - maxLines)
			const last = i === options.entries.length - 1
			return h.view.key(e.id).style(s.entry).children(
				(e.command !== undefined || options.copy === true) && h.view.style(s.head).children(
					e.command !== undefined && h.text.style(s.prompt).prop("selectable", true).children(
						e.cwd !== undefined && h.text.style(s.cwd).children(`${e.cwd} `),
						h.text.style(s.dollar).children("$ "),
						e.command,
					),
					options.copy === true && CopyButton(h, { key: `copy-${e.id}`, props: { value: terminalText([e]), label: t(h, "shell.copy") } }),
				),
				hidden > 0 && h.text.style(s.earlier).children(countLabel(h, hidden, "earlierLine")),
				lines.length > hidden && h.text.style(s.line).prop("selectable", true).children(
					...lines.slice(hidden).flatMap((line, li) => [
						...(li > 0 ? ["\n"] : []),
						...line.map((p, j) => (p.error || Object.keys(p.style).length > 0 ? h.text.key(`${li}.${j}`).style(styleOf(theme, p.style, p.error)).children(p.text) : p.text)),
					]),
				),
				e.exitCode === null && last && options.streaming === true && h.view.style(s.cursor),
				e.exitCode !== undefined && e.exitCode !== null && e.exitCode !== 0 && h.view.style({ alignItems: "flex-start" }).children(
					StatusBadge(h, { tone: "danger", label: t(h, "shell.exitedWithExitcode", { exitCode: e.exitCode }) }),
				),
			)
		}),
	)
}

const piece = <M>(h: Native.H<M>, theme: Theme, p: TerminalPiece, key: string) =>
	p.error || Object.keys(p.style).length > 0 ? h.text.key(key).style(styleOf(theme, p.style, p.error)).children(p.text) : p.text

/** The log as its own scroll, one row per line, drawing only the rows near the view. */
const scrolling = <M>(h: Native.H<M>, options: TerminalOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const rows = terminalRows(options.entries, { maxLines: options.maxLines ?? Number.POSITIVE_INFINITY, copy: options.copy === true })
	const keys = rows.map((r) => r.key)
	const lastEntry = options.entries.at(-1)
	const cursor = options.streaming === true && (lastEntry === undefined || lastEntry.exitCode === null)
	return VirtualList(h, {
		key: `terminal:${options.label}`,
		props: { keys, itemSize: 18, initialCount: 40, overscan: 10, followEnd: true, scrollTo: { target: { _tag: "End" } } },
		view: (list) =>
			list.list(h.scroll.style(s.scroll).contentContainerStyle(s.scrollBody).prop("accessibilityLabel", options.label).prop("accessibilityLiveRegion", "polite")).children(
				list.items.map((index) => {
					const row = rows[index]!
					const item = list.item({ element: h.view.key(row.key), index }).style(row.first && index > 0 ? s.entryStart : {})
					switch (row._tag) {
						case "Head": {
							const e = row.entry
							return item.children(h.view.style(s.head).children(
								h.text.style(s.prompt).prop("selectable", true).children(
									...(e.command === undefined ? [] : [e.cwd !== undefined && h.text.style(s.cwd).children(`${e.cwd} `), h.text.style(s.dollar).children("$ "), e.command]),
								),
								options.copy === true && CopyButton(h, { key: `copy-${e.id}`, props: { value: terminalText([e]), label: t(h, "shell.copy") } }),
							))
						}
						case "Earlier":
							return item.children(h.text.style(s.earlier).children(countLabel(h, row.lines.length, "earlierLine")))
						case "Line":
							return item.children(h.text.style(s.line).prop("selectable", true).children(
								...row.line.map((p, j) => piece(h, theme, p, String(j))),
								// an empty line keeps its height
								row.line.length === 0 ? " " : null,
							))
						case "Exit":
							return item.style(s.exitRow).children(StatusBadge(h, { tone: "danger", label: t(h, "shell.exitedWithExitcode", { exitCode: row.code }) }))
					}
				}),
				cursor && h.view.key("cursor").style(s.cursor),
			),
	})
}
