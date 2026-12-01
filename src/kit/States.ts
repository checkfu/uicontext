import { UiSchema } from "@effect/ui"
import type { View } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Button, buttonStyle } from "../Button.ts"
import { sx } from "../Sx.ts"
import type { Style } from "../Sx.ts"
import { color, font, radius, shadow, space } from "../tokens.stylex.ts"

// K-STATES: the states every screen has besides "here is your data".
//
// - `Skeleton`: a placeholder while something loads, announced once as busy.
// - `Empty`: nothing here yet, why, and the one thing to do about it.
// - `ErrorBanner`: a typed rejection, by its `_tag`, as one sentence and one next step. The app
//   gives the table from its doc ("`NotAnAdministrator` → Only admins can change this. Ask an
//   admin."), so the copy lives with the app and the banner never shows a raw tag.

const pulse = stylex.keyframes({
	"0%": { opacity: 1 },
	"50%": { opacity: 0.45 },
	"100%": { opacity: 1 },
})

const appear = stylex.keyframes({ from: { opacity: 0 } })

const styles = stylex.create({
	// waits a moment before it shows, so a fast load never flashes a placeholder
	skeleton: {
		display: "flex", flexDirection: "column", gap: space.md, paddingBlock: space.xs,
		animationName: { default: appear, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "300ms",
		animationDelay: "150ms",
		animationFillMode: "both",
	},
	bar: {
		height: 12,
		borderRadius: radius.sm,
		backgroundColor: color.hover,
		animationName: { default: pulse, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "1.4s",
		animationIterationCount: "infinite",
		animationTimingFunction: "ease-in-out",
	},
	row: { display: "flex", alignItems: "center", gap: space.lg, height: 32 },
	dot: { flexShrink: 0, width: 16, height: 16, borderRadius: radius.full, backgroundColor: color.hover },
	block: { height: 96, borderRadius: radius.lg },
	// line widths vary so the placeholder reads as text, not a grid
	w0: { width: "92%" },
	w1: { width: "76%" },
	w2: { width: "84%" },
	w3: { width: "64%" },
	w4: { width: "88%" },
	w5: { width: "70%" },
	grow: { flexGrow: 1 },
	empty: {
		display: "flex",
		flexDirection: "column",
		alignItems: "center",
		justifyContent: "center",
		gap: space.sm,
		paddingBlock: space.xxl,
		paddingInline: space.xl,
		textAlign: "center",
	},
	emptyIcon: { fontSize: font.xl, color: color.faint, lineHeight: 1 },
	emptyTitle: { margin: 0, fontSize: font.lg, fontWeight: 600, color: color.fg, letterSpacing: "-0.01em" },
	emptyHint: { margin: 0, maxWidth: "48ch", fontSize: font.base, lineHeight: 1.5, color: color.muted },
	emptyActions: { display: "flex", gap: space.md, marginTop: space.sm },
	banner: {
		display: "flex",
		alignItems: "flex-start",
		gap: space.lg,
		paddingBlock: space.lg,
		paddingInline: space.lg,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
		fontSize: font.base,
		color: color.fg,
		lineHeight: 1.5,
	},
	// the tone shows only in the small dot beside the sentence
	danger: {},
	warning: {},
	info: {},
	neutral: { backgroundColor: color.raised, boxShadow: "none" },
	mark: { flexShrink: 0, width: 8, height: 8, marginTop: "calc((1.5em - 8px) / 2)", borderRadius: radius.full },
	markDanger: { backgroundColor: color.danger },
	markWarning: { backgroundColor: color.warning },
	markInfo: { backgroundColor: color.info },
	markNeutral: { backgroundColor: color.muted },
	text: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	sentence: { margin: 0, fontWeight: 500 },
	nextStep: { margin: 0, color: color.muted },
	actions: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0 },
	link: { textDecoration: "none" },
})

// ---------------------------------------------------------------------------
// Skeleton
// ---------------------------------------------------------------------------

export interface SkeletonOptions {
	/** what is loading, for screen readers: "Loading members" */
	readonly label: string
	/** text lines, list rows with a leading mark, or one block (a card, a chart) */
	readonly shape?: "text" | "rows" | "block"
	/** how many lines or rows; 3 by default */
	readonly count?: number
	readonly style?: Style
}

const widths = [styles.w0, styles.w1, styles.w2, styles.w3, styles.w4, styles.w5]

/** A loading placeholder in the shape of what will come. Announced as busy, never read line by line. */
export const Skeleton = <M>(h: Html.H<M>, options: SkeletonOptions) => {
	const count = Math.max(1, options.count ?? 3)
	const shape = options.shape ?? "text"
	return h.div
		.attrs({ role: "status", "aria-busy": "true", "aria-label": options.label, ...sx(styles.skeleton, options.style) })
		.children(
			shape === "block"
				? h.div.attrs({ "aria-hidden": "true", ...sx(styles.bar, styles.block) })
				: Array.from({ length: count }, (_, i) =>
						shape === "rows"
							? h.div
									.attrs({ "aria-hidden": "true", ...sx(styles.row) })
									.children(
										h.span.attrs(sx(styles.dot)),
										h.span.attrs(sx(styles.bar, styles.grow, widths[i % widths.length])),
									)
							: h.div.attrs({ "aria-hidden": "true", ...sx(styles.bar, widths[i % widths.length]) }),
					),
		)
}

// ---------------------------------------------------------------------------
// Empty
// ---------------------------------------------------------------------------

export interface EmptyOptions<C> {
	/** what isn't here, plainly: "No connectors yet" */
	readonly title: string
	/** why, or what will appear here: "Connected apps show here. Agents use only the ones you connect." */
	readonly hint?: string
	/** one character or symbol, decorative */
	readonly icon?: string
	/** the one thing to do about it: usually a single Button */
	readonly actions?: C
	/** a heading level for the title when the empty state stands for a whole page */
	readonly heading?: "h2" | "h3" | "p"
	readonly style?: Style
}

/** A purposeful empty state: what isn't here, why, and what to do. Also the "not found" page of an object. */
export const Empty = <M, C extends View.Children<M> = never>(h: Html.H<M>, options: EmptyOptions<C>) => {
	const title = options.heading === "h2" ? h.h2 : options.heading === "h3" ? h.h3 : h.p
	return h.div
		.attrs(sx(styles.empty, options.style))
		.children(
			options.icon !== undefined &&
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.emptyIcon) }).children(options.icon),
			title.attrs(sx(styles.emptyTitle)).children(options.title),
			options.hint !== undefined && h.p.attrs(sx(styles.emptyHint)).children(options.hint),
			options.actions !== undefined && h.div.attrs(sx(styles.emptyActions)).children(options.actions),
		)
}

