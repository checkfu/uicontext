import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Button, buttonStyle } from "../Button.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, shadow, space } from "../tokens.stylex.ts"

// K-GATE: a feature this person can't use yet, and what would open it: a plan, an add-on, a role,
// a region, a waitlist, or a count that reached its limit. It names the thing that lifts the gate
// and offers one next step (upgrade, ask an admin, join the waitlist). The app decides what the step
// does: the gate only asks.
//
//   Gate(h, {
//     props: { feature: "Private teams", kind: "plan", needs: "the Business plan",
//              action: { label: "Upgrade" }, secondary: { label: "Compare plans", href: "/plans" } },
//     onEmit: { RequestedAction: () => Msg.ClickedUpgrade(), RequestedSecondary: () => undefined },
//   })

export const GateAction = Schema.Struct({
	label: Schema.String,
	/** a page to go to: the step becomes a link */
	href: Schema.optional(Schema.String),
})
export type GateAction = typeof GateAction.Type

export const GateProps = Schema.Struct({
	/** this gate's id for agents, unique on the page: "gate-private-teams" */
	agentId: Schema.optional(Schema.String),
	/** what is gated, as a noun phrase: "Private teams" */
	feature: Schema.String,
	/** what kind of gate, for the default sentence */
	kind: Schema.Literals(["plan", "addon", "role", "region", "limit", "waitlist"]),
	/** what lifts it, as the sentence's object: "the Business plan", "an admin", "the AI add-on" */
	needs: Schema.optional(Schema.String),
	/** for a limit: the count against it */
	limit: Schema.optional(Schema.Struct({ used: Schema.Number, limit: Schema.Number, unit: Schema.String })),
	/** where the person stands: locked, asked an admin already, on the waitlist, or invited */
	status: Schema.optional(Schema.Literals(["locked", "requested", "waitlisted", "invited"])),
	/** replaces the default sentence */
	sentence: Schema.optional(Schema.String),
	/** a second line: what the plan adds, or when the limit resets */
	detail: Schema.optional(Schema.String),
	/** the next step: "Upgrade", "Ask an admin", "Join the waitlist" */
	action: Schema.optional(GateAction),
	secondary: Schema.optional(GateAction),
	/** a card in place of the feature, a banner over a screen, or one line beside a control */
	layout: Schema.optional(Schema.Literals(["card", "banner", "inline"])),
})
export type GateProps = typeof GateProps.Type

export const GateMessage = UiSchema.TaggedEnum({ ClickedAction: {}, ClickedSecondary: {} })

export const GateEvents = UiSchema.TaggedEnum({ RequestedAction: {}, RequestedSecondary: {} })

const count = (n: number) => new Intl.NumberFormat().format(n)

/** The gate's sentence: what is gated and what lifts it. */
export const gateSentence = (props: GateProps): string => {
	if (props.sentence !== undefined) {
		return props.sentence
	}
	const needs = props.needs ?? "a different plan"
	switch (props.status) {
		case "requested":
			return `You asked for ${props.feature}. We'll let you know when it's on.`
		case "waitlisted":
			return `You're on the waitlist for ${props.feature}.`
		case "invited":
			return `You're invited to ${props.feature}.`
		default:
			break
	}
	switch (props.kind) {
		case "limit":
			return props.limit === undefined
				? `${props.feature} reached its limit.`
				: `${props.feature}: ${count(props.limit.used)} of ${count(props.limit.limit)} ${props.limit.unit} used.`
		case "region":
			return `${props.feature} isn't available ${props.needs ?? "where you are"} yet.`
		case "waitlist":
			return `${props.feature} is open by invitation.`
		default:
			return `${props.feature} needs ${needs}.`
	}
}

const actionable = (action: GateAction | undefined, props: GateProps) =>
	action !== undefined && action.href === undefined && props.status !== "requested"

/** Agents read what is gated and why, and can take the gate's step (which only asks; the app decides). */
const GateAgent = Agent.contract({
	component: "Gate",
	message: GateMessage,
	id: (props: GateProps) => props.agentId ?? `gate:${props.feature}`,
	label: (_model: null, props) => `${props.feature} (gated)`,
	snapshot: {
		schema: Schema.Struct({
			feature: Schema.String,
			kind: Schema.String,
			needs: Schema.NullOr(Schema.String),
			status: Schema.String,
			sentence: Schema.String,
			action: Schema.NullOr(Schema.String),
			secondary: Schema.NullOr(Schema.String),
		}),
		from: (_model: null, props) => ({
			feature: props.feature,
			kind: props.kind,
			needs: props.needs ?? null,
			status: props.status ?? "locked",
			sentence: gateSentence(props),
			action: props.action?.label ?? null,
			secondary: props.secondary?.label ?? null,
		}),
	},
	actions: {
		ClickedAction: {
			description: "Take the gate's next step (its `action`: upgrade, ask an admin, join a waitlist)",
			enabled: (_model, props) => actionable(props.action, props),
		},
		ClickedSecondary: {
			description: "Take the gate's second step (its `secondary`)",
			enabled: (_model, props) => actionable(props.secondary, props),
		},
	},
})

