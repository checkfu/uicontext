import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, Subscription, UiSchema } from "effect/ui"
import { Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeSource } from "../../../locale/key.ts"
import { AppFrame, type FrameLink } from "../../../native/AppFrame.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { type Page, pageOf } from "../../../native/LargeTitle.ts"
import { layoutOf, layoutSource, type ServicesOf, sidebarShows, splitPush, stackPanes } from "../../../native/Layout.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { appearanceTheme } from "../../../native/Appearance.ts"
import { resolveAppearance } from "../../../domain/Appearance.ts"
import { CallLayout } from "../../../Call.core.ts"
import { CallMedia, Huddle, noCallMedia } from "./Huddle.ts"
import { RecapSheet } from "./RecapSheet.ts"
import { CallRing } from "../../../native/CallRing.ts"
import { AnswerRing, CallPerson, EndRing, UseDevice } from "../queries/Calls.ts"
import { type Ring } from "../domain/Chat.ts"
import { AskScreen } from "./screens/AskScreen.ts"
import { AnswerAsk, AskAbout, GetAsk } from "../queries/Ask.ts"
import { Button } from "../../../native/Button.ts"
import { Icon } from "../../../native/Icon.ts"
import { GetRecap } from "../queries/GetRecap.ts"
import { switchTab, SwitchTab, topOf } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { GetActivity } from "../queries/GetActivity.ts"
import { GetConversation } from "../queries/GetConversation.ts"
import { GetDraft, KeepDraft } from "../queries/SaveDraft.ts"
import { GetMe } from "../queries/GetMe.ts"
import { GetSaved } from "../queries/GetSaved.ts"
import { GetScheduled } from "../queries/GetScheduled.ts"
import { GetThread } from "../queries/GetThread.ts"
import { FollowThread } from "../queries/FollowThread.ts"
import { GetTools } from "../queries/GetTools.ts"
import { GetUnreads } from "../queries/GetUnreads.ts"
import { changesData } from "../domain/Chat.ts"
import { ActOnCard } from "../queries/ActOnMessage.ts"
import { TranslateConversation } from "../queries/Translate.ts"
import { chatEvents, Refetch } from "../queries/ChatEvents.ts"
import { DevicePush } from "./DevicePush.ts"
import { phonePushLayers } from "../push.ts"
import { GetWorkspace } from "../queries/GetWorkspace.ts"
import { SearchChat } from "../queries/SearchChat.ts"
import { activityHref, askHref, conversationHref, dmsHref, homeHref, messageHref, TeamChatRoute, youHref } from "../routes.ts"
import { ChatLive } from "../services/Chat.ts"
import { ActivityScreen, MarkActivityRead } from "./screens/ActivityScreen.ts"
import { ChangeMembership, ChannelsScreen, CreateChannel } from "./screens/ChannelsScreen.ts"
import { NewMessageScreen, OpenDm } from "./screens/NewMessageScreen.ts"
import { SetNotify, SetPush } from "../queries/Notify.ts"
import { AskAgent, ChangeMessage, ChangeChannelMembers, ConversationScreen, conversationTitle, ForwardMessage, JoinConversation, PostMessage, ReactToMessage, ScheduleMessage } from "./screens/ConversationScreen.ts"
import { RunSlash } from "../queries/Slash.ts"
import { ChangeChannel } from "../queries/ChangeChannel.ts"
import { CreateTool, EditList, SaveCanvas } from "./screens/ChannelTools.ts"
import { ConversationsScreen } from "./screens/ConversationsScreen.ts"
import { CancelScheduled, ScheduledScreen, SendScheduledNow } from "./screens/ScheduledScreen.ts"
import { WorkflowsScreen } from "./screens/WorkflowsScreen.ts"
import { WorkflowScreen } from "./screens/WorkflowScreen.ts"
import { AnswerWorkflowForm, CancelWorkflowRun, GetWorkflowForms, GetWorkflowRuns, GetWorkflows, RunWorkflow, SetWorkflowStage, SaveWorkflow, DesignWorkflow } from "../queries/Workflows.ts"
import { CompleteSaved, SavedScreen, Unsave } from "./screens/SavedScreen.ts"
import { FilesScreen } from "./screens/FilesScreen.ts"
import { SearchScreen } from "./screens/SearchScreen.ts"
import { MarkAllRead, MarkConversationRead, UnreadsScreen } from "./screens/UnreadsScreen.ts"
import { YouScreen } from "./screens/YouScreen.ts"
import { ThreadsScreen } from "./screens/ThreadsScreen.ts"
import { GetThreads, ReadAllThreads, ReadThread } from "../queries/Threads.ts"
import { NotificationsScreen } from "./screens/NotificationsScreen.ts"
import { SetNotificationPrefs } from "../queries/SetNotificationPrefs.ts"
import { ChangeSettings, GetSettings } from "../queries/Settings.ts"
import { SettingsScreen } from "./screens/SettingsScreen.ts"
import { SignInScreen } from "./screens/SignInScreen.ts"
import { me } from "../services/seed.ts"

