import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { formatNumber } from "./domain/Format.ts"
import { sx, liveRegion } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight, family } from "./tokens.stylex.ts"
import { countLabel, labels, localeOf, localeSource } from "./Locale.ts"
import { evalCompareLabels } from "./locale/en/evalCompare.ts"
import { EnterNew } from "./EnterNew.ts"

const { t } = labels(evalCompareLabels)

// EvalCompare: two or three versions of a prompt, a model or an agent run on the same test cases,
// side by side: what each answered, whether its checks passed, its score, how long it took. The
// head sums each version up (pass rate, mean score, latency, and the cases people judged it better
// on); the filter narrows to the cases that matter: where versions disagree, where any failed, or
// that nobody has judged yet. Judging a case is a radio group per case, so a reviewer can work
// down the list by keyboard: Tab to a case's choice, arrows to pick.
//
//   EvalCompare(h, { props: { label: "Support replies: prompt v7 vs v8", variants, cases,
//     value: run.verdicts },
//     onEmit: { RequestedChange: ({ value }) => Msg.Judged({ verdicts: value }) } })
//
// `variantSummary` gives the same numbers for a report or a CI check.

export const EvalVariant = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** "Prompt v8" */
	name: Schema.String,
	/** What sets it apart, in a few words: "temperature 0.2, with examples". */
	detail: Schema.optional(Schema.String),
})
export type EvalVariant = typeof EvalVariant.Type

export const EvalOutput = /* @__PURE__ */ Schema.Struct({
	text: Schema.String,
	/** Whether its checks passed; leave out when there are none. */
	pass: Schema.optional(Schema.Boolean),
	/** 0 to 1, from a grader. */
	score: Schema.optional(Schema.Number),
	latencyMs: Schema.optional(Schema.Number),
	/** The check that failed, said plainly: "Promised a refund". */
	reason: Schema.optional(Schema.String),
})
export type EvalOutput = typeof EvalOutput.Type

export const EvalCase = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	input: Schema.String,
	/** What a good answer does, when the case says. */
	expected: Schema.optional(Schema.String),
	/** By variant id. */
	outputs: Schema.Record(Schema.String, EvalOutput),
})
export type EvalCase = typeof EvalCase.Type

/** A case's verdict: the id of the better variant, or "tie". */
export type Verdicts = Readonly<Record<string, string>>

export interface VariantSummary {
	readonly id: string
	readonly passed: number
	readonly checked: number
	readonly meanScore: number | null
	readonly meanLatencyMs: number | null
	readonly wins: number
}

const mean = (xs: ReadonlyArray<number>) => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length)

/** Each variant's passes, mean score, mean latency and the cases judged in its favor. */
export const variantSummary = (variants: ReadonlyArray<EvalVariant>, cases: ReadonlyArray<EvalCase>, verdicts: Verdicts): ReadonlyArray<VariantSummary> =>
	variants.map((v) => {
		const outs = cases.map((c) => c.outputs[v.id]).filter((o): o is EvalOutput => o !== undefined)
		const checked = outs.filter((o) => o.pass !== undefined)
		return {
			id: v.id,
			passed: checked.filter((o) => o.pass === true).length,
			checked: checked.length,
			meanScore: mean(outs.flatMap((o) => (o.score === undefined ? [] : [o.score]))),
			meanLatencyMs: mean(outs.flatMap((o) => (o.latencyMs === undefined ? [] : [o.latencyMs]))),
			wins: cases.filter((c) => verdicts[c.id] === v.id).length,
		}
	})

export const EvalFilter = /* @__PURE__ */ Schema.Literals(["all", "differ", "failing", "unjudged"])
export type EvalFilter = typeof EvalFilter.Type

/** Whether a case belongs under a filter: versions passing differently, any failing, or no verdict yet. */
export const caseShown = (c: EvalCase, variants: ReadonlyArray<EvalVariant>, verdicts: Verdicts, filter: EvalFilter): boolean => {
	const outs = variants.map((v) => c.outputs[v.id])
	switch (filter) {
		case "all": return true
		case "failing": return outs.some((o) => o?.pass === false)
		case "unjudged": return verdicts[c.id] === undefined
		case "differ": return new Set(outs.map((o) => o?.pass)).size > 1
	}
}

