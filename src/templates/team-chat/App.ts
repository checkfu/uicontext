import { Command, Component, Head, Router, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { Avatar, type Glyph } from "../../Glyph.ts"
import { AppShell } from "../../AppShell.ts"
import { PageBar, SidebarCreate } from "../../AppFrame.ts"
import { ButtonLink } from "../../Button.ts"
import { Call, CallLayout } from "../../Call.ts"
import { CallRing } from "../../CallRing.ts"
import { ChannelSidebar, PresenceDot, type SidebarSection } from "../../ChannelSidebar.ts"
import { type CommandItem, CommandMenu } from "../../CommandMenu.ts"
import { QueryView } from "../../QueryView.ts"
import { EmptyState } from "../../States.ts"
import { SkeletonList } from "../../Skeleton.ts"
import { type RailPlace, RailIconView, WorkspaceRail } from "../../WorkspaceRail.ts"
import { Popover } from "../../Popover.ts"
import { sx } from "../../Sx.ts"
import { touchArea } from "../../touch.stylex.ts"
import { color, corner, font, motion, space, stroke, density, weight } from "../../tokens.stylex.ts"
import { clock, sampleNow, timeZone } from "../shared/clock.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { RecapPanel } from "./components/RecapPanel.ts"
import { StatusPanel } from "./components/StatusPanel.ts"
import { changesData, type Conversation, conversationLabel, Device, MessagesTag, MeTag, ScheduledTag, WorkspaceTag } from "./domain/Chat.ts"
import { ActivityPage } from "./pages/activity/ActivityPage.ts"
import { ConversationPage } from "./pages/conversations/ConversationPage.ts"
import { SavedPage } from "./pages/saved/SavedPage.ts"
import { ScheduledPage } from "./pages/scheduled/ScheduledPage.ts"
import { ChannelsPage } from "./pages/channels/ChannelsPage.ts"
import { NewMessagePage } from "./pages/new-message/NewMessagePage.ts"
import { SearchPage } from "./pages/search/SearchPage.ts"
import { UnreadsPage } from "./pages/unreads/UnreadsPage.ts"
import { ThreadsPage } from "./pages/threads/ThreadsPage.ts"
import { WorkflowsPage } from "./pages/workflows/WorkflowsPage.ts"
import { WorkflowPage } from "./pages/workflows/WorkflowPage.ts"
import { chatEvents, Refetch } from "./queries/ChatEvents.ts"
import { DevicePush } from "./components/DevicePush.ts"
import { GetWorkspace } from "./queries/GetWorkspace.ts"
import { GetMe } from "./queries/GetMe.ts"
import { unreadBadge } from "./domain/Notifications.ts"
import { titleWithCount } from "../../domain/Attention.ts"
import { ReloadChat } from "./queries/ReloadChat.ts"
import { activityHref, channelsHref, newMessageHref, conversationHref, dmsHref, homeHref, savedHref, scheduledHref, workflowsHref, searchHref, settingsHref, signOutHref, TeamChatRoute, threadsHref, unreadsHref, youHref } from "./routes.ts"
import { Chat, ChatLive } from "./services/Chat.ts"
import { iconStroke } from "../../IconStroke.ts"
import { formatCount, formatNumber } from "../../domain/Format.ts"
import { anchorName } from "../../Anchor.ts"
import { only } from "../../Emit.ts"
import { given, localeOf, localeSource } from "../../Locale.ts"
import { presenceLine, ringing } from "./domain/Presence.ts"
import { InviteDialog } from "./components/InviteDialog.ts"
import { AnswerRing, CallPerson, EndRing, InviteToCall, LeaveCall, UseDevice } from "./queries/Calls.ts"
import { SettingsPage } from "./pages/settings/SettingsPage.ts"
import { SaveDraft } from "./queries/SaveDraft.ts"
import { GetSettings } from "./queries/Settings.ts"
import { EmailSignIn, emailSignInLayer, sampleAuth } from "../../EmailSignIn.ts"
import { appearanceAttrs } from "../../Appearance.ts"
import { defaultAppearance, defaultPersonal, resolveAppearance } from "../../domain/Appearance.ts"

// The assistant panel loads when the reader first asks, not with the chat
const AskPanel = Component.lazy("AskPanel", () => import("./components/AskPanel.ts").then((module) => module.AskPanel))
// and the notification settings with their page
const NotificationSettings = Component.lazy("NotificationSettings", () => import("./components/NotificationSettings.ts").then((module) => module.NotificationSettings))

// signing in, or joining by an invitation's link, over a sample backend: any address, then 123456
const SignInScreen = EmailSignIn.pipe(Component.provide(emailSignInLayer.pipe(Layer.provide(sampleAuth()))))

// The team chat's root, in the app frame: the rail (Home, DMs, Activity and you), the sidebar
// (search, Unreads, Saved and Scheduled, then channels, DMs, agents and apps, with the huddle you're
// in docked at the bottom), the open page, and a side panel where an agent summarizes. On a phone
// the rail is the tab bar, the sidebar a drawer, and Home the conversation list. Mod+K jumps to any
// conversation or person, Alt+Up and Alt+Down walk the list. It owns the `Chat` service's lifetime,
// so every page shares one workspace, and it sends scheduled messages when their time comes.
// `TeamChatApp` reads the route from the Router you provide (main.ts provides the browser's);
// `TeamChat` brings its own in-memory Router, for mounting inside another page.

export const TeamChatMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: TeamChatRoute },
	FollowedLink: { href: Schema.String },
	Ticked: { now: Schema.String },
	HeardChange: {},
	RequestedOpenSidebar: { href: Schema.String },
	RequestedToggleSectionSidebar: { section: Schema.String, collapsed: Schema.Boolean },
	RequestedUnreadsOnlySidebar: { on: Schema.Boolean },
	RequestedMoveSidebar: { row: Schema.String, section: Schema.String, index: Schema.Number },
	RequestedCommandSwitcher: { id: Schema.String },
	SearchedSwitcher: { query: Schema.String },
	ToggledStatusPopover: { open: Schema.Boolean },
	RequestedMuteCall: { muted: Schema.Boolean },
	RequestedVideoCall: { on: Schema.Boolean },
	RequestedShareCall: { on: Schema.Boolean },
	RequestedLeaveCall: {},
	AnsweredRing: { accept: Schema.Boolean, video: Schema.Boolean },
	EndedRing: {},
	CalledAgain: { video: Schema.Boolean },
	PickedUp: { video: Schema.Boolean, problem: Schema.NullOr(Schema.String) },
	DismissedCallProblem: {},
	/** the browser stopped the camera or the screen: refused (with why), or the reader ended it there */
	StoppedDevice: { device: Device, reason: Schema.optional(Schema.String) },
	MessagedRing: {},
	FailedRing: { reason: Schema.String },
	Rang: {},
	RequestedLayoutCall: { layout: CallLayout },
	RequestedInviteCall: {},
	RequestedChatCall: {},
	PickedInvite: { person: Schema.String },
	ClosedInvite: {},
	FailedInvite: { reason: Schema.String },
	/** an agent opens a conversation by its id ("design-crit") */
	RequestedOpenConversation: { id: Schema.String },
	/** the reader pressed a push: its conversation, at the message, in its thread when a reply */
	OpenedPush: { conversation: Schema.String, parent: Schema.NullOr(Schema.String), message: Schema.NullOr(Schema.String) },
	RequestedRecapConversation: { conversation: Schema.String, parent: Schema.NullOr(Schema.String) },
	RequestedAsk: { conversation: Schema.String, parent: Schema.NullOr(Schema.String) },
	DraftedConversation: { conversation: Schema.String, text: Schema.String },
	RequestedCatchUpUnreads: {},
	RequestedClosePanel: {},
	RequestedTogglePanel: {},
	ClickedRetry: {},
})