// The team chat on a phone, over the browser's routes, queries and service. Home, DMs, Activity
// and You are the tabs; a conversation and a thread push on top, and Back (or Android's) pops
// them. It owns the `Chat` service's lifetime, so every screen shares one workspace. main.ts mounts
// it under NativeRouter; a test mounts it under `RouterStack.layer`.
//
// On a tablet the places sit in a sidebar, and on one held sideways (or across two screens) the
// conversation opens beside the list it came from.

export const TeamChatNativeMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(TeamChatRoute) },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	HeardChange: {},
	Ticked: { now: Schema.String },
	RequestedCallLayout: { layout: CallLayout },
	ChangedCallMedia: { media: CallMedia },
	PressedSummarize: { conversation: Schema.String, parent: Schema.NullOr(Schema.String) },
	ClosedRecap: {},
	RequestedRecapAgain: {},
	OpenedRecapSource: { href: Schema.String },
	PressedCall: { conversation: Schema.String, video: Schema.Boolean },
	AnsweredRing: { accept: Schema.Boolean, video: Schema.Boolean },
	EndedRing: {},
	CalledAgain: { video: Schema.Boolean },
	PickedUp: { video: Schema.Boolean, problem: Schema.NullOr(Schema.String) },
	DismissedCallProblem: {},
	MessagedRing: {},
	Rang: {},
	FailedRing: { reason: Schema.String },
})

/** What the summary sheet reads, and whether it shows: kept after it closes so it slides away whole. */
const RecapAsk = Schema.Struct({ open: Schema.Boolean, conversation: Schema.String, parent: Schema.NullOr(Schema.String), asked: Schema.String })

const tab = (id: string, label: string, href: string, icon: FrameLink["icon"], count?: number): FrameLink =>
	({ id, label, href, icon, ...(count === undefined || count === 0 ? {} : { count }) })

/** The tab a screen belongs to: a conversation sits under DMs when it's one. */
const tabOf = (route: TeamChatRoute, dms: ReadonlySet<string>) =>
	TeamChatRoute.match(route, {
		Home: () => "home",
		Conversation: ({ params }) => (dms.has(params.id) ? "dms" : "home"),
		Thread: ({ params }) => (dms.has(params.id) ? "dms" : "home"),
		Ask: ({ params }) => (dms.has(params.id) ? "dms" : "home"),
		Files: ({ params }) => (dms.has(params.id) ? "dms" : "home"),
		Dms: () => "dms",
		Activity: () => "activity",
		Unreads: () => "home",
		Threads: () => "home",
		Saved: () => "home",
		Scheduled: () => "home",
		Workflows: () => "home",
		Workflow: () => "home",
		Search: () => "home",
		You: () => "you",
		Notifications: () => "you",
		Channels: () => "home",
		NewMessage: () => "dms",
		Settings: () => "you",
		SettingsTab: () => "you",
		SignIn: () => undefined,
		Join: () => undefined,
		NotFound: () => undefined,
	})

const tabHrefs = new Set([homeHref(), dmsHref(), activityHref(), youHref()])

