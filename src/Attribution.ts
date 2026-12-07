import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Actor, ActorKind } from "./domain/Actor.ts"
import { formatTime } from "./domain/Time.ts"
import { Avatar } from "./Glyph.ts"
import { sx } from "./Sx.ts"
import { color, corner, font, space, stroke, density, weight } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { attributionLabels } from "./locale/en/attribution.ts"

const { t } = labels(attributionLabels)

// Attribution: who did this, for whom, and who approved it, under any outward action or AI-made change:
// "Sent by Scout on behalf of Ana · approved by Ben", "Ana via the API", "Routine: Monday
// incidents". An agent never reads as a person: agents, routines and integrations get their own
// mark and color. All words come from the caller, already in its language; this only arranges them.
//
//   Attribution(h, { action: "Sent", actor: agent, onBehalfOf: ana, approvedBy: ben, at: "2026-11-29T10:00:00Z" })
//   Attribution(h, { actor: agent, iconOnly: true })   // just the mark, for a table cell's corner
//   AiMark(h)                                       // "AI", for a value a model wrote

// The actor lives in the domain; these names stay for code that imports them from here.
export { Actor, ActorKind }

export const AttributionData = /* @__PURE__ */ Schema.Struct({
	/** what happened, as a past-tense verb: "Sent", "Posted", "Edited". Leave out for a plain byline. */
	action: Schema.optional(Schema.String),
	/** who did it */
	actor: Actor,
	/** the person an agent or routine acted for */
	onBehalfOf: Schema.optional(Actor),
	/** the tool or place it went through: "the API", "#support", "MCP" */
	via: Schema.optional(Schema.String),
	approvedBy: Schema.optional(Actor),
	/** an ISO timestamp; shown in the reader's locale */
	at: Schema.optional(Schema.String),
	/** a link back to where it came from (the source thread, the run) */
	href: Schema.optional(Schema.String),
	hrefLabel: Schema.optional(Schema.String),
})
export type AttributionData = typeof AttributionData.Type

/** The words between the names, for callers in other languages. */
export interface AttributionWords {
	readonly by: string
	readonly onBehalfOf: string
	readonly via: string
	readonly approvedBy: string
}

const ENGLISH: AttributionWords = { by: "by", onBehalfOf: "on behalf of", via: "via", approvedBy: "approved by" }

const styles = stylex.create({
	line: {
		display: "inline-flex",
		flexWrap: "wrap",
		alignItems: "center",
		columnGap: space.xs,
		rowGap: space.xxs,
		maxWidth: "100%",
		minWidth: 0,
		fontSize: font.sm,
		color: color.faint,
		lineHeight: 1.4,
	},
	// a long name ends in an ellipsis rather than pushing the line wider than its container
	name: {
		minWidth: 0,
		maxWidth: "100%",
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		color: color.muted,
		fontWeight: weight.medium,
		textDecoration: "none",
	},
	nameLink: {
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		// a finger gets the control height; the margin keeps the line where it was
		paddingBlock: { default: null, "@media (pointer: coarse)": `calc((${density.control} - 1lh) / 2)` },
		marginBlock: { default: null, "@media (pointer: coarse)": `calc((1lh - ${density.control}) / 2)` },
	},
	agent: { color: color.agent },
	dot: { color: color.faint },
	link: {
		// a finger gets the control height; the margin keeps the line where it was
		paddingBlock: { default: null, "@media (pointer: coarse)": `calc((${density.control} - 1lh) / 2)` },
		marginBlock: { default: null, "@media (pointer: coarse)": `calc((1lh - ${density.control}) / 2)` },
		color: color.muted,
		textDecoration: "underline",
		textUnderlineOffset: 2,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		borderRadius: `calc(${corner.control} - 2px)`,
	},
	compact: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: 16,
		height: 16,
		borderRadius: corner.tag,
		fontSize: 9,
		fontWeight: weight.semibold,
		color: color.agent,
		backgroundColor: color.selected,
	},
	compactPerson: { color: color.muted, backgroundColor: color.selected },
	// a quiet neutral chip; only the spark carries the agent hue
	ai: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: 20,
		paddingInline: space.sm,
		borderRadius: corner.pill,
		fontSize: font.xs,
		fontWeight: weight.medium,
		lineHeight: 1,
		color: color.muted,
		backgroundColor: color.panel,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		whiteSpace: "nowrap",
	},
	spark: { color: color.agent, fontSize: 10 },
})

