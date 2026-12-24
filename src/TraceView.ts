import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { inlineKey, direction, mirrorInRtl } from "./Direction.ts"
import { formatNumber } from "./domain/Format.ts"
import { iconStroke } from "./IconStroke.ts"
import { sx, visuallyHidden } from "./Sx.ts"
import { EmptyState } from "./EmptyState.ts"
import { tint } from "./tints.stylex.ts"
import { choice, color, corner, density, font, leading, motion, space, stroke, weight, family } from "./tokens.stylex.ts"
import { treeKey, visibleRows, type TreeNode } from "./TreeView.ts"
import { Typeahead } from "./Typeahead.core.ts"
import { countLabel, labels, localeOf, localeSource } from "./Locale.ts"
import { traceViewLabels } from "./locale/en/traceView.ts"
import { EnterNew } from "./EnterNew.ts"

const { t, tParts } = labels(traceViewLabels)

// TraceView: where an agent's run, a request or a job spent its time, as a waterfall: each step
// (a model call, a tool, a search, a query) is a row named in a tree, with a bar that starts when
// it started and is as long as it took. Errors are red down to the step that failed, and the slow
// step stands out by its length. Choosing a row opens its details below: when it ran, how long,
// its tokens, its attributes, and its input and output.
//
//   TraceView(h, { props: { label: "Run 4821", spans: run.spans } })
//
// It's a tree for the keyboard: Up and Down move, Right opens or steps in, Left closes or steps out
// (both follow reading direction), Enter shows a row's details. The time axis runs in reading
// direction too. Times are milliseconds from the trace's start, so a trace from any clock fits.

export const SpanKind = /* @__PURE__ */ Schema.Literals(["agent", "llm", "tool", "retrieval", "http", "db"])
export type SpanKind = typeof SpanKind.Type

export const Span = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the step it ran inside, or null for the top */
	parent: Schema.NullOr(Schema.String),
	/** "search_docs", "model call", "GET /v1/issues" */
	name: Schema.String,
	kind: SpanKind,
	/** when it started, in ms from the trace's start */
	start: Schema.Number,
	/** how long it took, in ms */
	duration: Schema.Number,
	status: Schema.optional(Schema.Literals(["ok", "error"])),
	/** why it failed */
	error: Schema.optional(Schema.String),
	/** tokens in and out, for a model call */
	tokens: Schema.optional(Schema.Struct({ input: Schema.Number, output: Schema.Number })),
	/** anything else worth reading: the model, the URL, the rows returned */
	attributes: Schema.optional(Schema.Record(Schema.String, Schema.String)),
	input: Schema.optional(Schema.String),
	output: Schema.optional(Schema.String),
})
export type Span = typeof Span.Type

