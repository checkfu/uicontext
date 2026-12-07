import { Component, UiSchema, type View } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { ShowText } from "./ShowText.ts"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Button, ButtonLabel } from "./Button.ts"
import { field } from "./FormControls.ts"
import { ConfirmDialog, DialogBody } from "./Dialog.ts"
import { sx, liveRegion } from "./Sx.ts"
import { initials } from "./domain/Format.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { Tone } from "./variants.ts"
import { Notice } from "./domain/Notice.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { Outcome, pendingOf, refusalOf } from "./domain/Outcome.ts"
import { Callout } from "./Callout.ts"
import { labels, localeSource } from "./Locale.ts"
import { agentEditorLabels } from "./locale/en/agentEditor.ts"

const { t, tParts } = labels(agentEditorLabels)

// Agent Settings: one agent's identity and settings. `AgentAvatar` and `AgentCard` show who an agent is in
// lists, galleries and headers; `AgentEditor` is its settings form: name, description and
// instructions (drafts the person saves), the model, tools, knowledge, and any choice the product
// offers as radios (who can use it, how it answers). The app owns every value. Discrete controls
// (model, a tool, a choice, knowledge) ask at once; the text fields ask on Save. Its answer comes
// back through props as an `outcome` whose request is the action ("save", "access"): pending while
// in flight, refused with the reason.

// ---------------------------------------------------------------------------
// Avatar
// ---------------------------------------------------------------------------

/** An agent's picture: an image, an emoji, or (when neither is given) its initials on a hue fixed by its id. */
export const AgentPicture = /* @__PURE__ */ Schema.Struct({
	src: Schema.optional(Schema.String),
	emoji: Schema.optional(Schema.String),
})
export type AgentPicture = typeof AgentPicture.Type

const avatarStyles = stylex.create({
	base: {
		display: "inline-flex",
		flexShrink: 0,
		alignItems: "center",
		justifyContent: "center",
		overflow: "hidden",
		borderRadius: corner.control,
		fontWeight: weight.semibold,
		letterSpacing: "0.01em",
		lineHeight: 1,
		userSelect: "none",
		objectFit: "cover",
		// a hairline keeps pale tints and photos crisp against the panel
		boxShadow: `inset 0 0 0 1px ${tint.fgWash}`,
	},
	sm: { width: 20, height: 20, fontSize: 9, borderRadius: corner.tag },
	md: { width: 32, height: 32, fontSize: font.xs },
	lg: { width: 48, height: 48, fontSize: font.base, borderRadius: corner.card },
	emoji: { backgroundColor: color.raised },
})

// Eight hues, tinted from the theme so they hold in light and dark.
const hues = stylex.create({
	h0: { backgroundColor: `color-mix(in srgb, ${color.accent} 12%, ${color.panel})`, color: color.accent },
	h1: { backgroundColor: `color-mix(in srgb, ${color.agent} 12%, ${color.panel})`, color: color.agent },
	h2: { backgroundColor: `color-mix(in srgb, ${color.info} 12%, ${color.panel})`, color: color.info },
	h3: { backgroundColor: `color-mix(in srgb, ${color.success} 12%, ${color.panel})`, color: color.success },
	h4: { backgroundColor: `color-mix(in srgb, ${color.warning} 12%, ${color.panel})`, color: color.warning },
	h5: { backgroundColor: `color-mix(in srgb, ${color.danger} 12%, ${color.panel})`, color: color.danger },
	h6: { backgroundColor: `color-mix(in srgb, ${color.caution} 12%, ${color.panel})`, color: color.caution },
	h7: { backgroundColor: `color-mix(in srgb, ${color.done} 12%, ${color.panel})`, color: color.done },
})
const hueList = [hues.h0, hues.h1, hues.h2, hues.h3, hues.h4, hues.h5, hues.h6, hues.h7]


/** An agent's avatar. Decorative: the agent's name always sits beside it. */
export const AgentAvatar = <M>(
	h: Html.H<M>,
	agent: {
		/** the agent's id: it picks the initial's color */
		readonly id: string
		/** the agent's name: its first letter shows without a picture */
		readonly name: string
		/** an image or an emoji; a colored initial when left out */
		readonly picture?: AgentPicture | undefined
	},
	size: "sm" | "md" | "lg" = "md",
) => {
	let hash = 0
	for (let i = 0; i < agent.id.length; i++) hash = (hash * 31 + agent.id.charCodeAt(i)) >>> 0
	const picture = agent.picture
	if (picture?.src !== undefined) {
		return h.img.attrs({ src: picture.src, alt: "", ...sx(avatarStyles.base, avatarStyles[size]) })
	}
	return h.span
		.attrs({
			"aria-hidden": "true",
			...sx(
				avatarStyles.base,
				avatarStyles[size],
				picture?.emoji === undefined ? hueList[hash % hueList.length] : avatarStyles.emoji,
			),
		})
		.children(picture?.emoji ?? initials(agent.name))
}

// ---------------------------------------------------------------------------
// AgentCard
// ---------------------------------------------------------------------------

export const AgentCardProps = /* @__PURE__ */ Schema.Struct({
	/** identifies the agent in the events the card sends */
	id: Schema.String,
	/** the agent's name, as the card's heading */
	name: Schema.String,
	/** one line: what it does */
	description: Schema.optional(Schema.String),
	/** an image or an emoji; a colored initial when left out */
	picture: Schema.optional(AgentPicture),
	/** "Active", "Draft", "Paused", "Working", "Needs you" */
	status: Schema.optional(Schema.Struct({ tone: Tone, label: Schema.String })),
	/** "Ada Lovelace", "Shared with Design" */
	owner: Schema.optional(Schema.String),
	/** short facts, in order: "3 tools", "Last run 2 hr ago" */
	facts: Schema.optional(Schema.Array(Schema.String)),
	/** its page; the name links there */
	href: Schema.optional(Schema.String),
	/** a "primary agent" star. `disabled` says why it can't be primary */
	primary: Schema.optional(
		Schema.Struct({
			on: Schema.Boolean,
			label: Schema.optional(Schema.String),
			disabled: Schema.optional(Schema.String),
		}),
	),
	/** this person can't use it yet: offer to ask, or say it's asked */
	access: Schema.optional(Schema.Literals(["request", "requested"])),
	/** the app's answer to the request in flight; its request is the action's id */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** this card's id for agents; defaults to agent-card:<id> */
	agentId: Schema.optional(Schema.String),
})
export type AgentCardProps = typeof AgentCardProps.Type

const AgentCardMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedPrimary: {},
	ClickedRequestAccess: {},
})

export const AgentCardEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person starred the agent as primary (`on`) or took the star back */
	RequestedPrimary: { id: Schema.String, on: Schema.Boolean },
	/** the person asked for access to the agent */
	RequestedAccess: { id: Schema.String },
})

const canStar = (p: AgentCardProps) => p.primary !== undefined && p.primary.disabled === undefined && pendingOf(p.outcome) === null
const canAsk = (p: AgentCardProps) => p.access === "request" && pendingOf(p.outcome) === null