export class ToggleSection extends Command.Service<ToggleSection>()("team-chat/ToggleSection", {
	args: { section: Schema.String, collapsed: Schema.Boolean }, invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (toggle) => chat.toggleSection(toggle)))
}
export class SetUnreadsOnly extends Command.Service<SetUnreadsOnly>()("team-chat/SetUnreadsOnly", {
	args: { on: Schema.Boolean }, invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ on }) => chat.setUnreadsOnly(on)))
}
export class MoveRow extends Command.Service<MoveRow>()("team-chat/MoveRow", {
	args: { row: Schema.String, section: Schema.String, index: Schema.Number }, mode: "queue", invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (move) => chat.moveRow(move)))
}
/** Sends every scheduled message whose time has come. */
export class DeliverDue extends Command.Service<DeliverDue>()("team-chat/DeliverDue", {
	args: { now: Schema.String }, mode: "switch", invalidates: () => [ScheduledTag, MessagesTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ now }) => chat.deliverDue(now)))
}

const Recap = Schema.Struct({ conversation: Schema.NullOr(Schema.String), parent: Schema.NullOr(Schema.String), asked: Schema.String })

const TeamChatProps = Schema.Struct({ route: Schema.optional(TeamChatRoute) })
const TeamChatModel = Schema.Struct({
	route: TeamChatRoute,
	now: Schema.String,
	/** the conversation a wide screen shows at Home: the last one opened */
	last: Schema.String,
	/** the reader's sidebar choices, shown before the service has them */
	collapsed: Schema.Array(Schema.Struct({ section: Schema.String, collapsed: Schema.Boolean })),
	unreadsOnly: Schema.NullOr(Schema.Boolean),
	moves: Schema.Array(Schema.Struct({ row: Schema.String, section: Schema.String, index: Schema.Number })),
	statusOpen: Schema.Boolean,
	/** the invite dialog: null when closed, else the last refusal or "" */
	inviting: Schema.NullOr(Schema.String),
	/** the reader's own huddle controls */
	/** the reader's own call controls, and why the camera or screen didn't start */
	call: Schema.Struct({ muted: Schema.Boolean, video: Schema.Boolean, sharing: Schema.Boolean, layout: CallLayout, problem: Schema.NullOr(Schema.String) }),
	/** what the side panel summarizes, or null when it's closed */
	recap: Schema.NullOr(Recap),
	/** what's typed in the ⌘K switcher, so it can offer to search messages for it */
	jump: Schema.String,
})
type TeamChatModel = typeof TeamChatModel.Type

const FollowLinks = followLinks("TeamChat/FollowLinks", TeamChatRoute, (href) => TeamChatMessage.FollowedLink({ href }))

const TeamChatAgent = Agent.contract({
	component: "TeamChat",
	message: TeamChatMessage,
	id: () => "team-chat",
	label: () => "Team chat",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, path: Schema.String, summary: Schema.NullOr(Schema.String) }),
		from: (model: TeamChatModel) => ({ page: model.route._tag, path: TeamChatRoute.print(model.route), summary: model.recap === null ? null : model.recap.conversation ?? "unreads" }),
	},
	actions: {
		RequestedOpenConversation: { description: "Open a conversation by its id: general, design-crit, eng-platform, launch-q3, dm-ben…", consequential: false },
		RequestedRecapConversation: { description: "Summarize a conversation (and a thread in it, by its first message's id) in the side panel", consequential: false },
		RequestedCatchUpUnreads: { description: "Summarize everything unread in the side panel", consequential: false },
	},
})

const push = (route: TeamChatRoute) => Router.push(TeamChatRoute, route).pipe(Command.asNoop)

// one screen at a time below this width: the shell's own narrow width
const phone = "@container (max-width: 639px)"
const fine = "@media (hover: hover) and (pointer: fine)"

const answer = (accept: boolean, video: boolean, at: string) =>
	AnswerRing.make({ accept, video, at }).pipe(Command.match({ onSuccess: () => TeamChatMessage.Rang(), onFailure: ({ reason }) => TeamChatMessage.FailedRing({ reason }) }))

