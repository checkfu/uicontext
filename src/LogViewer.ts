import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ConversationViewport } from "./ConversationViewport.ts"
import { formatNumber } from "./domain/Format.ts"
import { sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, motion, space, stroke, weight, family } from "./tokens.stylex.ts"
import { countLabel, labels, localeOf, localeSource, timeZoneOf } from "./Locale.ts"
import { logViewerLabels } from "./locale/en/logViewer.ts"

const { t } = labels(logViewerLabels)

// LogViewer: the lines a deploy, a job, an agent's run or a server writes, as they come: each with
// its time, its level and where it came from. It follows the newest line until the reader scrolls
// back, then offers "Jump to latest". Above it, a filter narrows the lines to those that say
// something (and marks it), the level buttons hide what's noise (each says how many it holds), and
// Wrap folds long lines instead of scrolling sideways. Errors stand out with a stripe and a tint, so
// they can be found while scrolling. Times are written in the reader's zone, to the millisecond.
//
//   LogViewer(h, { props: { label: "Build log", lines: run.lines, live: run.status === "running" } })
//
// Only the newest `limit` lines that pass the filter are drawn (2,000 by default); the count above
// says how many there are in all.

export const LogLevel = /* @__PURE__ */ Schema.Literals(["debug", "info", "warn", "error"])
export type LogLevel = typeof LogLevel.Type

export const LogLine = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** When it was written, ISO: "2026-12-05T09:14:03.218Z". */
	time: Schema.String,
	level: LogLevel,
	/** What wrote it: "api", "worker-2", "build". */
	source: Schema.optional(Schema.String),
	/** The line itself. Newlines inside it (a stack trace) are kept. */
	message: Schema.String,
})
export type LogLine = typeof LogLine.Type

export const LogViewerProps = /* @__PURE__ */ Schema.Struct({
	/** What the log is, for screen readers: "Deploy log". */
	label: Schema.String,
	/** Every line so far, oldest first. */
	lines: Schema.Array(LogLine),
	/** Lines are still coming: a Live mark shows beside the count. */
	live: Schema.optional(Schema.Boolean),
	/** The reader's time zone for the times; the browser's by default. */
	timeZone: Schema.optional(Schema.String),
	/** For the counts; the browser's by default. */
	locale: Schema.optional(Schema.String),
	/** The most lines drawn; 2000 by default. */
	limit: Schema.optional(Schema.Number),
	/** The log's tallest, in px, before it scrolls; 420 by default. */
	maxHeight: Schema.optional(Schema.Number),
})
export type LogViewerProps = typeof LogViewerProps.Type

const LogViewerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedQuery: { query: Schema.String },
	ToggledLevel: { level: LogLevel },
	ToggledWrap: {},
})

const levels: ReadonlyArray<LogLevel> = ["error", "warn", "info", "debug"]
const levelTags: Record<LogLevel, string> = { error: "ERR", warn: "WRN", info: "INF", debug: "DBG" }
const levelNames: Record<LogLevel, string> = { error: "Errors", warn: "Warnings", info: "Info", debug: "Debug" }

/** The lines that pass the levels and the filter, in order. */
export const filterLog = (lines: ReadonlyArray<LogLine>, shown: ReadonlyArray<LogLevel>, query: string): ReadonlyArray<LogLine> => {
	const q = query.trim().toLowerCase()
	const on = new Set(shown)
	return lines.filter((line) => on.has(line.level) && (q === "" || line.message.toLowerCase().includes(q) || (line.source ?? "").toLowerCase().includes(q)))
}

/** How many lines each level holds. */
export const levelCounts = (lines: ReadonlyArray<LogLine>): Record<LogLevel, number> => {
	const counts: Record<LogLevel, number> = { error: 0, warn: 0, info: 0, debug: 0 }
	for (const line of lines) counts[line.level]++
	return counts
}

const clocks = new Map<string, Intl.DateTimeFormat>()
/** "09:14:03.218": a line's time of day, in the zone given. */
export const logTime = (iso: string, timeZone?: string, locale?: string): string => {
	const key = `${timeZone ?? ""}|${locale ?? ""}`
	let clock = clocks.get(key)
	if (clock === undefined) {
		clock = new Intl.DateTimeFormat(locale ?? "en-GB", { ...(timeZone === undefined ? {} : { timeZone }), hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3, hourCycle: "h23" })
		clocks.set(key, clock)
	}
	const ms = Date.parse(iso)
	return Number.isNaN(ms) ? iso : clock.format(ms)
}