export const TraceViewProps = /* @__PURE__ */ Schema.Struct({
	/** What the trace is, for screen readers: "Run 4821". */
	label: Schema.String,
	spans: Schema.Array(Span),
	/** How many levels start open; all by default. */
	depth: Schema.optional(Schema.Number),
	/** For the numbers; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type TraceViewProps = typeof TraceViewProps.Type

const TraceViewMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedRow: { id: Schema.String },
	ClickedToggle: { id: Schema.String },
	FocusedRow: { id: Schema.String },
	PressedKey: { id: Schema.String, key: Schema.String },
	PausedTyping: {},
})

/** "840 ms", "1.24 s", "2m 05s": a span's length, as short as reads clearly. */
export const formatDuration = (ms: number, locale?: string): string => {
	if (ms < 1) return `${formatNumber(Math.round(ms * 100) / 100, locale)} ms`
	if (ms < 1000) return `${formatNumber(Math.round(ms), locale)} ms`
	if (ms < 60_000) return `${formatNumber(ms / 1000, locale, { maximumFractionDigits: ms < 10_000 ? 2 : 1 })} s`
	const minutes = Math.floor(ms / 60_000)
	return `${minutes}m ${String(Math.round((ms % 60_000) / 1000)).padStart(2, "0")}s`
}

/** Where the axis's lines go: a round step that gives four to eight of them across `total`. */
export const axisTicks = (total: number): ReadonlyArray<number> => {
	if (total <= 0) return [0]
	const rough = total / 5
	const power = 10 ** Math.floor(Math.log10(rough))
	const step = [1, 2, 5, 10].map((m) => m * power).find((s) => total / s <= 8) ?? 10 * power
	const out: Array<number> = []
	for (let t = 0; t <= total + 1e-9; t += step) out.push(Math.round(t * 1000) / 1000)
	return out
}

/** The trace's end, and for each span, whether it or anything inside it failed. */
export const traceSummary = (spans: ReadonlyArray<Span>) => {
	const end = spans.reduce((max, s) => Math.max(max, s.start + s.duration), 0)
	const parents = new Map(spans.map((s) => [s.id, s.parent]))
	const failing = new Set<string>()
	for (const s of spans) {
		if (s.status !== "error") continue
		for (let at: string | null | undefined = s.id; at !== null && at !== undefined; at = parents.get(at)) failing.add(at)
	}
	const tokens = spans.reduce((sum, s) => sum + (s.tokens === undefined ? 0 : s.tokens.input + s.tokens.output), 0)
	return { end, failing, tokens, errors: spans.filter((s) => s.status === "error").length }
}

const kindNames: Record<SpanKind, string> = { agent: "Agent", llm: "Model", tool: "Tool", retrieval: "Search", http: "HTTP", db: "Database" }

const grow = stylex.keyframes({ from: { transform: "scaleX(0)" } })

const values = stylex.create({
	at: (start: string) => ({ insetInlineStart: start }),
	span: (start: string, size: string) => ({ insetInlineStart: start, inlineSize: size }),
	indent: (padding: string) => ({ paddingInlineStart: padding }),
})

const styles = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.md, minInlineSize: 0, containerType: "inline-size", inlineSize: "100%" },
	head: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.lg, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	headStrong: { color: color.fg, fontWeight: weight.semibold },
	headError: { color: color.danger, fontWeight: weight.medium },
	legend: { display: "flex", flexWrap: "wrap", gap: space.md, marginInlineStart: "auto", fontSize: font.xs },
	legendItem: { display: "inline-flex", alignItems: "center", gap: space.xs },
	swatch: { inlineSize: 8, blockSize: 8, borderRadius: `calc(${corner.tag} / 2)` },
	frame: {
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		overflowX: "auto",
		overscrollBehavior: "contain",
	},
	grid: { minInlineSize: 560 },
	axis: {
		display: "grid",
		gridTemplateColumns: "minmax(11rem, 2fr) 3fr",
		blockSize: 28,
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
		fontSize: font.xs,
		color: color.muted,
		fontVariantNumeric: "tabular-nums",
	},
	axisName: { display: "flex", alignItems: "center", paddingInline: space.md, fontWeight: weight.medium },
	// room past the end for the last bar's duration, so a label never covers a name
	axisTrack: { position: "relative", marginInlineStart: space.md, marginInlineEnd: "4.5rem" },
	tick: { position: "absolute", insetBlock: 0, display: "flex", alignItems: "center", whiteSpace: "nowrap", transform: "translateX(-50%)" },
	tickFirst: { transform: "none" },
	tickLast: { transform: "translateX(-100%)" },
	tree: { margin: 0, padding: 0, paddingBlock: space.xs, listStyle: "none" },
	row: {
		display: "grid",
		gridTemplateColumns: "minmax(11rem, 2fr) 3fr",
		alignItems: "center",
		minBlockSize: { default: `calc(${density.row} - 6px)`, "@media (pointer: coarse)": 44 },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": "2px solid transparent" }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		backgroundColor: {
			default: "transparent",
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([aria-selected=true])": tint.accentWash,
		},
		boxShadow: { default: "none", ":focus-visible": `inset 0 0 0 ${stroke.focus} ${color.focusRing}` },
	},
	name: { display: "flex", alignItems: "center", gap: space.xs, minInlineSize: 0, paddingInlineEnd: space.sm, fontSize: font.sm },
	chevron: {
		display: "inline-grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: 16,
		blockSize: 16,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: "transparent",
		color: color.muted,
		cursor: "pointer",
	},
	chevronIcon: {
		inlineSize: 10,
		blockSize: 10,
		transform: { default: "rotate(0deg)", ":is([aria-expanded=true] *)": "rotate(90deg)" },
		transitionProperty: "transform",
		transitionDuration: motion.fast,
	},
	kindDot: { flexShrink: 0, inlineSize: 8, blockSize: 8, borderRadius: corner.pill },
	label: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.fg },
	failed: { color: color.danger },
	track: { position: "relative", blockSize: "100%", marginInlineStart: space.md, marginInlineEnd: "4.5rem" },
	gridline: { position: "absolute", insetBlock: 0, inlineSize: 1, backgroundColor: color.line },
	bar: {
		position: "absolute",
		insetBlockStart: "50%",
		blockSize: 12,
		minInlineSize: 2,
		marginBlockStart: `calc(-1 * ${space.sm})`,
		borderRadius: `calc(${corner.tag} / 2)`,
		transformOrigin: "left",
		animationName: { default: grow, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: motion.slow,
		animationTimingFunction: motion.easeOut,
	},
	barError: { backgroundColor: color.danger },
	duration: { position: "absolute", insetBlockStart: "50%", transform: "translateY(-50%)", paddingInline: space.xs, fontSize: font.xs, color: color.muted, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	// one hue a kind, from the palette people pick labels from; red is kept for failures
	agent: { backgroundColor: choice.gray },
	llm: { backgroundColor: choice.purple },
	tool: { backgroundColor: choice.blue },
	retrieval: { backgroundColor: choice.green },
	http: { backgroundColor: choice.orange },
	db: { backgroundColor: choice.yellow },
	detail: { display: "grid", gap: space.md, padding: space.lg, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control, backgroundColor: color.panel },
	detailHead: { display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: space.sm },
	detailTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	detailKind: { fontSize: font.xs, color: color.muted },
	facts: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(4, minmax(0, 1fr))", "@container (max-width: 560px)": "repeat(2, minmax(0, 1fr))" },
		gap: space.md,
		margin: 0,
	},
	fact: { display: "grid", gap: space.xxs, minInlineSize: 0 },
	factName: { fontSize: font.xs, color: color.muted },
	factValue: { margin: 0, fontSize: font.sm, fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" },
	attrs: { display: "grid", gridTemplateColumns: "max-content minmax(0, 1fr)", columnGap: space.lg, rowGap: space.xs, margin: 0, fontSize: font.sm },
	attrName: { color: color.muted, fontFamily: family.mono, fontSize: font.xs, paddingBlockStart: space.xxs },
	attrValue: { margin: 0, fontFamily: family.mono, fontSize: font.xs, overflowWrap: "anywhere", paddingBlockStart: space.xxs },
	errorBox: { margin: 0, padding: space.md, borderRadius: corner.control, backgroundColor: tint.dangerWash, color: color.fg, fontSize: font.sm, overflowWrap: "anywhere" },
	errorWord: { color: color.danger, fontWeight: weight.semibold },
	io: { display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (max-width: 560px)": "minmax(0, 1fr)" }, gap: space.md },
	ioTitle: { margin: 0, marginBlockEnd: space.xs, fontSize: font.xs, fontWeight: weight.semibold, color: color.muted },
	pre: { margin: 0, padding: space.md, maxBlockSize: 200, overflow: "auto", overscrollBehavior: "contain", borderRadius: corner.control, backgroundColor: color.app, fontFamily: family.mono, fontSize: font.xs, lineHeight: leading.prose, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	// times read left to right in any page
	ltr: { direction: "ltr", unicodeBidi: "isolate" },
})

const Row = /* @__PURE__ */ Html.ref("TraceView.row", "li")
const silent = () => Component.noop

const asNode = (s: Span): TreeNode => ({ id: s.id, parent: s.parent, label: s.name })

const openAtDepth = (spans: ReadonlyArray<Span>, depth: number | undefined): ReadonlyArray<string> => {
	const parents = new Map(spans.map((s) => [s.id, s.parent]))
	const levelOf = (id: string) => {
		let level = 0
		for (let at = parents.get(id); at !== null && at !== undefined; at = parents.get(at)) level++
		return level
	}
	const hasKids = new Set(spans.flatMap((s) => (s.parent === null ? [] : [s.parent])))
	return spans.filter((s) => hasKids.has(s.id) && (depth === undefined || levelOf(s.id) < depth)).map((s) => s.id)
}

const percent = (n: number) => `${Math.max(0, Math.min(100, n)).toFixed(3)}%`

/** Where a run spent its time: a tree of its steps beside bars on one time axis, with the chosen step's details below. */
export const TraceView = /* @__PURE__ */ Html.component({
	name: "TraceView",
	props: TraceViewProps,
	model: Schema.Struct({ open: Schema.NullOr(Schema.Array(Schema.String)), selected: Schema.NullOr(Schema.String), focus: Schema.NullOr(Schema.String), typeahead: Typeahead.State }),
	message: TraceViewMessage,
	reads: { locale: localeSource, direction },
}).make({
	// open is null until a row is opened or closed: until then `depth` decides
	init: () => ({ open: null, selected: null, focus: null, typeahead: Typeahead.initial }),
	update: {
		ClickedRow: ($, { id }) => $.evolve({ selected: id, focus: id }),
		ClickedToggle: ($, { id }) => {
			const open = $.model.open ?? openAtDepth($.props.spans, $.props.depth)
			return $.evolve({ open: open.includes(id) ? open.filter((x) => x !== id) : [...open, id] })
		},
		FocusedRow: ($, { id }) => ($.model.focus === id ? $.model : $.evolve({ focus: id })),
		PausedTyping: ($) => $.evolve({ typeahead: Typeahead.reset($.model.typeahead) }),
		PressedKey: ($, { id, key }) => {
			const open = $.model.open ?? openAtDepth($.props.spans, $.props.depth)
			const rows = visibleRows($.props.spans.map(asNode), open)
			const result = treeKey(rows, open, id, inlineKey(key, $.reads.direction), $.model.typeahead)
			let step = $.evolve({
				typeahead: result.typeahead ?? Typeahead.reset($.model.typeahead),
				focus: result.focus ?? $.model.focus,
				open: result.expanded ?? open,
				selected: result.select ?? $.model.selected,
			})
			// what was typed clears after a pause
			if (result.typeahead !== undefined && Typeahead.isTyping(result.typeahead)) step = step.run(Typeahead.waitReset(TraceViewMessage.PausedTyping))
			if (result.focus !== undefined && result.focus !== id) step = step.run(HtmlCommand.focus(Row.at(result.focus), silent))
			return step
		},
	},
	view: (h, model) => {
		const props = h.props
		const spans = props.spans
		if (spans.length === 0) return EmptyState(h, { title: t(h, "traceView.nothingTracedYet"), hint: t(h, "traceView.nothingTracedYetHint"), density: "compact" })
		const summary = traceSummary(spans)
		const total = Math.max(summary.end, 1)
		const byId = new Map(spans.map((s) => [s.id, s]))
		const open = model.open ?? openAtDepth(spans, props.depth)
		const rows = visibleRows(spans.map(asNode), open)
		const stop = rows.some((r) => r.node.id === model.focus) ? model.focus : (rows[0]?.node.id ?? null)
		const ticks = axisTicks(total)
		const kinds = [...new Set(spans.map((s) => s.kind))]
		const chosen = model.selected === null ? undefined : byId.get(model.selected)
		const fmt = (ms: number) => formatDuration(ms, localeOf(h, props.locale))
		const detailId = `trace-detail-${props.label.replace(/\W+/g, "-")}`
		return h.div.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.head)).children(
				h.span.children(...tParts(h, "traceView.durationInAll", { duration: h.span.attrs(sx(styles.headStrong, styles.ltr)).children(fmt(summary.end)) })),
				h.span.children(countLabel(h, spans.length, "step", localeOf(h, props.locale))),
				summary.tokens === 0 ? null : h.span.children(t(h, "traceView.formatnumberTokens", { formatNumber: formatNumber(summary.tokens, localeOf(h, props.locale)) })),
				summary.errors === 0 ? null : h.span.attrs(sx(styles.headError)).children(countLabel(h, summary.errors, "error", localeOf(h, props.locale))),
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.legend) }).children(
					kinds.map((kind) => h.span.key(kind).attrs(sx(styles.legendItem)).children(h.span.attrs(sx(styles.swatch, styles[kind])), kindNames[kind])),
				),
			),
			h.div.attrs(sx(styles.frame)).children(
				h.div.attrs(sx(styles.grid)).children(
					h.div.attrs({ "aria-hidden": "true", ...sx(styles.axis) }).children(
						h.span.attrs(sx(styles.axisName)).children(t(h, "traceView.step")),
						h.span.attrs(sx(styles.axisTrack)).children(
							ticks.map((t, i) =>
								h.span.key(String(t)).attrs(sx(styles.tick, styles.ltr, i === 0 && styles.tickFirst, i === ticks.length - 1 && t / total > 0.9 && styles.tickLast, values.at(percent((t / total) * 100)))).children(fmt(t))),
						),
					),
					h.ul.attrs({ role: "tree", "aria-label": props.label, ...sx(styles.tree) }).onMount(EnterNew({ key: props.label })).children(
						rows.map((row) => {
							const s = byId.get(row.node.id)!
							const failed = summary.failing.has(s.id)
							const startPct = (s.start / total) * 100
							const widthPct = (s.duration / total) * 100
							return h.li
								.key(s.id)
								.ref(Row.at(s.id))
								.attrs({
									role: "treeitem",
									"aria-level": String(row.level),
									"aria-setsize": String(row.siblings),
									"aria-posinset": String(row.position),
									"aria-expanded": row.open === null ? undefined : row.open ? "true" : "false",
									"aria-selected": model.selected === s.id ? "true" : "false",
									"aria-controls": model.selected === s.id ? detailId : undefined,
									tabindex: s.id === stop ? "0" : "-1",
									...sx(styles.row),
								})
								.on("click", TraceViewMessage.ClickedRow({ id: s.id }))
								.on("focus", TraceViewMessage.FocusedRow({ id: s.id }))
								.on("keydown", ({ key, ctrl, meta, alt }) => {
									if (ctrl || meta || alt || key === "Tab" || key === "Escape") return undefined
									return TraceViewMessage.PressedKey({ id: s.id, key })
								}, { preventDefault: true })
								.children(
									h.span.attrs(sx(styles.name, values.indent(`${8 + (row.level - 1) * 16}px`))).children(
										row.open === null
											? h.span.attrs({ "aria-hidden": "true", ...sx(styles.chevron) })
											: h.span
												.attrs({ "aria-hidden": "true", ...sx(styles.chevron) })
												.on("click", TraceViewMessage.ClickedToggle({ id: s.id }))
												.children(h.svg.attrs({ viewBox: "0 0 12 12", fill: "none", ...sx(styles.chevronIcon, mirrorInRtl) }).children(
													h.path.attrs({ d: "M4.5 2.5L8 6l-3.5 3.5", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
												)),
										h.span.attrs({ "aria-hidden": "true", ...sx(styles.kindDot, styles[s.kind]) }),
										h.span.attrs({ title: s.name, ...sx(styles.label, failed && styles.failed) }).children(s.name),
										// the name read aloud goes on from the visible one: what kind, how long, when
										h.span.attrs(sx(visuallyHidden)).children(t(h, "traceView.valueFmtStartsAt", { value: kindNames[s.kind], fmt: fmt(s.duration), fmt2: fmt(s.start), value2: (s.status === "error" ? t(h, "traceView.failed") : "") })),
									),
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.track) }).children(
										ticks.slice(1).map((t) => h.span.key(String(t)).attrs(sx(styles.gridline, values.at(percent((t / total) * 100))))),
										h.span.attrs(sx(styles.bar, styles[s.kind], s.status === "error" && styles.barError, values.span(percent(startPct), percent(widthPct)))),
										h.span
											.attrs(sx(styles.duration, styles.ltr, values.at(percent(startPct + widthPct))))
											.children(fmt(s.duration)),
									),
								)
						}),
					),
				),
			),
			chosen === undefined
				? null
				: h.section.key(chosen.id).attrs({ id: detailId, "aria-label": t(h, "traceView.nameDetails", { name: chosen.name }), ...sx(styles.detail) }).children(
					h.div.attrs(sx(styles.detailHead)).children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.kindDot, styles[chosen.kind]) }),
						h.h3.attrs(sx(styles.detailTitle)).children(chosen.name),
						h.span.attrs(sx(styles.detailKind)).children(kindNames[chosen.kind]),
					),
					chosen.status === "error"
						? h.p.attrs({ role: "alert", ...sx(styles.errorBox) }).children(h.span.attrs(sx(styles.errorWord)).children(t(h, "traceView.failed2")), chosen.error ?? t(h, "traceView.noReasonGiven"))
						: null,
					h.dl.attrs(sx(styles.facts)).children(
						[
							["Took", fmt(chosen.duration)],
							["Started", `+${fmt(chosen.start)}`],
							["Share of the run", `${formatNumber(chosen.duration / total, localeOf(h, props.locale), { style: "percent", maximumFractionDigits: 1 })}`],
							chosen.tokens === undefined ? null : ["Tokens", `${formatNumber(chosen.tokens.input, localeOf(h, props.locale))} in · ${formatNumber(chosen.tokens.output, localeOf(h, props.locale))} out`],
						]
							.filter((f): f is [string, string] => f !== null)
							.map(([name, value]) => h.div.key(name).attrs(sx(styles.fact)).children(h.dt.attrs(sx(styles.factName)).children(name), h.dd.attrs(sx(styles.factValue)).children(value))),
					),
					chosen.attributes === undefined || Object.keys(chosen.attributes).length === 0
						? null
						: h.dl.attrs(sx(styles.attrs)).children(
							Object.entries(chosen.attributes).flatMap(([name, value]) => [
								h.dt.key(`${name}-n`).attrs(sx(styles.attrName)).children(name),
								h.dd.key(`${name}-v`).attrs(sx(styles.attrValue)).children(value),
							]),
						),
					chosen.input === undefined && chosen.output === undefined
						? null
						: h.div.attrs(sx(styles.io)).children(
							chosen.input === undefined ? null : h.div.children(h.p.attrs(sx(styles.ioTitle)).children(t(h, "traceView.input")), h.pre.attrs({ tabindex: "0", ...sx(styles.pre) }).children(chosen.input)),
							chosen.output === undefined ? null : h.div.children(h.p.attrs(sx(styles.ioTitle)).children(t(h, "traceView.output")), h.pre.attrs({ tabindex: "0", ...sx(styles.pre) }).children(chosen.output)),
						),
				),
		)
	},
})
