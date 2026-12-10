import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Can } from "./domain/Permission.ts"
import { formatTime, relativeTime } from "./domain/Time.ts"
import { buttonStyle } from "./Button.ts"
import { sx, liveRegion } from "./Sx.ts"
import { color, corner, font, space, stroke, density, tracking, weight, state } from "./tokens.stylex.ts"
import { AiMark, Attribution, AttributionData } from "./Attribution.ts"
import { Citation, CitedProse, CiteList } from "./Cite.ts"
import { Stream } from "./Stream.ts"
import { countLabel, labels, localeSource, withLocale } from "./Locale.ts"
import { summaryLabels } from "./locale/en/summary.ts"

const { t } = labels(summaryLabels)

// AI Summary: a summary a model wrote, with the sources it used, a regenerate control, and a stale
// mark once its inputs changed. Text streams in as it's written (through Stream, with Stop), and
// `[n]` markers in the finished text become citation chips. The summary is the app's (a run it
// started); this card only shows it and asks for another.
//
//   Summary(h, { key: "discussion", props: { id, title: "Discussion summary", status, text, sources, stale },
//     onEmit: { RequestedGenerate, RequestedRegenerate, RequestedStop, OpenedSource } })

// A generation is a run, so the words it shares with one (waiting, succeeded, stopped, failed, refused)
// are RunStatus's. The rest belong to a summary alone: nothing asked for yet, text arriving, and a run
// that found nothing to say.
export const SummaryStatus = /* @__PURE__ */ Schema.Literals([
	/** nothing generated yet: the card offers to generate */
	"idle",
	/** requested, nothing written yet */
	"waiting",
	"streaming",
	"succeeded",
	"stopped",
	/** it ran and found nothing to say (no answer, nothing to summarize); `notice` says so */
	"empty",
	"failed",
	/** the request was refused (plan, credits, switched off); `notice` says why */
	"refused",
])
export type SummaryStatus = typeof SummaryStatus.Type

export const SummaryProps = /* @__PURE__ */ Schema.Struct({
	/** the id agents see this by; `summary:<id>` when left out */
	agentId: Schema.optional(Schema.String),
	/** identifies the summary in the events it sends */
	id: Schema.String,
	/** the card's heading: "Summary" */
	title: Schema.String,
	/** where it stands: idle, waiting, streaming, succeeded, stopped, empty, failed or refused */
	status: SummaryStatus,
	/** Markdown; `[n]` names the source whose label is n */
	text: Schema.String,
	/** what it was written from, numbered; `[n]` in the text cites one */
	sources: Schema.Array(Citation),
	/** its inputs changed since it was written */
	stale: Schema.optional(Schema.Boolean),
	/** why it's out of date, shown with Regenerate: "5 new comments since" */
	staleReason: Schema.optional(Schema.String),
	/** when it was written, as an ISO timestamp; shown with `locale` and `timeZone` */
	generatedAt: Schema.optional(Schema.String),
	/** now, as an ISO timestamp, to say "Generated 2 hours ago"; a date and time when absent */
	now: Schema.optional(Schema.String),
	/** formats `generatedAt`; the reader's own when left out */
	locale: Schema.optional(Schema.String),
	/** the time zone for `generatedAt`; the reader's own when left out */
	timeZone: Schema.optional(Schema.String),
	/** who asked for it, or what wrote it */
	attribution: Schema.optional(AttributionData),
	/** for failed and refused: what went wrong and what to do, as a sentence */
	notice: Schema.optional(Schema.String),
	/**
	 * what the viewer may do: "regenerate" shows Generate and Regenerate (not for a viewer, or a plan
	 * without it); "stop" shows Stop (not when the run can't be cancelled). Both when left out.
	 */
	can: Schema.optional(Can(["regenerate", "stop"])),
	/** what a run costs, said before it runs: "Uses 1 credit" */
	usage: Schema.optional(Schema.String),
	/** the app opens sources itself (`RequestedOpenSource`) instead of following their links */
	openSourcesInApp: Schema.optional(Schema.Boolean),
	/** what shows while nothing has arrived: "Searching…" (default "Summarizing…") */
	waitingLabel: Schema.optional(Schema.String),
	/** collapse text longer than this many characters behind "Show more" */
	collapseAfter: Schema.optional(Schema.Number),
})
export type SummaryProps = typeof SummaryProps.Type