// ---------------------------------------------------------------------------
// ErrorBanner
// ---------------------------------------------------------------------------

/** How one rejection reads: a sentence, what to do next, and the control that does it. */
export const RejectionCopy = Schema.Struct({
	/** what happened, in the person's words: "Only admins can change spend limits." */
	sentence: Schema.String,
	/** what to do about it: "Ask an admin to raise it." */
	nextStep: Schema.optional(Schema.String),
	/** the label of the control that does the next step: "Reconnect" */
	action: Schema.optional(Schema.String),
	/** when the next step is a page, its URL: the action becomes a link */
	href: Schema.optional(Schema.String),
	/** danger by default; warning for limits and money, info for "someone else got there first" */
	tone: Schema.optional(Schema.Literals(["danger", "warning", "info", "neutral"])),
	/** handled without a word (the screen refreshes): the banner renders nothing */
	quiet: Schema.optional(Schema.Boolean),
})
export type RejectionCopy = typeof RejectionCopy.Type

/** The copy for a rejection's tag, or the fallback. Use it for inline messages that aren't banners. */
export const describeRejection = (
	copy: Readonly<Record<string, RejectionCopy>>,
	rejection: string,
	fallback: RejectionCopy = defaultFallback,
): RejectionCopy => copy[rejection] ?? fallback

const defaultFallback: RejectionCopy = {
	sentence: "That didn't work.",
	nextStep: "Try again. If it keeps happening, reload the page.",
}

const WRAPPERS = new Set(["Rejected", "Denied"])
const tagIn = (value: unknown): string | undefined =>
	typeof value === "object" && value !== null && "_tag" in value && typeof value._tag === "string"
		? value._tag
		: undefined

/**
 * The rejection's tag inside a command's failure, whatever wraps it: a tag itself ("PageNotFound"),
 * a tagged error, DomainEffectUI's `Rejected { rejection }` and `Denied { error }`, or a
 * `{ reason: { _tag } }`. Undefined when there's none (a wrapper without its rejection).
 */
export const rejectionTag = (failure: unknown): string | undefined => {
	if (typeof failure === "string") return failure === "" ? undefined : failure
	if (typeof failure !== "object" || failure === null) return undefined
	const f = failure as { readonly rejection?: unknown; readonly error?: unknown; readonly reason?: unknown }
	const own = tagIn(failure)
	return tagIn(f.rejection) ?? tagIn(f.error) ?? tagIn(f.reason) ?? (own === undefined || WRAPPERS.has(own) ? undefined : own)
}

/**
 * One sentence for a command's failure: the app's words for its rejection tag (a sentence, or a
 * RejectionCopy as ErrorBanner takes), or the fallback.
 */
export const sentenceOf = (
	copy: Readonly<Record<string, string | RejectionCopy>>,
	failure: unknown,
	fallback = "That didn't work. Try again.",
): string => {
	const tag = rejectionTag(failure)
	const found = tag !== undefined && Object.hasOwn(copy, tag) ? copy[tag] : undefined
	return found === undefined ? fallback : typeof found === "string" ? found : found.sentence
}