/** Each route's screen. */
const screenFor = (now: string, pageFor: (entry: RouterStack.Entry<TeamChatRoute>) => Page | undefined, nameOf: (id: string) => string) => (s: Native.H<never>, entry: RouterStack.Entry<TeamChatRoute>) => {
	const page = pageFor(entry)
	const paged = page === undefined ? {} : { page }
	return TeamChatRoute.match(entry.route, {
		Home: () => ConversationsScreen(s, { key: "home", props: { only: "all", now, ...paged } }),
		Dms: () => ConversationsScreen(s, { key: "dms", props: { only: "dms", now, ...paged } }),
		Conversation: ({ params, search }) => ConversationScreen(s, { key: `c-${params.id}-${search.m ?? ""}`, props: { id: params.id, thread: null, ...(search.m === undefined ? {} : { focus: search.m }), now } }),
		Thread: ({ params, search }) => ConversationScreen(s, { key: `t-${params.id}-${params.thread}-${search.m ?? ""}`, props: { id: params.id, thread: params.thread, ...(search.m === undefined ? {} : { focus: search.m }), now } }),
		Files: ({ params }) => FilesScreen(s, { key: `files-${params.id}`, props: { id: params.id } }),
		Ask: ({ params, search }) => AskScreen(s, { key: `ask-${params.id}-${search.t ?? ""}`, props: { conversation: params.id, name: nameOf(params.id), parent: search.t ?? null, now } }),
		Activity: () => ActivityScreen(s, { key: "activity", props: { now } }),
		You: () => YouScreen(s, { key: "you", props: paged }),
		Notifications: () => NotificationsScreen(s, { key: "notifications", props: { now } }),
		NewMessage: () => NewMessageScreen(s, { key: "new-message", props: {} }),
		Channels: ({ search }) => ChannelsScreen(s, { key: `channels-${search.new ?? ""}`, props: search.new === undefined ? {} : { create: search.new } }),
		Unreads: () => UnreadsScreen(s, { key: "unreads", props: {} }),
		Threads: () => ThreadsScreen(s, { key: "threads", props: {} }),
		Saved: () => SavedScreen(s, { key: "saved", props: {} }),
		Scheduled: () => ScheduledScreen(s, { key: "scheduled", props: { now } }),
		Workflows: () => WorkflowsScreen(s, { key: "workflows", props: { now } }),
		Workflow: ({ params }) => WorkflowScreen(s, { key: `workflow-${params.id}`, props: { id: params.id } }),
		Search: ({ search }) => SearchScreen(s, { key: "search", props: { query: search.q ?? "" } }),
		Settings: () => SettingsScreen(s, { key: "settings", props: { tab: "members", me: me.id } }),
		SettingsTab: ({ params }) => SettingsScreen(s, { key: `settings-${params.tab}`, props: { tab: params.tab, me: me.id } }),
		SignIn: ({ search }) => SignInScreen(s, { key: "sign-in", props: { app: "Northwind Labs", ...(search.out === undefined ? {} : { signedOut: true }) } }),
		Join: ({ params }) => SignInScreen(s, { key: "join", props: { app: "Northwind Labs", invitation: { workspace: "Northwind Labs", inviter: "Dana Ruiz", role: "Member", token: params.token } } }),
		NotFound: () => s.view.style({ flex: 1, justifyContent: "center" }).children(EmptyState(s, { title: "Nothing here", hint: "This link doesn't open anything.", headingLevel: 2 })),
	})
}

/** What the screens need, together: each branch of the stack's match needs only its own. */
type Screens = ServicesOf<ReturnType<ReturnType<typeof screenFor>>>

const isRecord = (route: TeamChatRoute) => route._tag === "Conversation" || route._tag === "Thread" || route._tag === "Files" || route._tag === "Ask"