const SummaryModel = /* @__PURE__ */ Schema.Struct({ expanded: Schema.Boolean })
type SummaryModel = typeof SummaryModel.Type

export const SummaryMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedGenerate: {},
	ClickedRegenerate: {},
	ClickedStop: {},
	ToggledExpanded: {},
	ClickedSource: { id: Schema.String },
})

export const SummaryEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person asked for a first summary */
	RequestedGenerate: { id: Schema.String },
	/** a new run; the old text stays until the new one arrives */
	RequestedRegenerate: { id: Schema.String },
	/** the person stopped the run */
	RequestedStop: { id: Schema.String },
	/** the person opened a source, when `openSourcesInApp` is set */
	RequestedOpenSource: { id: Schema.String, source: Schema.String },
})

/** "2 hours ago" when the app passes `now` (a date from a week away), else the date and time. */
const generatedText = (at: string, p: SummaryProps) => relativeTime(at, p.now, p)

const running = (status: SummaryStatus) => status === "waiting" || status === "streaming"
const allowed = (props: SummaryProps, action: "regenerate" | "stop") => props.can === undefined || props.can.includes(action)
const mayStop = (props: SummaryProps) => allowed(props, "stop") && running(props.status)
const mayRegenerate = (props: SummaryProps) =>
	allowed(props, "regenerate") &&
	(props.status === "succeeded" || props.status === "failed" || props.status === "stopped" || props.status === "empty")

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
			enabled: (_model, props) => props.status === "idle" && allowed(props, "regenerate"),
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
		borderRadius: corner.card,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	stale: { backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", minHeight: 28 },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg, letterSpacing: tracking.title },
	// at the row's end, and at the end of its own line when the head wraps on a narrow screen
	end: { marginInlineStart: "auto" },
	staleMark: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: 20,
		paddingInline: space.sm,
		borderRadius: corner.pill,
		fontSize: font.xs,
		fontWeight: weight.medium,
		color: color.muted,
		backgroundColor: color.panel,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		whiteSpace: "nowrap",
	},
	staleDot: { width: 6, height: 6, borderRadius: corner.pill, backgroundColor: color.warning },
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
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		borderRadius: `calc(${corner.control} - 2px)`,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	sources: { display: "flex", flexDirection: "column", gap: space.sm },
	summary: { display: { default: null, "@media (pointer: coarse)": "flex" }, alignItems: "center", minBlockSize: { default: null, "@media (pointer: coarse)": density.control }, fontSize: font.sm, color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, cursor: "pointer", width: "fit-content" },
	notice: { margin: 0, fontSize: font.sm, color: color.danger },
	refused: { color: color.muted },
	idle: { margin: 0, fontSize: font.sm, color: color.muted },
	staleReason: { margin: 0, fontSize: font.xs, color: color.muted },
	footer: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md },
	// a finger needs 40px
	touch: { minHeight: { default: null, "@media (pointer: coarse)": density.control } },
	inert: { opacity: state.disabled, cursor: "default" },
})

const Again = /* @__PURE__ */ Html.ref("Summary.again", "button")

