import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Actor } from "./domain/Actor.ts"
import { Avatar } from "./Glyph.ts"
import { Menu } from "./Menu.ts"
import { direction, inlineKey } from "./Direction.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { ConversationIcon, ConversationKind, Presence } from "./ChannelSidebar.ts"
import { Spoken } from "./Spoken.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { channelHeaderLabels } from "./locale/en/channelHeader.ts"
import { NotifyLevel } from "./Channel.core.ts"

export { NotifyLevel }

const { t } = labels(channelHeaderLabels)

// Channel Header: the top of a conversation: its name and topic, who's in it (a few faces and the
// count), a button to start or join a call, and a menu with the reader's notification level (every
// message, mentions only, or nothing) and mute. Under it, tabs: Messages, Files and Pins with their
// counts, or the ones `tabs` names (a channel's Canvas and List too); the arrow keys move between
// them. `callLabel` names the call ("Huddle"), and `summarize` adds Summarize to the menu, `translate` a Translate checkbox. On a phone
// the topic and faces give way to a Back link and the call button.
//
//   ChannelHeader(h, { props: { name: "design-crit", kind: "public", topic, members: { total: 14, faces },
//     notify: "all", muted: false, tab: "messages", files: 12, pins: 2, call: null },
//     onEmit: { RequestedTab: ..., RequestedCall: ..., RequestedNotify: ..., RequestedMute: ..., RequestedMembers: ... } })

export const ChannelTab = /* @__PURE__ */ Schema.Literals(["messages", "canvas", "list", "files", "pins"])
export type ChannelTab = typeof ChannelTab.Type

export const ChannelHeaderProps = /* @__PURE__ */ Schema.Struct({
	/** the channel's name without "#", or the person's name */
	name: Schema.String,
	kind: ConversationKind,
	/** the conversation's id: a DM's face is drawn from it */
	id: Schema.optional(Schema.String),
	topic: Schema.optional(Schema.String),
	/** a DM's person: whether they're here, and their status */
	presence: Schema.optional(Presence),
	status: Schema.optional(Schema.String),
	/** who's in it; left out until they've loaded, so no count shows */
	members: Schema.optional(Schema.Struct({ total: Schema.Number, faces: Schema.Array(Actor) })),
	/** a call in this conversation: who's in it, and whether the reader is */
	call: Schema.NullOr(Schema.Struct({ people: Schema.Number, joined: Schema.Boolean })),
	notify: NotifyLevel,
	/**
	 * with it, the menu also picks what pushes to the reader's devices from here: null follows
	 * `notify`, a level overrides it
	 */
	push: Schema.optional(Schema.NullOr(NotifyLevel)),
	muted: Schema.Boolean,
	tab: ChannelTab,
	/** the tabs to show, in order; Messages, Files and Pins by default */
	tabs: Schema.optional(Schema.Array(ChannelTab)),
	/** what the call is called here: "Huddle"; "Call" by default */
	callLabel: Schema.optional(Schema.String),
	/** false where no call can start, as in an archived channel: no call button */
	callable: Schema.optional(Schema.Boolean),
	/** Call and Video call at the top of the menu, for a person's DM (`RequestedCall` with `video`) */
	callMenu: Schema.optional(Schema.Boolean),
	/** a Summarize item in the menu (`RequestedSummary`) */
	summarize: Schema.optional(Schema.Boolean),
	/** an item in the menu that asks the assistant about this conversation (`RequestedAsk`), by its label: "Ask Scout" */
	ask: Schema.optional(Schema.String),
	/** a Translate item in the menu, checked while it's on (`RequestedTranslate`): "Translate to English" */
	translate: Schema.optional(Schema.Struct({ label: Schema.String, on: Schema.Boolean })),
	files: Schema.optional(Schema.Number),
	pins: Schema.optional(Schema.Number),
	/** a printed route: on a phone, the Back link that leads to the list */
	back: Schema.optional(Schema.String),
	agentId: Schema.optional(Schema.String),
})
export type ChannelHeaderProps = typeof ChannelHeaderProps.Type