/** Agents read the card and can star it as primary or ask for access. */
const AgentCardAgent = Agent.contract({
	component: "AgentCard",
	message: AgentCardMessage,
	id: (props: AgentCardProps) => props.agentId ?? `agent-card:${props.id}`,
	label: (_model: null, props) => `Agent: ${props.name}`,
	snapshot: {
		schema: Schema.Struct({
			name: Schema.String,
			description: Schema.NullOr(Schema.String),
			status: Schema.NullOr(Schema.String),
			owner: Schema.NullOr(Schema.String),
			primary: Schema.NullOr(Schema.Boolean),
			access: Schema.NullOr(Schema.String),
			outcome: Schema.NullOr(Outcome),
		}),
		from: (_model, p) => ({
			name: p.name,
			description: p.description ?? null,
			status: p.status?.label ?? null,
			owner: p.owner ?? null,
			primary: p.primary?.on ?? null,
			access: p.access ?? null,
			outcome: p.outcome ?? null,
		}),
	},
	actions: {
		ClickedPrimary: { description: "Make it the primary agent, or stop", enabled: (_m, p) => canStar(p) },
		ClickedRequestAccess: { description: "Ask its owner for access", enabled: (_m, p) => canAsk(p) },
	},
})

const cardStyles = stylex.create({
	card: {
		position: "relative",
		display: "grid",
		gridTemplateColumns: "auto 1fr auto",
		alignItems: "start",
		columnGap: space.lg,
		rowGap: space.xs,
		padding: space.xl,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":has(a:hover)": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		backgroundColor: color.panel,
		boxShadow: { default: elevation.card, ":has(a:hover)": { default: null, "@media (hover: hover) and (pointer: fine)": elevation.raised } },
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		color: color.fg,
		fontSize: font.base,
		minWidth: 0,
	},
	body: { display: "flex", flexDirection: "column", gap: space.xs, minWidth: 0 },
	titleRow: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, flexWrap: "wrap" },
	title: {
		margin: 0,
		fontSize: font.base,
		fontWeight: weight.semibold,
		letterSpacing: "-0.01em",
		minWidth: 0,
		overflowWrap: "anywhere",
	},
	// the name's link covers the card, so the whole card opens it; other controls sit above it
	link: {
		color: "inherit",
		textDecoration: "none",
		outline: { default: "none", ":focus": "2px solid transparent" },
		"::after": { content: '""', position: "absolute", inset: 0, borderRadius: `calc(${corner.control} + 4px)` },
		":focus-visible::after": { outline: `2px solid ${color.focusRing}`, outlineOffset: 2 },
	},
	description: {
		margin: 0,
		color: color.muted,
		fontSize: font.sm,
		lineHeight: 1.45,
		display: "-webkit-box",
		WebkitLineClamp: 2,
		WebkitBoxOrient: "vertical",
		overflow: "hidden",
	},
	facts: {
		display: "flex",
		flexWrap: "wrap",
		columnGap: space.lg,
		rowGap: space.xs,
		marginTop: space.xs,
		marginBottom: 0,
		marginInline: 0,
		padding: 0,
		listStyle: "none",
		fontSize: font.xs,
		color: color.faint,
		fontVariantNumeric: "tabular-nums",
	},
	side: { position: "relative", display: "flex", alignItems: "center", gap: space.xs },
	star: { fontSize: font.lg, color: color.faint },
	reason: { margin: 0, fontSize: font.xs, color: color.muted },
	starOn: { fontSize: font.lg, color: color.warning },
	access: { position: "relative", marginTop: space.sm },
	asked: { margin: 0, marginTop: space.sm, fontSize: font.xs, color: color.faint },
	refusal: { gridColumnStart: "1", gridColumnEnd: "-1", marginTop: space.sm },
})

/**
 * An agent in a list or gallery: avatar, name (a link to its page), status, owner and a few facts,
 * with the primary star and "Request access" where the product has them. Give each a `key`.
 */
export const AgentCard = /* @__PURE__ */ Html.component({
	name: "AgentCard",
	props: AgentCardProps,
	model: Schema.Null,
	message: AgentCardMessage,
	events: AgentCardEvents,
	reads: { locale: localeSource },
}).make({
	init: () => null,
	subscriptions: ($) => [AgentCardAgent($)],
	update: {
		ClickedPrimary: ($) =>
			canStar($.props)
				? $.emit(AgentCardEvents.RequestedPrimary({ id: $.props.id, on: $.props.primary?.on !== true }))
				: $.model,
		ClickedRequestAccess: ($) =>
			canAsk($.props) ? $.emit(AgentCardEvents.RequestedAccess({ id: $.props.id })) : $.model,
	},
	view: (h) => {
		const p = h.props
		const titleId = `agent-card-${p.id}-name`
		const reasonId = `agent-card-${p.id}-primary-reason`
		const primaryLabel = p.primary?.label ?? "Primary"
		return h.article.attrs({ "aria-labelledby": titleId, ...sx(cardStyles.card) }).children(
			AgentAvatar(h, { id: p.id, name: p.name, picture: p.picture }),
			h.div.attrs(sx(cardStyles.body)).children(
				h.div
					.attrs(sx(cardStyles.titleRow))
					.children(
						h.h3
							.attrs({ id: titleId, ...sx(cardStyles.title) })
							.children(
								p.href === undefined ? p.name : h.a.attrs({ href: p.href, ...sx(cardStyles.link) }).children(p.name),
							),
						p.status !== undefined && StatusBadge(h, p.status),
					),
				p.description !== undefined && h.p.attrs(sx(cardStyles.description)).children(p.description),
				(p.owner !== undefined || (p.facts ?? []).length > 0) &&
					h.ul
						.attrs(sx(cardStyles.facts))
						.children(
							p.owner !== undefined && h.li.children(p.owner),
							...(p.facts ?? []).map((f, i) => h.li.key(`${i}`).children(f)),
						),
				p.access === "request" &&
					h.div.attrs(sx(cardStyles.access)).children(
						Button(h, { size: "sm" })
							.disabled(!canAsk(p))
							.on("click", AgentCardMessage.ClickedRequestAccess())
							.children(ButtonLabel(h, pendingOf(p.outcome) === "access", t(h, "agentEditor.requestAccess"), t(h, "agentEditor.asking"))),
					),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, cardStyles.asked) }).children(p.access === "requested" ? t(h, "agentEditor.accessRequested") : null),
				// why the star is off, in view: a disabled button takes no focus and a title never showed on touch
				p.primary?.disabled !== undefined &&
					h.p.attrs({ id: reasonId, ...sx(cardStyles.reason) }).children(p.primary.disabled),
			),
			h.div.attrs(sx(cardStyles.side)).children(
				p.primary !== undefined &&
					Button(h, {
						size: "sm",
						iconOnly: true,
						emphasis: "ghost",
						style: p.primary.on ? cardStyles.starOn : cardStyles.star,
					})
						.attrs({
							"aria-pressed": p.primary.on ? "true" : "false",
							"aria-label": primaryLabel,
							"aria-describedby": p.primary.disabled === undefined ? undefined : reasonId,
							title: primaryLabel,
						})
						.disabled(!canStar(p))
						.on("click", AgentCardMessage.ClickedPrimary())
						.children(h.span.attrs({ "aria-hidden": "true" }).children(p.primary.on ? "★" : "☆")),
			),
			refusalOf(p.outcome) !== null &&
				h.div.attrs(sx(cardStyles.refusal)).children(Callout(h, { tone: "danger" }, refusalOf(p.outcome) ?? "")),
		)
	},
})

