import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Button, buttonStyle } from "./Button.ts"
import { sx } from "./Sx.ts"
import { color, corner, elevation, font, leading, space, stroke, tracking, weight } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { gateLabels } from "./locale/en/gate.ts"

const { t } = labels(gateLabels)

// Upgrade Prompt: a feature this person can't use yet, and what would open it: a plan, an add-on, a role,
// a region, a waitlist, or a count that reached its limit. It names the thing that lifts the gate
// and offers one next step (upgrade, ask an admin, join the waitlist). The app decides what the step
// does: the gate only asks.
//
//   Gate(h, {
//     props: { feature: "Private teams", kind: "plan", needs: "the Business plan",
//              action: { label: "Upgrade" }, secondary: { label: "Compare plans", href: "/plans" } },
//     onEmit: { RequestedAction: () => Msg.ClickedUpgrade(), RequestedSecondary: () => undefined },
//   })

export const GateAction = /* @__PURE__ */ Schema.Struct({
	label: Schema.String,
	/** a page to go to: the step becomes a link */
	href: Schema.optional(Schema.String),
})
export type GateAction = typeof GateAction.Type

export const GateProps = /* @__PURE__ */ Schema.Struct({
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
	/** a second, quieter step: "Compare plans" */
	secondary: Schema.optional(GateAction),
	/** a card in place of the feature, a banner over a screen, or one line beside a control */
	layout: Schema.optional(Schema.Literals(["card", "banner", "inline"])),
})
export type GateProps = typeof GateProps.Type

export const GateMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ClickedAction: {}, ClickedSecondary: {} })

export const GateEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the next step was pressed: upgrade, ask an admin, join the waitlist */
	RequestedAction: {},
	/** the second step was pressed */
	RequestedSecondary: {},
})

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
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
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
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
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
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.muted,
		fontSize: font.base,
	},
	inlineIcon: { display: "inline-flex", flexShrink: 0, color: color.faint },
	text: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	sentence: { margin: 0, fontWeight: weight.semibold, letterSpacing: tracking.title, lineHeight: leading.label },
	inlineSentence: { margin: 0 },
	detail: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	link: { textDecoration: "none" },
	textLink: {
		color: color.accent,
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		borderRadius: `calc(${corner.control} - 2px)`,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	textButton: {
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.accent,
		fontFamily: "inherit",
		fontSize: "inherit",
		cursor: "pointer",
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		borderRadius: `calc(${corner.control} - 2px)`,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
})

// Each kind's mark, drawn as line icons on a 16-unit grid so they don't depend on a font's glyphs.
const iconPaths: Record<GateProps["kind"], ReadonlyArray<string>> = {
	// an arrow up: a plan above this one
	plan: ["M8 13V3", "M4 7l4-4 4 4"],
	// a plus in a box: an add-on
	addon: ["M3.5 2.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z", "M8 5.5v5", "M5.5 8h5"],
	// a person: a role
	role: ["M8 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z", "M3 13.5c.6-2.3 2.6-3.5 5-3.5s4.4 1.2 5 3.5"],
	// a globe: a region
	region: ["M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12z", "M2 8h12", "M8 2c1.7 1.7 2.5 3.7 2.5 6S9.7 12.3 8 14c-1.7-1.7-2.5-3.7-2.5-6S6.3 3.7 8 2z"],
	// a full meter: a limit reached
	limit: ["M2.5 10.5a5.5 5.5 0 0 1 11 0", "M8 10.5l3-3", "M2.5 13h11"],
	// a clock: a waitlist
	waitlist: ["M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12z", "M8 5v3.5l2 1.5"],
}

const GateIcon = <M>(h: Html.H<M>, kind: GateProps["kind"], size: number) =>
	h.svg
		.attrs({
			width: String(size),
			height: String(size),
			viewBox: "0 0 16 16",
			fill: "none",
			stroke: "currentColor",
			"stroke-width": "1.5",
			"stroke-linecap": "round",
			"stroke-linejoin": "round",
			"aria-hidden": "true",
		})
		.children(...iconPaths[kind].map((d) => h.path.key(d).attrs({ d })))

/** A gate: what is locked, what lifts it, and one step toward it. */
export const Gate = /* @__PURE__ */ Html.component({
	name: "Gate",
	props: GateProps,
	model: Schema.Null,
	message: GateMessage,
	events: GateEvents,
	reads: { locale: localeSource },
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
						.children(props.status === "requested" && primary ? t(h, "gate.requested") : action.label)
		}
		const sentence = gateSentence(props)
		const actions = h.div.attrs(sx(styles.actions)).children(step(props.action, true), step(props.secondary, false))
		if (inline) {
			return h.span
				.attrs({ role: "note", ...sx(styles.inline) })
				.children(
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.inlineIcon) }).children(GateIcon(h, props.kind, 14)),
					h.span.attrs(sx(styles.inlineSentence)).children(sentence),
					step(props.action, true),
				)
		}
		return h.section
			.attrs({
				"aria-label": t(h, "gate.featureIsNotAvailable", { feature: props.feature }),
				...sx(layout === "banner" ? styles.banner : styles.card),
			})
			.children(
				h.div
					.attrs(sx(styles.head))
					.children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(GateIcon(h, props.kind, 16)),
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
