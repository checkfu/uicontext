import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Button, buttonStyle } from "./Button.ts"
import { sx } from "./Sx.ts"
import type { Style } from "./Sx.ts"
import { color, corner, elevation, font, space, stroke, weight, typography } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { statesLabels } from "./locale/en/states.ts"

const { t } = labels(statesLabels)

// Empty State: the states every screen has besides "here is your data".
//
// - `EmptyState`: nothing here yet, why, and the one thing to do about it.
// - Loading placeholders are Skeleton's (`SkeletonList` for a ready-made one).
// - `ErrorBanner`: a typed rejection, by its `_tag`, as one sentence and one next step. The app
//   gives the table from its doc ("`NotAnAdministrator` → Only admins can change this. Ask an
//   admin."), so the copy lives with the app and the banner never shows a raw tag.

const styles = stylex.create({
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
	// inside a table, a list or a panel: smaller type, and it fills the space it's given
	emptyCompact: { flexGrow: 1, gap: space.xs, paddingInline: space.xxl },
	emptyCompactTitle: { fontSize: font.base },
	emptyCompactHint: { fontSize: font.sm },
	emptyIcon: { fontSize: font.xl, color: color.faint, lineHeight: 1 },
	emptyTitle: { margin: 0, fontSize: font.lg, fontFamily: typography.sectionFamily, fontWeight: typography.sectionWeight, letterSpacing: typography.sectionTracking, color: color.fg },
	emptyHint: { margin: 0, maxWidth: "48ch", fontSize: font.base, lineHeight: 1.5, color: color.muted },
	emptyActions: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: space.md, marginTop: space.sm },
	banner: {
		display: "flex",
		// the actions drop under the sentence when the banner is too narrow for both
		flexWrap: "wrap",
		alignItems: "flex-start",
		gap: space.lg,
		paddingBlock: space.lg,
		paddingInline: space.lg,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		fontSize: font.base,
		color: color.fg,
		lineHeight: 1.5,
	},
	// the tone shows only in the small dot beside the sentence
	danger: {},
	warning: {},
	info: {},
	neutral: { backgroundColor: color.raised, boxShadow: "none" },
	mark: { flexShrink: 0, width: 8, height: 8, marginTop: "calc((1.5em - 8px) / 2)", borderRadius: corner.pill },
	markDanger: { backgroundColor: color.danger },
	markWarning: { backgroundColor: color.warning },
	markInfo: { backgroundColor: color.info },
	markNeutral: { backgroundColor: color.muted },
	text: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, flexBasis: "14rem", minWidth: 0 },
	sentence: { margin: 0, fontWeight: weight.medium },
	nextStep: { margin: 0, color: color.muted },
	actions: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, marginInlineStart: "auto" },
	link: { textDecoration: "none" },
})

// ---------------------------------------------------------------------------
// EmptyState
// ---------------------------------------------------------------------------

export interface EmptyStateOptions<C> {
	/** what isn't here, plainly: "No connectors yet" */
	readonly title: string
	/** why, or what will appear here: "Connected apps show here. Agents use only the ones you connect." */
	readonly hint?: string
	/** one character or symbol, decorative */
	readonly icon?: string
	/** the one thing to do about it: usually a single Button */
	readonly actions?: C
	/** the title's heading level, when the empty state stands for a whole page or section; a paragraph by default */
	readonly headingLevel?: 2 | 3
	/** `compact` inside a table, a list or a panel; `comfortable`, for a page or section, by default */
	readonly density?: "comfortable" | "compact"
	/** @deprecated Use `headingLevel`. */
	readonly heading?: "h2" | "h3" | "p"
	/** @deprecated Use `density`. */
	readonly variant?: "page" | "compact"
	/** StyleX styles applied after the empty state's own. */
	readonly style?: Style
}

/** A purposeful empty state: what isn't here, why, and what to do. Also the "not found" page of an object. */
export const EmptyState = <M, C extends View.Children<M> = never>(h: Html.H<M>, options: EmptyStateOptions<C>) => {
	const level = options.headingLevel ?? (options.heading === "h2" ? 2 : options.heading === "h3" ? 3 : undefined)
	const title = level === 2 ? h.h2 : level === 3 ? h.h3 : h.p
	const compact = (options.density ?? (options.variant === "compact" ? "compact" : "comfortable")) === "compact"
	return h.div
		.attrs(sx(styles.empty, compact && styles.emptyCompact, options.style))
		.children(
			options.icon !== undefined &&
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.emptyIcon) }).children(options.icon),
			title.attrs(sx(styles.emptyTitle, compact && styles.emptyCompactTitle)).children(options.title),
			options.hint !== undefined && h.p.attrs(sx(styles.emptyHint, compact && styles.emptyCompactHint)).children(options.hint),
			options.actions !== undefined && h.div.attrs(sx(styles.emptyActions)).children(options.actions),
		)
}

// ---------------------------------------------------------------------------
// ErrorBanner
// ---------------------------------------------------------------------------

/** How one rejection reads: a sentence, what to do next, and the control that does it. */
export const RejectionCopy = /* @__PURE__ */ Schema.Struct({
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

export const ErrorBannerProps = /* @__PURE__ */ Schema.Struct({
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

export const ErrorBannerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedAction: {},
	ClickedDismiss: {},
})

export const ErrorBannerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person asked for the next step of this rejection */
	RequestedAction: { rejection: Schema.String },
	/** the person dismissed the banner; stop passing this rejection */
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
export const ErrorBanner = /* @__PURE__ */ Html.component({
	name: "ErrorBanner",
	props: ErrorBannerProps,
	model: Schema.Null,
	message: ErrorBannerMessage,
	events: ErrorBannerEvents,
	reads: { locale: localeSource },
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
								.attrs({ "aria-label": t(h, "states.dismiss") })
								.on("click", ErrorBannerMessage.ClickedDismiss())
								.children("×"),
					),
			)
	},
})