// ---------------------------------------------------------------------------
// AgentEditor
// ---------------------------------------------------------------------------

export const AgentOption = /* @__PURE__ */ Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	/** shown beside it: "3x tasks", "Fast" */
	note: Schema.optional(Schema.String),
	/** a line under a radio: what choosing it does */
	description: Schema.optional(Schema.String),
	/** why it can't be chosen: "Restricted by your admin" */
	disabled: Schema.optional(Schema.String),
})
export type AgentOption = typeof AgentOption.Type

/** A choice the product offers as radios: who can use it, what it does when it can't answer, a mode. */
export const AgentChoice = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	hint: Schema.optional(Schema.String),
	value: Schema.String,
	options: Schema.Array(AgentOption),
})
export type AgentChoice = typeof AgentChoice.Type

export const AgentTool = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	description: Schema.optional(Schema.String),
	on: Schema.Boolean,
	/** why it can't be changed: "Your admin turned web access off" */
	disabled: Schema.optional(Schema.String),
})
export type AgentTool = typeof AgentTool.Type

export const AgentSource = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** "Page · 12 subpages", "Drive folder" */
	detail: Schema.optional(Schema.String),
	href: Schema.optional(Schema.String),
})
export type AgentSource = typeof AgentSource.Type

export const AgentVersion = /* @__PURE__ */ Schema.Struct({
	/** draft: never published. changed: published, with unpublished changes. locked: the live version, read-only until Edit */
	state: Schema.Literals(["draft", "published", "changed", "locked"]),
	/** "v3" */
	label: Schema.optional(Schema.String),
	/** "Running work keeps the version it started with." */
	note: Schema.optional(Schema.String),
})
export type AgentVersion = typeof AgentVersion.Type

export const AgentEditorAction = /* @__PURE__ */ Schema.Literals(["edit", "publish", "delete"])
export type AgentEditorAction = typeof AgentEditorAction.Type

/** The requests AgentEditor makes: the request ids its `outcome` names. */
export const AgentEditorPending = /* @__PURE__ */ Schema.Literals([
	"save",
	"publish",
	"edit",
	"delete",
	"model",
	"tool",
	"choice",
	"knowledge",
])

export const AgentEditorProps = /* @__PURE__ */ Schema.Struct({
	/** identifies the agent in the events the editor sends */
	id: Schema.String,
	/** the agent's name, as the first field */
	name: Schema.String,
	/** leave out to hide the field */
	description: Schema.optional(Schema.String),
	/** an image or an emoji; a colored initial when left out */
	picture: Schema.optional(AgentPicture),
	/** what the agent is told to do: the text, its label and hint, and tokens to insert */
	instructions: Schema.Struct({
		value: Schema.String,
		/** "Instructions", "Directive" */
		label: Schema.optional(Schema.String),
		hint: Schema.optional(Schema.String),
		placeholder: Schema.optional(Schema.String),
		maxLength: Schema.optional(Schema.Number),
		/** what "Insert" offers at the caret: { insert: "{Company}", label: "Company" } */
		tokens: Schema.optional(Schema.Array(Schema.Struct({ insert: Schema.String, label: Schema.String }))),
	}),
	/** the model it runs on, picked from `options`; leave out to hide the field */
	model: Schema.optional(
		Schema.Struct({
			value: Schema.String,
			label: Schema.optional(Schema.String),
			hint: Schema.optional(Schema.String),
			options: Schema.Array(AgentOption),
		}),
	),
	/** more settings, each one of a few options: "Reply in" with Thread or Channel */
	choices: Schema.optional(Schema.Array(AgentChoice)),
	/** the tools it may use, each switched on or off */
	tools: Schema.optional(
		Schema.Struct({
			label: Schema.optional(Schema.String),
			hint: Schema.optional(Schema.String),
			items: Schema.Array(AgentTool),
		}),
	),
	/** the pages, files and sources it reads from */
	knowledge: Schema.optional(
		Schema.Struct({
			label: Schema.optional(Schema.String),
			hint: Schema.optional(Schema.String),
			items: Schema.Array(AgentSource),
			/** "Add page", "Add source"; leave out to hide adding */
			addLabel: Schema.optional(Schema.String),
		}),
	),
	/** draft, published, changed or locked, with a label and a note */
	version: Schema.optional(AgentVersion),
	/** what this person may do; anything absent is hidden or read-only */
	can: Schema.Array(AgentEditorAction),
	/** why the form is read-only: "You need Can edit to change this agent", with a link to ask */
	readOnly: Schema.optional(Notice),
	/** the app's answer to the request in flight; its request is the action's id */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** what deleting removes, and whether the person types the name to confirm */
	deletion: Schema.optional(
		Schema.Struct({
			consequences: Schema.String,
			confirmName: Schema.optional(Schema.Boolean),
			label: Schema.optional(Schema.String),
		}),
	),
	/** this editor's id for agents; defaults to agent-editor:<id> */
	agentId: Schema.optional(Schema.String),
})
export type AgentEditorProps = typeof AgentEditorProps.Type

const Texts = /* @__PURE__ */ Schema.Struct({
	name: Schema.NullOr(Schema.String),
	description: Schema.NullOr(Schema.String),
	instructions: Schema.NullOr(Schema.String),
})
type Texts = typeof Texts.Type
type TextField = keyof Texts
const textFields: ReadonlyArray<TextField> = ["name", "description", "instructions"]
const noTexts: Texts = { name: null, description: null, instructions: null }

const AgentEditorModel = /* @__PURE__ */ Schema.Struct({
	/** what the person typed, per field; null is untouched */
	drafts: Texts,
	/** each field's value when the person started editing it, to tell when it changed elsewhere */
	base: Texts,
	/** the drafts went out with Save */
	sent: Schema.Boolean,
	/** the instructions' caret, for inserting tokens */
	caret: Schema.Number,
	confirming: Schema.Boolean,
	typedName: Schema.String,
})
type AgentEditorModel = typeof AgentEditorModel.Type

const AgentEditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedName: { text: Schema.String },
	UpdatedDescription: { text: Schema.String },
	UpdatedInstructions: { text: Schema.String, caret: Schema.optional(Schema.NullOr(Schema.Number)) },
	MovedCaret: { caret: Schema.NullOr(Schema.Number) },
	PickedToken: { insert: Schema.String },
	SubmittedSave: {},
	ClickedDiscard: {},
	PickedModel: { value: Schema.String },
	ToggledTool: { tool: Schema.String, on: Schema.Boolean },
	PickedOption: { choice: Schema.String, value: Schema.String },
	ClickedAddKnowledge: {},
	ClickedRemoveKnowledge: { source: Schema.String },
	ClickedPublish: {},
	ClickedEdit: {},
	ClickedDelete: {},
	UpdatedConfirmName: { text: Schema.String },
	ClickedCancelDelete: {},
	ConfirmedDelete: {},
	CompletedFocus: {},
})

