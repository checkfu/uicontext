import { Link } from "@effect/ui-native/kit/Link"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { Persona, PersonaState } from "../domain/Persona.ts"
import { PersonaAvatar } from "./Persona.ts"
import { RowSeparator } from "./Separator.ts"
import { pressFeedback, themed, themeOf } from "./Theme.ts"

// Agent List on a phone: agents as a list of conversations, as the browser's (../AgentList.ts). Each
// row is one agent: its face, its name, when it last spoke, and its latest status in up to two lines.
// An unread agent gets a dot and a stronger line. `PinnedAgents` puts the few opened most above the
// list as big faces that scroll sideways.
//
//   AgentList(h, { label: "Agents" }, agents.map((a, i) => AgentRow(h, {
//     key: a.id, name: a.name, persona: a.persona, stamp: a.stamp, preview: a.status, onSelect: Msg.Opened({ id: a.id }), last: i === agents.length - 1,
//   })))

export interface AgentRowOptions<M> {
	/** names the row in its list */
	readonly key: string
	readonly name: string
	readonly persona: Persona
	/** what it's doing, shown on its face; idle by default */
	readonly state?: PersonaState | undefined
	/** what it's doing right now: read after its name, since a phone has no hover */
	readonly activity?: string | undefined
	/** a short role beside the name: "SEO content" */
	readonly role?: string | undefined
	/** when it last spoke, already formatted: "7:34 PM", "Yesterday" */
	readonly stamp?: string | undefined
	/** its latest status, as a result and what's next: "Inbox at 3. Two need replies." */
	readonly preview?: string | undefined
	/** lines of preview before it's cut; 2 by default */
	readonly lines?: 1 | 2 | undefined
	readonly unread?: boolean | undefined
	readonly starred?: boolean | undefined
	/** the open conversation, on a tablet's split view */
	readonly current?: boolean | undefined
	/** a link the Router follows; or `onSelect` for a list that isn't routed */
	readonly href?: string | undefined
	readonly onSelect?: M | undefined
	/** the list's last row draws no line under it */
	readonly last?: boolean | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	list: { backgroundColor: t.color.panel, borderRadius: t.corner.card, borderCurve: "continuous", overflow: "hidden" },
	groupLabel: { ...t.type.meta, color: t.color.faint, paddingHorizontal: t.space.lg, paddingTop: t.space.lg, paddingBottom: t.space.xs, fontWeight: t.weight.medium },
	row: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md, minHeight: t.density.row, paddingVertical: t.space.md, paddingHorizontal: t.space.lg },
	pressed: { backgroundColor: t.color.hover },
	current: { backgroundColor: t.color.selected },
	face: { paddingTop: t.space.xxs },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	top: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm, minWidth: 0 },
	name: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg, flexShrink: 1 },
	unreadName: { fontWeight: t.weight.semibold },
	role: { ...t.type.meta, color: t.color.muted, flexShrink: 4, maxWidth: "40%", paddingHorizontal: t.space.sm, borderRadius: t.corner.pill, backgroundColor: t.color.selected, overflow: "hidden" },
	star: { ...t.type.meta, color: t.color.caution },
	stamp: { ...t.type.meta, color: t.color.faint, marginStart: "auto", paddingStart: t.space.xs, fontVariant: ["tabular-nums"] },
	bottom: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md },
	preview: { ...t.type.body, color: t.color.muted, flex: 1, minWidth: 0 },
	unreadPreview: { color: t.color.fg },
	dot: { width: 8, height: 8, marginTop: t.space.sm, borderRadius: t.corner.pill, backgroundColor: t.color.info },
	pinned: { flexDirection: "row", gap: t.space.md, paddingVertical: t.space.sm },
	pin: { width: 88, alignItems: "center", gap: t.space.sm, paddingVertical: t.space.md, paddingHorizontal: t.space.xs, borderRadius: t.corner.card, borderCurve: "continuous" },
	pinName: { ...t.type.meta, color: t.color.muted, maxWidth: "100%" },
	pinCurrent: { color: t.color.fg },
	pinDot: { position: "absolute", top: t.space.md, end: 18, width: 10, height: 10, borderRadius: t.corner.pill, backgroundColor: t.color.info, borderWidth: 2, borderColor: t.color.app },
} as const))

