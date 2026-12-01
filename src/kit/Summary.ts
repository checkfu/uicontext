import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, space } from "../tokens.stylex.ts"
import { AiMark, Attribution, AttributionData } from "./Attribution.ts"
import { Citation, CitedProse, CiteList } from "./Cite.ts"
import { Stream } from "./Stream.ts"

// K-SUMMARY: a summary a model wrote, with the sources it used, a regenerate control, and a stale
// mark once its inputs changed. Text streams in as it's written (through Stream, with Stop), and
// `[n]` markers in the finished text become citation chips. The summary is the app's (a run it
// started); this card only shows it and asks for another.
//
//   Summary(h, { key: "discussion", props: { id, title: "Discussion summary", status, text, sources, stale },
//     onEmit: { RequestedGenerate, RequestedRegenerate, RequestedStop, OpenedSource } })

export const SummaryStatus = Schema.Literals([
	/** nothing generated yet: the card offers to generate */
	"idle",
	/** requested, nothing written yet */
	"waiting",
	"streaming",
	"done",
	"stopped",
	/** it ran and found nothing to say (no answer, nothing to summarize); `notice` says so */
	"empty",
	"failed",
	/** the request was refused (plan, credits, switched off); `notice` says why */
	"refused",
])
export type SummaryStatus = typeof SummaryStatus.Type

export const SummaryProps = Schema.Struct({
	agentId: Schema.optional(Schema.String),
	id: Schema.String,
	title: Schema.String,
	status: SummaryStatus,
	/** Markdown; `[n]` names the source whose label is n */
	text: Schema.String,
	sources: Schema.Array(Citation),
	/** its inputs changed since it was written */
	stale: Schema.optional(Schema.Boolean),
	staleReason: Schema.optional(Schema.String),
	/** already formatted: "Generated 5 minutes ago" */
	generatedAt: Schema.optional(Schema.String),
	/** who asked for it, or what wrote it */
	by: Schema.optional(AttributionData),
	/** for failed and refused: what went wrong and what to do, as a sentence */
	notice: Schema.optional(Schema.String),
	/** false hides generate and regenerate (a viewer, or a plan without it) */
	canRegenerate: Schema.optional(Schema.Boolean),
	/** false hides Stop when the current run cannot be cancelled */
	canStop: Schema.optional(Schema.Boolean),
	/** what a run costs, said before it runs: "Uses 1 credit" */
	usage: Schema.optional(Schema.String),
	/** the app opens sources itself (`OpenedSource`) instead of following their links */
	openSourcesInApp: Schema.optional(Schema.Boolean),
	/** what shows while nothing has arrived: "Searching…" (default "Summarizing…") */
	waitingLabel: Schema.optional(Schema.String),
	/** collapse text longer than this many characters behind "Show more" */
	collapseAfter: Schema.optional(Schema.Number),
})
export type SummaryProps = typeof SummaryProps.Type

const SummaryModel = Schema.Struct({ expanded: Schema.Boolean })
type SummaryModel = typeof SummaryModel.Type

export const SummaryMessage = UiSchema.TaggedEnum({
	ClickedGenerate: {},
	ClickedRegenerate: {},
	ClickedStop: {},
	ToggledExpanded: {},
	ClickedSource: { id: Schema.String },
})

export const SummaryEvents = UiSchema.TaggedEnum({
	RequestedGenerate: { id: Schema.String },
	/** a new run; the old text stays until the new one arrives */
	RequestedRegenerate: { id: Schema.String },
	RequestedStop: { id: Schema.String },
	OpenedSource: { id: Schema.String, source: Schema.String },
})

const running = (status: SummaryStatus) => status === "waiting" || status === "streaming"
const mayStop = (props: SummaryProps) => props.canStop !== false && running(props.status)
const mayRegenerate = (props: SummaryProps) =>
	props.canRegenerate !== false &&
	(props.status === "done" || props.status === "failed" || props.status === "stopped" || props.status === "empty")