export const ErrorBannerProps = Schema.Struct({
	/** this banner's id for agents, unique on the page: "spend-limit-error" */
	agentId: Schema.optional(Schema.String),
	/** the rejection's `_tag`, or null for no banner */
	rejection: Schema.NullOr(Schema.String),
	/** the app's table: one entry per rejection tag */
	copy: Schema.Record(Schema.String, RejectionCopy),
	/** for a tag the table lacks; a generic "That didn't work" by default */
	fallback: Schema.optional(RejectionCopy),
	/** shows a dismiss button that emits RequestedDismiss */
	dismissible: Schema.optional(Schema.Boolean),
	/** announce at once (a failed action) or politely (a state the page is in) */
	urgent: Schema.optional(Schema.Boolean),
})
export type ErrorBannerProps = typeof ErrorBannerProps.Type

export const ErrorBannerMessage = UiSchema.TaggedEnum({
	ClickedAction: {},
	ClickedDismiss: {},
})

export const ErrorBannerEvents = UiSchema.TaggedEnum({
	/** the person asked for the next step of this rejection */
	RequestedAction: { rejection: Schema.String },
	RequestedDismiss: { rejection: Schema.String },
})

const shown = (props: ErrorBannerProps): RejectionCopy | null => {
	if (props.rejection === null) {
		return null
	}
	const copy = describeRejection(props.copy, props.rejection, props.fallback ?? defaultFallback)
	return copy.quiet === true ? null : copy
}

/** Agents read the sentence and next step, and can take the next step or dismiss, as a person would. */
const ErrorBannerAgent = Agent.contract({
	component: "ErrorBanner",
	message: ErrorBannerMessage,
	id: (props: ErrorBannerProps) => props.agentId ?? "error-banner",
	label: (_model: null, props) => (props.rejection === null ? "No error" : `Error: ${props.rejection}`),
	snapshot: {
		schema: Schema.Struct({
			rejection: Schema.NullOr(Schema.String),
			sentence: Schema.NullOr(Schema.String),
			nextStep: Schema.NullOr(Schema.String),
			action: Schema.NullOr(Schema.String),
		}),
		from: (_model: null, props) => {
			const copy = shown(props)
			return {
				rejection: copy === null ? null : props.rejection,
				sentence: copy?.sentence ?? null,
				nextStep: copy?.nextStep ?? null,
				action: copy?.action ?? null,
			}
		},
	},
	actions: {
		ClickedAction: {
			description: "Take the banner's next step (its `action`)",
			// a link is navigation, not an action an agent sends here
			enabled: (_model, props) => {
				const copy = shown(props)
				return copy !== null && copy.action !== undefined && copy.href === undefined
			},
		},
		ClickedDismiss: {
			description: "Dismiss the banner",
			enabled: (_model, props) => shown(props) !== null && props.dismissible === true,
		},
	},
})

const toneStyles = {
	danger: [styles.danger, styles.markDanger],
	warning: [styles.warning, styles.markWarning],
	info: [styles.info, styles.markInfo],
	neutral: [styles.neutral, styles.markNeutral],
} as const

/**
 * A typed rejection as one sentence and one next step. The banner is controlled: the app passes the
 * rejection's tag (or null), and hears `RequestedAction` and `RequestedDismiss`.
 */
export const ErrorBanner = Html.component({
	name: "ErrorBanner",
	props: ErrorBannerProps,
	model: Schema.Null,
	message: ErrorBannerMessage,
	events: ErrorBannerEvents,
}).make({
	init: () => null,
	subscriptions: ($) => [ErrorBannerAgent($)],
	update: {
		ClickedAction: ($) =>
			$.props.rejection === null
				? $.model
				: $.emit(ErrorBannerEvents.RequestedAction({ rejection: $.props.rejection })),
		ClickedDismiss: ($) =>
			$.props.rejection === null
				? $.model
				: $.emit(ErrorBannerEvents.RequestedDismiss({ rejection: $.props.rejection })),
	},
	view: (h) => {
		const copy = shown(h.props)
		if (copy === null) {
			return h.div.attrs({ role: "status", "aria-live": "polite" })
		}
		const [box, mark] = toneStyles[copy.tone ?? "danger"]
		return h.div
			.attrs({
				role: h.props.urgent === false ? "status" : "alert",
				"data-rejection": h.props.rejection ?? undefined,
				...sx(styles.banner, box),
			})
			.children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark, mark) }),
				h.div
					.attrs(sx(styles.text))
					.children(
						h.p.attrs(sx(styles.sentence)).children(copy.sentence),
						copy.nextStep !== undefined && h.p.attrs(sx(styles.nextStep)).children(copy.nextStep),
					),
				(copy.action !== undefined || h.props.dismissible === true) &&
					h.div.attrs(sx(styles.actions)).children(
						copy.action !== undefined &&
							(copy.href !== undefined
								? h.a
										.attrs({
											href: copy.href,
											...sx(...buttonStyle({ size: "sm" }), styles.link),
										})
										.children(copy.action)
								: Button(h, { size: "sm" })
										.on("click", ErrorBannerMessage.ClickedAction())
										.children(copy.action)),
						h.props.dismissible === true &&
							Button(h, { size: "sm", emphasis: "ghost", iconOnly: true })
								.attrs({ "aria-label": "Dismiss" })
								.on("click", ErrorBannerMessage.ClickedDismiss())
								.children("×"),
					),
			)
	},
})
