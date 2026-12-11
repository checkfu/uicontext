import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx, visuallyHidden } from "./Sx.ts"
import { color, corner, font, leading, motion, space, tracking, weight, stroke } from "./tokens.stylex.ts"
import { type Persona, PersonaAvatar, type PersonaState } from "./Persona.ts"
import { labels, localeSource } from "./Locale.ts"
import { agentListLabels } from "./locale/en/agentList.ts"

const { t } = labels(agentListLabels)

// Agent List: agents as a list of conversations. Each row is one agent: its face, its name, when it
// last spoke, and its latest status in two lines, written as a result and what's next ("Inbox at 3.
// Two need replies."). An unread agent gets a dot and a stronger line. People scan it the way they
// scan their messages, open the one that needs them, and leave.
//
// The face carries what the agent is doing (see PersonaAvatar), and hovering a row shows its current
// action, so the row never spells out steps. On a phone, `PinnedAgents` puts the few agents people
// open most above the list as big faces.
//
//   AgentList(h, { label: "Agents", children: agents.map((a) => AgentRow(h, {
//     key: a.id, href: `/agents/${a.id}`, name: a.name, persona: a.persona, state: a.state,
//     stamp: formatStamp(a.at, now, { timeZone }), preview: a.status, unread: a.unread, current: a.id === open,
//   })) })

