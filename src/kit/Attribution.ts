import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Avatar } from "../Glyph.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, space } from "../tokens.stylex.ts"

// K-ATTRIB: who did this, for whom, and who approved it, under any outward action or AI-made change:
// "Sent by Scout on behalf of Ana · approved by Ben", "Ana via the API", "Routine: Monday
// incidents". An agent never reads as a person: agents, routines and integrations get their own
// mark and color. All words come from the caller, already in its language; this only arranges them.
//
//   Attribution(h, { action: "Sent", by: agent, onBehalfOf: ana, approvedBy: ben, at: "2026-11-29T10:00:00Z" })
//   Attribution(h, { by: agent, compact: true })   // just the mark, for a table cell's corner
//   AiMark(h)                                       // "AI", for a value a model wrote

export const ActorKind = Schema.Literals(["person", "agent", "routine", "integration", "system"])
export type ActorKind = typeof ActorKind.Type

export const Actor = Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	kind: ActorKind,
	/** a page about them, or the run, routine or integration */
	href: Schema.optional(Schema.String),
})
export type Actor = typeof Actor.Type

export const AttributionData = Schema.Struct({
	/** what happened, as a past-tense verb: "Sent", "Posted", "Edited". Leave out for a plain byline. */
	action: Schema.optional(Schema.String),
	by: Actor,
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
		fontSize: font.sm,
		color: color.faint,
		lineHeight: 1.4,
	},
	name: { color: color.muted, fontWeight: 500, textDecoration: "none" },
	nameLink: { textDecoration: { default: "none", ":hover": "underline" } },
	agent: { color: color.agent },
	dot: { color: color.faint },
	link: {
		color: color.muted,
		textDecoration: "underline",
		textUnderlineOffset: 2,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		borderRadius: radius.sm,
	},
	compact: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: 16,
		height: 16,
		borderRadius: radius.sm,
		fontSize: 9,
		fontWeight: 600,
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
		borderRadius: radius.full,
		fontSize: font.xs,
		fontWeight: 500,
		lineHeight: 1,
		color: color.muted,
		backgroundColor: color.panel,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		whiteSpace: "nowrap",
	},
	spark: { color: color.agent, fontSize: 10 },
})

const MARKS: Record<ActorKind, string> = { person: "", agent: "✦", routine: "↻", integration: "⇄", system: "⚙" }

const NameOf = <M>(h: Html.H<M>, actor: Actor) => {
	const style = sx(styles.name, actor.kind !== "person" && styles.agent, actor.href !== undefined && styles.nameLink)
	return actor.href !== undefined
		? h.a.attrs({ href: actor.href, ...style }).children(actor.name)
		: h.span.attrs(style).children(actor.name)
}

const formatAt = (iso: string, locale: string | undefined) => {
	const date = new Date(iso)
	if (Number.isNaN(date.getTime())) return iso
	return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date)
}

/** The whole sentence, for a title or a screen reader. */
export const attributionText = (a: AttributionData, words: AttributionWords = ENGLISH) =>
	[
		a.action === undefined ? a.by.name : `${a.action} ${words.by} ${a.by.name}`,
		a.onBehalfOf !== undefined ? `${words.onBehalfOf} ${a.onBehalfOf.name}` : undefined,
		a.via !== undefined ? `${words.via} ${a.via}` : undefined,
	]
		.filter((s) => s !== undefined)
		.join(" ") + (a.approvedBy !== undefined ? `, ${words.approvedBy} ${a.approvedBy.name}` : "")

export interface AttributionOptions extends AttributionData {
	/** only the actor's mark, with the sentence as its accessible name (a cell's corner) */
	readonly compact?: boolean
	/** show the actor's avatar before the line */
	readonly avatar?: boolean
	readonly words?: AttributionWords
	/** the locale for the time; the reader's when left out */
	readonly locale?: string
}

/** An attribution line. A view function: it has no state and nothing to act on but its links. */
export const Attribution = <M>(h: Html.H<M>, options: AttributionOptions) => {
	const words = options.words ?? ENGLISH
	const sentence = attributionText(options, words)
	if (options.compact === true) {
		return h.span
			.attrs({
				role: "img",
				"aria-label": sentence,
				title: sentence,
				...sx(styles.compact, options.by.kind === "person" && styles.compactPerson),
			})
			.children(MARKS[options.by.kind] === "" ? (options.by.name[0] ?? "?").toUpperCase() : MARKS[options.by.kind])
	}
	const dot = () => h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }).children("·")
	return h.span
		.attrs(sx(styles.line))
		.children(
			options.avatar === true &&
				Avatar(h, { id: options.by.id, name: options.by.name, agent: options.by.kind !== "person" }, 16),
			options.by.kind !== "person" &&
				options.avatar !== true &&
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.agent) }).children(MARKS[options.by.kind]),
			options.action !== undefined && `${options.action} ${words.by}`,
			NameOf(h, options.by),
			options.onBehalfOf !== undefined && words.onBehalfOf,
			options.onBehalfOf !== undefined && NameOf(h, options.onBehalfOf),
			options.via !== undefined && `${words.via} ${options.via}`,
			options.approvedBy !== undefined && dot(),
			options.approvedBy !== undefined && words.approvedBy,
			options.approvedBy !== undefined && NameOf(h, options.approvedBy),
			options.at !== undefined && dot(),
			options.at !== undefined && h.time.attrs({ datetime: options.at }).children(formatAt(options.at, options.locale)),
			options.href !== undefined && dot(),
			options.href !== undefined &&
				h.a.attrs({ href: options.href, ...sx(styles.link) }).children(options.hrefLabel ?? "Open source"),
		)
}

/** Marks a value a model wrote, so a person can tell it from one a person chose. */
export const AiMark = <M>(h: Html.H<M>, options: { readonly label?: string; readonly title?: string } = {}) =>
	h.span
		.attrs({ title: options.title ?? "Written by AI", ...sx(styles.ai) })
		.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.spark) }).children("✦"), options.label ?? "AI")