export const ChannelHeaderMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedTab: { tab: ChannelTab },
	PressedTabKey: { key: Schema.String },
	ClickedCall: {},
	ClickedMembers: {},
	PickedNotifyMenu: { value: Schema.String },
	ToggledNotifyMenu: { value: Schema.String, checked: Schema.Boolean },
	PickedNotifyLevel: { group: Schema.String, value: Schema.String },
})

export const ChannelHeaderEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedTab: { tab: ChannelTab },
	/** start a call here, or join the one going on; `video` from the menu's Video call */
	RequestedCall: { video: Schema.optional(Schema.Boolean) },
	RequestedMembers: {},
	RequestedNotify: { level: NotifyLevel },
	/** with `push`: what pushes from here; null follows the notify level */
	RequestedPush: { level: Schema.NullOr(NotifyLevel) },
	RequestedMute: { muted: Schema.Boolean },
	/** copy the conversation's link */
	RequestedCopyLink: {},
	/** with `summarize`: sum up what's been said here */
	RequestedSummary: {},
	/** with `ask`: ask the assistant about this conversation */
	RequestedAsk: {},
	/** with `translate`: show the conversation in the reader's language (`on`), or as written */
	RequestedTranslate: { on: Schema.Boolean },
})
export type ChannelHeaderEvents = typeof ChannelHeaderEvents.Type

const narrow = "@container (max-width: 560px)"
const coarse = "@media (pointer: coarse)"
const tabPad = "10px"