export const AgentEditorEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** Save: the text fields as the person left them; a field left out didn't change */
	RequestedSave: {
		id: Schema.String,
		name: Schema.optional(Schema.String),
		description: Schema.optional(Schema.String),
		instructions: Schema.optional(Schema.String),
	},
	/** the person picked another model */
	RequestedModel: { id: Schema.String, model: Schema.String },
	/** the person switched a tool on or off */
	RequestedTool: { id: Schema.String, tool: Schema.String, on: Schema.Boolean },
	/** the person picked an option for one of `choices` */
	RequestedChoice: { id: Schema.String, choice: Schema.String, value: Schema.String },
	/** open the app's own picker for a page, file or source */
	RequestedAddKnowledge: { id: Schema.String },
	/** the person removed a source from knowledge */
	RequestedRemoveKnowledge: { id: Schema.String, source: Schema.String },
	/** the person published the draft */
	RequestedPublish: { id: Schema.String },
	/** the live version is locked: open a draft of it */
	RequestedEdit: { id: Schema.String },
	/** the person confirmed deleting the agent */
	RequestedDelete: { id: Schema.String },
})

const Instructions = /* @__PURE__ */ Html.ref("AgentEditor.instructions", "textarea")
const silent = () => Component.noop

const idle = (p: AgentEditorProps) => pendingOf(p.outcome) === null
const locked = (p: AgentEditorProps) => p.version?.state === "locked"
/** the person may change the settings now */
const editable = (p: AgentEditorProps) => p.can.includes("edit") && p.readOnly === undefined && !locked(p)

const propText = (p: AgentEditorProps, f: TextField): string | undefined =>
	f === "name" ? p.name : f === "description" ? p.description : p.instructions.value

/** A draft counts while it differs from the value, until it's sent; once sent, only while the save is in flight or refused. */
const live = (m: AgentEditorModel, p: AgentEditorProps, f: TextField) => {
	const draft = m.drafts[f]
	return (
		draft !== null &&
		draft !== propText(p, f) &&
		(!m.sent || pendingOf(p.outcome) === "save" || refusalOf(p.outcome) !== null)
	)
}
const shown = (m: AgentEditorModel, p: AgentEditorProps, f: TextField) =>
	live(m, p, f) ? (m.drafts[f] ?? "") : (propText(p, f) ?? "")
const dirtyFields = (m: AgentEditorModel, p: AgentEditorProps) => textFields.filter((f) => live(m, p, f))
/** a field the person is editing changed elsewhere since they started */
const changedElsewhere = (m: AgentEditorModel, p: AgentEditorProps) =>
	!m.sent && dirtyFields(m, p).some((f) => m.base[f] !== null && m.base[f] !== propText(p, f))

const canSave = (m: AgentEditorModel, p: AgentEditorProps) =>
	editable(p) && idle(p) && dirtyFields(m, p).length > 0 && shown(m, p, "name").trim() !== ""
const canPublish = (m: AgentEditorModel, p: AgentEditorProps) =>
	p.can.includes("publish") &&
	p.readOnly === undefined &&
	idle(p) &&
	dirtyFields(m, p).length === 0 &&
	(p.version?.state === "draft" || p.version?.state === "changed")
const canOpenDraft = (p: AgentEditorProps) =>
	locked(p) && p.can.includes("edit") && p.readOnly === undefined && idle(p)
const canDelete = (p: AgentEditorProps) => p.can.includes("delete") && p.readOnly === undefined && idle(p)
const nameTyped = (m: AgentEditorModel, p: AgentEditorProps) =>
	p.deletion?.confirmName !== true || m.typedName.trim() === p.name.trim()

const modelOption = (p: AgentEditorProps, value: string) => p.model?.options.find((o) => o.value === value)
const toolOf = (p: AgentEditorProps, id: string) => p.tools?.items.find((t) => t.id === id)
const optionOf = (p: AgentEditorProps, choice: string, value: string) =>
	p.choices?.find((c) => c.id === choice)?.options.find((o) => o.value === value)

const edit = (m: AgentEditorModel, p: AgentEditorProps, f: TextField, text: string): Partial<AgentEditorModel> => ({
	drafts: { ...(m.sent ? noTexts : m.drafts), [f]: text },
	base: { ...(m.sent ? noTexts : m.base), [f]: m.base[f] !== null && !m.sent ? m.base[f] : (propText(p, f) ?? "") },
	sent: false,
})

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text)