const SummaryAgent = Agent.contract({
	component: "Summary",
	message: SummaryMessage,
	id: (props: SummaryProps) => props.agentId ?? `summary:${props.id}`,
	label: (_model: SummaryModel, props) => props.title,
	snapshot: {
		schema: Schema.Struct({
			status: Schema.String,
			stale: Schema.Boolean,
			text: Schema.String,
			sources: Schema.Array(Schema.Struct({ label: Schema.String, title: Schema.String })),
			notice: Schema.NullOr(Schema.String),
		}),
		from: (_model, props) => ({
			status: props.status,
			stale: props.stale === true,
			text: props.text.length > 600 ? `${props.text.slice(0, 600)}…` : props.text,
			sources: props.sources.map((s) => ({ label: s.label, title: s.title })),
			notice: props.notice ?? null,
		}),
	},
	actions: {
		ClickedGenerate: {
			description: "Generate the summary",
			enabled: (_model, props) => props.status === "idle" && props.canRegenerate !== false,
			settled: (_model, props) => props.status !== "idle" || props.notice !== undefined,
		},
		ClickedRegenerate: {
			description: "Write the summary again from its current inputs (a new run)",
			enabled: (_model, props) => mayRegenerate(props),
			settled: (_model, props) => running(props.status) || props.notice !== undefined,
		},
		ClickedStop: {
			description: "Stop the summary being written",
			enabled: (_model, props) => mayStop(props),
			settled: (_model, props) => !running(props.status),
		},
	},
})

const styles = stylex.create({
	// a calm gray well, not a card: it usually sits inside a message or a panel that is already one
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		paddingBlock: space.lg,
		paddingInline: space.xl,
		borderRadius: radius.lg,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
	},
	stale: { backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", minHeight: 28 },
	title: { margin: 0, fontSize: font.base, fontWeight: 600, color: color.fg, letterSpacing: "-0.01em" },
	spacer: { flexGrow: 1 },
	staleMark: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: 20,
		paddingInline: space.sm,
		borderRadius: radius.full,
		fontSize: font.xs,
		fontWeight: 500,
		color: color.muted,
		backgroundColor: color.panel,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		whiteSpace: "nowrap",
	},
	staleDot: { width: 6, height: 6, borderRadius: radius.full, backgroundColor: color.warning },
	meta: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.sm,
		fontSize: font.sm,
		color: color.faint,
		fontVariantNumeric: "tabular-nums",
	},
	clamp: { maxHeight: 160, overflow: "hidden", maskImage: "linear-gradient(to bottom, black 60%, transparent)" },
	more: {
		alignSelf: "flex-start",
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": color.fg },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 500,
		cursor: "pointer",
		borderRadius: radius.sm,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	sources: { display: "flex", flexDirection: "column", gap: space.sm },
	summary: { fontSize: font.sm, color: { default: color.muted, ":hover": color.fg }, cursor: "pointer", width: "fit-content" },
	notice: { margin: 0, fontSize: font.sm, color: color.danger },
	refused: { color: color.muted },
	idle: { margin: 0, fontSize: font.sm, color: color.muted },
	staleReason: { margin: 0, fontSize: font.xs, color: color.muted },
	footer: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md },
})