const TeamChatShell = Native.component({
	name: "TeamChatNative",
	props: Schema.Struct({ stack: RouterStack.Stack(TeamChatRoute) }),
	model: Schema.Struct({
		stack: RouterStack.Stack(TeamChatRoute),
		drawer: Schema.Boolean,
		now: Schema.String,
		/** the huddle docked over the tab bar, or filling the screen */
		call: CallLayout,
		/** the summary asked for from the bar */
		recap: Schema.NullOr(RecapAsk),
		/** why the camera didn't start as a call was picked up with video */
		callProblem: Schema.NullOr(Schema.String),
		/** the reader's mic, camera and screen in the call, kept from the bar to the full screen */
		callMedia: CallMedia,
	}),
	message: TeamChatNativeMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: ($) => ({ stack: $.props.stack, drawer: false, now: sampleNow, call: "bar" as const, recap: null, callProblem: null, callMedia: noCallMedia }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(TeamChatRoute, stack, navigation), drawer: () => false }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: () => open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		// a tab starts its own screen fresh, back at the root; anything else goes on top
		Opened: ($, { href }) =>
			Option.match(TeamChatRoute.parse(href), {
				onNone: () => $.model,
				onSome: (route) =>
					$.run((tabHrefs.has(href) ? switchTab(TeamChatRoute, route) : Router.push(TeamChatRoute, route)).pipe(Command.asNoop)),
			}),
		Ticked: ($, { now }) => $.evolve({ now: () => now }),
		HeardChange: ($) => $.run(Refetch.make()),
		RequestedCallLayout: ($, { layout }) => $.evolve({ call: () => layout }),
		ChangedCallMedia: ($, { media }) => $.evolve({ callMedia: () => media }),
		PressedCall: ($, { conversation, video }) => $.run(CallPerson.make({ conversation, video, at: $.model.now }).pipe(Command.match({ onSuccess: () => TeamChatNativeMessage.Rang(), onFailure: ({ reason }) => TeamChatNativeMessage.FailedRing({ reason }) }))),
		// picking up with video asks for the camera first; with it off, the call starts without and says why
		AnsweredRing: ($, { accept, video }) => {
			if (!accept || !video) return $.evolve({ call: (layout) => (accept ? "stage" as const : layout), callProblem: null, callMedia: () => noCallMedia }).run(AnswerRing.make({ accept, video: false, at: $.model.now }).pipe(Command.match({ onSuccess: () => TeamChatNativeMessage.Rang(), onFailure: ({ reason }) => TeamChatNativeMessage.FailedRing({ reason }) })))
			return $.run(UseDevice.make({ device: "camera" }).pipe(
				Command.match({ onSuccess: () => TeamChatNativeMessage.PickedUp({ video: true, problem: null }), onFailure: ({ reason }) => TeamChatNativeMessage.PickedUp({ video: false, problem: reason }) }),
			))
		},
		PickedUp: ($, { video, problem }) => $.evolve({ call: () => "stage" as const, callProblem: problem, callMedia: () => noCallMedia }).run(AnswerRing.make({ accept: true, video, at: $.model.now }).pipe(Command.match({ onSuccess: () => TeamChatNativeMessage.Rang(), onFailure: ({ reason }) => TeamChatNativeMessage.FailedRing({ reason }) }))),
		DismissedCallProblem: ($) => $.evolve({ callProblem: null }),
		EndedRing: ($) => $.run(EndRing.make({})),
		CalledAgain: ($, { video }) => {
			const last = AsyncResult.getOrElse($.queries.workspace, () => undefined)?.ring
			return last == null ? $.model : $.run(CallPerson.make({ conversation: last.conversation, video, at: $.model.now }).pipe(Command.match({ onSuccess: () => TeamChatNativeMessage.Rang(), onFailure: ({ reason }) => TeamChatNativeMessage.FailedRing({ reason }) })))
		},
		MessagedRing: ($) => {
			const last = AsyncResult.getOrElse($.queries.workspace, () => undefined)?.ring
			return last == null ? $.model : $.run(EndRing.make({})).run(Router.push(TeamChatRoute, TeamChatRoute.Conversation({ params: { id: last.conversation } })).pipe(Command.asNoop))
		},
		Rang: ($) => $.model,
		// the ring had already moved on: the refetch shows where it stands
		FailedRing: ($) => $.run(Refetch.make()),
		PressedSummarize: ($, { conversation, parent }) => $.evolve({ recap: () => ({ open: true, conversation, parent, asked: $.model.now }) }),
		ClosedRecap: ($) => $.evolve({ recap: (r) => (r === null ? null : { ...r, open: false }) }),
		RequestedRecapAgain: ($) => $.evolve({ recap: (r) => (r === null ? null : { ...r, asked: new Date(Math.max(Date.parse($.model.now), Date.parse(r.asked) + 1000)).toISOString() }) }),
		// a cited message: the sheet goes, and the conversation opens at it
		OpenedRecapSource: ($, { href }) =>
			Option.match(TeamChatRoute.parse(href), {
				onNone: () => $.model,
				onSome: (route) => $.evolve({ recap: (r) => (r === null ? null : { ...r, open: false }) }).run(Router.push(TeamChatRoute, route).pipe(Command.asNoop)),
			}),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(TeamChatRoute, model.stack, (navigation) => TeamChatNativeMessage.Navigated({ navigation })),
		clock((now) => TeamChatNativeMessage.Ticked({ now })),
		// someone else wrote: refetch what it changed
		Subscription.make("team-chat-events", chatEvents.pipe(Stream.filter(changesData), Stream.map(() => TeamChatNativeMessage.HeardChange()))),
	],
	view: (h, model) => {
		const workspace = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value : undefined
		const conversations = workspace?.conversations ?? []
		const dms = new Set(conversations.filter((c) => c.kind === "dm" || c.kind === "group").map((c) => c.id))
		const nameOf = (id: string) => {
			const found = conversations.find((c) => c.id === id)
			return found === undefined ? "Conversation" : conversationTitle(found)
		}
		const titleOf = (route: TeamChatRoute) =>
			TeamChatRoute.match(route, {
				Home: () => workspace?.name ?? "Home",
				Conversation: ({ params }) => nameOf(params.id),
				Thread: () => "Thread",
				Ask: () => "Ask Scout",
				Files: () => "Files",
				Dms: () => "DMs",
				Activity: () => "Activity",
				Unreads: () => "Unreads",
				Threads: () => "Threads",
				Saved: () => "Saved",
				Scheduled: () => "Scheduled",
				Workflows: () => "Workflows",
				Workflow: ({ params }) => (params.id === "new" ? "New workflow" : "Edit workflow"),
				Search: () => "Search",
				You: () => "You",
				Notifications: () => "Notifications",
				Channels: () => "Channels",
				NewMessage: () => "New message",
				Settings: () => "Settings",
				SettingsTab: () => "Settings",
				SignIn: () => "Sign in",
				Join: () => "Join",
				NotFound: () => "Not found",
			})
		const tabs = [
			tab("home", "Home", homeHref(), "chat"),
			tab("dms", "DMs", dmsHref(), "mail", workspace?.dms),
			tab("activity", "Activity", activityHref(), "bell", workspace?.activity),
			tab("you", "You", youHref(), "person"),
		]
		// the conversation lists and You draw their large titles and scroll them away
		const pageFor = (entry: RouterStack.Entry<TeamChatRoute>): Page | undefined =>
			entry.id === model.stack[0]?.id && (entry.route._tag === "Home" || entry.route._tag === "Dms" || entry.route._tag === "You") ? pageOf(entry, titleOf(entry.route), entry.route._tag === "You" ? "grouped" : undefined) : undefined
		const screen = screenFor(model.now, pageFor, nameOf)
		const panes = stackPanes(h, {
			entries: model.stack,
			isRecord,
			// your profile and status need the whole width
			lists: (route) => route._tag !== "You",
			screen: (s, entry): Native.NoTextInput<never, Screens> => screen(s, entry),
			empty: EmptyState(h, { title: "No conversation open", hint: "Pick one from the list." }),
		})
		// a call ringing to or from one person takes the whole screen, as the phone's own calls do
		const ringing = workspace?.ring ?? null
		const ringView = (r: Ring) => CallRing(h, {
			key: `ring:${r.id}`,
			props: { direction: r.direction, person: { id: r.person, name: workspace?.people.find((p) => p.id === r.person)?.name ?? r.person }, video: r.video, status: r.status, ...(r.reason === undefined ? {} : { reason: r.reason }) },
			onEmit: {
				RequestedAccept: ({ video }) => TeamChatNativeMessage.AnsweredRing({ accept: true, video }),
				RequestedDecline: () => TeamChatNativeMessage.AnsweredRing({ accept: false, video: false }),
				RequestedCancel: () => TeamChatNativeMessage.EndedRing(),
				RequestedDismiss: () => TeamChatNativeMessage.EndedRing(),
				RequestedCallAgain: ({ video }) => TeamChatNativeMessage.CalledAgain({ video }),
				RequestedMessage: () => TeamChatNativeMessage.MessagedRing(),
			},
		})
		const huddle = (layout: CallLayout) => Huddle(h, {
			key: `huddle:${layout}`,
			props: { now: model.now, layout, media: model.callMedia, problem: model.callProblem },
			onEmit: { RequestedLayout: ({ layout }) => TeamChatNativeMessage.RequestedCallLayout({ layout }), DismissedProblem: () => TeamChatNativeMessage.DismissedCallProblem(), ChangedMedia: ({ media }) => TeamChatNativeMessage.ChangedCallMedia({ media }) },
		})
		const top = panes.list[panes.list.length - 1]!.route
		const under = panes.list[panes.list.length - 2]?.route
		const pushed = !tabHrefs.has(TeamChatRoute.print(top)) && top._tag !== "NotFound"
		// signing in stands alone: no tabs, no bar
		if (top._tag === "SignIn" || top._tag === "Join") return panes.main
		const phone = !sidebarShows(layoutOf(h))
		// on a phone a conversation or a thread takes the screen down to its composer, without the tabs
		const composing = phone && (top._tag === "Conversation" || top._tag === "Thread" || top._tag === "Ask")
		// a conversation or a thread can be summed up from the bar, in a sheet
		const here = top._tag === "Conversation" || top._tag === "Thread" ? { conversation: top.params.id, parent: top._tag === "Thread" ? top.params.thread : null } : undefined
		const recap = model.recap
		const dm = here !== undefined && here.parent === null && conversations.find((c) => c.id === here.conversation)?.kind === "dm"
		const actions = here === undefined ? undefined : h.view.style({ flexDirection: "row", alignItems: "center" }).children(
			dm && Button(h, { label: "Call", iconOnly: true, emphasis: "ghost", icon: Icon(h, "phone", 20), onPress: TeamChatNativeMessage.PressedCall({ conversation: here.conversation, video: false }), testID: "call-person" }),
			dm && Button(h, { label: "Video call", iconOnly: true, emphasis: "ghost", icon: Icon(h, "video", 20), onPress: TeamChatNativeMessage.PressedCall({ conversation: here.conversation, video: true }), testID: "video-call" }),
			!dm && Button(h, {
				label: here.parent === null ? "Summarize" : "Summarize thread", iconOnly: true, emphasis: "ghost", icon: Icon(h, "note", 20),
				onPress: TeamChatNativeMessage.PressedSummarize(here), testID: "summarize",
			}),
			Button(h, {
				label: "Ask Scout", iconOnly: true, emphasis: "ghost", icon: Icon(h, "spark", 20),
				onPress: TeamChatNativeMessage.Opened({ href: askHref(here.conversation, here.parent) }), testID: "ask",
			}),
			recap !== null && RecapSheet(h, {
				key: "recap",
				props: { ...recap, open: recap.open && recap.conversation === here.conversation && recap.parent === here.parent },
				onEmit: {
					RequestedClose: () => TeamChatNativeMessage.ClosedRecap(),
					RequestedAgain: () => TeamChatNativeMessage.RequestedRecapAgain(),
					OpenedSource: ({ href }) => TeamChatNativeMessage.OpenedRecapSource({ href }),
				},
			}),
		)
		const showing = topOf(model.stack)
		const open = showing._tag === "Conversation" || showing._tag === "Thread" || showing._tag === "Files" ? showing.params.id : null
		return h.view.style({ flex: 1 }).children(AppFrame(h, {
			app: { name: workspace?.name ?? "Team chat", mark: (workspace?.name ?? "T").slice(0, 1), href: homeHref() },
			sections: [{ items: tabs }],
			tabBar: composing || ringing !== null ? undefined : tabs,
			bottomBar: composing,
			current: tabOf(topOf(model.stack), dms),
			title: titleOf(top),
			...(actions === undefined ? {} : { actions }),
			page: panes.list.length === 1 ? pageFor(panes.list[0]!) : undefined,
			// a phone has the tab bar alone; a tablet lists the places beside the page
			...(!phone ? { drawer: { open: false, onOpenChange: (open: boolean) => TeamChatNativeMessage.ChangedDrawer({ open }) } } : { sidebar: false as const }),
			navigate: (href) => TeamChatNativeMessage.Opened({ href }),
			back: pushed && under !== undefined ? { onPress: TeamChatNativeMessage.PressedBack(), label: titleOf(under) } : undefined,
			main: ringing !== null ? ringView(ringing) : model.call === "stage" && workspace?.call != null ? huddle("stage") : panes.main,
			status: ringing === null && model.call === "bar" && workspace?.call != null ? huddle("bar") : undefined,
			...(panes.detail === undefined ? {} : { detail: panes.detail, detailTitle: panes.record === undefined ? undefined : titleOf(panes.record) }),
		}),
		// pushes that arrive while the app is open, over the top of it; a press opens where it came from
		DevicePush(h, {
			key: "push-banner",
			props: { place: "banner", system: "sample", open },
			onEmit: { RequestedOpen: ({ conversation, parent, message }) => TeamChatNativeMessage.Opened({ href: message === null ? conversationHref(conversation) : messageHref(conversation, message, parent ?? undefined) }) },
		}))
	},
})