const styles = stylex.create({
	refused: { margin: 0, padding: space.lg, color: color.muted },
	// a call ringing floats over the page's top corner, clear of the composer, and across the top on a phone
	ring: {
		position: "fixed",
		insetBlockStart: space.lg,
		insetInlineEnd: { default: space.lg, "@media (max-width: 639px)": space.md },
		insetInlineStart: { default: "auto", "@media (max-width: 639px)": space.md },
		display: "flex",
		justifyContent: "center",
		zIndex: 40,
	},
	// the frame is the container Home measures: the list on a phone, the last conversation otherwise
	frame: { containerType: "inline-size", blockSize: "100%", minBlockSize: 0, color: color.fg, backgroundColor: color.app },
	brand: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, flexGrow: 1 },
	workspaceName: { margin: 0, minWidth: 0, fontSize: font.base, fontWeight: weight.semibold, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	side: { display: "flex", flexDirection: "column", blockSize: "100%", minBlockSize: 0 },
	jump: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		marginInline: space.md,
		marginBlockStart: space.md,
		minBlockSize: density.field,
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, "@media (hover: hover) and (pointer: fine)": { default: color.panel, ":hover": color.hover } },
		color: color.muted,
		fontSize: font.sm,
		textDecoration: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	jumpKeys: { marginInlineStart: "auto", fontSize: font.xs, color: color.faint, display: { default: "inline", "@media (pointer: coarse)": "none" } },
	create: { display: "flex", flexDirection: "column", paddingInline: space.sm, paddingBlockStart: space.md },
	places: { display: "flex", flexDirection: "column", gap: 1, paddingInline: space.sm, paddingBlockStart: space.md },
	// nav rows: muted at rest, held with a fill; the highlight arrives at once and lingers as it leaves
	place: {
		display: "flex", alignItems: "center", gap: space.md, minBlockSize: density.navRow, paddingInline: space.sm, borderRadius: corner.control,
		color: { default: color.muted, [fine]: { default: color.muted, ":hover": color.fg } }, fontSize: font.sm, fontWeight: weight.medium, textDecoration: "none",
		backgroundColor: { default: "transparent", ":active": color.pressed, [fine]: { default: "transparent", ":hover": color.hover, ":active": color.pressed } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transitionProperty: "background-color, color", transitionDuration: { default: motion.hover, [fine]: { default: motion.hover, ":hover": "0s" } }, transitionTimingFunction: motion.ease,
	},
	placeOn: { color: color.fg, backgroundColor: { default: color.selected, [fine]: { default: color.selected, ":hover": color.selected } } },
	placeIcon: { flexShrink: 0 },
	placeLabel: { flexGrow: 1, minWidth: 0 },
	placeCount: { flexShrink: 0, color: color.faint, fontSize: font.meta, fontWeight: weight.regular, fontVariantNumeric: "tabular-nums" },
	list: { flexGrow: 1, minBlockSize: 0, overflowY: "auto", overscrollBehavior: "contain", paddingInline: space.sm, paddingBlock: space.md },
	// the huddle you're in, docked under the list
	callDock: { padding: space.sm, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line, flexShrink: 0 },
	me: { position: "relative", display: "grid", padding: 0, borderWidth: 0, borderRadius: corner.pill, backgroundColor: "transparent", cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` }, transitionProperty: "transform", transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		// a finger gets 44px around the avatar
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach } },
	meDot: { insetInlineEnd: -1, insetBlockEnd: -1, inlineSize: 11, blockSize: 11 },
	statusPopover: { padding: space.lg, insetInlineStart: "anchor(right)", insetBlockEnd: "anchor(bottom)", insetBlockStart: "auto", marginInlineStart: space.sm,
		// the status, availability and the account's links fit a laptop's height without scrolling
		maxHeight: `calc(100dvh - 2 * ${space.md})` },
	page: { display: "flex", flexDirection: "column", flexGrow: 1, minBlockSize: 0, overflowY: "auto", overscrollBehavior: "contain", padding: space.lg, backgroundColor: color.panel },
	phoneHead: { display: "grid", gap: space.sm, paddingInline: space.md, paddingBlockStart: space.md },
	// the account's links under the status: a list of rows, Sign out last, set apart
	account: { display: "flex", flexDirection: "column", marginBlockStart: space.md, paddingBlockStart: space.sm, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	accountLink: {
		display: "flex", alignItems: "center", minBlockSize: density.control, marginInline: `calc(-1 * ${space.sm})`, paddingInline: space.sm, borderRadius: corner.control,
		color: color.fg, fontSize: font.sm, textDecoration: "none",
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transitionProperty: "background-color", transitionDuration: motion.fast,
	},
	signOut: { color: color.muted },
	signIn: { display: "grid", placeItems: "center", minBlockSize: "100%", padding: space.xl, boxSizing: "border-box" },
	main: { display: "flex", flexDirection: "column", blockSize: "100%", minBlockSize: 0, minWidth: 0 },
	stage: { flexGrow: 1, minBlockSize: 0 },
	// Home on a phone is the list; on a wider frame it's the last conversation
	onlyPhone: { display: { default: "none", [phone]: "flex" }, flexDirection: "column", flexGrow: 1, minBlockSize: 0 },
	notPhone: { display: { default: "flex", [phone]: "none" }, flexDirection: "column", flexGrow: 1, minBlockSize: 0 },
})

/** The sidebar's sections with the reader's own choices on top, until the service has them. */
const sectionsWith = (sections: ReadonlyArray<SidebarSection>, model: TeamChatModel): ReadonlyArray<SidebarSection> => {
	let next = sections.map((s) => {
		const folded = model.collapsed.find((c) => c.section === s.id)
		return folded === undefined ? s : { ...s, collapsed: folded.collapsed }
	})
	for (const move of model.moves) {
		const row = next.flatMap((s) => s.rows).find((r) => r.id === move.row)
		if (row === undefined) continue
		next = next.map((s) => ({ ...s, rows: s.rows.filter((r) => r.id !== move.row) }))
			.map((s) => (s.id === move.section ? { ...s, rows: [...s.rows.slice(0, move.index), row, ...s.rows.slice(move.index)] } : s))
	}
	return next
}

const routeTitle: Record<TeamChatRoute["_tag"], string> = {
	Home: "Home", Conversation: "Conversation", Files: "Files", Thread: "Thread", Ask: "Ask", Dms: "Direct messages", Activity: "Activity", Unreads: "Unreads", Threads: "Threads",
	Saved: "Saved", Scheduled: "Scheduled", Workflows: "Workflows", Workflow: "Workflow", Search: "Search", You: "You", Notifications: "Notifications", NewMessage: "New message", Channels: "Channels",
	Settings: "Settings", SettingsTab: "Settings", SignIn: "Sign in", Join: "Join", NotFound: "Not found",
}

const conversationOf = (route: TeamChatRoute): string | undefined =>
	route._tag === "Conversation" || route._tag === "Thread" || route._tag === "Files" || route._tag === "Ask" ? route.params.id : undefined

const placeIcons = {
	unreads: "M4 6h16M4 12h16M4 18h10",
	threads: "M3 4h12v9H7l-4 3V4Zm12 4h6v12l-4-3h-7v-4",
	saved: "M6 4h12v16l-6-4-6 4z",
	scheduled: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
	channels: "M9 4 7 20M17 4l-2 16M4 9h16M3 15h16",
	workflows: "M13 3 4 14h7l-1 7 9-11h-7z",
} as const

export const TeamChatNoDeps = Html.component({
	name: "TeamChat",
	props: TeamChatProps,
	model: TeamChatModel,
	message: TeamChatMessage,
	reads: { locale: localeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) }, me: { query: GetMe, args: () => ({}) }, settings: { query: GetSettings, args: () => ({}) } },
	restore: (model) => ({ ...model, statusOpen: false, inviting: null }),
}).make({
	init: ($) => {
		const route = $.props.route ?? TeamChatRoute.Home()
		return {
			route, now: sampleNow, last: conversationOf(route) ?? "general", collapsed: [], unreadsOnly: null, moves: [], statusOpen: false, inviting: null,
			call: { muted: false, video: false, sharing: false, layout: "bar" as const, problem: null }, recap: null, jump: "",
		}
	},
	// the tab says what's open and, unless the reader turned it off, how much waits: "(3) #design-crit"
	head: ($) => {
		const workspace = AsyncResult.getOrElse($.queries.workspace, () => undefined)
		const badge = AsyncResult.getOrElse($.queries.me, () => undefined)?.prefs.badge !== false
		const open = conversationOf($.model.route)
		const conversation = open === undefined ? undefined : workspace?.conversations.find((c) => c.id === open)
		const title = conversation === undefined ? routeTitle[$.model.route._tag] : conversation.kind === "public" || conversation.kind === "private" ? `#${conversation.name}` : conversation.name
		return [Head.title(titleWithCount(title, badge && workspace !== undefined ? unreadBadge(workspace.sections) : 0))]
	},
	subscriptions: ($) => [
		Router.subscription(TeamChatRoute, $.model.route, (route) => TeamChatMessage.ChangedRoute({ route })),
		clock((now) => TeamChatMessage.Ticked({ now })),
		// someone else wrote: refetch what it changed
		Subscription.make("team-chat-events", chatEvents.pipe(Stream.filter(changesData), Stream.map(() => TeamChatMessage.HeardChange()))),
		TeamChatAgent($),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route, last: conversationOf(route) ?? $.model.last }),
		ClickedRetry: ($) => $.run(ReloadChat.make()),
		HeardChange: ($) => $.run(Refetch.make()),
		// the clock also sends what was scheduled for now
		Ticked: ($, { now }) => {
			const waiting = AsyncResult.getOrElse($.queries.workspace, () => undefined)?.scheduled ?? 0
			return waiting > 0 ? $.evolve({ now }).run(DeliverDue.make({ now })) : $.evolve({ now })
		},
		FollowedLink: ($, { href }) => Option.match(TeamChatRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		RequestedOpenSidebar: ($, { href }) => Option.match(TeamChatRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		RequestedOpenConversation: ($, { id }) => $.run(push(TeamChatRoute.Conversation({ params: { id: id.replace(/^#/u, "") } }))),
		OpenedPush: ($, { conversation, parent, message }) => $.run(push(parent === null
			? TeamChatRoute.Conversation({ params: { id: conversation }, search: message === null ? {} : { m: message } })
			: TeamChatRoute.Thread({ params: { id: conversation, thread: parent }, search: message === null ? {} : { m: message } }))),
		RequestedCommandSwitcher: ($, { id }) => Option.match(TeamChatRoute.parse(id), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		SearchedSwitcher: ($, { query }) => $.evolve({ jump: query }),
		RequestedToggleSectionSidebar: ($, { section, collapsed }) =>
			$.evolve({ collapsed: (all) => [...all.filter((c) => c.section !== section), { section, collapsed }] }).run(ToggleSection.make({ section, collapsed })),
		RequestedUnreadsOnlySidebar: ($, { on }) => $.evolve({ unreadsOnly: on }).run(SetUnreadsOnly.make({ on })),
		// a move shows at once and stays on top of what the service sends until the next fetch has it
		RequestedMoveSidebar: ($, move) => $.evolve({ moves: (all) => [...all, move] }).run(MoveRow.make(move).pipe(Command.afterRefetch("3 seconds"))),
		ToggledStatusPopover: ($, { open }) => $.evolve({ statusOpen: open }),
		RequestedMuteCall: ($, { muted }) => $.evolve({ call: (c) => ({ ...c, muted }) }),
		// turning a device on asks it first; off needs no one's leave
		// the browser itself asks for the camera and the screen when the call plays them
		RequestedVideoCall: ($, { on }) => $.evolve({ call: (c) => ({ ...c, video: on, ...(on ? { problem: null } : {}) }) }),
		RequestedShareCall: ($, { on }) => $.evolve({ call: (c) => ({ ...c, sharing: on, ...(on ? { problem: null } : {}) }) }),
		StoppedDevice: ($, { device, reason }) => $.evolve({ call: (c) => ({ ...c, ...(device === "camera" ? { video: false } : { sharing: false }), problem: reason ?? null }) }),
		DismissedCallProblem: ($) => $.evolve({ call: (c) => ({ ...c, problem: null }) }),
		RequestedLayoutCall: ($, { layout }) => $.evolve({ call: (c) => ({ ...c, layout }) }),
		RequestedInviteCall: ($) => $.evolve({ inviting: "" }),
		ClosedInvite: ($) => $.evolve({ inviting: null }),
		PickedInvite: ($, { person }) => $.evolve({ inviting: "" }).run(InviteToCall.make({ people: [person] }).pipe(Command.match({
			onSuccess: () => TeamChatMessage.HeardChange(),
			onFailure: ({ reason }) => TeamChatMessage.FailedInvite({ reason }),
		}))),
		FailedInvite: ($, { reason }) => ($.model.inviting === null ? $.model : $.evolve({ inviting: reason })),
		// the huddle's chat is its start message's thread: open it beside the conversation
		RequestedChatCall: ($) => {
			const call = AsyncResult.getOrElse($.queries.workspace, () => undefined)?.call
			if (call === null || call === undefined || call.chat === undefined) return $.model
			return $.evolve({ call: (c) => ({ ...c, layout: "bar" as const }) }).run(push(TeamChatRoute.Thread({ params: { id: call.conversation, thread: call.chat }, search: {} })))
		},
		// picking up with video asks for the camera first; with it off, the call starts without and says why
		AnsweredRing: ($, { accept, video }) => {
			if (!accept) return $.run(answer(false, false, $.model.now))
			if (!video) return $.evolve({ call: (c) => ({ ...c, video: false, muted: false, sharing: false, problem: null }) }).run(answer(true, false, $.model.now))
			return $.run(UseDevice.make({ device: "camera" }).pipe(
				Command.match({ onSuccess: () => TeamChatMessage.PickedUp({ video: true, problem: null }), onFailure: ({ reason }) => TeamChatMessage.PickedUp({ video: false, problem: reason }) }),
			))
		},
		PickedUp: ($, { video, problem }) => $.evolve({ call: (c) => ({ ...c, video, muted: false, sharing: false, problem }) }).run(answer(true, video, $.model.now)),
		EndedRing: ($) => $.run(EndRing.make({})),
		CalledAgain: ($, { video }) => {
			const ring = AsyncResult.getOrElse($.queries.workspace, () => undefined)?.ring
			if (ring === null || ring === undefined) return $.model
			return $.run(CallPerson.make({ conversation: ring.conversation, video, at: $.model.now }).pipe(
				Command.match({ onSuccess: () => TeamChatMessage.Rang(), onFailure: ({ reason }) => TeamChatMessage.FailedRing({ reason }) }),
			))
		},
		MessagedRing: ($) => {
			const ring = AsyncResult.getOrElse($.queries.workspace, () => undefined)?.ring
			if (ring === null || ring === undefined) return $.model
			return $.run(EndRing.make({})).run(push(TeamChatRoute.Conversation({ params: { id: ring.conversation } })))
		},
		// the ring had already changed: the refetch shows where it stands
		FailedRing: ($) => $.run(Refetch.make()),
		Rang: ($) => $.model,
		RequestedLeaveCall: ($) => $.evolve({ call: { muted: false, video: false, sharing: false, layout: "bar", problem: null } }).run(LeaveCall.make({})),
		RequestedRecapConversation: ($, { conversation, parent }) => $.evolve({ recap: { conversation, parent, asked: $.model.now } }),
		// the assistant opens beside the conversation, in place of a summary
		RequestedAsk: ($, { conversation, parent }) => $.evolve({ recap: null }).run(push(TeamChatRoute.Ask({ params: { id: conversation }, search: parent === null ? {} : { t: parent } }))),
		DraftedConversation: ($, draft) => $.run(SaveDraft.make(draft)),
		RequestedCatchUpUnreads: ($) => $.evolve({ recap: { conversation: null, parent: null, asked: $.model.now } }),
		RequestedClosePanel: ($) => {
			const route = $.model.route
			if (route._tag !== "Ask") return $.evolve({ recap: null })
			return $.run(push(route.search.t === undefined ? TeamChatRoute.Conversation({ params: { id: route.params.id } }) : TeamChatRoute.Thread({ params: { id: route.params.id, thread: route.search.t } })))
		},
		// ⌘. shows a summary of what's open, or hides the one showing
		RequestedTogglePanel: ($) => $.evolve({
			recap: $.model.recap !== null ? null : { conversation: conversationOf($.model.route) ?? ($.model.route._tag === "Home" ? $.model.last : null), parent: null, asked: $.model.now },
		}),
	},
	view: (h, model) => {
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => undefined)
		const route = model.route
		const now = model.now
		const people = workspace?.people ?? []
		const conversations = workspace?.conversations ?? []
		// the last one opened, unless it's since been deleted
		const last = workspace === undefined || conversations.some((c) => c.id === model.last) ? model.last : "general"
		const current = conversationOf(route) ?? (route._tag === "Home" ? last : undefined)
		const me = people.find((p) => p.id === "maya") ?? { id: "maya", name: "Maya Chen", kind: "person" as const, presence: "active" as const }
		const unreadsOnly = model.unreadsOnly ?? workspace?.unreadsOnly ?? false
		const sections = workspace === undefined ? [] : sectionsWith(workspace.sections, model)
		const call = workspace?.call ?? null
		const inCall = call !== null && call.participants.some((p) => p.id === me.id)
		const ring = workspace?.ring ?? null
		const label = (c: Conversation) => (c.kind === "public" || c.kind === "private" ? `#${c.name}` : c.name)
		const callTitle = call === null ? "" : (() => {
			const c = conversations.find((x) => x.id === call.conversation)
			return c === undefined ? call.conversation : label(c)
		})()
		const tab = route._tag === "Dms" ? "dms" : route._tag === "Activity" ? "activity" : route._tag === "You" || route._tag === "Notifications" ? "you" : route._tag === "Home" ? "home" : undefined
		const currentKind = conversations.find((c) => c.id === current)?.kind
		const railCurrent = tab === "home" || conversationOf(route) !== undefined ? (currentKind === "dm" || currentKind === "group" ? "dms" : "home") : tab
		const places: ReadonlyArray<RailPlace> = [
			{ id: "home", label: "Home", href: homeHref(), icon: "home" },
			{ id: "dms", label: "DMs", href: dmsHref(), icon: "dms", count: workspace?.dms ?? 0 },
			{ id: "activity", label: "Activity", href: activityHref(), icon: "activity", count: workspace?.activity ?? 0 },
		]
		// the switcher: each conversation with its mark and what it wants; unread ones first
		const rowsById = new Map(sections.flatMap((s) => s.rows).map((r) => [r.id, r] as const))
		const glyphOf = (c: Conversation): Glyph => {
			if (c.kind === "public") return { _tag: "Text", text: "#" }
			if (c.kind === "private") return { _tag: "Text", text: "", icon: "lock" }
			const other = people.find((p) => p.id !== me.id && c.members.includes(p.id))
			return { _tag: "Person", id: other?.id ?? c.id, name: other?.name ?? c.name, agent: c.kind === "app" && other?.kind === "agent", app: c.kind === "app" && other?.kind !== "agent", ...(c.kind === "dm" && other !== undefined ? { presence: other.presence } : {}) }
		}
		const wants = (c: Conversation) => {
			const row = rowsById.get(c.id)
			const n = row?.mentions ?? 0
			if (n > 0) return c.kind === "dm" || c.kind === "group" ? `${n} new` : formatCount(n, "mention")
			return row?.unread === true && row.muted !== true ? "Unread" : undefined
		}
		const switcherRow = (c: Conversation, group: string): CommandItem => {
			const hint = wants(c)
			return {
				id: conversationHref(c.id), label: label(c), group, glyph: glyphOf(c),
				...(hint === undefined ? {} : { hint }),
				...(c.topic === undefined ? {} : { keywords: c.topic.split(" ") }),
			}
		}
		const isAgentConversation = (c: Conversation) => c.kind === "app" && people.some((p) => p.kind === "agent" && c.members.includes(p.id))
		const commands: ReadonlyArray<CommandItem> = [
			...conversations.filter((c) => wants(c) !== undefined).map((c) => switcherRow(c, "Unread")),
			...conversations.filter((c) => wants(c) === undefined)
				.map((c) => switcherRow(c, c.kind === "public" || c.kind === "private" ? "Channels" : isAgentConversation(c) ? "Agents" : "Direct messages")),
			...people.filter((p) => p.kind === "person" && p.id !== me.id && !conversations.some((c) => c.kind === "dm" && c.members.includes(p.id)))
				.map((p): CommandItem => ({ id: searchHref(`from:@${p.id}`), label: p.name, group: "People", ...(p.title === undefined ? {} : { hint: p.title }), glyph: { _tag: "Person", id: p.id, name: p.name, agent: false, presence: p.presence } })),
			{ id: unreadsHref(), label: "Unreads", group: "Go to" },
			{ id: threadsHref(), label: "Threads", group: "Go to" },
			{ id: savedHref(), label: "Saved", group: "Go to" },
			{ id: scheduledHref(), label: "Scheduled messages", group: "Go to" },
			{ id: workflowsHref(), label: "Workflows", group: "Go to" },
			{ id: channelsHref(), label: "Browse channels", group: "Go to" },
			{ id: newMessageHref(), label: "New message", group: "Go to" },
			{ id: TeamChatRoute.print(TeamChatRoute.Channels({ search: { new: "" } })), label: "Create a channel", group: "Go to" },
			{ id: activityHref(), label: "Activity", group: "Go to" },
			{ id: searchHref(), label: "Search messages", group: "Go to", shortcut: ["/"] },
			{ id: youHref(), label: "Set a status", group: "Go to" },
			{ id: settingsHref(), label: "Members", group: "Settings" },
			{ id: settingsHref("teams"), label: "Teams", group: "Settings" },
			{ id: settingsHref("appearance"), label: "Appearance", group: "Settings" },
			{ id: TeamChatRoute.print(TeamChatRoute.Notifications()), label: "Notifications", group: "Settings" },
			// whatever's typed, the last row searches messages for it, so the switcher is never a dead end
			...(model.jump.trim() === "" ? [] : [{ id: searchHref(model.jump.trim()), label: `Search messages for “${model.jump.trim()}”`, group: "Search", keywords: [model.jump.trim()] }]),
		]
		// a screen whose code is on its way: grey rows (after a beat, so a quick load shows nothing), or
		// a line saying it couldn't load
		const loading = (label: string) => (result: { readonly _tag: string }) => result._tag === "Failure"
			? h.p.attrs({ role: "alert", ...sx(styles.refused) }).children("Couldn’t load this. Reload to try again.")
			: SkeletonList(h, { label: `Loading ${label}`, count: 4 })
		// the DMs page lists every DM, folded in the sidebar or not
		const dmSections = sections.filter((s) => s.id === "dms").map((s) => ({ ...s, collapsed: false }))
		// the conversation list, or why it isn't there
		const sidebarOf = (only: ReadonlyArray<SidebarSection> | undefined, key: string, mark = true, previews = false) => QueryView(h, h.queries.workspace, {
			label: "Loading conversations",
			loading: () => SkeletonList(h, { label: "Loading conversations", shape: "rows", count: 8 }),
			copy: { Unreachable: "Couldn’t load your conversations." },
			retry: TeamChatMessage.ClickedRetry(),
			ready: () => sidebar(only, key, mark ? current : undefined, previews),
		})
		const sidebar = (only: ReadonlyArray<SidebarSection> | undefined, key: string, marked: string | undefined, previews = false) => ChannelSidebar(h, {
			key,
			props: { label: "Conversations", sections: only ?? sections, current: marked, unreadsOnly, unreadsFilter: false, movable: true, agentId: `team-chat-${key}`, ...(previews ? { previews, now } : {}) },
			onEmit: {
				RequestedToggleSection: ({ section, collapsed }) => TeamChatMessage.RequestedToggleSectionSidebar({ section, collapsed }),
				RequestedUnreadsOnly: ({ on }) => TeamChatMessage.RequestedUnreadsOnlySidebar({ on }),
				RequestedMove: (move) => TeamChatMessage.RequestedMoveSidebar(move),
				RequestedOpen: ({ href }) => TeamChatMessage.RequestedOpenSidebar({ href }),
			},
		})
		const callView = (layout: "bar" | "stage") => call !== null && inCall && Call(h, {
			key: `call:${layout}`,
			props: { layout, title: callTitle, ...(conversations.find((c) => c.id === call.conversation)?.kind === "dm" ? { noun: "call", direct: true } : { noun: "huddle" }), participants: call.participants.map((p) => (p.id === me.id ? { ...p, muted: model.call.muted, video: model.call.video, sharing: model.call.sharing, speaking: false } : p)),
				invited: ringing(call, people), invite: true, ...(call.chat === undefined ? {} : { chat: call.said ?? 0 }),
				muted: model.call.muted, video: model.call.video, sharing: model.call.sharing, startedAt: call.startedAt, now, ...(model.call.problem === null ? {} : { problem: model.call.problem }), me: me.id, live: true, agentId: `team-chat-call-${layout}` },
			onEmit: {
				RequestedMute: ({ muted }) => TeamChatMessage.RequestedMuteCall({ muted }),
				RequestedVideo: ({ on }) => TeamChatMessage.RequestedVideoCall({ on }),
				RequestedShare: ({ on }) => TeamChatMessage.RequestedShareCall({ on }),
				RequestedLeave: () => TeamChatMessage.RequestedLeaveCall(),
				RequestedLayout: ({ layout }) => TeamChatMessage.RequestedLayoutCall({ layout }),
				RequestedInvite: () => TeamChatMessage.RequestedInviteCall(),
				RequestedChat: () => TeamChatMessage.RequestedChatCall(),
				RequestedDismissProblem: () => TeamChatMessage.DismissedCallProblem(),
				MediaStopped: ({ device, reason }) => TeamChatMessage.StoppedDevice({ device, ...(reason === undefined ? {} : { reason }) }),
			},
		})
		const conversationCall = (id: string) => call === null || call.conversation !== id ? null : { people: call.participants.length, joined: inCall, names: call.participants.map((p) => p.name), ids: call.participants.map((p) => p.id) }
		const dmLine = (id: string) => {
			const c = conversations.find((x) => x.id === id)
			const other = c?.kind === "dm" ? people.find((p) => p.id !== me.id && c.members.includes(p.id)) : undefined
			return other === undefined || other.kind !== "person" ? undefined : presenceLine(other, call, conversations, now, localeOf(h, undefined))
		}
		const conversationPage = (id: string, thread: string | null, focus?: string, tab?: "files") => ConversationPage(h, {
			key: `conversation:${id}`,
			props: { id, thread, ...(focus === undefined ? {} : { focus }), ...(tab === undefined ? {} : { tab }), ...given("presence", dmLine(id)), now, me: { id: me.id, name: me.name }, people, conversations, call: conversationCall(id) },
			onEmit: {
				RequestedOpenCall: () => TeamChatMessage.RequestedLayoutCall({ layout: "stage" }),
				RequestedRecap: ({ conversation, parent }) => TeamChatMessage.RequestedRecapConversation({ conversation, parent }),
				RequestedAsk: ({ conversation, parent }) => TeamChatMessage.RequestedAsk({ conversation, parent }),
				RequestedSaveDraft: (draft) => TeamChatMessage.DraftedConversation(draft),
			},
		})
		// a count says what it counts: Unreads counts conversations, as the Unreads page does
		const place = (id: keyof typeof placeIcons, href: string, text: string, count: number, on: boolean, noun = "item") =>
			h.a.key(id).attrs({ href, "aria-current": on ? "page" : undefined, ...sx(styles.place, on && styles.placeOn) }).children(
				h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w180, styles.placeIcon) })
					.children(h.path.attrs({ d: placeIcons[id] })),
				h.span.attrs(sx(styles.placeLabel)).children(text),
				count > 0 && h.span.attrs({ "aria-label": formatCount(count, noun), ...sx(styles.placeCount) }).children(formatNumber(count, localeOf(h, undefined) ?? "en-US")),
			)
		const create = (key: string) => h.div.key(key).attrs(sx(styles.create)).children(
			SidebarCreate(h, { label: "New message", pressed: TeamChatMessage.FollowedLink({ href: newMessageHref() }) }))
		const views = (key: string) => h.nav.key(key).attrs({ "aria-label": "Views", ...sx(styles.places) }).children(
			place("unreads", unreadsHref(), "Unreads", workspace?.unreads ?? 0, route._tag === "Unreads", "conversation"),
			place("threads", threadsHref(), "Threads", workspace?.threads ?? 0, route._tag === "Threads", "thread"),
			place("saved", savedHref(), "Saved", workspace?.saved ?? 0, route._tag === "Saved"),
			place("scheduled", scheduledHref(), "Scheduled", workspace?.scheduled ?? 0, route._tag === "Scheduled", "message"),
			place("workflows", workflowsHref(), "Workflows", 0, route._tag === "Workflows" || route._tag === "Workflow"),
			place("channels", channelsHref(), "Browse channels", 0, route._tag === "Channels"),
		)
		// the reader's own places, under their status: what they hear about, the workspace, and Sign out
		const accountLinks = (key: string) => h.nav.key(key).attrs({ "aria-label": "Account", ...sx(styles.account) }).children(
			[
				{ id: "notifications", label: "Notification settings", href: TeamChatRoute.print(TeamChatRoute.Notifications()) },
				{ id: "settings", label: "Workspace settings", href: settingsHref() },
				{ id: "sign-out", label: "Sign out", href: signOutHref() },
			].map((link) => h.a.key(link.id).attrs({ href: link.href, ...sx(styles.accountLink, link.id === "sign-out" && styles.signOut) })
				.on("click", TeamChatMessage.ToggledStatusPopover({ open: false })).children(link.label)),
		)
		const page = model.call.layout === "stage" && inCall
			? h.div.attrs(sx(styles.stage)).children(callView("stage"))
			: TeamChatRoute.match(route, {
				Home: () => h.div.attrs(sx(styles.main)).children(
					// a phone's Home is the list itself: no conversation is open, so none is marked
					h.div.attrs(sx(styles.onlyPhone)).children(
						h.div.attrs(sx(styles.phoneHead)).children(
							h.h1.attrs({ title: workspace?.name, ...sx(styles.workspaceName) }).children(workspace?.name ?? "Northwind Labs"),
							h.a.attrs({ href: searchHref(), ...sx(styles.jump) }).children(RailIconView(h, "search", 16), "Search"),
						),
						create("home-create"),
						views("home-views"),
						h.div.attrs(sx(styles.page)).children(sidebarOf(undefined, "home-list", false)),
					),
					h.div.attrs(sx(styles.notPhone)).children(conversationPage(last, null)),
				),
				Conversation: (r) => conversationPage(r.params.id, null, r.search.m),
				Thread: (r) => conversationPage(r.params.id, r.params.thread, r.search.m),
				Files: (r) => conversationPage(r.params.id, null, undefined, "files"),
				// the conversation, with the assistant asked about it beside
				Ask: (r) => conversationPage(r.params.id, r.search.t ?? null),
				Dms: () => h.div.attrs(sx(styles.main)).children(
					PageBar(h, { heading: false, trail: [{ label: "Direct messages" }], actions: ButtonLink(h, newMessageHref(), { size: "sm" }).children("New message") }),
					h.div.attrs(sx(styles.page)).children(sidebarOf(dmSections, "dms", true, true)),
				),
				Activity: () => ActivityPage(h, { key: "activity", props: { now } }),
				Unreads: () => UnreadsPage(h, { key: "unreads", props: { now }, onEmit: { RequestedCatchUp: () => TeamChatMessage.RequestedCatchUpUnreads() } }),
				Threads: () => ThreadsPage(h, { key: "threads", props: { now, me: { id: me.id, name: me.name }, people } }),
				Saved: () => SavedPage(h, { key: "saved", props: { now } }),
				Scheduled: () => ScheduledPage(h, { key: "scheduled", props: { now, conversations } }),
				Workflows: () => WorkflowsPage(h, { key: "workflows", props: { now, conversations } }),
				Workflow: (r) => WorkflowPage(h, { key: `workflow:${r.params.id}`, props: { id: r.params.id, conversations } }),
				Search: (r) => SearchPage(h, { key: "search", props: { query: r.search.q ?? "", people, conversations } }),
				NewMessage: () => NewMessagePage(h, { key: "new-message", props: { me: me.id, people, conversations } }),
				Channels: (r) => ChannelsPage(h, { key: `channels:${r.search.new ?? ""}`, props: { me: me.id, conversations, loading: workspace === undefined, ...(r.search.new === undefined ? {} : { create: r.search.new }) } }),
				You: () => h.div.attrs(sx(styles.main)).children(
					PageBar(h, { heading: false, trail: [{ label: "You" }] }),
					h.div.attrs(sx(styles.page)).children(
						StatusPanel(h, { key: "you", props: { now, timeZone } }),
						accountLinks("you"),
					),
				),
				Settings: () => SettingsPage(h, { key: "settings", props: { tab: "members", me: me.id } }),
				SettingsTab: (r) => SettingsPage(h, { key: "settings", props: { tab: r.params.tab, me: me.id } }),
				// signing in stands alone, outside the frame
				SignIn: () => null,
				Join: () => null,
				Notifications: () => h.div.attrs(sx(styles.main)).children(
					PageBar(h, { heading: false, trail: [{ label: "Notifications" }] }),
					h.div.attrs(sx(styles.page)).children(
						NotificationSettings(h, { key: "notifications", props: { now }, fallback: loading("notification settings") }),
					),
				),
				NotFound: () => EmptyState(h, {
					headingLevel: 2, title: "Page not found", hint: "This link doesn’t match any conversation.",
					actions: [h.a.attrs({ href: homeHref() }).children("Back to your conversations")],
				}),
			})
		const meButton = h.button.attrs({ type: "button", popovertarget: "team-chat-status", "aria-label": `${me.name}: set a status`, title: "Set a status", ...sx(styles.me, anchorName("team-chat-status")) }).children(
			Avatar(h, { id: me.id, name: me.name }, 32),
			PresenceDot(h, me.presence, styles.meDot),
		)
		const recap = model.recap
		const nameOfConversation = (id: string) => {
			const found = workspace?.conversations.find((c) => c.id === id)
			return found === undefined ? id : conversationLabel(found)
		}
		const asking = route._tag === "Ask" ? { conversation: route.params.id, parent: route.search.t ?? null } : null
		const recapLabel = asking !== null ? "Ask Scout" : recap === null ? "Summary" : recap.conversation === null ? "Catch up" : recap.parent !== null ? "Thread summary" : "Summary"
		// the workspace's theme, light or dark and density, with the reader's own picks over it
		const settings = AsyncResult.getOrElse(h.queries.settings, () => undefined)
		const look = resolveAppearance(settings?.appearance ?? defaultAppearance, settings?.personal ?? defaultPersonal)
		const workspaceName = workspace?.name ?? "Northwind Labs"
		if (route._tag === "SignIn" || route._tag === "Join") {
			return h.div.attrs(appearanceAttrs(look, styles.frame, styles.signIn)).onMount(FollowLinks()).children(SignInScreen(h, {
				key: route._tag,
				props: {
					app: workspaceName,
					...(route._tag === "SignIn" && route.search.out !== undefined ? { signedOut: true } : {}),
					...(route._tag === "Join" ? { invitation: { workspace: workspaceName, inviter: "Dana Ruiz", role: "Member", token: route.params.token } } : {}),
				},
				onEmit: { SignedIn: () => TeamChatMessage.FollowedLink({ href: homeHref() }) },
			}))
		}
		return h.div.attrs(appearanceAttrs(look, styles.frame)).onMount(FollowLinks()).children(
			AppShell(h, {
				props: {
					label: workspace?.name ?? "Northwind Labs",
					mainLabel: "Conversation",
					panelOpen: recap !== null || asking !== null,
					panelLabel: recapLabel,
					storageKey: "team-chat",
					// a phone needs no drawer: Home is the list, and the tab bar leads there
					headerToggle: true,
					agentId: "team-chat-shell",
					shortcuts: [
						{ keys: "mod+k", label: "Jump to a conversation" },
						{ keys: "alt+down", label: "Next conversation" },
						{ keys: "alt+shift+down", label: "Next unread conversation" },
						{ keys: "mod+.", label: "Summarize what's open" },
						{ keys: "up", label: "Edit your last message" },
						{ keys: "mod+b", label: "Bold" },
					],
				},
				onEmit: {
					RequestedClosePanel: () => TeamChatMessage.RequestedClosePanel(),
					RequestedTogglePanel: () => TeamChatMessage.RequestedTogglePanel(),
				},
				slots: {
					rail: WorkspaceRail(h, {
						label: workspace?.name ?? "Workspace",
						workspaces: [{ id: "northwind", name: workspace?.name ?? "Northwind Labs", href: homeHref(), mark: "NL" }],
						workspace: "northwind",
						places,
						current: railCurrent,
						footer: [
							meButton,
							Popover(h, {
								id: "team-chat-status",
								open: model.statusOpen,
								onOpenChange: (open) => TeamChatMessage.ToggledStatusPopover({ open }),
								label: "Your status",
								side: "right", align: "start",
								style: styles.statusPopover,
								children: [model.statusOpen && StatusPanel(h, { key: "status-popover", props: { now, timeZone } }),
									model.statusOpen && accountLinks("popover")],
							}),
						],
					}),
					sidebarHeader: h.div.attrs(sx(styles.brand)).children(
						h.h1.attrs({ title: workspace?.name, ...sx(styles.workspaceName) }).children(workspace?.name ?? "Northwind Labs"),
					),
					sidebar: h.div.attrs(sx(styles.side)).children(
						create("create"),
						h.a.attrs({ href: searchHref(), ...sx(styles.jump) }).children(
							RailIconView(h, "search", 16),
							"Search",
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.jumpKeys) }).children("⌘K to jump"),
						),
						views("views"),
						h.div.attrs(sx(styles.list)).children(sidebarOf(undefined, "sidebar")),
						DevicePush(h, { key: "push-prompt", props: { place: "prompt", system: "browser", open: null } }),
						inCall && model.call.layout === "bar" && h.div.attrs(sx(styles.callDock)).children(callView("bar")),
					),
					main: page,
					panel: asking !== null
						? AskPanel(h, { key: `ask:${asking.conversation}`, props: { ...asking, name: nameOfConversation(asking.conversation), now }, fallback: loading("Ask Scout") })
						: recap !== null && RecapPanel(h, { key: `recap:${recap.conversation ?? "unreads"}:${recap.parent ?? ""}:${recap.asked}`, props: recap }),
				},
			}),
			CommandMenu(h, {
				key: "switcher",
				props: { commands, label: "Jump to", placeholder: "Jump to a conversation or person", agentId: "team-chat-switcher" },
				onEmit: only({
					RequestedCommand: ({ id }) => TeamChatMessage.RequestedCommandSwitcher({ id }),
					RequestedSearch: ({ query }) => TeamChatMessage.SearchedSwitcher({ query }),
					RequestedClose: () => TeamChatMessage.SearchedSwitcher({ query: "" }),
				}),
			}),
			DevicePush(h, {
				key: "push-banner",
				props: { place: "banner", system: "browser", open: conversationOf(route) ?? null },
				onEmit: { RequestedOpen: (open) => TeamChatMessage.OpenedPush(open) },
			}),
			ring !== null && h.div.attrs(sx(styles.ring)).children(CallRing(h, {
				key: `ring:${ring.id}`,
				props: { direction: ring.direction, person: { id: ring.person, name: people.find((p) => p.id === ring.person)?.name ?? ring.person }, video: ring.video, status: ring.status, ...(ring.reason === undefined ? {} : { reason: ring.reason }) },
				onEmit: {
					RequestedAccept: ({ video }) => TeamChatMessage.AnsweredRing({ accept: true, video }),
					RequestedDecline: () => TeamChatMessage.AnsweredRing({ accept: false, video: false }),
					RequestedCancel: () => TeamChatMessage.EndedRing(),
					RequestedDismiss: () => TeamChatMessage.EndedRing(),
					RequestedCallAgain: ({ video }) => TeamChatMessage.CalledAgain({ video }),
					RequestedMessage: () => TeamChatMessage.MessagedRing(),
				},
			})),
			InviteDialog(h, {
				open: model.inviting !== null && inCall, people, me: me.id, call, error: model.inviting === "" ? null : model.inviting,
				onInvite: (person) => TeamChatMessage.PickedInvite({ person }), onClose: TeamChatMessage.ClosedInvite(),
			}),
		)
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const TeamChatApp = TeamChatNoDeps.pipe(
	Component.provide(Layer.mergeAll(GetWorkspace.layer, GetMe.layer, GetSettings.layer, ToggleSection.layer, SetUnreadsOnly.layer, MoveRow.layer, LeaveCall.layer, InviteToCall.layer, CallPerson.layer, AnswerRing.layer, EndRing.layer, UseDevice.layer, DeliverDue.layer, Refetch.layer, SaveDraft.layer).pipe(Layer.provideMerge(ChatLive))),
)

/** The whole app on its own in-memory Router, starting at `route` (Home by default). */
export const TeamChat = TeamChatApp.pipe(Component.provide((props: { readonly route?: TeamChatRoute | undefined }) =>
	inMemory({ routes: TeamChatRoute, url: TeamChatRoute.print(props.route ?? TeamChatRoute.Home()) })))
