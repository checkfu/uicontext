import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Button, ButtonLabel } from "./Button.ts"
import { field } from "./FormControls.ts"
import { Outcome, pendingOf, refusalOf } from "./domain/Outcome.ts"
import { sx, visuallyHidden } from "./Sx.ts"
import { touchArea } from "./touch.stylex.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { Persona, PersonaAvatar, type PersonaColor, personaColors, type PersonaShape, personaShapes, personaWords } from "./Persona.ts"
import { personaColor } from "./persona.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { agentCreateLabels } from "./locale/en/agentCreate.ts"

const { t } = labels(agentCreateLabels)

// New Agent: make a new agent the way you'd add a contact. Its face first, big, changing as you
// pick a color and a shape; then a name, and Get started. Below, suggestions for common jobs: one
// press fills in the face, the name and the job, and Get started sends the job as the agent's first
// message. There's no setup form: the job is set in the conversation.
//
// The draft is the pane's own. `RequestedSubmit` hands the app the name, the face and the job; the app
// answers through `outcome` (request "create"): pending while it makes the agent, refused with why.

export const AgentSuggestion = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** what it does, as a sentence: "Works overnight and preps your morning digest" */
	job: Schema.String,
	persona: Persona,
})
export type AgentSuggestion = typeof AgentSuggestion.Type

export const AgentCreateProps = /* @__PURE__ */ Schema.Struct({
	suggestions: Schema.Array(AgentSuggestion),
	/** the face it starts with */
	persona: Schema.optional(Persona),
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	agentId: Schema.optional(Schema.String),
})
export type AgentCreateProps = typeof AgentCreateProps.Type

const AgentCreateModel = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	shape: Schema.NullOr(Persona.fields.shape),
	color: Schema.NullOr(Persona.fields.color),
	/** the suggestion picked, whose job becomes the first message */
	suggestion: Schema.NullOr(Schema.String),
})
type AgentCreateModel = typeof AgentCreateModel.Type

export const AgentCreateMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedName: { value: Schema.String },
	PickedColor: { color: Persona.fields.color },
	PickedShape: { shape: Persona.fields.shape },
	ClickedSuggestion: { id: Schema.String },
	SubmittedForm: {},
	/** an agent fills in the pane and submits it */
	RequestedCreate: { name: Schema.String, color: Schema.optional(Persona.fields.color), shape: Schema.optional(Persona.fields.shape), job: Schema.optional(Schema.String) },
})

export const AgentCreateEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedSubmit: { name: Schema.String, persona: Persona, job: Schema.optional(Schema.String) },
})

const fallback: Persona = { shape: "circle", color: "blue" }
const faceOf = (model: AgentCreateModel, props: AgentCreateProps): Persona => ({
	shape: model.shape ?? props.persona?.shape ?? fallback.shape,
	color: model.color ?? props.persona?.color ?? fallback.color,
})

const CreateAgent = Agent.contract({
	component: "AgentCreate",
	message: AgentCreateMessage,
	id: (props: AgentCreateProps) => props.agentId ?? "agent-create",
	label: () => "New agent",
	snapshot: {
		schema: Schema.Struct({ name: Schema.String, persona: Persona, suggestions: Schema.Array(Schema.String) }),
		from: (model: AgentCreateModel, props: AgentCreateProps) => ({ name: model.name, persona: faceOf(model, props), suggestions: props.suggestions.map((s) => s.name) }),
	},
	actions: {
		RequestedCreate: { description: "Create an agent with a name, optionally a color and shape, and its job as its first message", consequential: true },
	},
})