/** Agents read the settings, edit the text as a person types, choose the model, tools and options, save and publish; deleting needs a person's confirmation. */
const AgentEditorAgent = Agent.contract({
	component: "AgentEditor",
	message: AgentEditorMessage,
	id: (props: AgentEditorProps) => props.agentId ?? `agent-editor:${props.id}`,
	label: (_model: AgentEditorModel, props) => `Agent settings: ${props.name}`,
	snapshot: {
		schema: Schema.Struct({
			name: Schema.String,
			description: Schema.NullOr(Schema.String),
			instructions: Schema.String,
			model: Schema.NullOr(Schema.String),
			tools: Schema.NullOr(Schema.Array(Schema.String)),
			choices: Schema.Array(Schema.Struct({ choice: Schema.String, value: Schema.String })),
			knowledge: Schema.Array(Schema.String),
			version: Schema.NullOr(Schema.String),
			readOnly: Schema.NullOr(Schema.String),
			unsaved: Schema.Array(Schema.String),
			outcome: Schema.NullOr(Outcome),
		}),
		from: (m, p) => ({
			name: shown(m, p, "name"),
			description: p.description === undefined ? null : shown(m, p, "description"),
			instructions: clip(shown(m, p, "instructions"), 600),
			model: p.model?.value ?? null,
			tools: p.tools === undefined ? null : p.tools.items.filter((t) => t.on).map((t) => t.id),
			choices: (p.choices ?? []).map((c) => ({ choice: c.id, value: c.value })),
			knowledge: (p.knowledge?.items ?? []).map((s) => s.label),
			version: p.version === undefined ? null : `${p.version.state}${p.version.label === undefined ? "" : ` ${p.version.label}`}`,
			readOnly: p.readOnly?.text ?? null,
			unsaved: dirtyFields(m, p),
			outcome: p.outcome ?? null,
		}),
	},
	choices: (_m: AgentEditorModel, p: AgentEditorProps) => [
		...(p.model?.options ?? []).flatMap((o) =>
			o.disabled === undefined ? [{ value: `model:${o.value}`, label: `Model: ${o.label}` }] : [],
		),
		...(p.tools?.items ?? []).flatMap((t) =>
			t.disabled === undefined ? [{ value: `tool:${t.id}`, label: `Tool: ${t.label} (${t.on ? "on" : "off"})` }] : [],
		),
		...(p.choices ?? []).flatMap((c) =>
			c.options.flatMap((o) =>
				o.disabled === undefined ? [{ value: `${c.id}:${o.value}`, label: `${c.label}: ${o.label}` }] : [],
			),
		),
		...(p.instructions.tokens ?? []).map((t) => ({ value: `token:${t.insert}`, label: `Insert ${t.label}` })),
	],
	actions: {
		UpdatedName: { description: "Type the agent's name (saved with SubmittedSave)", enabled: (_m, p) => editable(p) },
		UpdatedDescription: {
			description: "Type the agent's description (saved with SubmittedSave)",
			enabled: (_m, p) => editable(p) && p.description !== undefined,
		},
		UpdatedInstructions: {
			description: "Replace the instructions text (saved with SubmittedSave)",
			enabled: (_m, p) => editable(p),
			check: (_m, p, message: { readonly text: string }) =>
				p.instructions.maxLength !== undefined && message.text.length > p.instructions.maxLength
					? `Instructions can be at most ${p.instructions.maxLength} characters.`
					: undefined,
		},
		PickedToken: {
			description: "Insert a field token at the caret in the instructions",
			enabled: (_m, p) => editable(p) && (p.instructions.tokens ?? []).length > 0,
			check: (_m, p, message: { readonly insert: string }) =>
				(p.instructions.tokens ?? []).some((t) => t.insert === message.insert)
					? undefined
					: `${message.insert} isn't one of the tokens offered.`,
		},
		SubmittedSave: { description: "Save the edited name, description and instructions", enabled: canSave },
		ClickedDiscard: {
			description: "Throw away unsaved text edits",
			enabled: (m, p) => dirtyFields(m, p).length > 0,
		},
		PickedModel: {
			description: "Choose the model by its value",
			enabled: (_m, p) => editable(p) && idle(p) && p.model !== undefined,
			check: (_m, p, message: { readonly value: string }) => {
				const option = modelOption(p, message.value)
				return option === undefined ? `${message.value} isn't offered.` : option.disabled
			},
		},
		ToggledTool: {
			description: "Turn a tool on or off by its id",
			enabled: (_m, p) => editable(p) && idle(p) && p.tools !== undefined,
			check: (_m, p, message: { readonly tool: string }) => {
				const tool = toolOf(p, message.tool)
				return tool === undefined ? `${message.tool} isn't a tool here.` : tool.disabled
			},
		},
		PickedOption: {
			description: "Choose an option in one of the agent's choices (see page_query)",
			enabled: (_m, p) => editable(p) && idle(p) && (p.choices ?? []).length > 0,
			check: (_m, p, message: { readonly choice: string; readonly value: string }) => {
				const option = optionOf(p, message.choice, message.value)
				return option === undefined ? `${message.choice}: ${message.value} isn't offered.` : option.disabled
			},
		},
		ClickedAddKnowledge: {
			description: "Open the picker to add a knowledge source",
			enabled: (_m, p) => editable(p) && idle(p) && p.knowledge?.addLabel !== undefined,
		},
		ClickedRemoveKnowledge: {
			description: "Remove a knowledge source by its id",
			enabled: (_m, p) => editable(p) && idle(p) && (p.knowledge?.items.length ?? 0) > 0,
			check: (_m, p, message: { readonly source: string }) =>
				p.knowledge?.items.some((s) => s.id === message.source) === true
					? undefined
					: `${message.source} isn't a source of this agent.`,
		},
		ClickedPublish: { description: "Publish the current settings as the live version", enabled: (m, p) => canPublish(m, p) },
		ClickedEdit: { description: "Open a draft of the locked live version", enabled: (_m, p) => canOpenDraft(p) },
		ClickedDelete: {
			description: "Ask to delete the agent (opens the confirmation)",
			enabled: (m, p) => !m.confirming && canDelete(p),
		},
		UpdatedConfirmName: {
			description: "Type the agent's name into the delete confirmation",
			enabled: (m, p) => m.confirming && p.deletion?.confirmName === true,
		},
		ConfirmedDelete: {
			description: "Delete the agent. Name it as your target.",
			consequential: true,
			enabled: (m, p) => m.confirming && canDelete(p) && nameTyped(m, p),
			target: (_m, p) => ({ id: p.id, name: p.name }),
		},
	},
})

