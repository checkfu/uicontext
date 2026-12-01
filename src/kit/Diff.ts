import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { contract } from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"

// K-DIFF: before and after, for text or code. Lines are compared with Myers' algorithm and the words
// inside a changed line with it again, so a one-word edit reads as one word. Removed text is a real
// `<del>`, added text an `<ins>`. Hunks (each change with a few lines around it) are keyed by where
// they start, and can be accepted or rejected one by one where the product has that: the decisions
// are the app's (controlled), and with `final` an agent's decision is consequential.
//
//   Diff(h, { key: "change", props: { id: "step-3", before, after, title: "Step 3: Filter" },
//     onEmit: { Decided: ..., DecidedAll: ... } })
//
// `InlineDiff(h, { before, after })` is the word-level view on its own, for prose (an AI rewrite).

// ---------------------------------------------------------------------------
// The algorithm
// ---------------------------------------------------------------------------

export type Op = "equal" | "insert" | "delete"
export interface Change<T> {
	readonly op: Op
	readonly value: T
}

/** Myers' O(ND) diff over two token lists. Past `limit` edits it gives up and replaces the whole. */
export const diff = <T>(a: ReadonlyArray<T>, b: ReadonlyArray<T>, limit = 4000): ReadonlyArray<Change<T>> => {
	const n = a.length
	const m = b.length
	const max = Math.min(n + m, limit)
	const offset = max + 1
	const v = new Int32Array(2 * max + 3)
	const trace: Array<Int32Array> = []
	let found = false
	for (let d = 0; d <= max && !found; d += 1) {
		trace.push(v.slice())
		for (let k = -d; k <= d; k += 2) {
			let x = k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!) ? v[offset + k + 1]! : v[offset + k - 1]! + 1
			let y = x - k
			while (x < n && y < m && a[x] === b[y]) {
				x += 1
				y += 1
			}
			v[offset + k] = x
			if (x >= n && y >= m) {
				found = true
				break
			}
		}
	}
	if (!found) {
		return [...a.map((value) => ({ op: "delete" as const, value })), ...b.map((value) => ({ op: "insert" as const, value }))]
	}
	trace.push(v.slice())
	// walk back through the saved frontiers
	const out: Array<Change<T>> = []
	let x = n
	let y = m
	for (let d = trace.length - 2; d >= 0; d -= 1) {
		const frontier = trace[d]!
		const k = x - y
		const prevK = k === -d || (k !== d && frontier[offset + k - 1]! < frontier[offset + k + 1]!) ? k + 1 : k - 1
		const prevX = d === 0 ? 0 : frontier[offset + prevK]!
		const prevY = prevX - prevK
		while (x > prevX && y > prevY) {
			x -= 1
			y -= 1
			out.push({ op: "equal", value: a[x]! })
		}
		if (d === 0) break
		if (x === prevX) {
			y -= 1
			out.push({ op: "insert", value: b[y]! })
		} else {
			x -= 1
			out.push({ op: "delete", value: a[x]! })
		}
	}
	while (x > 0 && y > 0) {
		x -= 1
		y -= 1
		out.push({ op: "equal", value: a[x]! })
	}
	return out.reverse()
}

/** Words, the spaces between them and punctuation, as separate tokens. */
export const words = (text: string): ReadonlyArray<string> => text.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? []

/** A word-level diff of two strings, with neighbouring changes of one kind joined. */
export const diffWords = (before: string, after: string): ReadonlyArray<Change<string>> => {
	const out: Array<Change<string>> = []
	for (const change of diff(words(before), words(after))) {
		const last = out.at(-1)
		if (last !== undefined && last.op === change.op) out[out.length - 1] = { op: last.op, value: last.value + change.value }
		else out.push(change)
	}
	return out
}

const splitLines = (text: string): ReadonlyArray<string> => text.match(/[^\n]*\n|[^\n]+$/gu) ?? []

export interface DiffLine {
	readonly op: Op
	readonly text: string
	readonly terminator?: "" | "\n" | "\r\n"
	/** 1-based, in the before text (absent for an added line) */
	readonly before?: number
	/** 1-based, in the after text (absent for a removed line) */
	readonly after?: number
	/** for a changed line paired with its counterpart: the words that changed */
	readonly words?: ReadonlyArray<Change<string>>
}

