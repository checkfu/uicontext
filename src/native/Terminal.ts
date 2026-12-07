import type * as Native from "@effect/ui-native/Native"
import { type AnsiColor, type AnsiStyle, parseAnsi, type TerminalEntry, terminalText } from "../domain/Terminal.ts"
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
	readonly status?: "loading" | "ready"
	/** what shows before anything has run; "Nothing has run yet" when left out */
	readonly empty?: { readonly title: string; readonly hint?: string }
	/** lines are still arriving */
	readonly streaming?: boolean
	/** lines of one command's output shown before the rest fold away; 200 by default */
	readonly maxLines?: number
	/** a Copy button on each command; off by default, as it needs the app's clipboard */
	readonly copy?: boolean
}

const styles = themed((t) => ({
	log: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, backgroundColor: t.color.raised },
	entry: { gap: 2 },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	prompt: { ...t.type.code, flex: 1, minWidth: 0, color: t.color.fg },
	cwd: { color: t.color.faint },
	dollar: { color: t.color.muted },
	line: { ...t.type.code, color: t.color.fg },
	err: { color: t.color.danger },
	earlier: { ...t.type.meta, color: t.color.faint },
	cursor: { width: 7, height: 14, backgroundColor: t.color.muted },
	loading: { ...t.type.meta, color: t.color.muted },
} as const))

const fgOf = (theme: Theme, c: AnsiColor) =>
	({ black: theme.color.faint, gray: theme.color.faint, red: theme.choice.red, green: theme.choice.green, yellow: theme.choice.yellow, blue: theme.choice.blue, magenta: theme.choice.purple, cyan: theme.choice.blue, white: theme.color.fg })[c]

const styleOf = (theme: Theme, style: AnsiStyle, error: boolean) => ({
	...(style.fg !== undefined ? { color: fgOf(theme, style.fg) } : error ? { color: theme.color.danger } : {}),
	...(style.bg !== undefined ? { backgroundColor: alpha(fgOf(theme, style.bg), 0.3) } : {}),
	...(style.bold === true ? { fontWeight: "700" as const } : {}),
	...(style.dim === true ? { opacity: 0.8 } : {}),
	...(style.italic === true ? { fontStyle: "italic" as const } : {}),
	...(style.underline === true ? { textDecorationLine: "underline" as const } : {}),
})

type Piece = { readonly text: string; readonly style: AnsiStyle; readonly error: boolean }

/** An entry's output as lines of styled pieces, the style carried across chunks. */
const linesOf = (entry: TerminalEntry) => {
	const lines: Array<Array<Piece>> = [[]]
	let style: AnsiStyle = {}
	for (const chunk of entry.output) {
		const parsed = parseAnsi(chunk.text, style)
		style = parsed.style
		for (const segment of parsed.segments) {
			segment.text.split("\n").forEach((part, i) => {
				if (i > 0) lines.push([])
				if (part.length > 0) lines.at(-1)?.push({ text: part, style: segment.style, error: chunk.error === true })
			})
		}
	}
	if (lines.length > 1 && lines.at(-1)?.length === 0) lines.pop()
	return lines
}

export const Terminal = <M>(h: Native.H<M>, options: TerminalOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	if (options.status === "loading") return h.text.style(s.loading).prop("accessibilityLiveRegion", "polite").children(t(h, "shell.loadingLabel", { label: options.label.toLowerCase() }))
	if (options.entries.length === 0 && options.streaming !== true) return EmptyState(h, options.empty ?? { title: t(h, "shell.nothingHasRunYet") })
	const maxLines = options.maxLines ?? 200
	return h.view.style(s.log).prop("accessibilityLabel", options.label).prop("accessibilityLiveRegion", "polite").children(
		...options.entries.map((e, i) => {
			const lines = e.output.length === 0 ? [] : linesOf(e)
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