/** One agent as a conversation: face, name, when, and its status in up to two lines. */
export const AgentRow = <M>(h: Native.H<M>, options: AgentRowOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const unread = options.unread === true
	const current = options.current === true
	// a screen reader hears the row once, in the order a sighted person reads it
	const label = [options.name, options.role, options.starred === true ? "starred" : undefined, unread ? "unread" : undefined, options.activity, options.stamp, options.preview]
		.filter((part) => part !== undefined && part !== "")
		.join(", ")
	const body = [
		h.view.key("face").style(s.face).children(PersonaAvatar(h, { persona: options.persona, size: "md", state: options.state ?? "idle" })),
		h.view.key("text").style(s.text).children(
			h.view.style(s.top).children(
				h.text.style({ ...s.name, ...(unread ? s.unreadName : {}) }).prop("numberOfLines", 1).children(options.name),
				options.role !== undefined && h.text.style(s.role).prop("numberOfLines", 1).children(options.role),
				options.starred === true && h.text.style(s.star).children("★"),
				options.stamp !== undefined && h.text.style(s.stamp).prop("numberOfLines", 1).children(options.stamp),
			),
			options.preview !== undefined && options.preview !== "" && h.view.style(s.bottom).children(
				h.text.style({ ...s.preview, ...(unread ? s.unreadPreview : {}) }).prop("numberOfLines", options.lines ?? 2).children(options.preview),
				unread && h.view.style(s.dot),
			),
		),
		options.last !== true && h.view.key("line").children(RowSeparator(h, { inset: theme.space.lg + 32 + theme.space.md })),
	] as const
	const style = { ...s.row, ...(current ? s.current : {}) }
	const feedback = pressFeedback(s.pressed)
	const row = options.href !== undefined
		? Link(h, { href: options.href, props: feedback }).style(style).prop("role", "link")
		: options.onSelect !== undefined
			? Pressable(h, { onPress: options.onSelect, props: feedback }).style(style).prop("role", "button")
			: h.view.style(style).prop("accessible", true)
	return row
		.key(options.key)
		.prop("accessibilityLabel", label)
		.prop("accessibilityState", current ? { selected: true } : undefined)
		.prop("testID", options.testID ?? `agent-${options.key}`)
		.children(...body)
}

/** The list of agent rows, or of `AgentGroup`s, on a card. */
export const AgentList = <M, R = never>(h: Native.H<M>, options: { readonly label: string; readonly testID?: string }, rows: ReadonlyArray<Native.NoTextInput<M, R>>) =>
	h.view.style(styles(themeOf(h)).list).prop("role", "list").prop("accessibilityLabel", options.label).prop("testID", options.testID).children(...rows)

/** A labelled run of rows inside an AgentList: "Starred", "Daily", "Every week". */
export const AgentGroup = <M, R = never>(h: Native.H<M>, options: { readonly key: string; readonly label: string }, rows: ReadonlyArray<Native.NoTextInput<M, R>>) =>
	h.view.key(options.key).prop("role", "list").prop("accessibilityLabel", options.label).children(
		h.text.style(styles(themeOf(h)).groupLabel).prop("role", "heading").children(options.label),
		...rows,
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

/** The agents people open most, as big faces in a row that scrolls sideways: a phone's home above its agent list. */
export const PinnedAgents = <M>(h: Native.H<M>, options: { readonly label?: string; readonly agents: ReadonlyArray<PinnedAgent> }) => {
	if (options.agents.length === 0) return null
	const theme = themeOf(h)
	const s = styles(theme)
	return h.scroll
		.horizontal(true)
		.prop("showsHorizontalScrollIndicator", false)
		.contentContainerStyle(s.pinned)
		.prop("accessibilityLabel", options.label ?? "Pinned agents")
		.prop("role", "list")
		.children(
			...options.agents.map((agent) =>
				Link(h, { href: agent.href, props: pressFeedback(s.pressed) })
					.key(agent.id)
					.style({ ...s.pin, ...(agent.current === true ? s.current : {}) })
					.prop("role", "link")
					.prop("accessibilityLabel", agent.unread === true ? `${agent.name}, unread` : agent.name)
					.prop("accessibilityState", agent.current === true ? { selected: true } : undefined)
					.children(
						PersonaAvatar(h, { persona: agent.persona, size: "lg", state: agent.state ?? "idle" }),
						h.text.style({ ...s.pinName, ...(agent.current === true ? s.pinCurrent : {}) }).prop("numberOfLines", 1).children(agent.name),
						agent.unread === true && h.view.style(s.pinDot),
					),
			),
		)
}