const styles = stylex.create({
	editor: {
		display: "flex",
		flexDirection: "column",
		gap: space.xl,
		maxWidth: 720,
		color: color.fg,
		fontSize: font.base,
	},
	head: { display: "flex", alignItems: "center", gap: space.lg, minWidth: 0, flexWrap: "wrap" },
	headText: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	h2: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: "-0.015em", overflowWrap: "anywhere" },
	versionNote: { margin: 0, fontSize: font.sm, color: color.faint },
	headActions: { display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: space.sm, alignItems: "center" },
	publishReason: { fontSize: font.xs, color: color.muted },
	fieldset: {
		display: "flex",
		flexDirection: "column",
		gap: space.xl,
		minWidth: 0,
		margin: 0,
		padding: 0,
		borderWidth: 0,
	},
	group: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		minWidth: 0,
		margin: 0,
		paddingTop: space.xl,
		paddingInline: 0,
		paddingBottom: 0,
		borderWidth: 0,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	legend: {
		float: "inline-start",
		width: "100%",
		padding: 0,
		fontSize: font.base,
		fontWeight: weight.semibold,
		letterSpacing: "-0.01em",
		color: color.fg,
	},
	groupHint: { margin: 0, fontSize: font.sm, color: color.faint, lineHeight: 1.45 },
	textarea: {
		height: "auto",
		minHeight: 180,
		paddingBlock: space.md,
		paddingInline: space.lg,
		lineHeight: 1.6,
		resize: "vertical",
		fieldSizing: "content",
		maxHeight: 480,
	},
	labelRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	labelText: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	insert: { height: { default: 28, "@media (pointer: coarse)": density.control }, paddingInline: space.md, fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" }, width: "auto", borderRadius: corner.control },
	count: { fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
	select: { maxWidth: 360 },
	options: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	option: {
		display: "grid",
		gridTemplateColumns: "auto 1fr",
		columnGap: space.md,
		alignItems: "start",
		minHeight: `calc(${density.control} + 4px)`,
		paddingBlock: space.md,
		paddingInline: space.md,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":has(input:checked)": color.raised },
		boxShadow: { default: "none", ":has(input:checked)": `inset 0 0 0 ${stroke.hairline} ${color.line}` },
		cursor: "pointer",
		transitionProperty: "background-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	optionDisabled: { cursor: "not-allowed", opacity: 0.6, backgroundColor: "transparent" },
	control: { width: 16, height: 16, marginTop: 1, marginInline: 0, accentColor: color.accent },
	optionText: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0 },
	optionLabel: { fontWeight: weight.medium, color: color.fg },
	optionNote: { marginInlineStart: space.sm, fontSize: font.xs, fontWeight: weight.regular, color: color.faint },
	optionDescription: { fontSize: font.sm, color: color.muted, lineHeight: 1.4 },
	optionReason: { fontSize: font.sm, color: color.faint },
	sources: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	source: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: 44,
		paddingBlock: space.sm,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	sourceText: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	sourceLink: {
		color: color.fg,
		fontWeight: weight.medium,
		textDecoration: "underline",
		textDecorationColor: { default: color.lineStrong, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		textUnderlineOffset: 3,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	sourceDetail: { fontSize: font.xs, color: color.faint },
	none: { margin: 0, fontSize: font.sm, color: color.faint },
	// stays put at the bottom of a scrolling settings pane
	footer: {
		// out of the flow while it has nothing to say
		position: { default: "sticky", ":empty": "absolute" },
		bottom: 0,
		display: "flex",
		alignItems: "center",
		gap: space.md,
		paddingBlock: space.lg,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		backgroundColor: color.panel,
	},
	footerText: { flexGrow: 1, margin: 0, fontSize: font.sm, color: color.muted },
	dirtyText: { color: color.fg, fontWeight: weight.medium },
})

const versionWords = {
	draft: { tone: "neutral", label: "agentEditor.draft" },
	published: { tone: "success", label: "agentEditor.published" },
	changed: { tone: "warning", label: "agentEditor.unpublishedChanges" },
	locked: { tone: "info", label: "agentEditor.liveVersion" },
} as const

/**
 * One agent's settings. Leave a section's prop out to hide it.
 *
 *   AgentEditor(h, { props: { id, name, instructions: { value }, model, tools, can: ["edit", "publish"] },
 *     onEmit: { RequestedSave: (s) => Msg.SavedAgent(s), RequestedModel: ..., ... } })
 */
export const AgentEditor = /* @__PURE__ */ Html.component({
	name: "AgentEditor",
	props: AgentEditorProps,
	model: AgentEditorModel,
	message: AgentEditorMessage,
	events: AgentEditorEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ drafts: noTexts, base: noTexts, sent: false, caret: -1, confirming: false, typedName: "" }),
	subscriptions: ($) => [AgentEditorAgent($)],
	update: {
		UpdatedName: ($, { text }) => (editable($.props) ? $.evolve(edit($.model, $.props, "name", text)) : $.model),
		UpdatedDescription: ($, { text }) =>
			editable($.props) ? $.evolve(edit($.model, $.props, "description", text)) : $.model,
		UpdatedInstructions: ($, { text, caret }) =>
			editable($.props)
				? $.evolve({ ...edit($.model, $.props, "instructions", text), caret: caret ?? text.length })
				: $.model,
		MovedCaret: ($, { caret }) => (caret === null ? $.model : $.evolve({ caret })),
		PickedToken: ($, { insert }) => {
			if (!editable($.props) || insert === "") return $.model
			const text = shown($.model, $.props, "instructions")
			const at = $.model.caret < 0 || $.model.caret > text.length ? text.length : $.model.caret
			// a field typed right after a word or before one gets a space, so "{Plan}" never glues to text
			const before = at > 0 && !/\s/u.test(text[at - 1]!) && !/^\s/u.test(insert) ? " " : ""
			const after = at < text.length && !/\s/u.test(text[at]!) && !/\s$/u.test(insert) ? " " : ""
			const piece = `${before}${insert}${after}`
			const caret = at + piece.length
			return $.evolve({
				...edit($.model, $.props, "instructions", text.slice(0, at) + piece + text.slice(at)),
				caret,
			})
				.run(HtmlCommand.focus(Instructions, silent))
				.run(HtmlCommand.select(Instructions, silent, { start: caret }))
		},
		SubmittedSave: ($) => {
			if (!canSave($.model, $.props)) return $.model
			const dirty = dirtyFields($.model, $.props)
			const text = (f: TextField) => (dirty.includes(f) ? shown($.model, $.props, f) : undefined)
			return $.evolve({ sent: true }).emit(
				AgentEditorEvents.RequestedSave({
					id: $.props.id,
					name: text("name")?.trim(),
					description: text("description"),
					instructions: text("instructions"),
				}),
			)
		},
		ClickedDiscard: ($) => $.evolve({ drafts: noTexts, base: noTexts, sent: false }),
		PickedModel: ($, { value }) => {
			const option = modelOption($.props, value)
			return editable($.props) && idle($.props) && option !== undefined && option.disabled === undefined
				? $.emit(AgentEditorEvents.RequestedModel({ id: $.props.id, model: value }))
				: $.model
		},
		ToggledTool: ($, { tool, on }) => {
			const found = toolOf($.props, tool)
			return editable($.props) && idle($.props) && found !== undefined && found.disabled === undefined
				? $.emit(AgentEditorEvents.RequestedTool({ id: $.props.id, tool, on }))
				: $.model
		},
		PickedOption: ($, { choice, value }) => {
			const option = optionOf($.props, choice, value)
			return editable($.props) && idle($.props) && option !== undefined && option.disabled === undefined
				? $.emit(AgentEditorEvents.RequestedChoice({ id: $.props.id, choice, value }))
				: $.model
		},
		ClickedAddKnowledge: ($) =>
			editable($.props) && idle($.props) ? $.emit(AgentEditorEvents.RequestedAddKnowledge({ id: $.props.id })) : $.model,
		ClickedRemoveKnowledge: ($, { source }) =>
			editable($.props) && idle($.props)
				? $.emit(AgentEditorEvents.RequestedRemoveKnowledge({ id: $.props.id, source }))
				: $.model,
		ClickedPublish: ($) =>
			canPublish($.model, $.props) ? $.emit(AgentEditorEvents.RequestedPublish({ id: $.props.id })) : $.model,
		ClickedEdit: ($) => (canOpenDraft($.props) ? $.emit(AgentEditorEvents.RequestedEdit({ id: $.props.id })) : $.model),
		ClickedDelete: ($) => (canDelete($.props) ? $.evolve({ confirming: true, typedName: "" }) : $.model),
		UpdatedConfirmName: ($, { text }) => $.evolve({ typedName: text }),
		ClickedCancelDelete: ($) => $.evolve({ confirming: false, typedName: "" }),
		ConfirmedDelete: ($) =>
			$.model.confirming && canDelete($.props) && nameTyped($.model, $.props)
				? $.evolve({ confirming: false, typedName: "" }).emit(AgentEditorEvents.RequestedDelete({ id: $.props.id }))
				: $.model,
		CompletedFocus: ($) => $.model,
	},
	view: (h, model) => {
		const p = h.props
		const pending = pendingOf(p.outcome)
		const canEdit = editable(p)
		const busy = !idle(p)
		const dirty = dirtyFields(model, p)
		const elsewhere = changedElsewhere(model, p)
		const name = shown(model, p, "name")
		const instructions = shown(model, p, "instructions")
		const base = `agent-${p.id}`
		const deleteLabel = p.deletion?.label ?? "Delete"
		const version = p.version
		const selectedModel = p.model === undefined ? undefined : modelOption(p, p.model.value)

		const optionRow = (
			key: string,
			input: View.Content<typeof AgentEditorMessage.Type>,
			label: string,
			extra: { readonly note?: string | undefined; readonly description?: string | undefined; readonly disabled?: string | undefined },
		) =>
			h.li.key(key).children(
				h.label
					.attrs(sx(styles.option, extra.disabled !== undefined && styles.optionDisabled))
					.children(
						input,
						h.span
							.attrs(sx(styles.optionText))
							.children(
								h.span
									.attrs(sx(styles.optionLabel))
									.children(
										label,
										extra.note !== undefined && h.span.attrs(sx(styles.optionNote)).children(extra.note),
									),
								extra.description !== undefined &&
									h.span.attrs(sx(styles.optionDescription)).children(extra.description),
								extra.disabled !== undefined && h.span.attrs(sx(styles.optionReason)).children(extra.disabled),
							),
					),
			)

		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.editor) }).children(
			h.header.key("head").attrs(sx(styles.head)).children(
				AgentAvatar(h, { id: p.id, name, picture: p.picture }, "lg"),
				h.div.attrs(sx(styles.headText)).children(
					h.h2.attrs({ id: `${base}-title`, ...sx(styles.h2) }).children(name.trim() === "" ? p.name : name),
					version?.note !== undefined && h.p.attrs(sx(styles.versionNote)).children(version.note),
				),
				h.div
					.attrs(sx(styles.headActions))
					.children(
						version !== undefined &&
							StatusBadge(h, {
								tone: versionWords[version.state].tone,
								label:
									version.label === undefined
										? t(h, versionWords[version.state].label)
										: `${t(h, versionWords[version.state].label)} · ${version.label}`,
							}),
						// why Publish is off, in view rather than in a title
						p.can.includes("publish") &&
							(version?.state === "draft" || version?.state === "changed") &&
							dirty.length > 0 &&
							h.span.attrs({ id: `${base}-publish-why`, ...sx(styles.publishReason) }).children(t(h, "agentEditor.saveYourChangesFirst")),
						p.can.includes("publish") &&
							(version?.state === "draft" || version?.state === "changed") &&
							Button(h, { size: "sm", tone: "primary" })
								.disabled(!canPublish(model, p))
								.attrs({ "aria-describedby": dirty.length > 0 ? `${base}-publish-why` : undefined })
								.on("click", AgentEditorMessage.ClickedPublish())
								.children(ButtonLabel(h, pending === "publish", t(h, "agentEditor.publish"), t(h, "agentEditor.publishing"))),
					),
			),
			h.div
					.key("locked")
					.attrs({ role: "status", ...sx(liveRegion.quiet, styles.footer) })
					.children(
						locked(p) ? [h.p
							.attrs(sx(styles.footerText))
							.children(t(h, "agentEditor.thisIsTheLive")),
						p.can.includes("edit") &&
							Button(h, { size: "sm", tone: "primary", emphasis: "soft" })
								.disabled(!canOpenDraft(p))
								.on("click", AgentEditorMessage.ClickedEdit())
								.children(pending === "edit" ? t(h, "agentEditor.opening") : t(h, "agentEditor.edit"))] : null,
					),
			p.readOnly !== undefined && h.div.key("readonly").children(Callout(h, p.readOnly, p.readOnly.text)),
			refusalOf(p.outcome) !== null &&
				h.div.key("refusal").children(Callout(h, { tone: "danger" }, refusalOf(p.outcome) ?? "")),
			elsewhere &&
				h.div.key("elsewhere").children(
					Callout(h, { tone: "warning" }, "Someone changed these settings while you were editing. Saving replaces their change; Discard keeps it."),
				),
			h.form
				.key("form")
				.attrs({ "aria-label": t(h, "agentEditor.settingsForName", { name: p.name }), novalidate: "" })
				.on("submit", AgentEditorMessage.SubmittedSave())
				.children(
					h.fieldset.attrs(sx(styles.fieldset)).disabled(!canEdit).children(
						h.label.attrs(sx(field.label)).children(
							h.span.attrs(sx(styles.labelText)).children(t(h, "agentEditor.name")),
							h.input
								.attrs({
									type: "text",
									name: "name",
									required: "",
									autocomplete: "off",
									"aria-invalid": name.trim() === "" ? "true" : undefined,
									...sx(field.input),
								})
								.value(name)
								.on("input", ({ value }) => AgentEditorMessage.UpdatedName({ text: value })),
						),
						p.description !== undefined &&
							h.label.attrs(sx(field.label)).children(
								h.span.attrs(sx(styles.labelText)).children(t(h, "agentEditor.description")),
								h.input
									.attrs({ type: "text", name: "description", autocomplete: "off", ...sx(field.input) })
									.value(shown(model, p, "description"))
									.on("input", ({ value }) => AgentEditorMessage.UpdatedDescription({ text: value })),
							),
						h.div.attrs(sx(field.label)).children(
							h.div.attrs(sx(styles.labelRow)).children(
								h.label
									.attrs({ for: `${base}-instructions`, ...sx(styles.labelText) })
									.children(p.instructions.label ?? t(h, "agentEditor.instructions")),
								(p.instructions.tokens ?? []).length > 0 &&
									h.select
										.attrs({ "aria-label": t(h, "agentEditor.insertAFieldAt"), ...sx(field.input, styles.insert) })
										.value("")
										.on("change", ({ value }) => AgentEditorMessage.PickedToken({ insert: value }))
										.children(
											h.option.key("").attrs({ value: "" }).children(t(h, "agentEditor.insertField")),
											...(p.instructions.tokens ?? []).map((t) =>
												h.option.key(t.insert).attrs({ value: t.insert }).children(t.label),
											),
										),
							),
							h.textarea
								.ref(Instructions)
								.attrs({
									id: `${base}-instructions`,
									name: "instructions",
									placeholder: p.instructions.placeholder,
									maxlength: p.instructions.maxLength === undefined ? undefined : String(p.instructions.maxLength),
									"aria-describedby": `${base}-instructions-hint`,
									...sx(field.input, styles.textarea),
								})
								.value(instructions)
								.onMount(ShowText({ value: instructions }))
								.on("input", ({ value, selectionStart }) =>
									AgentEditorMessage.UpdatedInstructions({ text: value, caret: selectionStart }),
								)
								.on("selectionchange", ({ selectionStart }) => AgentEditorMessage.MovedCaret({ caret: selectionStart })),
							h.div
								.attrs({ id: `${base}-instructions-hint`, ...sx(styles.labelRow) })
								.children(
									h.span.attrs(sx(field.hint)).children(p.instructions.hint ?? ""),
									p.instructions.maxLength !== undefined &&
										h.span
											.attrs(sx(styles.count))
											.children(`${instructions.length} / ${p.instructions.maxLength}`),
								),
						),
						p.model !== undefined &&
							h.fieldset.key("model").attrs(sx(styles.group)).children(
								h.legend.attrs(sx(styles.legend)).children(p.model.label ?? t(h, "agentEditor.model")),
								p.model.hint !== undefined && h.p.attrs(sx(styles.groupHint)).children(p.model.hint),
								h.select
									.attrs({
										name: "model",
										"aria-label": p.model.label ?? t(h, "agentEditor.model"),
										"aria-describedby": `${base}-model-note`,
										...sx(field.input, styles.select),
									})
									.disabled(!canEdit || busy)
									.value(p.model.value)
									.on("change", ({ value }) => AgentEditorMessage.PickedModel({ value }))
									.children(
										...p.model.options.map((o) =>
											h.option
												.key(o.value)
												.attrs({ value: o.value })
												.disabled(o.disabled !== undefined)
												.children(
													[o.label, o.note, o.disabled].filter((t) => t !== undefined).join(" · "),
												),
										),
									),
								h.p
									.attrs({ id: `${base}-model-note`, ...sx(styles.groupHint) })
									.children(
										pending === "model" ? t(h, "agentEditor.changing") : ((selectedModel?.description ?? selectedModel?.note) ?? ""),
									),
							),
						...(p.choices ?? []).map((c) =>
							h.fieldset.key(`choice-${c.id}`).attrs(sx(styles.group)).children(
								h.legend.attrs(sx(styles.legend)).children(c.label),
								c.hint !== undefined && h.p.attrs(sx(styles.groupHint)).children(c.hint),
								h.ul.attrs(sx(styles.options)).children(
									...c.options.map((o) =>
										optionRow(
											o.value,
											h.input
												.attrs({ type: "radio", name: `${base}-${c.id}`, value: o.value, ...sx(styles.control) })
												.checked(c.value === o.value)
												.disabled(o.disabled !== undefined || busy)
												.on("change", () => AgentEditorMessage.PickedOption({ choice: c.id, value: o.value })),
											o.label,
											o,
										),
									),
								),
							),
						),
						p.tools !== undefined &&
							h.fieldset.key("tools").attrs(sx(styles.group)).children(
								h.legend.attrs(sx(styles.legend)).children(p.tools.label ?? t(h, "agentEditor.tools")),
								p.tools.hint !== undefined && h.p.attrs(sx(styles.groupHint)).children(p.tools.hint),
								p.tools.items.length === 0
									? h.p.attrs(sx(styles.none)).children(t(h, "agentEditor.noToolsAreAvailable"))
									: h.ul.attrs(sx(styles.options)).children(
											...p.tools.items.map((t) =>
												optionRow(
													t.id,
													h.input
														.attrs({ type: "checkbox", name: `${base}-tool`, value: t.id, ...sx(styles.control) })
														.checked(t.on)
														.disabled(t.disabled !== undefined || busy)
														.on("change", ({ checked }) => AgentEditorMessage.ToggledTool({ tool: t.id, on: checked })),
													t.label,
													t,
												),
											),
										),
							),
						p.knowledge !== undefined &&
							h.fieldset.key("knowledge").attrs(sx(styles.group)).children(
								h.legend.attrs(sx(styles.legend)).children(p.knowledge.label ?? t(h, "agentEditor.knowledge")),
								p.knowledge.hint !== undefined && h.p.attrs(sx(styles.groupHint)).children(p.knowledge.hint),
								p.knowledge.items.length === 0
									? h.p.attrs(sx(styles.none)).children(t(h, "agentEditor.nothingAddedYet"))
									: h.ul.attrs(sx(styles.sources)).children(
											...p.knowledge.items.map((s) =>
												h.li.key(s.id).attrs(sx(styles.source)).children(
													h.span
														.attrs(sx(styles.sourceText))
														.children(
															s.href === undefined
																? h.span.children(s.label)
																: h.a.attrs({ href: s.href, ...sx(styles.sourceLink) }).children(s.label),
															s.detail !== undefined && h.span.attrs(sx(styles.sourceDetail)).children(s.detail),
														),
													Button(h, { size: "sm", emphasis: "ghost" })
														.attrs({ "aria-label": t(h, "agentEditor.removeLabel", { label: s.label }) })
														.disabled(busy)
														.on("click", AgentEditorMessage.ClickedRemoveKnowledge({ source: s.id }))
														.children(t(h, "agentEditor.remove")),
												),
											),
										),
								p.knowledge.addLabel !== undefined &&
									h.div.children(
										Button(h, { size: "sm" })
											.disabled(busy)
											.on("click", AgentEditorMessage.ClickedAddKnowledge())
											.children(ButtonLabel(h, pending === "knowledge", p.knowledge.addLabel, t(h, "agentEditor.adding"))),
									),
							),
					),
					canEdit &&
						h.div.attrs(sx(styles.footer)).children(
							h.p
								.attrs({ role: "status", ...sx(styles.footerText, dirty.length > 0 && styles.dirtyText) })
								.children(
									pending === "save" ? t(h, "agentEditor.saving") : (dirty.length > 0 ? t(h, "agentEditor.unsavedChanges") : (pending === "tool" || pending === "choice" ? t(h, "agentEditor.saving") : "")),
								),
							Button(h, { size: "sm", emphasis: "ghost" })
								.disabled(dirty.length === 0)
								.on("click", AgentEditorMessage.ClickedDiscard())
								.children(t(h, "agentEditor.discard")),
							Button(h, { size: "sm", tone: "primary", type: "submit" }).disabled(!canSave(model, p)).children(t(h, "agentEditor.save")),
						),
				),
			p.can.includes("delete") &&
				h.div
					.key("danger")
					.attrs(sx(styles.group))
					.children(
						h.div
							.attrs(sx(styles.labelRow))
							.children(
								h.span.attrs(sx(styles.groupHint)).children(p.deletion?.consequences ?? t(h, "agentEditor.deletingCanTBe")),
								Button(h, { size: "sm", tone: "danger", emphasis: "outline" })
									.disabled(!canDelete(p))
									.on("click", AgentEditorMessage.ClickedDelete())
									.children(ButtonLabel(h, pending === "delete", deleteLabel, t(h, "agentEditor.deleting"))),
							),
					),
			ConfirmDialog(h, {
				open: model.confirming,
				title: `${deleteLabel} “${p.name}”?`,
				description: p.deletion?.consequences ?? "Deleting can't be undone.",
				confirmLabel: deleteLabel,
				confirmDisabled: !nameTyped(model, p),
				onCancel: AgentEditorMessage.ClickedCancelDelete(),
				onConfirm: AgentEditorMessage.ConfirmedDelete(),
				body:
					p.deletion?.confirmName === true
						? [
								DialogBody(h, [
									h.label.attrs(sx(field.label)).children(
										h.span.children(...tParts(h, "agentEditor.typeToConfirm", { name: h.strong.children(p.name) })),
										h.input
											.attrs({ type: "text", autocomplete: "off", spellcheck: "false", ...sx(field.input) })
											.value(model.typedName)
											.on("input", ({ value }) => AgentEditorMessage.UpdatedConfirmName({ text: value })),
									),
								]),
							]
						: [],
			}),
		)
	},
})