export const Summary = Html.component({
	name: "Summary",
	props: SummaryProps,
	model: SummaryModel,
	message: SummaryMessage,
	events: SummaryEvents,
}).make({
	init: () => ({ expanded: false }),
	subscriptions: ($) => [SummaryAgent($)],
	update: {
		ClickedGenerate: ($) =>
			$.props.status === "idle" && $.props.canRegenerate !== false
				? $.emit(SummaryEvents.RequestedGenerate({ id: $.props.id }))
				: $.model,
		ClickedRegenerate: ($) =>
			mayRegenerate($.props) ? $.emit(SummaryEvents.RequestedRegenerate({ id: $.props.id })) : $.model,
		ClickedStop: ($) => (mayStop($.props) ? $.emit(SummaryEvents.RequestedStop({ id: $.props.id })) : $.model),
		ToggledExpanded: ($) => $.evolve({ expanded: (e) => !e }),
		ClickedSource: ($, { id }) =>
			$.props.sources.some((s) => s.id === id)
				? $.emit(SummaryEvents.OpenedSource({ id: $.props.id, source: id }))
				: $.model,
	},
	view: (h, model) => {
		const p = h.props
		const onOpen = p.openSourcesInApp === true ? (id: string) => SummaryMessage.ClickedSource({ id }) : undefined
		const cite = onOpen === undefined ? {} : { onOpen }
		const long = p.collapseAfter !== undefined && p.text.length > p.collapseAfter
		const clamped = long && !model.expanded && p.status === "done"
		const stale = p.stale === true && !running(p.status)
		const stream = {
			status: p.status === "waiting" ? "waiting" : "streaming",
			text: p.text,
			waitingLabel: p.waitingLabel ?? "Summarizing…",
		} as const
		const regenerate =
			mayRegenerate(p) &&
			h.button
				.attrs({
					type: "button",
					...sx(
						...buttonStyle({ size: "sm", emphasis: stale ? "outline" : "ghost", tone: "neutral" }),
					),
				})
				.on("click", SummaryMessage.ClickedRegenerate())
				.children(p.status === "done" ? "Regenerate" : "Try again")
		return h.section
			.attrs({
				"aria-label": p.title,
				"aria-busy": running(p.status) ? "true" : "false",
				...sx(styles.card, stale && styles.stale),
			})
			.children(
				h.header
					.attrs(sx(styles.head))
					.children(
						AiMark(h),
						h.h3.attrs(sx(styles.title)).children(p.title),
						stale &&
							h.span
								.attrs(sx(styles.staleMark))
								.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.staleDot) }), "Out of date"),
						h.span.attrs(sx(styles.spacer)),
						regenerate,
					),
				// why it's out of date, in view: a title on the mark never showed on touch or focus
				stale && h.p.attrs(sx(styles.staleReason)).children(p.staleReason ?? "Its inputs changed since it was written."),
				p.status === "idle" &&
					h.div.attrs(sx(styles.footer)).children(
						h.p.attrs(sx(styles.idle)).children(p.usage ?? "Not generated yet."),
						p.canRegenerate !== false &&
							h.button
								.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "primary" })) })
								.on("click", SummaryMessage.ClickedGenerate())
								.children("Generate"),
					),
				running(p.status) &&
					Stream(h, mayStop(p) ? { ...stream, onStop: SummaryMessage.ClickedStop() } : stream),
				(p.status === "done" ||
					p.status === "stopped" ||
					((p.status === "failed" || p.status === "refused") && p.text !== "")) &&
					h.div.attrs(sx(clamped && styles.clamp)).children(CitedProse(h, p.text, p.sources, cite)),
				long &&
					p.status === "done" &&
					h.button
						.attrs({ type: "button", "aria-expanded": model.expanded ? "true" : "false", ...sx(styles.more) })
						.on("click", SummaryMessage.ToggledExpanded())
						.children(model.expanded ? "Show less" : "Show more"),
				p.status === "empty" &&
					h.p.attrs({ role: "status", ...sx(styles.idle) }).children(p.notice ?? "Nothing to summarize yet."),
				p.status === "stopped" &&
					h.p.attrs({ role: "status", ...sx(styles.idle) }).children("Stopped before it finished."),
				(p.status === "failed" || p.status === "refused") &&
					h.p
						.attrs({ role: "alert", ...sx(styles.notice, p.status === "refused" && styles.refused) })
						.children(
							p.notice ?? (p.status === "failed" ? "Couldn't write the summary." : "A summary isn't available here."),
						),
				p.sources.length > 0 &&
					!running(p.status) &&
					h.details
						.attrs(sx(styles.sources))
						.children(
							h.summary
								.attrs(sx(styles.summary))
								.children(`${p.sources.length} ${p.sources.length === 1 ? "source" : "sources"}`),
							CiteList(h, { citations: p.sources, ...cite }),
						),
				(p.generatedAt !== undefined || p.by !== undefined) &&
					h.div.attrs(sx(styles.meta)).children(p.by !== undefined && Attribution(h, p.by), p.generatedAt),
			)
	},
})