export const EvalCompareProps = /* @__PURE__ */ Schema.Struct({
	/** What's being compared: "Support replies: prompt v7 vs v8". */
	label: Schema.String,
	/** Two or three, left to right. */
	variants: Schema.Array(EvalVariant),
	cases: Schema.Array(EvalCase),
	/** Verdicts so far, by case id. */
	value: Schema.optional(Schema.Record(Schema.String, Schema.String)),
	/** The filter to start on; "all" by default. */
	filter: Schema.optional(EvalFilter),
	/** Starts the ids inside it, unique on the page; "eval" by default. */
	id: Schema.optional(Schema.String),
	/** For the numbers; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type EvalCompareProps = typeof EvalCompareProps.Type

export const EvalCompareEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** A case was judged: every verdict so far, by case id. */
	RequestedChange: { value: Schema.Record(Schema.String, Schema.String) },
})

const EvalCompareMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedFilter: { filter: EvalFilter },
	Judged: { caseId: Schema.String, verdict: Schema.String },
	ClickedClear: { caseId: Schema.String },
})

const cardIn = stylex.keyframes({ from: { opacity: 0, transform: "translateY(4px)" } })

const values = stylex.create({ fill: (share: string) => ({ inlineSize: share }) })

const styles = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.lg, minInlineSize: 0, containerType: "inline-size", inlineSize: "100%" },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg },
	summary: {
		display: "grid",
		// side by side while each column has room to read, one under another when not
		gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 13rem), 1fr))",
		gap: space.md,
		margin: 0,
		padding: 0,
		listStyle: "none",
	},
	tile: { display: "grid", gap: space.sm, padding: space.md, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	tileHead: { display: "grid", gap: space.xxs },
	variantName: { fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	variantDetail: { fontSize: font.xs, color: color.muted },
	stats: { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: space.sm, margin: 0 },
	stat: { display: "grid", gap: 0, minInlineSize: 0 },
	statTerm: { fontSize: font.xs, color: color.muted },
	statValue: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, color: color.fg, fontVariantNumeric: "tabular-nums" },
	best: { color: color.success },
	passBar: { display: "flex", blockSize: 4, borderRadius: corner.pill, overflow: "hidden", backgroundColor: `color-mix(in srgb, ${color.danger} 35%, ${color.raised})` },
	passFill: { blockSize: "100%", backgroundColor: color.success },
	filters: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xs },
	filter: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":is([aria-pressed=true])": color.fg },
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":is([aria-pressed=true])": color.fg },
		color: { default: color.fg, ":is([aria-pressed=true])": color.panel },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, color, transform",
		transitionDuration: motion.fast,
	},
	count: { fontVariantNumeric: "tabular-nums", opacity: 0.7 },
	cases: { display: "grid", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	case: {
		display: "grid",
		gap: space.md,
		padding: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		animationName: { default: cardIn, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: motion.base,
		animationTimingFunction: motion.easeOut,
	},
	prompt: { display: "grid", gap: space.xs },
	caseId: { fontSize: font.xs, color: color.muted, fontFamily: family.mono },
	input: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	expected: { margin: 0, fontSize: font.xs, color: color.muted },
	outputs: {
		display: "grid",
		// side by side while each column has room to read, one under another when not
		gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 13rem), 1fr))",
		gap: space.sm,
	},
	output: {
		display: "grid",
		alignContent: "start",
		gap: space.sm,
		padding: space.sm,
		borderRadius: corner.control,
		backgroundColor: color.app,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: "transparent",
	},
	outputWon: { borderColor: color.success },
	outputHead: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, fontSize: font.xs, color: color.muted },
	outputName: { fontWeight: weight.semibold, color: color.fg },
	badge: { display: "inline-flex", alignItems: "center", gap: space.xs, paddingInline: space.xs, borderRadius: corner.tag, fontSize: font.xs, fontWeight: weight.semibold },
	pass: { color: color.success, backgroundColor: tint.successSoft },
	fail: { color: color.danger, backgroundColor: tint.dangerWash },
	metric: { fontVariantNumeric: "tabular-nums" },
	text: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.fg, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	reason: { margin: 0, fontSize: font.xs, color: color.danger },
	missing: { margin: 0, fontSize: font.sm, color: color.muted, fontStyle: "italic" },
	judge: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, margin: 0, padding: 0, borderWidth: 0, minInlineSize: 0 },
	legend: { float: "inline-start", paddingInlineEnd: space.sm, fontSize: font.xs, fontWeight: weight.medium, color: color.muted },
	choice: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":has(input:checked)": color.fg },
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":has(input:checked)": color.raised },
		fontSize: font.sm,
		color: color.fg,
		cursor: "pointer",
		outline: { default: "none", ":has(input:focus-visible)": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	radio: { margin: 0, accentColor: color.fg },
	clear: {
		position: "relative",
		minInlineSize: { default: null, "@media (pointer: coarse)": 44 },
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.sm,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		cursor: "pointer",
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	empty: { margin: 0, padding: space.lg, textAlign: "center", fontSize: font.sm, color: color.muted, borderWidth: stroke.hairline, borderStyle: "dashed", borderColor: color.line, borderRadius: corner.card },
})