const styles = stylex.create({
	list: { display: "flex", flexDirection: "column", gap: 1, margin: 0, padding: 0, listStyle: "none", minWidth: 0 },
	group: { display: "flex", flexDirection: "column", gap: 1, margin: 0, padding: 0, listStyle: "none" },
	groupLabel: { paddingInline: space.md, paddingTop: space.lg, paddingBottom: space.xs, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	row: {
		display: "grid",
		gridTemplateColumns: "auto minmax(0, 1fr)",
		alignItems: "start",
		columnGap: space.lg,
		paddingBlock: 9,
		paddingInline: space.md,
		borderRadius: `calc(${corner.control} + 2px)`,
		color: color.fg,
		textDecoration: "none",
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		transform: { default: "none", ":active": `scale(calc((1 + ${motion.press}) / 2))` },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		cursor: "pointer",
		width: "100%",
		boxSizing: "border-box",
		borderWidth: 0,
		fontFamily: "inherit",
		textAlign: "start",
	},
	current: { backgroundColor: { default: color.selected, "@media (hover: hover) and (pointer: fine)": { default: color.selected, ":hover": color.selected } } },
	face: { paddingTop: 2 },
	text: { display: "flex", flexDirection: "column", gap: 1, minWidth: 0 },
	top: { display: "flex", alignItems: "baseline", gap: space.sm, minWidth: 0 },
	name: { flexShrink: 1, minWidth: "min(10ch, max-content)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.base, fontWeight: weight.medium, letterSpacing: tracking.title },
	unreadName: { fontWeight: weight.semibold },
	role: {
		// the role keeps up to 40% of the line and gives way before the name, which keeps ~10 letters
		flexShrink: 4, maxWidth: "40%", minWidth: "3ch", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
		paddingInline: space.sm, borderRadius: corner.pill, backgroundColor: color.selected, color: color.muted, fontSize: font.xs, lineHeight: leading.prose,
	},
	stamp: { flexShrink: 0, marginInlineStart: "auto", paddingInlineStart: space.xs, color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	bottom: { display: "flex", alignItems: "flex-start", gap: space.md, minWidth: 0 },
	preview: {
		flexGrow: 1, minWidth: 0, margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.label, overflowWrap: "anywhere",
		display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden",
	},
	previewOne: { WebkitLineClamp: 1 },
	unreadPreview: { color: color.fg },
	dot: { flexShrink: 0, width: 8, height: 8, marginTop: 5, borderRadius: corner.pill, backgroundColor: color.info },
	star: { flexShrink: 0, alignSelf: "center", color: color.caution },
	// pinned faces: three across, more scroll sideways and snap
	pinned: {
		display: "grid", gridAutoFlow: "column", gridAutoColumns: "calc((100% - 2 * 8px) / 3)", gap: space.md,
		margin: 0, paddingInline: 0, paddingBlock: space.sm, listStyle: "none",
		overflowX: "auto", scrollSnapType: "x mandatory", scrollbarWidth: "none", overscrollBehaviorX: "contain",
	},
	pin: {
		position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: space.sm, scrollSnapAlign: "start",
		minWidth: 0, paddingBlock: space.md, paddingInline: space.xs, borderRadius: corner.card, color: color.muted, textDecoration: "none",
		fontSize: font.xs, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transitionProperty: "transform", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	pinCurrent: { backgroundColor: color.selected, color: color.fg },
	pinName: { maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	pinDot: { position: "absolute", top: space.md, insetInlineEnd: "calc(50% - 30px)", width: 10, height: 10, borderRadius: corner.pill,
		backgroundColor: color.info, boxShadow: `0 0 0 2px ${color.app}` },
})

const StarMark = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "12", height: "12", viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true", ...sx(styles.star) })
		.children(h.path.attr("d", "m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"))

export interface AgentRowOptions<M> {
	/** names the row in its list */
	readonly key: string
	readonly name: string
	readonly persona: Persona
	/** what it's doing, shown on its face; idle by default */
	readonly state?: PersonaState | undefined
	/** what it's doing right now, shown when the pointer rests on the row: "Reading Priya's reply" */
	readonly activity?: string | undefined
	/** a short role beside the name: "SEO content" */
	readonly role?: string | undefined
	/** when it last spoke, already formatted: "7:34 PM", "Yesterday" (see `formatStamp`) */
	readonly stamp?: string | undefined
	/** its latest status, as a result and what's next: "Inbox at 3. Two need replies." */
	readonly preview?: string | undefined
	/** lines of preview before it's cut; 2 by default */
	readonly lines?: 1 | 2 | undefined
	readonly unread?: boolean | undefined
	readonly starred?: boolean | undefined
	/** the open conversation */
	readonly current?: boolean | undefined
	/** a link to its conversation; or `onSelect` for a list that isn't routed */
	readonly href?: string | undefined
	readonly onSelect?: M | undefined
	readonly style?: Style | undefined
}

/** One agent as a conversation: face, name, when, and its status in two lines. */
export const AgentRow = <M>(h: Html.H<M>, options: AgentRowOptions<M>) => {
	const unread = options.unread === true
	const current = options.current === true
	const body = [
		h.span.attrs(sx(styles.face)).children(PersonaAvatar(h, { persona: options.persona, size: "md", state: options.state ?? "idle" })),
		h.span.attrs(sx(styles.text)).children(
			h.span.attrs(sx(styles.top)).children(
				h.span.attrs({ dir: "auto", ...sx(styles.name, unread && styles.unreadName) }).children(options.name),
				options.role !== undefined && h.span.attrs(sx(styles.role)).children(options.role),
				options.starred === true && StarMark(h),
				options.stamp !== undefined && h.span.attrs(sx(styles.stamp)).children(options.stamp),
			),
			h.span.attrs(sx(styles.bottom)).children(
				h.span.attrs({ dir: "auto", ...sx(styles.preview, options.lines === 1 && styles.previewOne, unread && styles.unreadPreview) }).children(options.preview ?? ""),
				unread && h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }),
				unread && h.span.attrs(sx(visuallyHidden)).children(t(h, "agentList.unread")),
			),
		),
	] as const
	const attrs = {
		title: options.activity,
		"aria-current": current ? ("page" as const) : undefined,
		...sx(styles.row, current && styles.current, options.style),
	}
	return h.li.key(options.key).children(
		options.href !== undefined || options.onSelect === undefined
			? h.a.attrs({ href: options.href, ...attrs }).children(...body)
			: h.button.attrs({ type: "button", ...attrs }).on("click", options.onSelect).children(...body),
	)
}

/** The list of agent rows, or of `AgentGroup`s. */
export const AgentList = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, options: { readonly label: string; readonly children: C }) =>
	h.ul.attrs({ "aria-label": options.label, ...sx(styles.list) }).children(options.children)

/** A labelled run of rows inside an AgentList: "Starred", "Daily", "Every week". */
export const AgentGroup = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, options: { readonly key: string; readonly label: string; readonly children: C }) =>
	h.li.key(options.key).children(
		h.div.attrs({ id: `agent-group-${options.key}`, ...sx(styles.groupLabel) }).children(options.label),
		h.ul.attrs({ "aria-labelledby": `agent-group-${options.key}`, ...sx(styles.group) }).children(options.children),
	)

export interface PinnedAgent {
	readonly id: string
	readonly name: string
	readonly persona: Persona
	readonly state?: PersonaState | undefined
	readonly href: string
	readonly unread?: boolean | undefined
	readonly current?: boolean | undefined
}

/** The agents people open most, as big faces in a row: a phone's home above its agent list. */
export const PinnedAgents = <M>(h: Html.H<M>, options: { readonly label?: string; readonly agents: ReadonlyArray<PinnedAgent> }) =>
	options.agents.length > 0 &&
	h.ul.attrs({ "aria-label": options.label ?? t(h, "agentList.pinned"), ...sx(styles.pinned) }).children(
		options.agents.map((agent) =>
			h.li.key(agent.id).children(
				h.a.attrs({ href: agent.href, "aria-current": agent.current === true ? "page" : undefined, ...sx(styles.pin, agent.current && styles.pinCurrent) }).children(
					PersonaAvatar(h, { persona: agent.persona, size: "lg", state: agent.state ?? "idle" }),
					h.span.attrs(sx(styles.pinName)).children(agent.name),
					agent.unread === true && h.span.attrs({ "aria-hidden": "true", ...sx(styles.pinDot) }),
					agent.unread && h.span.attrs(sx(visuallyHidden)).children(t(h, "agentList.unread")),
				),
			)
		),
	)