export interface Hunk {
	/** stable while the texts are: `${beforeStart}-${afterStart}` */
	readonly key: string
	readonly beforeStart: number
	readonly afterStart: number
	readonly lines: ReadonlyArray<DiffLine>
	readonly added: number
	readonly removed: number
}

/** Pairs the removed and added lines of one change so their words can be compared. */
const pairWords = (lines: Array<DiffLine>) => {
	let i = 0
	while (i < lines.length) {
		if (lines[i]!.op !== "delete") {
			i += 1
			continue
		}
		let d = i
		while (d < lines.length && lines[d]!.op === "delete") d += 1
		let e = d
		while (e < lines.length && lines[e]!.op === "insert") e += 1
		const removed = d - i
		const added = e - d
		for (let j = 0; j < Math.min(removed, added); j += 1) {
			const old = lines[i + j]!
			const fresh = lines[d + j]!
			const changes = diffWords(old.text, fresh.text)
			const same = changes.filter((c) => c.op === "equal").reduce((s, c) => s + c.value.length, 0)
			// only when the lines are recognisably the same line
			if (same * 2 >= Math.min(old.text.length, fresh.text.length)) {
				lines[i + j] = { ...old, words: changes.filter((c) => c.op !== "insert") }
				lines[d + j] = { ...fresh, words: changes.filter((c) => c.op !== "delete") }
			}
		}
		i = e
	}
}

/** Every line, numbered, with word changes inside changed lines. */
export const diffLines = (before: string, after: string): ReadonlyArray<DiffLine> => {
	const lines: Array<DiffLine> = []
	let b = 0
	let a = 0
	for (const change of diff(splitLines(before), splitLines(after))) {
		const terminator = change.value.endsWith("\r\n") ? "\r\n" : change.value.endsWith("\n") ? "\n" : ""
		const text = change.value.slice(0, change.value.length - terminator.length)
		if (change.op === "equal") {
			b += 1
			a += 1
			lines.push({ op: "equal", text, terminator, before: b, after: a })
		} else if (change.op === "delete") {
			b += 1
			lines.push({ op: "delete", text, terminator, before: b })
		} else {
			a += 1
			lines.push({ op: "insert", text, terminator, after: a })
		}
	}
	pairWords(lines)
	return lines
}

/** Changes grouped with `context` unchanged lines around each; overlapping ones merge. */
export const hunks = (lines: ReadonlyArray<DiffLine>, context = 3): ReadonlyArray<Hunk> => {
	const out: Array<Hunk> = []
	let i = 0
	while (i < lines.length) {
		if (lines[i]!.op === "equal") {
			i += 1
			continue
		}
		const start = Math.max(0, i - context)
		let end = i
		// extend while another change is within reach
		while (end < lines.length) {
			let next = end
			while (next < lines.length && lines[next]!.op !== "equal") next += 1
			let gap = next
			while (gap < lines.length && lines[gap]!.op === "equal") gap += 1
			if (gap < lines.length && gap - next <= context * 2) end = gap
			else {
				end = Math.min(lines.length, next + context)
				break
			}
		}
		const body = lines.slice(start, end)
		const first = body[0]!
		const beforeStart = first.before ?? (lines.slice(0, start).findLast((l) => l.before !== undefined)?.before ?? 0) + 1
		const afterStart = first.after ?? (lines.slice(0, start).findLast((l) => l.after !== undefined)?.after ?? 0) + 1
		out.push({
			key: `${beforeStart}-${afterStart}`,
			beforeStart,
			afterStart,
			lines: body,
			added: body.filter((l) => l.op === "insert").length,
			removed: body.filter((l) => l.op === "delete").length,
		})
		i = end
	}
	return out
}

export const Decision = Schema.Literals(["accepted", "rejected"])
export type Decision = typeof Decision.Type

/**
 * The text after the decisions: accepted hunks take the new lines, rejected ones keep the old. Hunks
 * with no decision take `undecided` (default: the new lines).
 */