const styles = stylex.create({
	root: {
		containerType: "inline-size",
		display: "flex",
		flexDirection: "column",
		flexShrink: 0,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: color.panel,
	},
	bar: { display: "flex", alignItems: "center", gap: space.md, minBlockSize: density.header, paddingInline: { default: space.xl, [narrow]: space.md } },
	back: {
		display: { default: "none", [narrow]: "inline-grid" },
		placeItems: "center",
		flexShrink: 0,
		inlineSize: { default: 40, "@media (pointer: coarse)": density.control },
		blockSize: { default: 40, "@media (pointer: coarse)": density.control },
		marginInlineStart: `calc(-1 * ${space.sm})`,
		borderRadius: corner.control,
		color: color.fg,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	title: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, flexShrink: 1 },
	name: { margin: 0, fontSize: font.lg, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: "-0.01em", color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	status: { flexShrink: 0, fontSize: font.base },
	topic: {
		display: { default: "block", [narrow]: "none" },
		minWidth: 0,
		flexShrink: 2,
		paddingInlineStart: space.md,
		borderInlineStartWidth: stroke.hairline,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		color: color.muted,
		fontSize: font.sm,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	actions: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, marginInlineStart: "auto" },
	pill: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		blockSize: { default: 32, "@media (pointer: coarse)": density.control },
		minInlineSize: { default: null, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		fontVariantNumeric: "tabular-nums",
		whiteSpace: "nowrap",
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	members: { display: { default: "inline-flex", [narrow]: "none" } },
	callLive: { borderColor: color.success, color: color.success },
	faces: { display: "flex" },
	// three faces at a size their initials read at, each ringed in the bar's background
	face: { display: "grid", marginInlineStart: { default: `calc(-1 * ${space.xs})`, ":first-child": 0 }, borderRadius: corner.pill, boxShadow: `0 0 0 2px ${color.panel}` },
	callLabel: { display: { default: "inline", [narrow]: "none" } },
	// on a touch screen each tab's padding makes the gap, so short tabs are whole targets and the
	// labels still stand evenly apart
	tabs: { display: "flex", gap: { default: space.lg, [coarse]: 0 }, paddingInline: { default: space.xl, [narrow]: space.md }, overflowX: "auto", scrollbarWidth: "none" },
	tab: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		blockSize: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": density.control },
		justifyContent: "center",
		paddingBlock: 0,
		paddingInline: { default: 0, [coarse]: tabPad },
		// the underline spans the label, inside the touch padding
		"--tab-pad": { default: "0px", [coarse]: tabPad },
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		whiteSpace: "nowrap",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		"::after": {
			content: "''",
			position: "absolute",
			insetInline: "var(--tab-pad)",
			insetBlockEnd: -1,
			blockSize: 2,
			borderRadius: corner.pill,
			backgroundColor: "transparent",
		},
	},
	tabOn: { color: color.fg, "::after": { content: "''", position: "absolute", insetInline: "var(--tab-pad)", insetBlockEnd: -1, blockSize: 2, borderRadius: corner.pill, backgroundColor: color.fg } },
	tabCount: { color: color.faint, fontVariantNumeric: "tabular-nums" },
	icon: { flexShrink: 0 },
})

const callIcon = "M4 13v-1a8 8 0 0 1 16 0v1M4 13v3a2 2 0 0 0 2 2h1v-6H6a2 2 0 0 0-2 2Zm16 0v3a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 2Z"
const Icon = <M>(h: Html.H<M>, d: string, size = 16) =>
	h.svg.attrs({ width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.7",
		"stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(styles.icon) }).children(h.path.attrs({ d }))

const count = (n: number) => new Intl.NumberFormat().format(n)
const tabLabels: Record<ChannelTab, string> = { messages: "Messages", canvas: "Canvas", list: "List", files: "Files", pins: "Pins" }
const defaultTabs: ReadonlyArray<ChannelTab> = ["messages", "files", "pins"]
const tabsOf = (props: ChannelHeaderProps) => props.tabs ?? defaultTabs
const tabId = (props: ChannelHeaderProps, tab: ChannelTab) => `channel-tab-${(props.agentId ?? props.id ?? props.name).replaceAll(/[^\w-]/gu, "-")}-${tab}`

const Tab = /* @__PURE__ */ Html.ref("ChannelHeader.tab", "button")

const HeaderAgent = Agent.contract({
	component: "ChannelHeader",
	message: ChannelHeaderMessage,
	id: (props: ChannelHeaderProps) => props.agentId ?? `channel-header:${props.name}`,
	label: (_model: null, props) => props.name,
	snapshot: {
		schema: Schema.Struct({ tab: Schema.String, notify: Schema.String, muted: Schema.Boolean, members: Schema.NullOr(Schema.Number), call: Schema.NullOr(Schema.Number) }),
		from: (_model, props) => ({ tab: props.tab, notify: props.notify, muted: props.muted, members: props.members?.total ?? null, call: props.call?.people ?? null }),
	},
	actions: {
		ClickedTab: { description: "Show the conversation's messages, canvas, list, files or pins (the tabs it has)", consequential: false },
		ClickedCall: { description: "Start a call in this conversation, or join the one going on" },
		PickedNotifyLevel: { description: "Set notifications: group \"notify\", value all, mentions or nothing; with push, group \"push\", value same, all, mentions or nothing", consequential: false },
	},
})

export const ChannelHeader = /* @__PURE__ */ Html.component({
	name: "ChannelHeader",
	props: ChannelHeaderProps,
	model: Schema.Null,
	message: ChannelHeaderMessage,
	events: ChannelHeaderEvents,
	reads: { locale: localeSource, direction },
}).make({
	init: () => null,
	subscriptions: ($) => [HeaderAgent($)],
	update: {
		ClickedTab: ($, { tab }) => (tab === $.props.tab ? $.model : $.emit(ChannelHeaderEvents.RequestedTab({ tab }))),
		PressedTabKey: ($, { key: pressed }) => {
			const key = inlineKey(pressed, $.reads.direction)
			const tabs = tabsOf($.props)
			const at = Math.max(0, tabs.indexOf($.props.tab))
			const index = key === "Home" ? 0 : key === "End" ? tabs.length - 1
				: key === "ArrowRight" ? (at + 1) % tabs.length : key === "ArrowLeft" ? (at - 1 + tabs.length) % tabs.length : at
			const tab = tabs[index]!
			return tab === $.props.tab ? $.model : $.emit(ChannelHeaderEvents.RequestedTab({ tab })).run(HtmlCommand.focus(Tab.at(tab), () => Component.noop))
		},
		ClickedCall: ($) => $.emit(ChannelHeaderEvents.RequestedCall({})),
		ClickedMembers: ($) => $.emit(ChannelHeaderEvents.RequestedMembers()),
		PickedNotifyMenu: ($, { value }) =>
			value === "copy-link" ? $.emit(ChannelHeaderEvents.RequestedCopyLink())
			: (value === "call" || value === "video") && $.props.callMenu === true ? $.emit(ChannelHeaderEvents.RequestedCall({ video: value === "video" }))
			: value === "summarize" && $.props.summarize === true ? $.emit(ChannelHeaderEvents.RequestedSummary())
			: value === "ask" && $.props.ask !== undefined ? $.emit(ChannelHeaderEvents.RequestedAsk())
			: $.model,
		ToggledNotifyMenu: ($, { value, checked }) =>
			value === "mute" ? $.emit(ChannelHeaderEvents.RequestedMute({ muted: checked }))
			: value === "translate" && $.props.translate !== undefined ? $.emit(ChannelHeaderEvents.RequestedTranslate({ on: checked }))
			: $.model,
		PickedNotifyLevel: ($, { group, value }) => {
			const level = NotifyLevel.literals.find((l) => l === value)
			if (group === "push") {
				const push = value === "same" ? null : level
				return push === undefined || $.props.push === undefined || push === $.props.push ? $.model : $.emit(ChannelHeaderEvents.RequestedPush({ level: push }))
			}
			return level === undefined || level === $.props.notify ? $.model : $.emit(ChannelHeaderEvents.RequestedNotify({ level }))
		},
	},
	view: (h) => {
		const props = h.props
		const isChannel = props.kind === "public" || props.kind === "private"
		const tabs = tabsOf(props)
		const callNoun = props.callLabel ?? "Call"
		const callWord = callNoun.toLowerCase()
		return h.header.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.bar)).children(
				props.back !== undefined && h.a.attrs({ href: props.back, "aria-label": t(h, "channelHeader.back"), ...sx(styles.back) })
					.children(Icon(h, "M15 5 8 12l7 7", 20)),
				h.div.attrs(sx(styles.title)).children(
					// a group DM shows two of its people's faces, as its sidebar row does
					ConversationIcon(h, { id: props.id ?? props.name, name: props.name, kind: props.kind, presence: props.presence, ...(props.members === undefined ? {} : { people: props.members.faces }) }),
					h.h2.attrs(sx(styles.name)).children(props.name),
					props.status !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(styles.status) }).children(props.status),
				),
				props.topic !== undefined && props.topic !== "" && h.p.attrs({ title: props.topic, ...sx(styles.topic) }).children(props.topic),
				h.div.attrs(sx(styles.actions)).children(
					isChannel && props.members !== undefined && h.button.attrs({ type: "button", "aria-label": `${countLabel(h, props.members.total, "member")}`, ...sx(styles.pill, styles.members) })
						.on("click", ChannelHeaderMessage.ClickedMembers())
						.children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.faces) }).children(
								...props.members.faces.slice(0, 3).map((a) => h.span.key(a.id).attrs(sx(styles.face)).children(Avatar(h, { id: a.id, name: a.name, agent: a.kind !== "person" }, 24))),
							),
							h.span.attrs({ "aria-hidden": "true" }).children(count(props.members.total)),
						),
					props.callable !== false && h.button.attrs({
						type: "button",
						title: props.call === null ? t(h, "channelHeader.startACallword", { callWord }) : undefined,
						...sx(styles.pill, props.call !== null && styles.callLive),
					}).on("click", ChannelHeaderMessage.ClickedCall()).children(...Spoken(h,
						props.call === null ? `Start a ${callWord}` : props.call.joined ? `In the ${callWord}` : `Join the ${callWord}, ${props.call.people} in it`,
						Icon(h, callIcon),
						props.call !== null && h.span.children(props.call.joined ? t(h, "channelHeader.inCallword", { callWord }) : t(h, "channelHeader.joinPeople", { people: props.call.people })),
						props.call === null && h.span.attrs(sx(styles.callLabel)).children(callNoun),
					)),
					Menu(h, {
						props: {
							label: t(h, "channelHeader.conversationOptions"),
							iconOnly: true,
							emphasis: "ghost",
							align: "end",
							entries: [
								...(props.callMenu === true && props.callable !== false
									? [{ _tag: "Item" as const, value: "call", label: t(h, "channelHeader.call") }, { _tag: "Item" as const, value: "video", label: t(h, "channelHeader.videoCall") }, { _tag: "Separator" as const }]
									: []),
								{ _tag: "Radio", group: "notify", label: t(h, "channelHeader.notifyMeAbout"), value: props.notify, options: [
									{ value: "all", label: t(h, "channelHeader.everyNewMessage") },
									{ value: "mentions", label: t(h, "channelHeader.mentionsOnly") },
									{ value: "nothing", label: t(h, "channelHeader.nothing") },
								] },
								...(props.push === undefined ? [] : [{ _tag: "Radio" as const, group: "push", label: t(h, "channelHeader.pushNotifications"), value: props.push ?? "same", options: [
									{ value: "same", label: t(h, "channelHeader.sameAsAbove") },
									{ value: "all", label: t(h, "channelHeader.everyNewMessage") },
									{ value: "mentions", label: t(h, "channelHeader.mentionsOnly") },
									{ value: "nothing", label: t(h, "channelHeader.nothing") },
								] }]),
								{ _tag: "Separator" },
								...(props.summarize === true ? [{ _tag: "Item" as const, value: "summarize", label: t(h, "channelHeader.summarize") }] : []),
								...(props.ask === undefined ? [] : [{ _tag: "Item" as const, value: "ask", label: props.ask }]),
								...(props.translate === undefined ? [] : [{ _tag: "Checkbox" as const, value: "translate", label: props.translate.label, checked: props.translate.on }]),
								{ _tag: "Checkbox", value: "mute", label: t(h, "channelHeader.mute"), checked: props.muted },
								{ _tag: "Item", value: "copy-link", label: t(h, "channelHeader.copyLink") },
							],
						},
						onEmit: {
							RequestedPick: ({ value }) => ChannelHeaderMessage.PickedNotifyMenu({ value }),
							RequestedToggle: ({ value, checked }) => ChannelHeaderMessage.ToggledNotifyMenu({ value, checked }),
							RequestedPickRadio: ({ group, value }) => ChannelHeaderMessage.PickedNotifyLevel({ group, value }),
						},
					}),
				),
			),
			h.div.attrs({ role: "tablist", "aria-label": t(h, "channelHeader.views"), ...sx(styles.tabs) }).children(
				...tabs.map((tab) => {
					const n = tab === "files" ? props.files : tab === "pins" ? props.pins : undefined
					return h.button.key(tab).ref(Tab.at(tab)).attrs({
						type: "button",
						role: "tab",
						id: tabId(props, tab),
						"aria-selected": `${tab === props.tab}`,
						// one Tab stop for the row; the arrow keys move within it
						tabindex: tab === props.tab ? "0" : "-1",
						...sx(styles.tab, tab === props.tab && styles.tabOn),
					}).on("click", ChannelHeaderMessage.ClickedTab({ tab }))
						.on("keydown", ({ key }) => ["ArrowLeft", "ArrowRight", "Home", "End"].includes(key) ? ChannelHeaderMessage.PressedTabKey({ key }) : undefined, { preventDefault: true })
						.children(
						tabLabels[tab],
						n !== undefined && n > 0 && h.span.attrs(sx(styles.tabCount)).children(count(n)),
					)
				}),
			),
		)
	},
})