const filters: ReadonlyArray<EvalFilter> = ["all", "differ", "failing", "unjudged"]
const filterNames: Record<EvalFilter, string> = { all: "All", differ: "Disagree", failing: "Failing", unjudged: "Not judged" }

/** Versions of a prompt or model on the same cases, side by side, with pass rates, scores and a verdict per case. */
export const EvalCompare = /* @__PURE__ */ Html.component({
	name: "EvalCompare",
	props: EvalCompareProps,
	model: Schema.Struct({ filter: Schema.NullOr(EvalFilter) }),
	message: EvalCompareMessage,
	events: EvalCompareEvents,
	reads: { locale: localeSource },
}).make({
	// the verdicts are the app's: drawn from `value`, changed only by asking
	init: () => ({ filter: null }),
	update: {
		PickedFilter: ($, { filter }) => $.evolve({ filter }),
		Judged: ($, { caseId, verdict }) => {
			const verdicts = { ...$.props.value, [caseId]: verdict }
			return $.emit(EvalCompareEvents.RequestedChange({ value: verdicts }))
		},
		ClickedClear: ($, { caseId }) => {
			const { [caseId]: _, ...verdicts } = $.props.value ?? {}
			return $.emit(EvalCompareEvents.RequestedChange({ value: verdicts }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "eval"
		const variants = props.variants
		const verdicts = props.value ?? {}
		const filter = model.filter ?? props.filter ?? "all"
		const summary = variantSummary(variants, props.cases, verdicts)
		const bestPass = Math.max(...summary.map((s) => (s.checked === 0 ? 0 : s.passed / s.checked)))
		const bestScore = Math.max(...summary.map((s) => s.meanScore ?? 0))
		const shown = props.cases.filter((c) => caseShown(c, variants, verdicts, filter))
		const ms = (n: number) => (n >= 1000 ? `${formatNumber(n / 1000, localeOf(h, props.locale), { maximumFractionDigits: 1 })} s` : `${formatNumber(n, localeOf(h, props.locale), { maximumFractionDigits: 0 })} ms`)
		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root) }).children(
			h.h3.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.label),
			h.ul.attrs({ "aria-label": t(h, "evalCompare.summary"), ...sx(styles.summary) }).children(
				variants.map((v, i) => {
					const s = summary[i]!
					const rate = s.checked === 0 ? null : s.passed / s.checked
					return h.li.key(v.id).attrs(sx(styles.tile)).children(
						h.div.attrs(sx(styles.tileHead)).children(
							h.span.attrs(sx(styles.variantName)).children(v.name),
							v.detail === undefined ? null : h.span.attrs(sx(styles.variantDetail)).children(v.detail),
						),
						rate === null
							? null
							: h.div.attrs({ "aria-hidden": "true", ...sx(styles.passBar) }).children(h.span.attrs(sx(styles.passFill, values.fill(`${(rate * 100).toFixed(1)}%`)))),
						h.dl.attrs(sx(styles.stats)).children(
							h.div.attrs(sx(styles.stat)).children(
								h.dt.attrs(sx(styles.statTerm)).children(t(h, "evalCompare.passed")),
								h.dd.attrs(sx(styles.statValue, rate !== null && rate === bestPass && variants.length > 1 && styles.best)).children(rate === null ? "—" : `${s.passed}/${s.checked}`),
							),
							h.div.attrs(sx(styles.stat)).children(
								h.dt.attrs(sx(styles.statTerm)).children(t(h, "evalCompare.meanScore")),
								h.dd.attrs(sx(styles.statValue, s.meanScore !== null && s.meanScore === bestScore && variants.length > 1 && styles.best)).children(s.meanScore === null ? "—" : formatNumber(s.meanScore, localeOf(h, props.locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 })),
							),
							h.div.attrs(sx(styles.stat)).children(
								h.dt.attrs(sx(styles.statTerm)).children(t(h, "evalCompare.meanLatency")),
								h.dd.attrs(sx(styles.statValue)).children(s.meanLatencyMs === null ? "—" : ms(s.meanLatencyMs)),
							),
							h.div.attrs(sx(styles.stat)).children(
								h.dt.attrs(sx(styles.statTerm)).children(t(h, "evalCompare.judgedBetter")),
								h.dd.attrs(sx(styles.statValue)).children(String(s.wins)),
							),
						),
					)
				}),
			),
			h.div.attrs({ role: "group", "aria-label": t(h, "evalCompare.showCases"), ...sx(styles.filters) }).children(
				filters.map((f) => {
					const count = props.cases.filter((c) => caseShown(c, variants, verdicts, f)).length
					return h.button
						.key(f)
						.attrs({ type: "button", "aria-pressed": filter === f ? "true" : "false", ...sx(styles.filter) })
						.on("click", EvalCompareMessage.PickedFilter({ filter: f }))
						.children(filterNames[f], h.span.attrs(sx(styles.count)).children(formatNumber(count, localeOf(h, props.locale))))
				}),
			),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.empty) }).children(shown.length === 0 ? filter === "unjudged" ? t(h, "evalCompare.everyCaseIsJudged") : t(h, "evalCompare.noCasesValue", { value: (filter === "failing" ? t(h, "evalCompare.fail") : t(h, "evalCompare.disagree")) }) : null),
			!(shown.length === 0) && h.ol.attrs({ "aria-label": countLabel(h, shown.length, "case", localeOf(h, props.locale)), ...sx(styles.cases) }).onMount(EnterNew({ key: "" })).children(
					shown.map((c) => {
						const verdict = verdicts[c.id]
						const group = `${base}-${c.id}-verdict`
						const option = (value: string, text: string) =>
							h.label.key(value).attrs(sx(styles.choice)).children(
								h.input
									.attrs({ type: "radio", name: group, value, ...sx(styles.radio) })
									.checked(verdict === value)
									.on("change", EvalCompareMessage.Judged({ caseId: c.id, verdict: value })),
								text,
							)
						return h.li.key(c.id).attrs({ "aria-labelledby": `${base}-${c.id}-input`, ...sx(styles.case) }).children(
							h.div.attrs(sx(styles.prompt)).children(
								h.span.attrs(sx(styles.caseId)).children(c.id),
								h.p.attrs({ id: `${base}-${c.id}-input`, ...sx(styles.input) }).children(c.input),
								c.expected === undefined ? null : h.p.attrs(sx(styles.expected)).children(t(h, "evalCompare.expectedExpected", { expected: c.expected })),
							),
							h.div.attrs(sx(styles.outputs)).children(
								variants.map((v) => {
									const o = c.outputs[v.id]
									return h.div.key(v.id).attrs({ role: "group", "aria-label": v.name, ...sx(styles.output, verdict === v.id && styles.outputWon) }).children(
										h.div.attrs(sx(styles.outputHead)).children(
											h.span.attrs(sx(styles.outputName)).children(v.name),
											o?.pass === undefined ? null : h.span.attrs(sx(styles.badge, o.pass ? styles.pass : styles.fail)).children(o.pass ? t(h, "evalCompare.pass") : t(h, "evalCompare.fail2")),
											o?.score === undefined ? null : h.span.attrs(sx(styles.metric)).children(t(h, "evalCompare.scoreFormatnumber", { formatNumber: formatNumber(o.score, localeOf(h, props.locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })),
											o?.latencyMs === undefined ? null : h.span.attrs(sx(styles.metric)).children(ms(o.latencyMs)),
										),
										o === undefined ? h.p.attrs(sx(styles.missing)).children(t(h, "evalCompare.noOutput")) : h.p.attrs(sx(styles.text)).children(o.text),
										o?.reason === undefined ? null : h.p.attrs(sx(styles.reason)).children(o.reason),
									)
								}),
							),
							h.fieldset.attrs(sx(styles.judge)).children(
								h.legend.attrs(sx(styles.legend)).children(t(h, "evalCompare.betterAnswer")),
								...variants.map((v) => option(v.id, v.name)),
								option("tie", "Tie"),
								verdict === undefined
									? null
									: h.button.attrs({ type: "button", "aria-label": t(h, "evalCompare.clearTheVerdictOn", { id: c.id }), ...sx(styles.clear) }).on("click", EvalCompareMessage.ClickedClear({ caseId: c.id })).children(t(h, "evalCompare.clear")),
							),
						)
					}),
				),
			h.p.attrs({ role: "status", ...sx(styles.variantDetail) }).children(
				t(h, "evalCompare.formatnumberOfFormatcountJudged", { formatNumber: formatNumber(Object.keys(verdicts).length, localeOf(h, props.locale)), formatCount: countLabel(h, props.cases.length, "case", localeOf(h, props.locale)) }),
			),
		)
	},
})