export const applyDecisions = (
	before: string,
	after: string,
	decisions: Readonly<Record<string, Decision>>,
	undecided: Decision = "accepted",
	context = 3,
) => {
	const lines = diffLines(before, after)
	const owner = new Map<DiffLine, string>()
	for (const hunk of hunks(lines, context)) for (const line of hunk.lines) owner.set(line, hunk.key)
	const out: Array<string> = []
	for (const line of lines) {
		const text = line.text + (line.terminator ?? "")
		if (line.op === "equal") {
			out.push(text)
			continue
		}
		const key = owner.get(line)
		const take = (key === undefined ? undefined : decisions[key]) ?? undecided
		if ((line.op === "insert") === (take === "accepted")) out.push(text)
	}
	return out.join("")
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

const styles = stylex.create({
	frame: {
		display: "flex",
		flexDirection: "column",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: radius.lg,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
		overflow: "hidden",
		fontSize: font.sm,
	},
	head: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: 44,
		boxSizing: "border-box",
		paddingBlock: space.sm,
		paddingInline: space.lg,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: color.panel,
	},
	title: {
		margin: 0,
		fontFamily: font.mono,
		fontSize: font.sm,
		fontWeight: 500,
		color: color.fg,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	counts: {
		display: "inline-flex",
		gap: space.sm,
		fontFamily: font.mono,
		fontSize: font.xs,
		fontWeight: 500,
		fontVariantNumeric: "tabular-nums",
	},
	plus: { color: color.success },
	minus: { color: color.danger },
	spacer: { flexGrow: 1 },
	body: { overflowX: "auto" },
	table: { width: "100%", borderCollapse: "collapse", tableLayout: "fixed" },
	mono: { fontFamily: font.mono, fontSize: font.sm, lineHeight: 1.6 },
	prose: { fontFamily: font.sans, fontSize: font.base, lineHeight: 1.6 },
	num: {
		width: 44,
		paddingInline: space.sm,
		textAlign: "end",
		color: `color-mix(in srgb, ${color.faint} 70%, transparent)`,
		userSelect: "none",
		verticalAlign: "top",
		fontFamily: font.mono,
		fontSize: font.xs,
		fontVariantNumeric: "tabular-nums",
		lineHeight: "20.8px",
	},
	sign: { width: 18, textAlign: "center", userSelect: "none", verticalAlign: "top", color: color.faint },
	code: { paddingInlineEnd: space.lg, whiteSpace: "pre-wrap", overflowWrap: "anywhere", verticalAlign: "top" },
	added: { backgroundColor: `color-mix(in srgb, ${color.success} 8%, transparent)` },
	removed: { backgroundColor: `color-mix(in srgb, ${color.danger} 7%, transparent)` },
	addedWord: {
		backgroundColor: `color-mix(in srgb, ${color.success} 22%, transparent)`,
		textDecoration: "none",
		borderRadius: 2,
		color: "inherit",
	},
	removedWord: {
		backgroundColor: `color-mix(in srgb, ${color.danger} 18%, transparent)`,
		textDecorationLine: "line-through",
		textDecorationColor: `color-mix(in srgb, ${color.danger} 60%, transparent)`,
		borderRadius: 2,
		color: "inherit",
	},
	plain: { textDecoration: "none", color: "inherit", backgroundColor: "transparent" },
	colNum: { width: 48 },
	colSign: { width: 20 },
	hunkCell: {
		padding: 0,
		borderBlockWidth: 1,
		borderBlockStyle: "solid",
		borderBlockColor: color.line,
	},
	hunkHead: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minHeight: 36,
		boxSizing: "border-box",
		paddingBlock: space.xs,
		paddingInline: space.lg,
		backgroundColor: color.raised,
		color: color.faint,
		fontFamily: font.mono,
		fontSize: font.xs,
	},
	decided: { fontFamily: font.sans, fontWeight: 500 },
	accepted: { color: color.success },
	rejected: { color: color.muted },
	dim: { opacity: 0.45 },
	gap: {
		paddingBlock: space.sm,
		paddingInline: space.lg,
		color: color.faint,
		fontSize: font.xs,
		backgroundColor: color.raised,
	},
	more: {
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": color.fg },
		fontFamily: "inherit",
		fontSize: "inherit",
		fontWeight: 500,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		transitionProperty: "color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	same: { padding: space.lg, color: color.faint },
	inline: { whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.6 },
	srOnly: {
		position: "absolute",
		width: 1,
		height: 1,
		overflow: "hidden",
		clipPath: "inset(50%)",
		whiteSpace: "nowrap",
	},
	splitCell: { width: "50%" },
	empty: { backgroundColor: color.raised },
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
export const InlineDiff = <M>(h: Html.H<M>, options: { readonly before: string; readonly after: string; readonly label?: string }) =>
	h.div
		.attrs({ "aria-label": options.label ?? "Changes", ...sx(styles.inline) })
		.children(...wordsView(h, diffWords(options.before, options.after)))

const lineText = <M>(h: Html.H<M>, line: DiffLine) => {
	const content = line.words === undefined ? [line.text === "" ? " " : line.text] : wordsView(h, line.words)
	const annotation = line.terminator === "" && h.small.children(" No newline at end of file")
	if (line.op === "insert") return h.span.children(h.ins.attrs(sx(styles.plain)).children(...content), annotation)
	if (line.op === "delete") return h.span.children(h.del.attrs(sx(styles.plain)).children(...content), annotation)
	return h.span.children(...content)
}

// ---------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------

export const DiffProps = Schema.Struct({
	agentId: Schema.optional(Schema.String),
	id: Schema.String,
	before: Schema.String,
	after: Schema.String,
	/** the file, step or field this changes */
	title: Schema.optional(Schema.String),
	/** code (monospace, line numbers) or text (prose, no numbers) */
	kind: Schema.optional(Schema.Literals(["code", "text"])),
	layout: Schema.optional(Schema.Literals(["unified", "split"])),
	/** unchanged lines shown around each change */
	context: Schema.optional(Schema.Number),
	/** offers accept and reject per hunk and for all */
	perHunk: Schema.optional(Schema.Boolean),
	/** each hunk's decision, by key (controlled) */
	decisions: Schema.optional(Schema.Record(Schema.String, Decision)),
	/** decisions apply for real (a publish, a commit): an agent's are consequential */
	final: Schema.optional(Schema.Boolean),
	/** the change is no longer current: decisions are closed */
	stale: Schema.optional(Schema.Boolean),
})
export type DiffProps = typeof DiffProps.Type

const DiffModel = Schema.Struct({ expanded: Schema.Array(Schema.Number) })
type DiffModel = typeof DiffModel.Type

export const DiffMessage = UiSchema.TaggedEnum({
	ClickedAccept: { hunk: Schema.String },
	ClickedReject: { hunk: Schema.String },
	ClickedAcceptAll: {},
	ClickedRejectAll: {},
	ClickedExpand: { gap: Schema.Number },
})

export const DiffEvents = UiSchema.TaggedEnum({
	Decided: { id: Schema.String, hunk: Schema.String, decision: Decision },
	DecidedAll: { id: Schema.String, decision: Decision },
})

const computed = (props: DiffProps) => {
	const lines = diffLines(props.before, props.after)
	return { lines, hunks: hunks(lines, props.context ?? 3) }
}

const open = (props: DiffProps) => props.perHunk === true && props.stale !== true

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
			stale: props.stale === true,
		}),
	},
	choices: (_model, props) => computed(props).hunks.map((h) => ({ value: h.key, label: `+${h.added} -${h.removed} at line ${h.afterStart}` })),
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
	choices: (_model, props) => computed(props).hunks.map((h) => ({ value: h.key, label: `+${h.added} -${h.removed} at line ${h.afterStart}` })),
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