const MARKS: Record<ActorKind, string> = { person: "", agent: "✦", routine: "↻", integration: "⇄", system: "⚙" }

const NameOf = <M>(h: Html.H<M>, actor: Actor) => {
	const style = sx(styles.name, actor.kind !== "person" && styles.agent, actor.href !== undefined && styles.nameLink)
	return actor.href !== undefined
		? h.a.attrs({ href: actor.href, title: actor.name, ...style }).children(actor.name)
		: h.span.attrs({ title: actor.name, ...style }).children(actor.name)
}

/** The whole sentence, for a title or a screen reader. */
export const attributionText = (a: AttributionData, words: AttributionWords = ENGLISH) =>
	[
		a.action === undefined ? a.actor.name : `${a.action} ${words.by} ${a.actor.name}`,
		a.onBehalfOf !== undefined ? `${words.onBehalfOf} ${a.onBehalfOf.name}` : undefined,
		a.via !== undefined ? `${words.via} ${a.via}` : undefined,
	]
		.filter((s) => s !== undefined)
		.join(" ") + (a.approvedBy !== undefined ? `, ${words.approvedBy} ${a.approvedBy.name}` : "")

export interface AttributionOptions extends AttributionData {
	/** only the actor's mark, with the sentence as its accessible name (a cell's corner) */
	readonly iconOnly?: boolean
	/** @deprecated Use `iconOnly`. */
	readonly compact?: boolean
	/** show the actor's avatar before the line */
	readonly avatar?: boolean
	/** the words between the names ("by", "on behalf of", "via"), for other languages; English by default */
	readonly words?: AttributionWords
	/** the locale for the time; the reader's when left out */
	readonly locale?: string
	/** the time zone for the time; the reader's when left out */
	readonly timeZone?: string
}

/** An attribution line. A view function: it has no state and nothing to act on but its links. */
export const Attribution = <M>(h: Html.H<M>, options: AttributionOptions) => {
	const words = options.words ?? ENGLISH
	const sentence = attributionText(options, words)
	if ((options.iconOnly ?? options.compact) === true) {
		return h.span
			.attrs({
				role: "img",
				"aria-label": sentence,
				title: sentence,
				...sx(styles.compact, options.actor.kind === "person" && styles.compactPerson),
			})
			.children(MARKS[options.actor.kind] === "" ? (options.actor.name[0] ?? "?").toUpperCase() : MARKS[options.actor.kind])
	}
	const dot = () => h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }).children("·")
	return h.span
		.attrs(sx(styles.line))
		.children(
			options.avatar === true &&
				Avatar(h, { id: options.actor.id, name: options.actor.name, agent: options.actor.kind !== "person" }, 16),
			options.actor.kind !== "person" &&
				options.avatar !== true &&
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.agent) }).children(MARKS[options.actor.kind]),
			options.action !== undefined && `${options.action} ${words.by}`,
			NameOf(h, options.actor),
			options.onBehalfOf !== undefined && words.onBehalfOf,
			options.onBehalfOf !== undefined && NameOf(h, options.onBehalfOf),
			options.via !== undefined && `${words.via} ${options.via}`,
			options.approvedBy !== undefined && dot(),
			options.approvedBy !== undefined && words.approvedBy,
			options.approvedBy !== undefined && NameOf(h, options.approvedBy),
			options.at !== undefined && dot(),
			options.at !== undefined && h.time.attrs({ datetime: options.at }).children(formatTime(options.at, options)),
			options.href !== undefined && dot(),
			options.href !== undefined &&
				h.a.attrs({ href: options.href, ...sx(styles.link) }).children(options.hrefLabel ?? t(h, "attribution.openSource")),
		)
}

/** Marks a value a model wrote, so a person can tell it from one a person chose. */
export const AiMark = <M>(h: Html.H<M>, options: {
	/** the mark's text; "AI" by default */
	readonly label?: string
	/** the tooltip that explains the mark; "Written by AI" by default */
	readonly title?: string
} = {}) =>
	h.span
		.attrs({ title: options.title ?? t(h, "attribution.writtenByAi"), ...sx(styles.ai) })
		.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.spark) }).children("✦"), options.label ?? t(h, "attribution.ai"))