/** The shell in the workspace's theme and light or dark, with the reader's own pick over it. */
const TeamChatNativeNoDeps = Native.component({
	name: "TeamChatNativeRoot",
	props: Schema.Struct({ stack: RouterStack.Stack(TeamChatRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
	queries: { settings: { query: GetSettings, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => {
		const look = AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value : undefined
		return ThemeProvider(h, {
			...(look === undefined ? {} : { props: appearanceTheme(resolveAppearance(look.appearance, look.personal)) }),
			view: () => TeamChatShell(h, { key: "shell", props: { stack: h.props.stack } }),
		})
	},
})

export const TeamChatNative = TeamChatNativeNoDeps.pipe(
	Component.provide(
		Layer.mergeAll(
			splitPush(isRecord),
			SwitchTab.layer,
			Refetch.layer, GetWorkspace.layer, GetConversation.layer, GetDraft.layer, KeepDraft.layer, GetThread.layer, FollowThread.layer, GetMe.layer, SetNotificationPrefs.layer, GetActivity.layer,
			PostMessage.layer, AskAgent.layer, ReactToMessage.layer, ChangeMessage.layer, ForwardMessage.layer, ChangeMembership.layer, CreateChannel.layer, JoinConversation.layer, ChangeChannelMembers.layer, RunSlash.layer, ChangeChannel.layer, ActOnCard.layer, TranslateConversation.layer, SetNotify.layer, SetPush.layer, OpenDm.layer,
			GetUnreads.layer, MarkConversationRead.layer, MarkAllRead.layer, GetThreads.layer, ReadThread.layer, ReadAllThreads.layer, GetSaved.layer, CompleteSaved.layer, Unsave.layer,
			GetScheduled.layer, SendScheduledNow.layer, CancelScheduled.layer, GetWorkflows.layer, GetWorkflowRuns.layer, GetWorkflowForms.layer, RunWorkflow.layer, AnswerWorkflowForm.layer, CancelWorkflowRun.layer, SetWorkflowStage.layer, SaveWorkflow.layer, DesignWorkflow.layer, SearchChat.layer, MarkActivityRead.layer,
			ScheduleMessage.layer, GetTools.layer, SaveCanvas.layer, CreateTool.layer, EditList.layer, GetSettings.layer, ChangeSettings.layer, GetRecap.layer, CallPerson.layer, AnswerRing.layer, EndRing.layer, UseDevice.layer, GetAsk.layer, AskAbout.layer, AnswerAsk.layer,
			phonePushLayers,
		).pipe(Layer.provideMerge(ChatLive)),
	),
)