export const Summary = /* @__PURE__ */ Html.component({
	name: "Summary",
	props: SummaryProps,
	model: SummaryModel,
	message: SummaryMessage,
	events: SummaryEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ expanded: false }),
	subscriptions: ($) => [SummaryAgent($)],
	update: {
		ClickedGenerate: ($) =>
			$.props.status === "idle" && allowed($.props, "regenerate")
				? // Generate goes away once the run starts: focus moves to the run's own button in the head
					$.emit(SummaryEvents.RequestedGenerate({ id: $.props.id })).run(
						HtmlCommand.focus(Again, () => Component.noop),
					)
				: $.model,
		ClickedRegenerate: ($) =>
			mayRegenerate($.props) ? $.emit(SummaryEvents.RequestedRegenerate({ id: $.props.id })) : $.model,
		ClickedStop: ($) => (mayStop($.props) ? $.emit(SummaryEvents.RequestedStop({ id: $.props.id })) : $.model),
		ToggledExpanded: ($) => $.evolve({ expanded: (e) => !e }),
		ClickedSource: ($, { id }) =>
			$.props.sources.some((s) => s.id === id)
				? $.emit(SummaryEvents.RequestedOpenSource({ id: $.props.id, source: id }))
				: $.model,
	},
	view: (h, model) => {
		const p = withLocale(h, h.props)
		const onOpen = p.openSourcesInApp === true ? (id: string) => SummaryMessage.ClickedSource({ id }) : undefined
		const cite = onOpen === undefined ? {} : { onOpen }
		const long = p.collapseAfter !== undefined && p.text.length > p.collapseAfter
		const clamped = long && !model.expanded && p.status === "succeeded"
		const stale = p.stale === true && !running(p.status)
		const stream = {
			status: p.status === "waiting" ? "waiting" : "streaming",
			// `[n]` markers become chips once the text is done; raw brackets mid-stream read as noise
			text: p.text.replaceAll(/ ?\[\d+\]/gu, "").replace(/ ?\[\d*$/u, ""),
			waitingLabel: p.waitingLabel ?? "Summarizing…",
		} as const
		// One button through the whole run: it stays (inert) while a run goes, so focus that started a
		// run isn't dropped on the page body when the button would otherwise vanish.
		const regenerate =
			allowed(p, "regenerate") &&
			p.status !== "idle" &&
			p.status !== "refused" &&
			h.button
				.ref(Again)
				.attrs({
					type: "button",
					"aria-disabled": mayRegenerate(p) ? undefined : "true",
					...sx(
						...buttonStyle({ size: "sm", emphasis: stale ? "outline" : "ghost", tone: "neutral" }),
						styles.end,
						styles.touch,
						!mayRegenerate(p) && styles.inert,
					),
				})
				.on("click", SummaryMessage.ClickedRegenerate())
				.children(p.status === "failed" || p.status === "stopped" ? t(h, "summary.tryAgain") : t(h, "summary.regenerate"))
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
								.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.staleDot) }), t(h, "summary.outOfDate")),
						regenerate,
					),
				// why it's out of date, in view: a title on the mark never showed on touch or focus
				stale && h.p.attrs(sx(styles.staleReason)).children(p.staleReason ?? t(h, "summary.itsInputsChangedSince")),
				p.status === "idle" &&
					h.div.attrs(sx(styles.footer)).children(
						h.p.attrs(sx(styles.idle)).children(p.usage ?? t(h, "summary.notGeneratedYet")),
						allowed(p, "regenerate") &&
							h.button
								.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "primary" }), styles.touch) })
								.on("click", SummaryMessage.ClickedGenerate())
								.children(t(h, "summary.generate")),
					),
				running(p.status) &&
					Stream(h, mayStop(p) ? { ...stream, onStop: SummaryMessage.ClickedStop() } : stream),
				(p.status === "succeeded" ||
					p.status === "stopped" ||
					((p.status === "failed" || p.status === "refused") && p.text !== "")) &&
					h.div.attrs(sx(clamped && styles.clamp)).children(CitedProse(h, p.text, p.sources, cite)),
				long &&
					p.status === "succeeded" &&
					h.button
						.attrs({ type: "button", "aria-expanded": model.expanded ? "true" : "false", ...sx(styles.more) })
						.on("click", SummaryMessage.ToggledExpanded())
						.children(model.expanded ? t(h, "summary.showLess") : t(h, "summary.showMore")),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.idle) }).children(p.status === "empty" ? p.notice ?? t(h, "summary.nothingToSummarizeYet") : null),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.idle) }).children(p.status === "stopped" ? t(h, "summary.stoppedBeforeItFinished") : null),
				(p.status === "failed" || p.status === "refused") &&
					h.p
						.attrs({ role: "alert", ...sx(styles.notice, p.status === "refused" && styles.refused) })
						.children(
							p.notice ?? (p.status === "failed" ? t(h, "summary.couldnTWriteThe") : t(h, "summary.aSummaryIsnT")),
						),
				p.sources.length > 0 &&
					!running(p.status) &&
					h.details
						.attrs(sx(styles.sources))
						.children(
							h.summary
								.attrs(sx(styles.summary))
								.children(countLabel(h, p.sources.length, "source", p.locale)),
							CiteList(h, { citations: p.sources, ...cite }),
						),
				(p.generatedAt !== undefined || p.attribution !== undefined) &&
					h.div.attrs(sx(styles.meta)).children(
						p.attribution !== undefined && Attribution(h, p.attribution),
						p.generatedAt !== undefined &&
							h.time
								.attrs({ datetime: p.generatedAt, title: formatTime(p.generatedAt, p) })
								.children(t(h, "summary.generatedGeneratedtext", { generatedText: generatedText(p.generatedAt, p) })),
					),
			)
	},
})
