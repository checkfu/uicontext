import { Schema } from "effect"

// A command run in a terminal and what it printed, with no host.

export const TerminalEntry = /* @__PURE__ */ Schema.Struct({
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

// ANSI: commands color their output with SGR escapes (`\x1b[31m`). The terminal reads the common
// ones (16 colors, 256 and true colors folded to the nearest of those, bold, dim, italic, underline,
// inverse) and drops every other escape (cursor moves, titles, links), so nothing raw shows. A `\r`
// that isn't part of `\r\n` returns to the start of the line, as a progress bar expects: only what
// follows the last one shows.

export type AnsiColor = "black" | "red" | "green" | "yellow" | "blue" | "magenta" | "cyan" | "white" | "gray"

export interface AnsiStyle {
	readonly fg?: AnsiColor | undefined
	readonly bg?: AnsiColor | undefined
	readonly bold?: boolean | undefined
	readonly dim?: boolean | undefined
	readonly italic?: boolean | undefined
	readonly underline?: boolean | undefined
}

export interface AnsiSegment {
	readonly text: string
	readonly style: AnsiStyle
}

const basic: ReadonlyArray<AnsiColor> = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white"]
// bright black is the gray most tools use for secondary text
const bright: ReadonlyArray<AnsiColor> = ["gray", "red", "green", "yellow", "blue", "magenta", "cyan", "white"]

/** A 24-bit color as the nearest of the eight basic ones. */
const nearest = (r: number, g: number, b: number): AnsiColor => {
	const max = Math.max(r, g, b)
	const min = Math.min(r, g, b)
	if (max - min < 40) return max < 60 ? "black" : max > 200 ? "white" : "gray"
	const bit = (v: number) => (v >= (max + min) / 2 ? 1 : 0)
	return basic[bit(r) + bit(g) * 2 + bit(b) * 4] ?? "white"
}

/** A 256-color index as the nearest of the basic colors. */
const indexed = (n: number): AnsiColor => {
	if (n < 8) return basic[n] ?? "white"
	if (n < 16) return bright[n - 8] ?? "white"
	if (n >= 232) return n < 238 ? "black" : n < 250 ? "gray" : "white"
	const c = n - 16
	const level = (v: number) => (v === 0 ? 0 : 55 + v * 40)
	return nearest(level(Math.floor(c / 36)), level(Math.floor(c / 6) % 6), level(c % 6))
}

const applySgr = (style: AnsiStyle, codes: ReadonlyArray<number>): AnsiStyle => {
	let next: AnsiStyle = style
	for (let i = 0; i < codes.length; i++) {
		const code = codes[i] ?? 0
		if (code === 0) next = {}
		else if (code === 1) next = { ...next, bold: true }
		else if (code === 2) next = { ...next, dim: true }
		else if (code === 3) next = { ...next, italic: true }
		else if (code === 4) next = { ...next, underline: true }
		else if (code === 22) next = { ...next, bold: false, dim: false }
		else if (code === 23) next = { ...next, italic: false }
		else if (code === 24) next = { ...next, underline: false }
		else if (code >= 30 && code <= 37) next = { ...next, fg: basic[code - 30] }
		else if (code >= 90 && code <= 97) next = { ...next, fg: bright[code - 90] }
		else if (code >= 40 && code <= 47) next = { ...next, bg: basic[code - 40] }
		else if (code >= 100 && code <= 107) next = { ...next, bg: bright[code - 100] }
		else if (code === 39) next = { ...next, fg: undefined }
		else if (code === 49) next = { ...next, bg: undefined }
		else if (code === 38 || code === 48) {
			const mode = codes[i + 1]
			const color =
				mode === 5 ? indexed(codes[i + 2] ?? 0) : mode === 2 ? nearest(codes[i + 2] ?? 0, codes[i + 3] ?? 0, codes[i + 4] ?? 0) : undefined
			i += mode === 5 ? 2 : mode === 2 ? 4 : 0
			next = code === 38 ? { ...next, fg: color } : { ...next, bg: color }
		}
	}
	return next
}

// SGR, any other CSI sequence, OSC (ended by BEL or ST), or a lone two-character escape
const escapes = /\x1b\[([0-9;?]*)([@-~])|\x1b\][\s\S]*?(?:\x07|\x1b\\)|\x1b[@-Z\\-_]|\x1b\[[0-9;?]*$|\x1b\][^\x07]*$/g

/** Keeps what follows the last carriage return on each line, as a terminal would show it. */
const overwrite = (text: string) =>
	text.includes("\r")
		? text
				.replaceAll("\r\n", "\n")
				.split("\n")
				.map((line) => {
					const parts = line.split("\r")
					return parts.findLast((part) => part.length > 0) ?? ""
				})
				.join("\n")
		: text

/**
 * Output with ANSI escapes as styled segments. Pass the style the previous chunk ended in, so a color
 * set in one chunk carries into the next; `style` is where this one ends.
 */
export const parseAnsi = (
	text: string,
	from: AnsiStyle = {},
): { readonly segments: ReadonlyArray<AnsiSegment>; readonly style: AnsiStyle } => {
	const source = overwrite(text)
	const segments: Array<AnsiSegment> = []
	let style = from
	let last = 0
	const push = (end: number) => {
		if (end > last) segments.push({ text: source.slice(last, end), style })
	}
	for (const match of source.matchAll(escapes)) {
		push(match.index)
		last = match.index + match[0].length
		if (match[2] === "m") {
			const codes = (match[1] ?? "").split(";").map((c) => (c === "" ? 0 : Number(c)))
			style = applySgr(style, codes)
		}
	}
	push(source.length)
	return { segments, style }
}

/** Output as plain text, every escape removed: for copying and for counting lines. */
export const stripAnsi = (text: string): string => parseAnsi(text).segments.map((s) => s.text).join("")

/** What an entry looks like on the clipboard: its prompt line, then its output, with no escapes. */
export const terminalText = (entries: ReadonlyArray<TerminalEntry>): string =>
	entries
		.map((e) =>
			[
				e.command === undefined ? undefined : `${e.cwd === undefined ? "" : `${e.cwd} `}$ ${e.command}`,
				e.output.length === 0 ? undefined : stripAnsi(e.output.map((o) => o.text).join("")).replace(/\n$/, ""),
			]
				.filter((part) => part !== undefined)
				.join("\n"),
		)
		.join("\n\n")

/** A run of one line's text in one style; `error` marks standard error. */
export interface TerminalPiece {
	readonly text: string
	readonly style: AnsiStyle
	readonly error: boolean
}
export type TerminalLine = ReadonlyArray<TerminalPiece>

// Parsing is the expensive part of a long log, and a view runs often: keep each entry's lines for as
// long as its output is the same array. A running command's output is a new array each time it grows.
const parsed = new WeakMap<TerminalEntry["output"], ReadonlyArray<TerminalLine>>()

/** An entry's output as lines of styled pieces, the style carried across chunks. */
export const terminalLines = (entry: TerminalEntry): ReadonlyArray<TerminalLine> => {
	const known = parsed.get(entry.output)
	if (known !== undefined) return known
	const lines: Array<Array<TerminalPiece>> = [[]]
	let style: AnsiStyle = {}
	for (const chunk of entry.output) {
		const result = parseAnsi(chunk.text, style)
		style = result.style
		for (const segment of result.segments) {
			segment.text.split("\n").forEach((part, i) => {
				if (i > 0) lines.push([])
				if (part.length > 0) lines.at(-1)?.push({ text: part, style: segment.style, error: chunk.error === true })
			})
		}
	}
	// a trailing newline ends the last line; it doesn't start an empty one
	if (lines.length > 1 && lines.at(-1)?.length === 0) lines.pop()
	parsed.set(entry.output, lines)
	return lines
}

/**
 * One row of a terminal drawn as a list: a command's prompt, the fold of its earliest lines, one line,
 * or its exit. `first` marks the row that starts an entry. A long log draws only the rows near the view.
 */
export type TerminalRow =
	| { readonly _tag: "Head"; readonly key: string; readonly entry: TerminalEntry; readonly first: boolean }
	| { readonly _tag: "Earlier"; readonly key: string; readonly entry: TerminalEntry; readonly lines: ReadonlyArray<TerminalLine>; readonly first: boolean }
	| { readonly _tag: "Line"; readonly key: string; readonly line: TerminalLine; readonly first: boolean }
	| { readonly _tag: "Exit"; readonly key: string; readonly code: number; readonly first: boolean }

/**
 * The rows of a log: each entry's prompt (or, with `copy`, a row for the copy button of output with no
 * command), its lines before the last `maxLines` folded into one, the rest one row each, and a row for
 * a failed exit.
 */
export const terminalRows = (entries: ReadonlyArray<TerminalEntry>, options: { readonly maxLines: number; readonly copy: boolean }): ReadonlyArray<TerminalRow> => {
	const rows: Array<TerminalRow> = []
	for (const e of entries) {
		const lines = e.output.length === 0 ? [] : terminalLines(e)
		const hidden = Math.max(0, lines.length - options.maxLines)
		const head = e.command !== undefined || (options.copy && lines.length > 0)
		const start = rows.length
		if (head) rows.push({ _tag: "Head", key: `${e.id}:$`, entry: e, first: false })
		if (hidden > 0) rows.push({ _tag: "Earlier", key: `${e.id}:earlier`, entry: e, lines: lines.slice(0, hidden), first: false })
		for (let i = hidden; i < lines.length; i++) rows.push({ _tag: "Line", key: `${e.id}:${i}`, line: lines[i]!, first: false })
		if (e.exitCode !== undefined && e.exitCode !== null && e.exitCode !== 0) rows.push({ _tag: "Exit", key: `${e.id}:exit`, code: e.exitCode, first: false })
		if (rows.length > start) rows[start] = { ...rows[start]!, first: true }
	}
	return rows
}