const styles = stylex.create({
	card: {
		display: "flex",
		flexDirection: "column",
		alignItems: "flex-start",
		gap: space.md,
		padding: space.xl,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
		color: color.fg,
		fontSize: font.base,
	},
	banner: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.lg,
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
		color: color.fg,
		fontSize: font.base,
	},
	inline: {
		display: "inline-flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.sm,
		fontSize: font.sm,
		color: color.muted,
	},
	head: { display: "flex", alignItems: "center", gap: space.md },
	icon: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 28,
		height: 28,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		color: color.muted,
		fontSize: font.base,
	},
	text: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	sentence: { margin: 0, fontWeight: 600, letterSpacing: "-0.01em", lineHeight: 1.4 },
	inlineSentence: { margin: 0 },
	detail: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	link: { textDecoration: "none" },
	textLink: {
		color: color.accent,
		textDecoration: { default: "none", ":hover": "underline" },
		borderRadius: radius.sm,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
	},
	textButton: {
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.accent,
		fontFamily: "inherit",
		fontSize: "inherit",
		cursor: "pointer",
		textDecoration: { default: "none", ":hover": "underline" },
		borderRadius: radius.sm,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
	},
})

const icons = { plan: "◆", addon: "+", role: "◎", region: "◌", limit: "▮", waitlist: "…" } as const

/** A gate: what is locked, what lifts it, and one step toward it. */
export const Gate = Html.component({
	name: "Gate",
	props: GateProps,
	model: Schema.Null,
	message: GateMessage,
	events: GateEvents,
}).make({
	init: () => null,
	subscriptions: ($) => [GateAgent($)],
	update: {
		ClickedAction: ($) => (actionable($.props.action, $.props) ? $.emit(GateEvents.RequestedAction()) : $.model),
		ClickedSecondary: ($) =>
			actionable($.props.secondary, $.props) ? $.emit(GateEvents.RequestedSecondary()) : $.model,
	},
	view: (h) => {
		const props = h.props
		const layout = props.layout ?? "card"
		const inline = layout === "inline"
		const step = (action: GateAction | undefined, primary: boolean) => {
			if (action === undefined) {
				return false
			}
			const message = primary ? GateMessage.ClickedAction() : GateMessage.ClickedSecondary()
			if (inline) {
				return action.href !== undefined
					? h.a.attrs({ href: action.href, ...sx(styles.textLink) }).children(action.label)
					: h.button
							.attrs({ type: "button", ...sx(styles.textButton) })
							.disabled(props.status === "requested")
							.on("click", message)
							.children(action.label)
			}
			const look = primary ? ({ tone: "primary", size: "sm" } as const) : ({ size: "sm", emphasis: "ghost" } as const)
			return action.href !== undefined
				? h.a.attrs({ href: action.href, ...sx(...buttonStyle(look), styles.link) }).children(action.label)
				: Button(h, look)
						.disabled(props.status === "requested")
						.on("click", message)
						.children(props.status === "requested" && primary ? "Requested" : action.label)
		}
		const sentence = gateSentence(props)
		const actions = h.div.attrs(sx(styles.actions)).children(step(props.action, true), step(props.secondary, false))
		if (inline) {
			return h.span
				.attrs({ role: "note", ...sx(styles.inline) })
				.children(
					h.span.attrs({ "aria-hidden": "true" }).children(icons[props.kind]),
					h.span.attrs(sx(styles.inlineSentence)).children(sentence),
					step(props.action, true),
				)
		}
		return h.section
			.attrs({
				"aria-label": `${props.feature} is not available`,
				...sx(layout === "banner" ? styles.banner : styles.card),
			})
			.children(
				h.div
					.attrs(sx(styles.head))
					.children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(icons[props.kind]),
						h.div
							.attrs(sx(styles.text))
							.children(
								h.p.attrs(sx(styles.sentence)).children(sentence),
								props.detail !== undefined && h.p.attrs(sx(styles.detail)).children(props.detail),
							),
					),
				(props.action !== undefined || props.secondary !== undefined) && actions,
			)
	},
})