export const Diff = Html.component({
	name: "Diff",
	props: DiffProps,
	model: DiffModel,
	message: DiffMessage,
	events: DiffEvents,
}).make({
	init: () => ({ expanded: [] }),
	subscriptions: ($) => [$.props.final === true ? FinalDiffAgent($) : DiffAgent($)],
	update: {
		ClickedAccept: ($, { hunk }) =>
			open($.props) && computed($.props).hunks.some((h) => h.key === hunk)
				? $.emit(DiffEvents.Decided({ id: $.props.id, hunk, decision: "accepted" }))
				: $.model,
		ClickedReject: ($, { hunk }) =>
			open($.props) && computed($.props).hunks.some((h) => h.key === hunk)
				? $.emit(DiffEvents.Decided({ id: $.props.id, hunk, decision: "rejected" }))
				: $.model,
		ClickedAcceptAll: ($) => (open($.props) ? $.emit(DiffEvents.DecidedAll({ id: $.props.id, decision: "accepted" })) : $.model),
		ClickedRejectAll: ($) => (open($.props) ? $.emit(DiffEvents.DecidedAll({ id: $.props.id, decision: "rejected" })) : $.model),
		ClickedExpand: ($, { gap }) => $.evolve({ expanded: (e) => [...e, gap] }),
	},
	view: (h, model) => {
		const p = h.props
		const code = p.kind !== "text"
		const split = p.layout === "split"
		const { lines, hunks: all } = computed(p)
		const added = lines.filter((l) => l.op === "insert").length
		const removed = lines.filter((l) => l.op === "delete").length
		const decisions = p.decisions ?? {}
		const small = { size: "sm" as const }
		const cols = code ? 4 : 2

		const unifiedRow = (line: DiffLine, dim: boolean, key: string) =>
			h.tr
				.key(key)
				.attrs(sx(line.op === "insert" && styles.added, line.op === "delete" && styles.removed, dim && styles.dim))
				.children(
					code && h.td.attrs(sx(styles.num)).children(line.before === undefined ? "" : String(line.before)),
					code && h.td.attrs(sx(styles.num)).children(line.after === undefined ? "" : String(line.after)),
					h.td
						.attrs({ "aria-hidden": "true", ...sx(styles.sign, line.op === "insert" && styles.plus, line.op === "delete" && styles.minus) })
						.children(line.op === "insert" ? "+" : line.op === "delete" ? "−" : ""),
					h.td.attrs(sx(styles.code)).children(lineText(h, line)),
				)

		// split: removed lines on the left, added on the right, paired in order
		const splitRows = (body: ReadonlyArray<DiffLine>, dim: boolean, prefix: string) => {
			const rows: Array<readonly [DiffLine | null, DiffLine | null]> = []
			let i = 0
			while (i < body.length) {
				const line = body[i]!
				if (line.op === "equal") {
					rows.push([line, line])
					i += 1
					continue
				}
				const dels: Array<DiffLine> = []
				const ins: Array<DiffLine> = []
				while (i < body.length && body[i]!.op === "delete") dels.push(body[i++]!)
				while (i < body.length && body[i]!.op === "insert") ins.push(body[i++]!)
				for (let j = 0; j < Math.max(dels.length, ins.length); j += 1) rows.push([dels[j] ?? null, ins[j] ?? null])
			}
			const side = (line: DiffLine | null, which: "before" | "after") => [
				code && h.td.attrs(sx(styles.num, line === null && styles.empty)).children(line?.[which] === undefined ? "" : String(line[which])),
				h.td
					.attrs(
						sx(
							styles.code,
							styles.splitCell,
							line === null && styles.empty,
							line?.op === "insert" && styles.added,
							line?.op === "delete" && styles.removed,
						),
					)
					.children(line === null ? "" : lineText(h, line)),
			]
			return rows.map(([left, right], j) =>
				h.tr
					.key(`${prefix}:${j}`)
					.attrs(sx(dim && styles.dim))
					.children(...side(left, "before"), ...side(right, "after")),
			)
		}

		const hunkHeader = (hunk: Hunk) => {
			const decision = decisions[hunk.key]
			return h.tr.key(`head:${hunk.key}`).children(
				h.td.attrs({ colspan: String(cols), ...sx(styles.hunkCell) }).children(
					h.div.attrs(sx(styles.hunkHead)).children(
					h.span.children(`@@ −${hunk.beforeStart} +${hunk.afterStart} @@`),
					h.span.attrs(sx(styles.spacer)),
					decision !== undefined &&
						h.span
							.attrs({ role: "status", ...sx(styles.decided, decision === "accepted" ? styles.accepted : styles.rejected) })
							.children(decision === "accepted" ? "✓ Accepted" : "Rejected"),
					open(p) &&
						h.button
							.attrs({ type: "button", "aria-label": `Reject the change at line ${hunk.afterStart}`, ...sx(...buttonStyle({ ...small, emphasis: "ghost" })) })
							.disabled(decision === "rejected")
							.on("click", DiffMessage.ClickedReject({ hunk: hunk.key }))
							.children("Reject"),
					open(p) &&
						h.button
							.attrs({
								type: "button",
								"aria-label": `Accept the change at line ${hunk.afterStart}`,
								...sx(...buttonStyle({ ...small, tone: "success", emphasis: "soft" })),
							})
							.disabled(decision === "accepted")
							.on("click", DiffMessage.ClickedAccept({ hunk: hunk.key }))
							.children("Accept"),
					),
				),
			)
		}

		// unchanged stretches between hunks fold, and open on request
		const rows: Array<ReturnType<typeof unifiedRow>> = []
		let cursor = 0
		const lineIndex = new Map(lines.map((l, i) => [l, i]))
		all.forEach((hunk, n) => {
			const start = lineIndex.get(hunk.lines[0]!) ?? 0
			if (start > cursor) {
				const hidden = lines.slice(cursor, start)
				if (model.expanded.includes(n)) rows.push(...(split ? splitRows(hidden, false, `gap${n}`) : hidden.map((l, j) => unifiedRow(l, false, `gap${n}:${j}`))))
				else {
					rows.push(
						h.tr.key(`gap:${n}`).children(
							h.td
								.attrs({ colspan: String(cols), ...sx(styles.gap) })
								.children(
									h.button
										.attrs({ type: "button", ...sx(styles.more) })
										.on("click", DiffMessage.ClickedExpand({ gap: n }))
										.children(`Show ${hidden.length} unchanged ${hidden.length === 1 ? "line" : "lines"}`),
								),
						),
					)
				}
			}
			const dim = decisions[hunk.key] === "rejected"
			if (p.perHunk === true || all.length > 1) rows.push(hunkHeader(hunk))
			rows.push(...(split ? splitRows(hunk.lines, dim, hunk.key) : hunk.lines.map((l, j) => unifiedRow(l, dim, `${hunk.key}:${j}`))))
			cursor = start + hunk.lines.length
		})
		const tail = lines.length - cursor
		if (all.length > 0 && tail > 0) {
			const last = all.length
			if (model.expanded.includes(last)) {
				const hidden = lines.slice(cursor)
				rows.push(...(split ? splitRows(hidden, false, "tail") : hidden.map((l, j) => unifiedRow(l, false, `tail:${j}`))))
			} else {
				rows.push(
					h.tr.key("gap:tail").children(
						h.td
							.attrs({ colspan: String(cols), ...sx(styles.gap) })
							.children(
								h.button
									.attrs({ type: "button", ...sx(styles.more) })
									.on("click", DiffMessage.ClickedExpand({ gap: last }))
									.children(`Show ${tail} unchanged ${tail === 1 ? "line" : "lines"}`),
							),
					),
				)
			}
		}

		return h.section.attrs({ "aria-label": p.title ?? "Changes", ...sx(styles.frame) }).children(
			h.header.attrs(sx(styles.head)).children(
				p.title !== undefined && h.h3.attrs(sx(styles.title)).children(p.title),
				h.span
					.attrs(sx(styles.counts))
					.children(
						h.span.attrs({ "aria-label": `${added} added`, ...sx(styles.plus) }).children(`+${added}`),
						h.span.attrs({ "aria-label": `${removed} removed`, ...sx(styles.minus) }).children(`−${removed}`),
					),
				p.stale === true && h.span.attrs(sx(styles.minus)).children("No longer current"),
				h.span.attrs(sx(styles.spacer)),
				open(p) &&
					all.length > 1 &&
					h.button
						.attrs({ type: "button", ...sx(...buttonStyle({ ...small, emphasis: "ghost" })) })
						.on("click", DiffMessage.ClickedRejectAll())
						.children("Reject all"),
				open(p) &&
					all.length > 1 &&
					h.button
						.attrs({ type: "button", ...sx(...buttonStyle({ ...small, tone: "success", emphasis: "soft" })) })
						.on("click", DiffMessage.ClickedAcceptAll())
						.children("Accept all"),
			),
			all.length === 0
				? h.p.attrs(sx(styles.same)).children("No changes.")
				: h.div.attrs(sx(styles.body)).children(
						h.table
							.attrs(sx(styles.table, code ? styles.mono : styles.prose))
							.children(
								h.colgroup.children(
									...(split
										? [code && h.col.attrs(sx(styles.colNum)), h.col, code && h.col.attrs(sx(styles.colNum)), h.col]
										: [code && h.col.attrs(sx(styles.colNum)), code && h.col.attrs(sx(styles.colNum)), h.col.attrs(sx(styles.colSign)), h.col]),
								),
								h.tbody.children(...rows),
							),
					),
		)
	},
})