const pulse = stylex.keyframes({ "50%": { opacity: 0.3 } })

const styles = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.sm, minInlineSize: 0 },
	bar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	search: {
		flexGrow: 1,
		minInlineSize: "10rem",
		blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -1,
	},
	levels: { display: "flex", flexWrap: "wrap", gap: 2 },
	toggle: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: "transparent", ":is([aria-pressed=true])": color.line },
		borderRadius: corner.control,
		backgroundColor: {
			default: "transparent",
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([aria-pressed=true])": color.panel,
		},
		color: { default: color.muted, ":is([aria-pressed=true])": color.fg },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontVariantNumeric: "tabular-nums",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, color, transform",
		transitionDuration: motion.fast,
	},
	tally: { color: color.muted },
	status: { display: "inline-flex", alignItems: "center", gap: space.sm, marginInlineStart: "auto", fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	live: { display: "inline-flex", alignItems: "center", gap: space.xs, color: color.success, fontWeight: weight.medium },
	pulse: {
		inlineSize: 6,
		blockSize: 6,
		borderRadius: corner.pill,
		backgroundColor: color.success,
		animationName: { default: pulse, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "1.6s",
		animationIterationCount: "infinite",
	},
	frame: { borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control, backgroundColor: color.panel, overflow: "hidden" },
	// one grid for every line, so times, levels and sources line up in columns
	list: { display: "grid", gridTemplateColumns: "auto auto auto minmax(0, 1fr)", margin: 0, padding: 0, paddingBlock: space.xs, listStyle: "none", fontFamily: family.mono, fontSize: font.xs, lineHeight: 1.6, minInlineSize: "max-content" },
	listWrap: { minInlineSize: 0 },
	line: {
		display: "grid",
		gridTemplateColumns: "subgrid",
		gridColumnStart: "1",
		gridColumnEnd: "-1",
		columnGap: space.md,
		paddingInline: space.md,
		paddingBlock: 1,
		borderInlineStartWidth: 2,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: "transparent",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
	},
	error: { borderInlineStartColor: color.danger, backgroundColor: tint.dangerWash },
	warn: { borderInlineStartColor: color.warning },
	time: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	tag: { fontWeight: weight.semibold },
	tagerror: { color: color.danger },
	tagwarn: { color: color.warning },
	taginfo: { color: color.info },
	tagdebug: { color: color.muted },
	source: { color: color.muted },
	message: { whiteSpace: "pre", color: color.fg },
	wrap: { whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	debugText: { color: color.muted },
	mark: { backgroundColor: tint.warningEdge, color: "inherit" },
	note: { margin: 0, paddingBlock: space.sm, paddingInline: space.md, fontFamily: "inherit", fontSize: font.xs, color: color.muted },
	empty: { margin: 0, paddingBlock: space.xl, paddingInline: space.md, textAlign: "center", fontSize: font.sm, color: color.muted },
	// times, levels and messages are code: they read left to right in any page
	ltr: { direction: "ltr" },
})

const marked = <M>(h: Html.H<M>, text: string, query: string) => {
	const q = query.trim().toLowerCase()
	const parts: Array<{ readonly text: string; readonly hit: boolean }> = []
	const lower = text.toLowerCase()
	let at = 0
	if (q !== "") {
		for (let hit = lower.indexOf(q); hit !== -1; hit = lower.indexOf(q, at)) {
			if (hit > at) parts.push({ text: text.slice(at, hit), hit: false })
			parts.push({ text: text.slice(hit, hit + q.length), hit: true })
			at = hit + q.length
		}
	}
	if (at < text.length || parts.length === 0) parts.push({ text: text.slice(at), hit: false })
	return parts.map((part) => (part.hit ? h.mark.attrs(sx(styles.mark)) : h.span).children(part.text))
}

/** A log that follows its newest line, with a filter, level buttons and Wrap. */
export const LogViewer = /* @__PURE__ */ Html.component({
	name: "LogViewer",
	props: LogViewerProps,
	model: Schema.Struct({ query: Schema.String, hidden: Schema.Array(LogLevel), wrap: Schema.Boolean }),
	message: LogViewerMessage,
	reads: { locale: localeSource },
}).make({
	init: () => ({ query: "", hidden: [], wrap: false }),
	update: {
		UpdatedQuery: ($, { query }) => $.evolve({ query }),
		ToggledLevel: ($, { level }) => $.evolve({ hidden: (hidden) => (hidden.includes(level) ? hidden.filter((l) => l !== level) : [...hidden, level]) }),
		ToggledWrap: ($) => $.evolve({ wrap: (wrap) => !wrap }),
	},
	view: (h, model) => {
		const props = h.props
		const counts = levelCounts(props.lines)
		const shown = levels.filter((l) => !model.hidden.includes(l))
		const passing = filterLog(props.lines, shown, model.query)
		const limit = props.limit ?? 2000
		const drawn = passing.length > limit ? passing.slice(passing.length - limit) : passing
		const filtered = passing.length !== props.lines.length
		const status = filtered
			? `${formatNumber(passing.length, localeOf(h, props.locale))} of ${countLabel(h, props.lines.length, "line", localeOf(h, props.locale))}`
			: countLabel(h, props.lines.length, "line", localeOf(h, props.locale))
		const content = h.div.children(
			drawn.length < passing.length
				? h.p.attrs(sx(styles.note)).children(t(h, "logViewer.formatcountNotShown", { formatCount: countLabel(h, passing.length - drawn.length, "olderLine", localeOf(h, props.locale)) }))
				: null,
			drawn.length === 0
				? h.p.attrs(sx(styles.empty)).children(props.lines.length === 0 ? t(h, "logViewer.nothingLoggedYet") : t(h, "logViewer.noLinesMatch"))
				: h.ol.attrs({ "aria-label": props.label, ...sx(styles.list, model.wrap && styles.listWrap, styles.ltr) }).children(
					drawn.map((line) =>
						h.li.key(line.id).attrs(sx(styles.line, line.level === "error" && styles.error, line.level === "warn" && styles.warn)).children(
							h.time.attrs({ datetime: line.time, ...sx(styles.time) }).children(logTime(line.time, timeZoneOf(h, props.timeZone), localeOf(h, props.locale))),
							h.span.attrs({ title: levelNames[line.level], ...sx(styles.tag, styles[`tag${line.level}`]) }).children(levelTags[line.level]),
							h.span.attrs(sx(styles.source)).children(line.source ?? ""),
							h.span.attrs(sx(styles.message, model.wrap && styles.wrap, line.level === "debug" && styles.debugText)).children(...marked(h, line.message, model.query)),
						)),
				),
		)
		return h.div.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.bar)).children(
				h.input
					.attrs({ type: "search", value: model.query, placeholder: t(h, "logViewer.filterLines"), "aria-label": t(h, "logViewer.filterLabel", { label: props.label }), autocomplete: "off", spellcheck: "false", ...sx(styles.search) })
					.on("input", ({ value }) => LogViewerMessage.UpdatedQuery({ query: value }))
					.on("keydown", ({ key }) => (key === "Escape" && model.query !== "" ? LogViewerMessage.UpdatedQuery({ query: "" }) : undefined)),
				h.div.attrs({ role: "group", "aria-label": t(h, "logViewer.levels"), ...sx(styles.levels) }).children(
					levels.map((level) =>
						h.button
							.key(level)
							.attrs({ type: "button", "aria-pressed": model.hidden.includes(level) ? "false" : "true", ...sx(styles.toggle) })
							.on("click", LogViewerMessage.ToggledLevel({ level }))
							.children(
								levelNames[level],
								h.span.attrs(sx(styles.tally)).children(formatNumber(counts[level], localeOf(h, props.locale))),
							)),
				),
				h.button
					.attrs({ type: "button", "aria-pressed": model.wrap ? "true" : "false", ...sx(styles.toggle) })
					.on("click", LogViewerMessage.ToggledWrap())
					.children(t(h, "logViewer.wrap")),
				h.span.attrs(sx(styles.status)).children(
					props.live === true ? h.span.attrs(sx(styles.live)).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.pulse) }), t(h, "logViewer.live")) : null,
					h.span.attrs({ role: "status", dir: "auto" }).children(status),
				),
			),
			h.div.attrs(sx(styles.frame)).children(
				ConversationViewport(h, {
					key: "log",
					props: { label: props.label, maxHeight: props.maxHeight ?? 420 },
					slots: { content },
				}),
			),
		)
	},
})