const styles = stylex.create({
	root: { containerType: "inline-size", display: "flex", flexDirection: "column", alignItems: "center", gap: space.xxl, width: "100%",
		paddingBlock: { default: 48, "@container (max-width: 520px)": space.xl }, boxSizing: "border-box" },
	form: { display: "flex", flexDirection: "column", alignItems: "center", gap: space.xl, width: "min(100%, 26rem)" },
	stage: { display: "grid", placeItems: "center", width: 136, height: 136, borderRadius: `calc(${corner.card} * 3)`, backgroundColor: color.raised },
	face: { transitionProperty: "transform", transitionDuration: motion.base, transitionTimingFunction: motion.easeOut },
	row: { display: "flex", flexWrap: "wrap", justifyContent: "center", gap: space.sm, margin: 0, padding: 0, borderWidth: 0, minWidth: 0 },
	swatch: {
		appearance: "none", margin: 0, flexShrink: 0, width: { default: 26, "@media (pointer: coarse)": 32 }, height: { default: 26, "@media (pointer: coarse)": 32 },
		borderRadius: corner.pill, cursor: "pointer",
		boxShadow: { default: `inset 0 0 0 1px rgb(0 0 0 / 0.08)`, ":checked": `0 0 0 2px ${color.panel}, 0 0 0 4px ${color.fg}` },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		transitionProperty: "transform, box-shadow", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		// a finger gets 44px around the small dot
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	shape: {
		position: "relative", display: "grid", placeItems: "center", width: { default: 40, "@media (pointer: coarse)": 44 },
		height: { default: 40, "@media (pointer: coarse)": 44 }, borderRadius: corner.card, cursor: "pointer",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-within": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		transitionProperty: "transform", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	shapeOn: { boxShadow: `inset 0 0 0 2px ${color.fg}`, backgroundColor: { default: color.raised, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.raised } } },
	radio: { position: "absolute", inset: 0, margin: 0, opacity: 0, cursor: "pointer" },
	name: { display: "flex", flexDirection: "column", gap: space.sm, width: "100%" },
	label: { color: color.muted, fontSize: font.sm, fontWeight: weight.medium },
	input: { width: "100%", height: `calc(${density.control} + 8px)` },
	error: { margin: 0, color: color.danger, fontSize: font.sm, textAlign: "center" },
	suggestions: { display: "flex", flexDirection: "column", gap: space.md, width: "min(100%, 44rem)" },
	heading: { margin: 0, color: color.muted, fontSize: font.sm, fontWeight: weight.medium },
	grid: { display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (max-width: 520px)": "minmax(0, 1fr)" },
		gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	card: {
		display: "flex", alignItems: "center", gap: space.lg, width: "100%", height: "100%", boxSizing: "border-box", padding: space.lg,
		borderRadius: `calc(${corner.card} + 4px)`, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		backgroundColor: color.panel, color: color.fg, fontFamily: "inherit", textAlign: "start", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		transitionProperty: "border-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		transform: { default: "none", ":active": `scale(calc((1 + ${motion.press}) / 2))` },
	},
	cardOn: { borderColor: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } } },
	cardText: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0 },
	cardName: { fontSize: font.base, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	cardJob: { color: color.muted, fontSize: font.sm, lineHeight: leading.label },
	brown: { backgroundColor: personaColor.brown }, red: { backgroundColor: personaColor.red }, orange: { backgroundColor: personaColor.orange },
	amber: { backgroundColor: personaColor.amber }, green: { backgroundColor: personaColor.green }, teal: { backgroundColor: personaColor.teal },
	blue: { backgroundColor: personaColor.blue }, purple: { backgroundColor: personaColor.purple }, pink: { backgroundColor: personaColor.pink },
	gray: { backgroundColor: personaColor.gray },
})

const submit = (model: AgentCreateModel, props: AgentCreateProps) => {
	const name = model.name.trim()
	if (name === "" || pendingOf(props.outcome) !== null) return undefined
	const job = props.suggestions.find((s) => s.id === model.suggestion)?.job
	return AgentCreateEvents.RequestedSubmit({ name, persona: faceOf(model, props), ...(job === undefined ? {} : { job }) })
}

export const AgentCreate = /* @__PURE__ */ Html.component({
	name: "AgentCreate",
	props: AgentCreateProps,
	model: AgentCreateModel,
	message: AgentCreateMessage,
	events: AgentCreateEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ name: "", shape: null, color: null, suggestion: null }),
	subscriptions: ($) => [CreateAgent($)],
	update: {
		UpdatedName: ($, { value }) => $.evolve({ name: value }),
		PickedColor: ($, { color }) => $.evolve({ color }),
		PickedShape: ($, { shape }) => $.evolve({ shape }),
		ClickedSuggestion: ($, { id }) => {
			const picked = $.props.suggestions.find((s) => s.id === id)
			if (picked === undefined) return $.model
			// a second press on the same card clears it
			return $.model.suggestion === id
				? $.evolve({ suggestion: null })
				: $.evolve({ suggestion: id, name: picked.name, shape: picked.persona.shape, color: picked.persona.color })
		},
		SubmittedForm: ($) => {
			const event = submit($.model, $.props)
			return event === undefined ? $.model : $.emit(event)
		},
		RequestedCreate: ($, { name, color, shape, job }) => {
			if (name.trim() === "" || pendingOf($.props.outcome) !== null) return $.model
			const persona = { shape: shape ?? faceOf($.model, $.props).shape, color: color ?? faceOf($.model, $.props).color }
			return $.evolve({ name, shape: persona.shape, color: persona.color })
				.emit(AgentCreateEvents.RequestedSubmit({ name: name.trim(), persona, ...(job === undefined ? {} : { job }) }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const face = faceOf(model, props)
		const busy = pendingOf(props.outcome) !== null
		const refusal = refusalOf(props.outcome)
		const name = model.name.trim()
		// ids and radio groups are per pane, so two panes on a page stay apart
		const uid = props.agentId ?? "agent-create"
		return h.div.attrs(sx(styles.root)).children(
			h.form.attrs({ novalidate: "", "aria-label": t(h, "agentCreate.newAgent"), ...sx(styles.form) }).on("submit", AgentCreateMessage.SubmittedForm(), { preventDefault: true }).children(
				h.div.attrs(sx(styles.stage)).children(
					PersonaAvatar(h, { persona: face, size: "xl", state: "idle", label: `${personaWords.color[face.color]} ${personaWords.shape[face.shape].toLowerCase()}`, style: styles.face }),
				),
				h.fieldset.attrs(sx(styles.row)).children(
					h.legend.attrs(sx(visuallyHidden)).children(t(h, "agentCreate.color")),
					personaColors.map((c: PersonaColor) =>
						h.input.key(c).attrs({ type: "radio", name: `${uid}-color`, value: c, "aria-label": personaWords.color[c], title: personaWords.color[c], ...sx(styles.swatch, styles[c]) })
							.checked(face.color === c)
							.on("change", AgentCreateMessage.PickedColor({ color: c }))
					),
				),
				h.fieldset.attrs(sx(styles.row)).children(
					h.legend.attrs(sx(visuallyHidden)).children(t(h, "agentCreate.shape")),
					personaShapes.map((s: PersonaShape) =>
						h.label.key(s).attrs({ title: personaWords.shape[s], ...sx(styles.shape, face.shape === s && styles.shapeOn) }).children(
							h.input.attrs({ type: "radio", name: `${uid}-shape`, value: s, "aria-label": personaWords.shape[s], ...sx(styles.radio) })
								.checked(face.shape === s)
								.on("change", AgentCreateMessage.PickedShape({ shape: s })),
							PersonaAvatar(h, { persona: { shape: s, color: face.color }, size: "md", state: "done" }),
						)
					),
				),
				h.div.attrs(sx(styles.name)).children(
					h.label.attrs({ for: `${uid}-name`, ...sx(styles.label) }).children(t(h, "agentCreate.name")),
					h.input.attrs({ id: `${uid}-name`, type: "text", autocomplete: "off", maxlength: "40", ...sx(field.input, styles.input) })
						.value(model.name)
						.on("input", ({ value }) => AgentCreateMessage.UpdatedName({ value })),
				),
				refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(refusal),
				Button(h, { tone: "primary", type: "submit" }).disabled(name === "" || busy).children(ButtonLabel(h, busy, t(h, "agentCreate.getStarted"), t(h, "agentCreate.creating"))),
			),
			props.suggestions.length > 0 && h.section.attrs({ "aria-labelledby": `${uid}-suggestions`, ...sx(styles.suggestions) }).children(
				h.h2.attrs({ id: `${uid}-suggestions`, ...sx(styles.heading) }).children(t(h, "agentCreate.suggestions")),
				h.ul.attrs(sx(styles.grid)).children(props.suggestions.map((s) =>
					h.li.key(s.id).children(
						h.button.attrs({ type: "button", "aria-pressed": `${model.suggestion === s.id}`, ...sx(styles.card, model.suggestion === s.id && styles.cardOn) })
							.on("click", AgentCreateMessage.ClickedSuggestion({ id: s.id }))
							.children(
								PersonaAvatar(h, { persona: s.persona, size: "lg", state: "idle" }),
								h.span.attrs(sx(styles.cardText)).children(
									h.span.attrs(sx(styles.cardName)).children(s.name),
									h.span.attrs(sx(styles.cardJob)).children(s.job),
								),
							),
					)
				)),
			),
		)
	},
})
