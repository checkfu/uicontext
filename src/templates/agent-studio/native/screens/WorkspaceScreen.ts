import { KeyboardAvoidingView } from "@effect/ui-native/kit/KeyboardAvoidingView"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, Subscription, UiSchema, type View } from "effect/ui"
import { Open } from "@effect/ui-native/kit/Linking"
import { CopyText } from "../../../../Clipboard.ts"
import { deviceClipboard } from "../../../../native/Clipboard.ts"
import { Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { checksSummary } from "../../../../domain/Checks.ts"
import { sumChanges, textFingerprint, viewedStates } from "../../../../domain/Diff.ts"
import { TextField } from "../../../../native/TextField.ts"
import { only } from "../../../../Emit.ts"
import { Approval } from "../../../../native/Approval.ts"
import { Button } from "../../../../native/Button.ts"
import { Menu } from "../../../../native/Menu.ts"
import { actionToRun, liveRun, RUN_TABS, runEntry, servedUrl, stageWords } from "../../domain/Run.ts"
import { Image } from "@effect/ui-native/kit/Image"
import { Share } from "@effect/ui-native/kit/Share"
import { GetRepoActions } from "../../queries/GetRepoActions.ts"
import type { MenuEntry } from "../../../../Menu.core.ts"
import { Icon } from "../../../../native/Icon.ts"
import { Checkpoints } from "../../../../native/Checkpoints.ts"
import { BackgroundTasks, SubagentFold } from "../../../../native/BackgroundTasks.ts"
import { PlanReview } from "../../../../native/PlanReview.ts"
import { DiffReview } from "../../../../native/DiffReview.ts"
import { Checks } from "../../../../native/Checks.ts"
import { MergeDetails } from "./MergeDetails.ts"
import { PullRequestOverview } from "../../../../native/PullRequestOverview.ts"
import { ChangesToolbar } from "../../../../native/ChangesToolbar.ts"
import { overviewOf } from "../../domain/Reviews.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ToolCallGroup } from "../../../../native/ToolCallGroup.ts"
import { ChangeSummary } from "../../../../native/ChangeSummary.ts"
import { TurnFooter } from "../../../../native/TurnFooter.ts"
import { Terminal } from "../../../../native/Terminal.ts"
import { addQuote, Composer, MAX_QUOTES } from "../../../../native/Composer.ts"
import { ContextMenu, contextMenuClosed, ContextMenuState, type ContextMenuArea } from "../../../../native/ContextMenu.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { CatchUp, catchUpScope, mayCatchUp, newSince } from "../../domain/CatchUp.ts"
import { JumpToLatest } from "../../../../native/ConversationViewport.ts"
import { Prose } from "../../../../native/Prose.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { SettingCard } from "../../../../native/SettingCard.ts"
import { ArtifactTabs, closeArtifact, noArtifactTabs, openArtifact, showArtifact } from "../../../../native/ArtifactTabs.ts"
import { pageTabs, pageText } from "../../domain/Artifact.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { TabRow } from "../../../../native/Tabs.ts"
import { StatusBadge } from "../../../../native/StatusBadge.ts"
import { alpha, pressFeedback, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { startedByWords } from "../../domain/Routine.ts"
import { Disclosure } from "../../../../native/Accordion.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { agentPrompt, SETTING_WORDS, settingOf, type TurnSetting, changedFiles, chatOf, chatRunning, chatsOf, Effort, harnesses, harnessOf, fileStats, modelName, models, MAIN_CHAT, planWaiting, pullRequestLinksIn, relayWords, running, statusOf, type Turn, turnFiles, type Workspace, me } from "../../domain/Workspace.ts"
import { PullRequestChips } from "../PullRequestChips.ts"
import { AgentPicker } from "../../../../native/AgentPicker.ts"
import { tuned } from "../../../../domain/AgentDefault.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadStudio } from "../../queries/Reload.ts"
import { Pane, sharedHref, StudioRoute, workspaceRoute } from "../../routes.ts"
import { GetCapabilities } from "../../queries/GetCapabilities.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { modeIn, modesUnder } from "../../domain/Settings.ts"
import { PublicLink } from "../../../../native/PublicLink.ts"
import { SettingList } from "../../../../native/SettingList.ts"
import { changePolicySetting, isChangePolicy, ownerOrAnyone } from "../../../../domain/ChangePolicy.ts"
import { webUrl } from "../../../shared/native/WebOnly.ts"
import { ActOnWorkspace, CatchUpPhone, MarkSeen, OpenPhoneChat, PhoneAction } from "../commands.ts"
import { FindBar, findMatches, newestMatch, stepMatch } from "../../../../native/ChatFind.ts"
import { findPartsOf, sentIn } from "../../domain/Workspace.ts"
import { emptyArrangement } from "../../../../domain/Arrangement.ts"
import { Arrange, GetArrangement } from "../../queries/GetArrangement.ts"
import { organizeChange, organizeSettings } from "../../components/Organize.ts"
import { statusTone, statusWords } from "../words.ts"
import { formatCount } from "../../../../domain/Format.ts"

// One workspace on a phone, pushed over the list: its chat with the agent, then the files it
// changed, its pull request's checks and its terminal, one at a time under tabs. The chat answers
// an approval and sends the next message; the rest read, with the few actions a phone needs.

/** Files a change has before the review scrolls itself and draws only those near the view. */
const MANY_FILES = 20

/** The tabs a phone shows; the browser's files and preview panes open the chat. */
const PhonePane = Schema.Literals(["chat", "changes", "checks", "terminal", "pages"])
type PhonePane = typeof PhonePane.Type

/** A turn's last answer, for Quote. */
const answerOf = (turn: Turn) => turn.items.findLast((item) => item._tag === "Text")

const WorkspaceScreenMessage = UiSchema.TaggedEnum({
	/** a link out of the app: the pull request on its host, or its issue in the tracker */
	PressedLink: { url: Schema.String },
	PickedPane: { pane: PhonePane },
	PickedRunTab: { tab: Schema.Number },
	PickedChangesView: { view: Schema.Literals(["files", "commits"]) },
	/** shows what a server serves, in a sheet: a phone has no browser pane */
	ToggledPreview: { open: Schema.Boolean },
	SharedFile: { text: Schema.String },
	PickedRunAction: { name: Schema.String },
	Acted: { action: PhoneAction },
	ToggledShare: {},
	/** a pick from the chat menu: a chat's id, "new" or "rename" */
	PickedChat: { chat: Schema.String },
	PressedBranch: { turn: Schema.String },
	OpenedChat: { chat: Schema.String },
	/** the open chat's name while the person edits it; null puts it away */
	EditedChatName: { title: Schema.NullOr(Schema.String) },
	OpenedFind: {},
	/** a long press on what someone said opens its actions: Quote */
	ChangedQuoteMenu: { menu: ContextMenuState },
	PickedQuote: { part: Schema.NullOr(Schema.String) },
	PickedCopy: { part: Schema.NullOr(Schema.String) },
	RemovedQuote: { index: Schema.Int },
	/** the model and effort the next message runs on */
	PickedAgentChoice: { model: Schema.String, effort: Schema.String },
	/** "Catch me up": the whole chat, or what finished while the person was away */
	PressedCatchUp: { whole: Schema.Boolean },
	ReceivedCatchUp: { chat: Schema.String, catchUp: CatchUp },
	FailedCatchUp: { chat: Schema.String, reason: Schema.String },
	ClosedCatchUp: {},
	EditedFind: { query: Schema.String },
	SteppedFind: { by: Schema.Literals([1, -1]) },
	ClosedFind: {},
	ToggledOrganize: {},
	/** Pin, a section or a status for this person's own list; the group says which choice */
	PickedOrganize: { value: Schema.String, group: Schema.optional(Schema.String) },
	Succeeded: { what: Schema.String, opened: Schema.NullOr(Schema.String) },
	Failed: { reason: Schema.String },
	PressedRetry: {},
	PressedBack: {},
	PressedOpen: { id: Schema.String },
	/** the routine that started this workspace */
	PressedRoutine: { routine: Schema.String },
	/** a page the agent made, by `<workspace>/<name>`: its sharing and comments */
	PressedPage: { artifact: Schema.String },
	/** a page the agent made, opened in its own tab in the Pages pane */
	OpenedPage: { name: Schema.String },
	ShowedPageTab: { name: Schema.String },
	ClosedPageTab: { name: Schema.String },
	SawUnread: {},
	/** the chat's list reached or left its end */
	ScrolledChat: { atEnd: Schema.Boolean },
	PressedJump: {},
	/** a tool group opened or folded, kept here so it stays as left when its row scrolls back in */
	ToggledGroup: { group: Schema.String, open: Schema.Boolean },
	/** a changed file, opened from the review where its change starts */
	OpenedFile: { path: Schema.String, line: Schema.Number },
	ClosedFile: {},
	EditedFile: { text: Schema.NullOr(Schema.String) },
})

/** Sends a message once when the workspace turns unread while it's open (a turn ended as you watched), so it reads as read. */
const watchUnread = (id: string, unread: boolean) =>
	Subscription.make("agent-studio-native-unread", [id, unread], () => (unread ? Stream.make(WorkspaceScreenMessage.SawUnread()) : Stream.empty))

/** One row of the chat's list: its key, what it draws, and whether it starts a turn. */
const row = <C extends View.Children<typeof WorkspaceScreenMessage.Type>>(key: string, draw: () => C, first = false) => ({ key, draw, first })

const phonePane = (pane: Pane | undefined): PhonePane => (pane === "changes" || pane === "checks" || pane === "terminal" || pane === "pages" ? pane : pane === "history" ? "changes" : "chat")

/** What a done action says in a toast; nothing for the ones whose result shows on screen. */
const doneWords = (action: PhoneAction): string | null => {
	switch (action._tag) {
		case "CreatePullRequest": return "Pull request opened"
		case "Merge": return "Merged"
		case "EditCommitMessage": return "Commit message saved"
		case "Archive": return action.archived ? "Archived" : "Restored"
		case "Reopen": return "Reopened"
		case "Restore": return "Files restored"
		case "SendReview": return "Review sent to the agent"
		case "SaveFile": return "Committed"
		case "FixChecks": return "Asked the agent to fix the checks"
		case "UpdateBranch": return "Updating the branch"
		case "Share": return action.on ? null : "Link turned off"
		case "SetPolicy": return action.policy === "anyone" ? "Anyone can change it" : "Only you can change it"
		default: return null
	}
}


const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	organize: { gap: t.space.sm, alignItems: "flex-start" },
	notice: { gap: t.space.sm, alignItems: "flex-start", padding: t.space.md, borderRadius: t.corner.card, backgroundColor: t.color.raised },
	head: { paddingHorizontal: t.space.xl, paddingTop: t.space.md, paddingBottom: t.space.md, gap: t.space.md, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	// on Android the tabs' own rule closes the header
	headTabs: { paddingBottom: 0, borderBottomWidth: 0 },
	meta: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	branch: { ...t.type.code, fontSize: t.font.sm, color: t.color.muted, flex: 1, minWidth: 0 },
	// the row reaches 44 high for a thumb while it reads as one line of meta
	routine: { flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: t.density.listRow, marginVertical: -t.space.sm, paddingHorizontal: t.space.sm, marginHorizontal: -t.space.sm, borderRadius: t.corner.control },
	routinePressed: { backgroundColor: t.color.hover },
	routineText: { ...t.type.meta, color: t.color.muted, flexShrink: 1 },
	body: { flex: 1 },
	catchUpBody: { gap: t.space.md },
	catchUpStale: { gap: t.space.md, opacity: 0.55 },
	catchUpFailed: { gap: t.space.md, alignItems: "flex-start" },
	catchUpReason: { ...t.type.body, color: t.color.danger },
	content: { padding: t.space.xl, gap: t.space.lg, paddingBottom: t.space.xxl },
	// a row's space is its padding, which the list measures: a turn starts a little further down
	chat: { paddingHorizontal: t.space.xl, paddingTop: t.space.xl, paddingBottom: t.space.xxl },
	row: { paddingBottom: t.space.md },
	rowFirst: { paddingTop: t.space.lg - t.space.md, paddingBottom: t.space.md },
	// the row holding the match find shows
	rowFound: { paddingBottom: t.space.md, borderRadius: t.corner.control, backgroundColor: alpha(t.color.warning, 0.16) },
	rowFirstFound: { paddingTop: t.space.lg - t.space.md, paddingBottom: t.space.md, borderRadius: t.corner.control, backgroundColor: alpha(t.color.warning, 0.16) },
	turn: { gap: t.space.md },
	prompt: { alignSelf: "flex-end", maxWidth: "88%", backgroundColor: t.color.selected, borderRadius: t.corner.card, paddingHorizontal: t.space.lg, paddingVertical: t.space.md },
	promptText: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	relay: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.muted, marginBottom: t.space.xs },
	relayCi: { color: t.color.danger },
	asRead: { ...t.type.code, color: t.color.fg },
	previewImage: { width: "100%", aspectRatio: 16 / 10, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.app },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	queuedRow: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	queued: { ...t.type.body, flex: 1, minWidth: 0, color: t.color.muted, fontStyle: "italic" },
	composer: { gap: t.space.sm, paddingHorizontal: t.space.md, paddingTop: t.space.sm, paddingBottom: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.app },
	section: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	small: { ...t.type.meta, color: t.color.muted },
	line: { ...t.type.code, fontSize: t.font.sm, color: t.color.fg },
	hint: { ...t.type.meta, color: t.color.faint },
	fileBar: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.md, paddingVertical: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	filePath: { ...t.type.code, flex: 1, minWidth: 0, color: t.color.fg },
	fileNote: { paddingHorizontal: t.space.lg, paddingTop: t.space.sm },
	fileLines: { paddingVertical: t.space.md },
	fileLine: { flexDirection: "row", minHeight: 20 },
	fileLineAt: { backgroundColor: alpha(t.color.info, 0.14) },
	fileNumber: { ...t.type.code, fontSize: t.font.xs, width: 44, paddingEnd: t.space.sm, textAlign: "right", color: t.color.faint, fontVariant: ["tabular-nums"] },
	fileText: { ...t.type.code, flex: 1, minWidth: 0, paddingEnd: t.space.md, color: t.color.fg },
	hintBad: { color: t.color.danger },
	runBar: { gap: t.space.sm },
	runRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	grow: { flex: 1, minWidth: 0 },
	empty: { flex: 1, justifyContent: "center", padding: t.space.xl },
} as const))

export const WorkspaceScreen = Native.component({
	name: "WorkspaceScreen",
	props: Schema.Struct({ id: Schema.String, pane: Schema.optional(Pane), now: Schema.String }),
	model: Schema.Struct({
		busy: Schema.NullOr(Schema.String), sharing: Schema.optional(Schema.Boolean), organizing: Schema.optional(Schema.Boolean),
		/** the Pages pane's open tabs and the shown one */
		pageTabs: Schema.optional(Schema.Struct({ open: Schema.Array(Schema.String), current: Schema.String })),
		/** the queued messages a Stop in flight takes back */
		taking: Schema.optional(Schema.NullOr(Schema.String)),
		/** how many Stops gave messages back: each handover is new to the composer */
		stops: Schema.optional(Schema.Number),
		/** what the last Stop took back, for the composer until it's sent */
		returned: Schema.optional(Schema.NullOr(Schema.Struct({ id: Schema.String, text: Schema.String }))),
		/** the message a Send in flight carries, so a refused one goes back in the field */
		sending: Schema.optional(Schema.NullOr(Schema.String)),
		/** the terminal's tab: 0 is the agent's commands, 1 to 4 the person's */
		runTab: Schema.optional(Schema.Number),
		/** the changes tab shows the changed files, or the commits (checkpoints) that made them */
		changesView: Schema.optional(Schema.Literals(["files", "commits"])),
		previewOpen: Schema.optional(Schema.Boolean),
		/** the action picked for Run */
		runPick: Schema.optional(Schema.NullOr(Schema.String)),
		/** the model and effort the person picked for the next messages; the workspace's until then */
		agentChoice: Schema.optional(Schema.NullOr(Schema.Struct({ model: Schema.String, effort: Effort }))),
		/** the reader scrolled back from the chat's end */
		behind: Schema.optional(Schema.Boolean),
		/** how many times Jump to latest was pressed: each is a new scroll to the end */
		jumps: Schema.optional(Schema.Number),
		/** tool groups the person opened or folded, by key */
		groups: Schema.optional(Schema.Record(Schema.String, Schema.Boolean)),
		/** the changed file open over the review, and the line it opened at */
		file: Schema.optional(Schema.NullOr(Schema.Struct({ path: Schema.String, line: Schema.Number }))),
		/** the person's edit of it, until Commit; null while reading */
		fileDraft: Schema.optional(Schema.NullOr(Schema.String)),
		/** the chat the conversation shows; the first when left out */
		chat: Schema.optional(Schema.String),
		/** the open chat's name, while the person edits it */
		chatName: Schema.optional(Schema.NullOr(Schema.String)),
		/** find in the open chat: the words, the match shown (reading order), and a count of steps that scroll to it */
		find: Schema.optional(Schema.NullOr(Schema.Struct({ query: Schema.String, index: Schema.Number, token: Schema.Number }))),
		/** the long-press menu on a message */
		quoteMenu: Schema.optional(ContextMenuState),
		/** what the person quoted for the message they're writing, by chat */
		quotes: Schema.optional(Schema.Record(Schema.String, Schema.Array(Schema.String))),
		/** finished turns the person hadn't seen as the workspace opened */
		away: Schema.optional(Schema.Number),
		/** "Catch me up" on a chat, in a sheet: being written, ready or failed */
		catchUp: Schema.optional(Schema.NullOr(Schema.Struct({
			chat: Schema.String,
			state: Schema.Literals(["asking", "ready", "failed"]),
			whole: Schema.Boolean,
			summary: Schema.NullOr(CatchUp),
			reason: Schema.String,
		}))),
	}),
	message: WorkspaceScreenMessage,
	reads: { theme: themeSource },
	queries: { workspace: { query: GetWorkspace, args: ({ props }) => ({ id: props.id }) }, capabilities: { query: GetCapabilities, args: () => ({}) }, settings: { query: GetSettings, args: () => ({}) }, arrangement: { query: GetArrangement, args: () => ({}) }, actions: { query: GetRepoActions, args: ({ props }) => ({ id: props.id }) }, issues: { query: ListIssues, args: () => ({}) } },
}).make({
	init: ($) => $.set({ busy: null }).run(MarkSeen.make({ id: $.props.id })),
	subscriptions: ($) => [watchUnread($.props.id, AsyncResult.isSuccess($.queries.workspace) && $.queries.workspace.value.unread)],
	update: {
		PressedLink: ($, { url }) => $.run(Open.make({ url }).pipe(Command.asNoop)),
		ToggledShare: ($) => $.evolve({ sharing: $.model.sharing !== true }),
		PickedChat: ($, { chat }) => {
			if (chat === "new") {
				return $.model.busy === "OpenChat" ? $.model : $.evolve({ busy: "OpenChat" }).run(OpenPhoneChat.make({ id: $.props.id }).pipe(Command.match({
					onSuccess: (opened) => WorkspaceScreenMessage.OpenedChat({ chat: opened }),
					onFailure: (e) => WorkspaceScreenMessage.Failed({ reason: e._tag === "WorkspaceRefused" ? e.reason : "This workspace no longer exists." }),
				})))
			}
			if (chat === "rename") {
				const w = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value : undefined
				return w === undefined ? $.model : $.evolve({ chatName: chatOf(w, $.model.chat).title })
			}
			return $.evolve({ chat, chatName: null, behind: false, find: null })
		},
		// a new chat that starts with this one's turns up to `turn`
		PressedBranch: ($, { turn }) => $.model.busy === "OpenChat" ? $.model
			: $.evolve({ busy: "OpenChat" }).run(OpenPhoneChat.make({ id: $.props.id, from: { chat: $.model.chat ?? MAIN_CHAT, turn } }).pipe(Command.match({
				onSuccess: (opened) => WorkspaceScreenMessage.OpenedChat({ chat: opened }),
				onFailure: (e) => WorkspaceScreenMessage.Failed({ reason: e._tag === "WorkspaceRefused" ? e.reason : "This workspace no longer exists." }),
			}))),
		OpenedChat: ($, { chat }) => $.evolve({ busy: null, chat, chatName: null, behind: false }),
		EditedChatName: ($, { title }) => $.evolve({ chatName: title }),
		OpenedFind: ($) => $.evolve({ find: $.model.find ?? { query: "", index: 0, token: 0 } }),
		EditedFind: ($, { query }) => {
			const w = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value : undefined
			const total = w === undefined ? 0 : findMatches(findPartsOf(chatOf(w, $.model.chat)), query).length
			// a chat is read from its end: a search starts at the newest match
			return $.evolve({ find: { query, index: newestMatch(total), token: ($.model.find?.token ?? 0) + 1 } })
		},
		SteppedFind: ($, { by }) => {
			const w = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value : undefined
			const find = $.model.find ?? null
			if (w === undefined || find === null) return $.model
			const total = findMatches(findPartsOf(chatOf(w, $.model.chat)), find.query).length
			return $.evolve({ find: { ...find, index: stepMatch(find.index, by, total), token: find.token + 1 } })
		},
		ClosedFind: ($) => $.evolve({ find: null }),
		ChangedQuoteMenu: ($, { menu }) => $.evolve({ quoteMenu: menu }),
		PickedQuote: ($, { part }) => {
			const w = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value : undefined
			const words = part === null || w === undefined ? undefined : findPartsOf(chatOf(w, $.model.chat)).find((p) => p.id === part)?.text
			const chat = $.model.chat ?? MAIN_CHAT
			const added = addQuote($.model.quotes?.[chat] ?? [], words ?? "")
			const closed = $.evolve({ quoteMenu: contextMenuClosed, ...(added.refused ? {} : { quotes: { ...$.model.quotes, [chat]: added.quotes } }) })
			return added.refused ? closed.send(ToastProvider, showToast({ id: `quotes:${$.props.id}`, title: `A message quotes up to ${MAX_QUOTES} passages`, variant: "danger" })) : closed
		},
		PickedCopy: ($, { part }) => {
			const w = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value : undefined
			const words = part === null || w === undefined ? undefined : findPartsOf(chatOf(w, $.model.chat)).find((p) => p.id === part)?.text
			const closed = $.evolve({ quoteMenu: contextMenuClosed })
			return words === undefined ? closed : closed.run(CopyText.make({ text: words }).pipe(Command.map(() => Component.noop)))
		},
		PickedAgentChoice: ($, { model, effort }) => (Schema.is(Effort)(effort) ? $.evolve({ agentChoice: { model, effort } }) : $.model),
		RemovedQuote: ($, { index }) => {
			const chat = $.model.chat ?? MAIN_CHAT
			return $.evolve({ quotes: { ...$.model.quotes, [chat]: ($.model.quotes?.[chat] ?? []).filter((_, i) => i !== index) } })
		},
		PressedCatchUp: ($, { whole }) => {
			const w = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value : undefined
			if (w === undefined || $.model.catchUp?.state === "asking") return $.model
			const chat = chatOf(w, $.model.chat).id
			const finished = chatOf(w, chat).turns.filter((t) => t.state !== "running").length
			const away = chat === MAIN_CHAT ? ($.model.away ?? 0) : 0
			const all = whole || away === 0
			return $.evolve({ catchUp: { chat, state: "asking" as const, whole: all, summary: $.model.catchUp?.chat === chat ? $.model.catchUp.summary : null, reason: "" } })
				.run(CatchUpPhone.make({ id: $.props.id, chat, since: all ? 0 : Math.max(0, finished - away) }).pipe(Command.match({
					onSuccess: (catchUp) => WorkspaceScreenMessage.ReceivedCatchUp({ chat, catchUp }),
					onFailure: (e) => WorkspaceScreenMessage.FailedCatchUp({ chat, reason: e._tag === "WorkspaceRefused" ? e.reason : "This workspace no longer exists." }),
				})))
		},
		ReceivedCatchUp: ($, { chat, catchUp }) => ($.model.catchUp?.chat === chat ? $.evolve({ catchUp: { ...$.model.catchUp, state: "ready" as const, summary: catchUp, reason: "" } }) : $.model),
		FailedCatchUp: ($, { chat, reason }) => ($.model.catchUp?.chat === chat ? $.evolve({ catchUp: { ...$.model.catchUp, state: "failed" as const, reason } }) : $.model),
		ClosedCatchUp: ($) => $.evolve({ catchUp: null }),
		PickedChangesView: ($, { view }) => $.evolve({ changesView: view }),
		PickedRunTab: ($, { tab }) => $.evolve({ runTab: tab }),
		ToggledPreview: ($, { open }) => $.evolve({ previewOpen: open }),
		SharedFile: ($, { text }) => $.run(Share.make({ message: text }).pipe(Command.asNoop)),
		PickedRunAction: ($, { name }) => $.evolve({ runPick: name }),
		ToggledOrganize: ($) => $.evolve({ organizing: $.model.organizing !== true }),
		PickedOrganize: ($, pick) => {
			const change = organizeChange($.props.id, pick)
			return change === null ? $.model : $.run(Arrange.make({ change }).pipe(Command.match({
				onSuccess: () => Component.noop,
				onFailure: (e) => WorkspaceScreenMessage.Failed({ reason: e.reason }),
			})))
		},
		PickedPane: ($, { pane }) => $.run(Router.replace(StudioRoute, workspaceRoute($.props.id, pane === "chat" ? undefined : pane)).pipe(Command.asNoop)),
		Acted: ($, { action }) => {
			if ($.model.busy !== null && action._tag !== "Send" && action._tag !== "Stop" && action._tag !== "Unqueue" && action._tag !== "AddComment" && action._tag !== "DeleteComment" && action._tag !== "MarkViewed" && action._tag !== "Rate") return $.model
			const what = doneWords(action) ?? ""
			// a checkpoint's request is named by it, so its row shows the wait
			const busy = action._tag === "Restore" ? `restore:${action.checkpoint}` : action._tag === "Fork" ? `fork:${action.checkpoint}` : action._tag === "RerunCheck" ? `rerun:${action.check}` : action._tag === "AnswerPlan" ? (action.approve ? "approve" : "revise") : action._tag
			const w = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value : undefined
			// Stop drops the queue: what was waiting goes back in the field rather than vanishing
			const queued = action._tag === "Stop" && w !== undefined ? chatOf(w, action.chat).queued : []
			const taking = queued.length > 0 ? queued.join("\n\n") : $.model.taking ?? null
			// once sent, what a Stop gave back is gone from the field
			const returned = action._tag === "Send" ? null : $.model.returned ?? null
			const sending = action._tag === "Send" ? action.text : $.model.sending ?? null
			// the quotes went out with the message
			const quotes = action._tag === "Send" ? Object.fromEntries(Object.entries($.model.quotes ?? {}).filter(([chat]) => chat !== (action.chat ?? MAIN_CHAT))) : $.model.quotes ?? {}
			return $.evolve({ busy, taking, returned, sending, quotes }).run(ActOnWorkspace.make({ id: $.props.id, action }).pipe(Command.match({
				onSuccess: (opened) => WorkspaceScreenMessage.Succeeded({ what, opened }),
				onFailure: (e) => WorkspaceScreenMessage.Failed({ reason: e._tag === "WorkspaceRefused" ? e.reason : "This workspace no longer exists." }),
			})))
		},
		Succeeded: ($, { what, opened }) => {
			// a fork opens the workspace it started
			if (opened !== null) return $.evolve({ busy: null }).run(Router.push(StudioRoute, workspaceRoute(opened)).pipe(Command.asNoop))
			const taken = $.model.busy === "Stop" ? $.model.taking ?? null : null
			const done = taken === null ? $.evolve({ busy: null, sending: null, ...($.model.busy === "SaveFile" ? { fileDraft: null } : {}), ...($.model.busy === "RenameChat" ? { chatName: null } : {}) }) : $.evolve({ busy: null, taking: null, stops: ($.model.stops ?? 0) + 1, returned: { id: `stop-${($.model.stops ?? 0) + 1}`, text: taken } })
			return what === "" ? done : done.send(ToastProvider, showToast({ id: `done:${$.props.id}:${what}`, title: what, variant: "success" }))
		},
		Failed: ($, { reason }) => {
			// a refused message isn't lost: it goes back in the field to send once the agent is answered
			const back = $.model.busy === "Send" ? $.model.sending ?? null : null
			const stops = ($.model.stops ?? 0) + 1
			return $.evolve({ busy: null, sending: null, ...($.model.busy === "Stop" ? { taking: null } : {}), ...(back === null ? {} : { stops, returned: { id: `back-${stops}`, text: back } }) }).send(ToastProvider, showToast({ id: `failed:${$.props.id}`, title: "That didn't work", description: reason, variant: "danger" }))
		},
		PressedRetry: ($) => $.run(ReloadStudio.make()),
		// a workspace that opens unread has a turn the person hasn't seen: "Catch me up" starts there
		SawUnread: ($) => $.evolve({ away: $.model.away ?? 1 }).run(MarkSeen.make({ id: $.props.id })),
		PressedOpen: ($, { id }) => $.run(Router.push(StudioRoute, workspaceRoute(id)).pipe(Command.asNoop)),
		PressedRoutine: ($, { routine }) => $.run(Router.push(StudioRoute, StudioRoute.Routines({ search: { routine } })).pipe(Command.asNoop)),
		PressedPage: ($, { artifact }) => $.run(Router.push(StudioRoute, StudioRoute.Artifacts({ search: { artifact } })).pipe(Command.asNoop)),
		OpenedPage: ($, { name }) => $.evolve({ pageTabs: openArtifact($.model.pageTabs ?? noArtifactTabs, name) }).run(Router.replace(StudioRoute, workspaceRoute($.props.id, "pages")).pipe(Command.asNoop)),
		ShowedPageTab: ($, { name }) => $.evolve({ pageTabs: showArtifact($.model.pageTabs ?? noArtifactTabs, name) }),
		ClosedPageTab: ($, { name }) => $.evolve({ pageTabs: closeArtifact($.model.pageTabs ?? noArtifactTabs, name) }),
		PressedBack: ($) => $.run(Router.replace(StudioRoute, StudioRoute.Home()).pipe(Command.asNoop)),
		ScrolledChat: ($, { atEnd }) => ($.model.behind === !atEnd ? $.model : $.evolve({ behind: !atEnd })),
		PressedJump: ($) => $.evolve({ behind: false, jumps: ($.model.jumps ?? 0) + 1 }),
		ToggledGroup: ($, { group, open }) => $.evolve({ groups: { ...$.model.groups, [group]: open } }),
		OpenedFile: ($, { path, line }) => $.evolve({ file: { path, line }, fileDraft: null }),
		ClosedFile: ($) => $.evolve({ file: null, fileDraft: null }),
		EditedFile: ($, { text }) => $.evolve({ fileDraft: text }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.workspace
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the workspace", fill: true, retry: WorkspaceScreenMessage.PressedRetry(), copy: { WorkspaceNotFound: { sentence: "This workspace is gone.", nextStep: "It may have been archived elsewhere.", action: "Back to workspaces" } }, recover: { WorkspaceNotFound: WorkspaceScreenMessage.PressedBack() }, ready: () => null }),
			)
		}
		const w: Workspace = result.value
		const can = AsyncResult.isSuccess(h.queries.capabilities) ? h.queries.capabilities.value : null
		const arrangement = AsyncResult.getOrElse(h.queries.arrangement, () => emptyArrangement)
		// a teammate's workspace you can't change: read it, comment, open its link; the rest is theirs
		const locked = w.locked
		const mayChange = locked === undefined
		const canShare = can !== null && (mayChange ? can.share || can.policy : can.share && w.share != null)
		const pane = phonePane(h.props.pane)
		const act = (action: PhoneAction) => WorkspaceScreenMessage.Acted({ action })
		// a count doesn't fit four panes on a phone; the Changes pane lists the files
		const pages = pageTabs(w.artifacts ?? [])
		const panes = [
			{ value: "chat" as const, label: "Chat" }, { value: "changes" as const, label: "Changes" }, { value: "checks" as const, label: "Checks" }, { value: "terminal" as const, label: "Terminal" },
			...(pages.length > 0 ? [{ value: "pages" as const, label: "Pages" }] : []),
		]
		const pickedPane = (value: string) => WorkspaceScreenMessage.PickedPane({ pane: value === "changes" || value === "checks" || value === "terminal" || value === "pages" ? value : "chat" })
		const status = statusOf(w)
		const changed = fileStats(w)
		const pr = w.pullRequest
		// the chat the conversation shows: the first holds the branch, the gate and plans; another only answers
		const chats = chatsOf(w)
		const conv = chatOf(w, model.chat)
		const onMain = conv.id === MAIN_CHAT
		const inChat = onMain ? {} : { chat: conv.id }
		const waiting = onMain && (w.gate !== null || planWaiting(w))

		// the chat is rows on a VirtualList: a turn's prompt, each answer and tool group, and what
		// follows them, so thousands of tool calls build only the rows near the view
		// as the person left a group, which its row forgets when it scrolls away
		const openOf = (group: string) => {
			const open = model.groups?.[group]
			return open === undefined ? {} : { open }
		}
		// what people and the agent said opens Quote and Copy on a long press; the menu's area is set as the chat draws
		const quotable: { area: ContextMenuArea } = { area: (element) => element }
		// a setting an answer hands over, live
		const settingCard = (turn: string, setting: TurnSetting) => {
			const value = settingOf(w, setting)
			const locked = mayChange && !w.archived ? value.locked : "Only people who can change this workspace flip it."
			return SettingCard(h, {
				key: `${turn}:${setting}`, ...SETTING_WORDS[setting],
				control: { _tag: "Switch", on: value.on },
				save: model.busy === (setting === "autoFix" ? "SetAutoFix" : "SetAutoMerge") ? { _tag: "Saving" } : { _tag: "Idle" },
				...(locked === undefined ? {} : { locked }),
				onChange: (on) => act(setting === "autoFix" ? { _tag: "SetAutoFix", on: on === true } : { _tag: "SetAutoMerge", on: on === true }),
			})
		}
		const turnRows = (turn: Turn) => [
			row(`${turn.id}:prompt`, () => [quotable.area(h.view.style(s.prompt).prop("testID", `said-${turn.id}:prompt`), `${turn.id}:prompt`).children(
				turn.relay !== undefined && h.text.style({ ...s.relay, ...(turn.relay.source === "ci" ? s.relayCi : {}) }).children(relayWords(turn.relay)),
				h.text.style(s.promptText).children(turn.prompt),
				// someone else's words reach the agent quoted as data; the person can see exactly how
				turn.relay !== undefined && Disclosure(h, {
					key: "as-read", title: "As the agent reads it", testID: `as-read-${turn.id}`,
					open: model.groups?.[`${turn.id}:as-read`] === true,
					onOpenChange: (open) => WorkspaceScreenMessage.ToggledGroup({ group: `${turn.id}:as-read`, open }),
					children: h.text.style(s.asRead).prop("selectable", true).children(agentPrompt(turn)),
				}),
			)], true),
			...turn.items.map((item, i) => row(`${turn.id}:${item.id}`, () => item._tag === "Text"
				? [
					quotable.area(h.view.prop("testID", `said-${turn.id}:${item.id}`), `${turn.id}:${item.id}`).children(Prose(h, { key: `${turn.id}:${item.id}`, props: { text: item.body, size: "reading", ...(turn.state === "running" && !waiting && i === turn.items.length - 1 ? { streaming: true } : {}) } })),
					pullRequestLinksIn(item.body).length > 0 && PullRequestChips(h, { key: `${turn.id}:${item.id}:prs`, props: { text: item.body } }),
				]
				// item ids repeat across turns: the key names the turn too
				: [ToolCallGroup(h, {
					key: `${turn.id}:${item.id}`,
					props: { id: `${w.id}:${turn.id}:${item.id}`, calls: item.calls, ...openOf(`${turn.id}:${item.id}`) },
					onEmit: only({ Toggled: ({ open }) => WorkspaceScreenMessage.ToggledGroup({ group: `${turn.id}:${item.id}`, open }) }),
				})])),
			// what each subagent did, folded to one line; its calls are its own, not the turn's
			...(turn.tasks ?? []).filter((task) => task.kind === "subagent").map((task) => row(`${turn.id}:subagent:${task.id}`, () => [SubagentFold(h, { key: `${turn.id}:subagent:${task.id}`, props: { id: `${w.id}:${turn.id}`, task, now: h.props.now } })])),
			// the pages the agent made or revised in this turn
			...(turn.artifacts ?? []).map((page) => row(`${turn.id}:page:${page.name}`, () => [Button(h, {
				label: `${page.title} · v${page.version}`, size: "sm", emphasis: "outline", icon: Icon(h, "doc", 16),
				onPress: WorkspaceScreenMessage.OpenedPage({ name: page.name }), testID: `page-${page.name}`,
			})])),
			// a setting the answer hands over, live
			...(turn.setting === undefined ? [] : [((setting: TurnSetting) => row(`${turn.id}:setting`, () => [settingCard(turn.id, setting)]))(turn.setting)]),
			...(turn.plan === undefined ? [] : [row(`${turn.id}:plan`, () => [turn.plan !== undefined && PlanReview(h, {
				key: `${w.id}:${turn.id}:plan`,
				props: {
					id: `${w.id}:${turn.id}`,
					steps: turn.plan.steps,
					...(turn.plan.summary === undefined ? {} : { summary: turn.plan.summary }),
					state: turn.plan.state,
					can: onMain && turn === w.turns.at(-1) && mayChange ? ["answer"] : [],
					outcome: model.busy === "approve" || model.busy === "revise" ? { _tag: "Pending", request: model.busy } : null,
				},
				onEmit: only({
					RequestedApprove: () => act({ _tag: "AnswerPlan", approve: true }),
					RequestedRevise: ({ note }) => act({ _tag: "AnswerPlan", approve: false, note }),
				}),
			})])]),
			...(turn.state !== "running" && turnFiles(turn).length > 0 ? [row(`${turn.id}:changes`, () => [ChangeSummary(h, {
				key: `${turn.id}:changes`,
				props: { id: `${w.id}:${turn.id}`, files: turnFiles(turn) },
				onEmit: only({
					RequestedReview: () => WorkspaceScreenMessage.PickedPane({ pane: "changes" }),
					RequestedOpen: () => WorkspaceScreenMessage.PickedPane({ pane: "changes" }),
				}),
			})])] : []),
			// while the agent waits on an approval the card says so; a running clock would say it's still working
			...(turn.state === "running" && onMain && w.gate !== null ? [] : [row(`${turn.id}:footer`, () => [TurnFooter(h, {
				key: `${w.id}:${turn.id}`,
				elapsed: Math.max(0, Date.parse(turn.endedAt ?? h.props.now) - Date.parse(turn.startedAt)),
				at: turn.endedAt ?? undefined,
				state: turn.state,
				model: modelName(turn.model),
				...(turn.tokens > 0 ? { tokens: turn.tokens, cost: turn.cost } : {}),
				...(can?.feedback === true ? { rating: turn.feedback, rated: (rating: "up" | "down" | "none") => act({ _tag: "Rate", turn: turn.id, rating }) } : {}),
				...(answerOf(turn) === undefined || !mayChange || w.archived ? {} : { quoted: WorkspaceScreenMessage.PickedQuote({ part: `${turn.id}:${answerOf(turn)!.id}` }) }),
				...(can?.chats === true && mayChange && !w.archived ? { branched: WorkspaceScreenMessage.PressedBranch({ turn: turn.id }) } : {}),
			})])]),
		]

		const gate = w.gate
		const rows = [
			...(onMain && w.turns.length === 0 && w.setup.length > 0 ? [row("setup", () => [
				h.text.style(s.section).prop("role", "heading").children("Setting up"),
				...w.setup.map((step, i) => h.text.key(`setup-${i}`).style(s.line).children(`${step.state === "done" ? "✓" : step.state === "failed" ? "✕" : "…"} ${step.command}`)),
			])] : []),
			...conv.turns.flatMap(turnRows),
			...(gate === null || !onMain ? [] : [row(`gate-${gate.id}`, () => [h.view.prop("testID", "gate").children(Approval(h, {
				key: `${w.id}:${gate.id}`,
				props: {
					id: `${w.id}:${gate.id}`, title: gate.title, tool: "shell.run", actor: { id: "agent", name: "Agent", kind: "agent" },
					fields: [{ label: "Command", value: gate.command, kind: "code" }, { label: "Why", value: gate.reason }],
					digest: `${w.id}:${gate.id}:${gate.command}`,
					choices: [{ id: "approve", label: "Run it", primary: true }, { id: "deny", label: "Don’t run", dismiss: true }],
					can: mayChange ? ["answer"] : [], ...(locked === undefined ? {} : { whoMayAnswer: locked }), state: { _tag: "Pending" },
					outcome: model.busy === "AnswerGate" ? { _tag: "Pending", request: `${w.id}:${gate.id}` } : null,
				},
				onEmit: only({ RequestedPick: ({ choice }) => act({ _tag: "AnswerGate", approve: choice === "approve" }) }),
			}))], true)]),
			// a queued message waits for the turn to end; removing it drops it before the agent reads it
			...conv.queued.map((text, i) => row(`q-${i}:${text}`, () => [h.view.style(s.queuedRow).children(
				h.text.style(s.queued).children(`Queued: ${text}`),
				can?.unqueue === true && mayChange && Button(h, {
					label: `Remove from queue: ${text}`, iconOnly: true, emphasis: "ghost", size: "sm",
					icon: Icon(h, "close", { size: 14, color: themeOf(h).color.muted }), onPress: act({ _tag: "Unqueue", text, ...inChat }),
				}),
			)])),
		]
		// sending (a new turn or a queued message) and Jump to latest each scroll to the end once; the
		// list follows what streams in while the reader is there, and holds their row when they aren't
		const latest = `${conv.id}:${conv.turns.at(-1)?.id ?? ""}:${conv.queued.length}:${model.jumps ?? 0}`
		// find in the open chat: the list goes to the row that holds the match shown, and marks it
		const find = model.find ?? null
		const matches = find === null ? [] : findMatches(findPartsOf(conv), find.query)
		const shownIndex = Math.min(find?.index ?? 0, Math.max(0, matches.length - 1))
		const shown = matches[shownIndex]
		const chat = [
			find !== null && h.view.key("find").children(FindBar(h, {
				query: find.query, index: shownIndex, total: matches.length,
				edited: (query) => WorkspaceScreenMessage.EditedFind({ query }),
				stepped: (by) => WorkspaceScreenMessage.SteppedFind({ by }),
				closed: () => WorkspaceScreenMessage.ClosedFind(),
			})),
			ContextMenu(h, {
				key: "quote-menu",
				state: model.quoteMenu ?? contextMenuClosed,
				onStateChange: (menu) => WorkspaceScreenMessage.ChangedQuoteMenu({ menu }),
				entries: [
					...(mayChange && !w.archived ? [{ _tag: "Item" as const, value: "quote", label: "Quote", description: "Put it in your next message" }] : []),
					{ _tag: "Item" as const, value: "copy", label: "Copy text" },
				],
				onSelect: (event, part) => event._tag !== "RequestedPick" ? undefined : event.value === "quote" ? WorkspaceScreenMessage.PickedQuote({ part }) : WorkspaceScreenMessage.PickedCopy({ part }),
				fill: true,
				view: (area) => {
					quotable.area = area
					return h.view.key(`chat-${w.id}`).style(s.body).children(
				VirtualList(h, {
					key: `chat-${w.id}`,
					props: {
						keys: rows.map((r) => r.key), itemSize: 120, initialCount: 12, overscan: 4, followEnd: shown === undefined,
						scrollTo: shown === undefined || find === null ? { target: { _tag: "End" }, id: latest } : { target: { _tag: "Key", key: shown.part }, align: "center", id: `find:${find.token}` },
					},
					onEmit: { Scrolled: ({ atEnd }) => WorkspaceScreenMessage.ScrolledChat({ atEnd }) },
					view: (v) => v.list(h.scroll.style(s.body).contentContainerStyle(s.chat).keyboardShouldPersistTaps("handled").prop("accessibilityLabel", "Chat with the agent")).children(
						v.items.map((index) => {
							const r = rows[index]!
							const lead = r.first && index > 0
							const row = r.key === shown?.part ? h.view.key(r.key).style(lead ? s.rowFirstFound : s.rowFound).prop("testID", "find-shown") : h.view.key(r.key).style(lead ? s.rowFirst : s.row)
							return v.item({ element: row, index }).children(...r.draw())
						}),
					),
				}),
				model.behind === true && JumpToLatest(h, WorkspaceScreenMessage.PressedJump()),
			)
				},
			}),
			h.view.key("composer").style(s.composer).children(
				// what the latest turn left running: one line that opens, each task's output under its row
				(conv.turns.at(-1)?.tasks ?? []).length > 0 && BackgroundTasks(h, {
					key: `tasks-${w.id}`,
					props: {
						id: w.id, tasks: conv.turns.at(-1)?.tasks ?? [], now: h.props.now,
						can: mayChange && chatRunning(conv) ? ["stop"] : [],
						outcome: model.busy === "Stop" ? { _tag: "Pending", request: "stop" } : null,
					},
					onEmit: only({ RequestedStop: () => act({ _tag: "Stop", ...inChat }) }),
				}),
				Composer(h, {
				key: `composer-${w.id}-${conv.id}`,
				props: {
					label: "Message the agent",
					...(model.returned == null ? {} : { returned: model.returned }),
					history: sentIn(conv),
					quotes: model.quotes?.[conv.id] ?? [],
					placeholder: locked !== undefined ? "Read only" : waiting ? "Answer the agent above first" : chatRunning(conv) ? "Queue a follow-up" : onMain ? "Ask for a change" : "Ask a side question",
					// while the agent works, a message waits its turn: the button says Queue
					busy: chatRunning(conv),
					running: chatRunning(conv) && mayChange,
					disabledReason: locked ?? null,
					// a side chat only reads and answers
					modes: conv.mode === "ask" ? [{ id: "ask", label: "Ask" }] : [{ id: "code", label: "Code" }, { id: "plan", label: "Plan" }, { id: "ask", label: "Ask" }],
				},
				onEmit: only({
					RequestedSend: ({ text, mode }) => act({ _tag: "Send", text, mode: conv.mode ?? (mode === "ask" || mode === "plan" ? mode : "code"), model: model.agentChoice?.model ?? w.model, effort: model.agentChoice?.effort ?? w.effort, ...inChat }),
					RequestedStop: () => act({ _tag: "Stop", ...inChat }),
					RequestedRemoveQuote: ({ index }) => WorkspaceScreenMessage.RemovedQuote({ index }),
				}),
				// the model and effort the next message runs on; the agent and fast mode were set when it started
				slots: { tools: mayChange && AgentPicker(h, {
					key: "agent-picker",
					models: models.map((m) => ({ id: m.id, name: m.name, ...(m.efforts === undefined ? {} : { efforts: m.efforts }) })),
					value: { harness: w.harness ?? "", model: model.agentChoice?.model ?? w.model, effort: tuned(models, model.agentChoice?.model ?? w.model, model.agentChoice?.effort ?? w.effort, false).effort, fast: false },
					onChange: (c) => WorkspaceScreenMessage.PickedAgentChoice({ model: c.model, effort: c.effort }),
				}) },
			})),
		]

		const files = changedFiles(w)
		// past a screenful of files the review scrolls itself and draws the files near the view; what
		// usually follows it comes first, so it isn't stranded below hundreds of files
		const many = files.length > MANY_FILES
		const review = (scroll: boolean) => DiffReview(h, {
				key: `review-${w.id}`,
				props: {
					id: w.id, label: `Changes on ${w.branch}`, scroll,
					files: files.map((f) => ({ path: f.path, before: f.before ?? "", after: f.after, ...(f.before === null ? { status: "added" as const } : {}) })),
					// on a teammate's locked workspace you comment for its owner to send
					// viewed marks are the reader's own, so they work on any workspace they can read
					comments: w.comments, can: [...(w.archived || pr?.state === "merged" ? ["view" as const] : mayChange ? ["comment" as const, "send" as const, "view" as const] : ["comment" as const, "view" as const]), "copy" as const, "open" as const],
					viewed: viewedStates(w.viewed ?? {}, files),
					outcome: model.busy === "SendReview" ? { _tag: "Pending", request: "send" } : null,
					sendLabel: running(w) ? "Send when the agent is done" : "Send to agent",
				},
				onEmit: only({
					RequestedAddComment: ({ path, side, line, body }) => act({ _tag: "AddComment", path, side, line, body }),
					RequestedDeleteComment: ({ comment }) => act({ _tag: "DeleteComment", comment }),
					RequestedSend: () => act({ _tag: "SendReview" }),
					RequestedViewed: ({ path, viewed }) => act({ _tag: "MarkViewed", path, viewed }),
					RequestedOpen: ({ path, line }) => WorkspaceScreenMessage.OpenedFile({ path, line }),
				}),
			})
		// a changed file, read from where its change starts; edited and committed when the agent isn't working
		const openFile = model.file ?? null
		const opened = openFile === null ? undefined : files.find((f) => f.path === openFile.path)
		const fileView = (file: (typeof files)[number], at: number) => {
			const draft = model.fileDraft ?? null
			const why = can?.editFiles !== true ? null
				: w.archived || pr?.state === "merged" ? "This workspace is closed, so its files can't be changed."
					: !mayChange ? (locked ?? "Only its owner can change it.")
						: running(w) ? "The agent is working. Stop it or wait to edit." : null
			const editable = can?.editFiles === true && why === null
			const lines = file.after.split("\n")
			return h.view.key(`file-${file.path}`).style(s.body).children(
				h.view.style(s.fileBar).children(
					Button(h, { label: "Changes", size: "sm", emphasis: "ghost", icon: Icon(h, "back", { size: 16, color: themeOf(h).color.fg }), onPress: WorkspaceScreenMessage.ClosedFile(), testID: "file-back" }),
					h.text.style(s.filePath).prop("numberOfLines", 1).prop("ellipsizeMode", "head").children(file.path),
					// a phone saves a file through the share sheet: Files, Mail, AirDrop
					draft === null && Button(h, { label: "Share", size: "sm", emphasis: "ghost", onPress: WorkspaceScreenMessage.SharedFile({ text: file.after }), testID: "file-share" }),
					draft === null
						? editable && Button(h, { label: "Edit", size: "sm", emphasis: "outline", onPress: WorkspaceScreenMessage.EditedFile({ text: file.after }), testID: "file-edit" })
						: Button(h, { label: "Cancel", size: "sm", emphasis: "ghost", onPress: WorkspaceScreenMessage.EditedFile({ text: null }) }),
					draft !== null && Button(h, {
						label: "Commit", size: "sm", tone: "accent", busy: model.busy === "SaveFile", busyLabel: "Committing…", disabled: draft === file.after,
						onPress: act({ _tag: "SaveFile", path: file.path, text: draft, base: textFingerprint(file.after) }), testID: "file-commit",
					}),
				),
				why !== null && draft === null && h.text.style({ ...s.hint, ...s.fileNote }).children(why),
				draft !== null
					? h.scroll.style(s.body).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
						TextField(h, { key: "file-text", label: `Contents of ${file.path}`, hideLabel: true, value: draft, multiline: true, onChange: (text) => WorkspaceScreenMessage.EditedFile({ text }), testID: "file-text" }),
					)
					: h.scroll.style(s.body).contentContainerStyle(s.fileLines).prop("contentOffset", { x: 0, y: Math.max(0, (at - 4) * 20) }).children(
						...lines.map((text, i) => h.view.key(`l${i}`).style({ ...s.fileLine, ...(i + 1 === at ? s.fileLineAt : {}) }).prop("accessible", true)
							.prop("accessibilityLabel", `Line ${i + 1}: ${text}`).children(
								h.text.style(s.fileNumber).children(String(i + 1)),
								h.text.style(s.fileText).prop("selectable", true).children(text === "" ? " " : text),
							)),
					),
			)
		}
		const after = [
			locked !== undefined && changed.length > 0 && h.text.style(s.hint).children(locked),
			mayChange && h.view.style(s.actions).children(
				pr === null && changed.length > 0 && Button(h, { label: "Create pull request", tone: "accent", busy: model.busy === "CreatePullRequest", onPress: act({ _tag: "CreatePullRequest" }) }),
				w.behind > 0 && Button(h, { label: `Update from ${w.base}`, emphasis: "outline", busy: model.busy === "UpdateBranch", onPress: act({ _tag: "UpdateBranch" }) }),
			),
		]
		const changesView = model.changesView ?? "files"
		const toolbar = changed.length > 0 && ChangesToolbar(h, {
			view: changesView, files: changed.length, commits: (w.checkpoints ?? []).filter((c) => c.turn > 0).length,
			...sumChanges(changed), onView: (view) => WorkspaceScreenMessage.PickedChangesView({ view }), testID: "changes-toolbar",
		})
		// the commits behind the change: a checkpoint after each turn
		const commits = h.view.key("checkpoints").style(s.turn).children(
				Checkpoints(h, {
					key: `checkpoints-${w.id}`,
					props: {
						id: w.id, checkpoints: w.checkpoints ?? [], current: w.checkpoint ?? null, dirty: w.dirty === true,
						// forking starts a workspace of your own, so it stays open on a teammate's
						can: w.archived ? [] : mayChange ? ["restore", "fork"] : ["fork"],
						...(running(w) || w.gate !== null ? { blocked: "The agent is working. Stop it to restore or fork." } : {}),
						outcome: model.busy !== null && (model.busy.startsWith("restore:") || model.busy.startsWith("fork:")) ? { _tag: "Pending", request: model.busy } : null,
					},
					onEmit: only({
						RequestedRestore: ({ checkpoint }) => act({ _tag: "Restore", checkpoint }),
						RequestedFork: ({ checkpoint }) => act({ _tag: "Fork", checkpoint }),
					}),
				}),
			)
		const changes = opened !== undefined && openFile !== null ? fileView(opened, openFile.line)
			: changesView === "commits" && changed.length > 0 ? h.scroll.key("commits").style(s.body).contentContainerStyle(s.content).children(toolbar, commits)
			: many
			? h.view.key("changes").style(s.body).children(
				h.view.style({ ...s.content, paddingBottom: 0 }).children(toolbar, ...after),
				h.view.style({ ...s.content, flex: 1, paddingTop: 0 }).children(review(true)),
			)
			: h.scroll.key("changes").style(s.body).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
				toolbar,
				changed.length === 0 ? EmptyState(h, { title: "No changes yet", hint: "Files the agent changes show here." }) : review(false),
				...after,
			)

		const summary = pr === null ? null : checksSummary(pr.checks)
		const issues = AsyncResult.isSuccess(h.queries.issues) ? h.queries.issues.value : null
		const checks = h.scroll.key("checks").style(s.body).contentContainerStyle(s.content).children(
			pr === null
				? EmptyState(h, {
						title: "No pull request yet",
						hint: changed.length === 0 ? "Once the agent changes files, open one to run the checks." : "Open one to run the checks.",
						...(changed.length > 0 && mayChange ? { actions: Button(h, { label: "Create pull request", tone: "accent", busy: model.busy === "CreatePullRequest", onPress: act({ _tag: "CreatePullRequest" }) }) } : {}),
					})
				: h.view.style(s.turn).children(
						PullRequestOverview(h, {
							key: `overview-${w.id}`, pullRequest: overviewOf(w, pr, me.name, issues !== null), testID: "pull-request-overview",
							onOpenLink: (url: string) => WorkspaceScreenMessage.PressedLink({ url }),
							...(issues !== null && mayChange && (pr.state === "open" || pr.state === "draft") ? {
								issues, onLinkIssue: (key: string) => act({ _tag: "LinkIssue", key }), onWriteIssue: act({ _tag: "WriteIssue" }), onUnlinkIssue: act({ _tag: "LinkIssue", key: null }),
							} : {}),
						}),
						(pr.state === "open" || pr.state === "draft") && MergeDetails(h, {
							key: `merge-${w.id}`,
							props: {
								repo: w.repo, base: w.base, branch: w.branch, movingTo: pr.movingTo ?? null, refused: pr.baseRefused ?? null, message: pr.commitMessage ?? null,
								canChangeBase: can?.changeBase === true && mayChange, canEditMessage: can?.commitMessage === true && mayChange, saving: model.busy === "EditCommitMessage",
							},
							onEmit: {
								RequestedBase: ({ base }) => act({ _tag: "ChangeBase", base }),
								RequestedMessage: ({ message }) => act({ _tag: "EditCommitMessage", message }),
							},
						}),
						Checks(h, {
							key: `checks-${w.id}`,
							props: {
								id: w.id, checks: pr.checks, autoFix: pr.autoFix, autoMerge: pr.autoMerge, can: pr.state === "open" && mayChange ? ["rerun", "auto"] : [], label: `Checks on #${pr.number}`,
								outcome: model.busy?.startsWith("rerun:") === true ? { _tag: "Pending", request: model.busy } : null,
							},
							onEmit: only({
								RequestedRerun: ({ check }) => act({ _tag: "RerunCheck", check }),
								RequestedAutoFix: ({ on }) => act({ _tag: "SetAutoFix", on }),
								RequestedAutoMerge: ({ on }) => act({ _tag: "SetAutoMerge", on }),
							}),
						}),
						locked !== undefined && pr.state === "open" && h.text.style(s.hint).children(locked),
						mayChange && h.view.style(s.actions).children(
							summary?.state === "failed" && Button(h, { label: "Fix failing checks", tone: "accent", busy: model.busy === "FixChecks", onPress: act({ _tag: "FixChecks" }) }),
							status === "ready" && Button(h, { label: "Merge", tone: "accent", busy: model.busy === "Merge", onPress: act({ _tag: "Merge" }) }),
						),
					),
		)

		// the log is its own scroll, so a long one draws only the lines in view
		const repoActions = AsyncResult.isSuccess(h.queries.actions) ? h.queries.actions.value : { actions: [] }
		const runTab = model.runTab ?? 0
		const tabRun = (w.runs ?? []).find((r) => r.tab === runTab)
		const runAction = actionToRun(repoActions.actions, repoActions.fallback, model.runPick ?? null)
		const canRun = mayChange && !w.archived && runAction !== undefined
		const runLive = liveRun(tabRun)
		const runBar = repoActions.actions.length > 0 && h.view.key("run-bar").style(s.runBar).children(
			SegmentedControl(h, {
				key: "run-tabs", value: String(runTab), label: "Terminal", fullWidth: true,
				options: [{ value: "0", label: "Agent" }, ...RUN_TABS.map((t) => {
					const r = (w.runs ?? []).find((x) => x.tab === t)
					return { value: String(t), label: liveRun(r) ? `${t} •` : String(t) }
				})],
				onChange: (value) => WorkspaceScreenMessage.PickedRunTab({ tab: Number(value) }),
			}),
			runTab !== 0 && canRun && h.view.style(s.runRow).children(
				Menu(h, {
					key: "run-action",
					props: {
						label: `Action, ${runLive && tabRun !== undefined ? tabRun.action : runAction.name}`, title: "Action", emphasis: "outline", size: "sm", disabled: runLive,
						entries: [{ _tag: "Radio", group: "action", label: "Action", value: runLive && tabRun !== undefined ? tabRun.action : runAction.name, options: repoActions.actions.map((a) => ({ value: a.name, label: a.name, description: a.port === undefined ? a.command : `${a.command} · port ${a.port}` })) }],
					},
					onEmit: only({ RequestedPickRadio: ({ value }) => WorkspaceScreenMessage.PickedRunAction({ name: value }) }),
				}),
				h.view.style(s.grow).children(tabRun === undefined ? null : h.text.style({ ...s.hint, ...(tabRun.stage === "failed" ? s.hintBad : {}) }).prop("numberOfLines", 1).children(`${tabRun.action}: ${stageWords(tabRun)}`)),
				servedUrl(tabRun) !== null && w.preview !== null && Button(h, { label: "Preview", size: "sm", emphasis: "ghost", onPress: WorkspaceScreenMessage.ToggledPreview({ open: true }), testID: "run-preview" }),
				runLive
					? Button(h, { label: "Stop", size: "sm", emphasis: "outline", tone: "danger", busy: model.busy === "StopRun", onPress: act({ _tag: "StopRun", tab: runTab }), testID: "run-stop" })
					: Button(h, { label: `Run ${runAction.name}`, size: "sm", tone: "accent", busy: model.busy === "RunAction", onPress: act({ _tag: "RunAction", tab: runTab, action: runAction.name }), testID: "run" }),
			),
		)
		// what the agent made, each opened in a tab of its own; a phone reads a page's words
		const pagesPane = h.view.key("pages").style({ ...s.body, paddingTop: themeOf(h).space.md }).children(ArtifactTabs(h, {
			made: pages, state: model.pageTabs ?? noArtifactTabs,
			onOpen: (name) => WorkspaceScreenMessage.OpenedPage({ name }),
			onShow: (name) => WorkspaceScreenMessage.ShowedPageTab({ name }),
			onClose: (name) => WorkspaceScreenMessage.ClosedPageTab({ name }),
			empty: { title: "No pages yet", hint: "Reports and prototypes the agent writes show here." },
			body: (page) => {
				const latest = (w.artifacts ?? []).find((a) => a.name === page.id)?.versions.at(-1)
				return h.scroll.key(`page:${page.id}`).contentContainerStyle(s.content).children(
					Button(h, { label: "Share and comment", size: "sm", emphasis: "ghost", onPress: WorkspaceScreenMessage.PressedPage({ artifact: `${w.id}/${page.id}` }), testID: `page-share-${page.id}` }),
					latest !== undefined && Prose(h, { key: `page-body-${page.id}-${latest.version}`, props: { text: pageText(latest.html) } }),
				)
			},
		}))
		const terminal = h.view.key("terminal").style({ ...s.body, ...s.content }).children(
			runBar,
			runTab === 0
				? Terminal(h, { label: "Agent's commands", entries: w.terminal, streaming: running(w), scroll: true, empty: { title: "Nothing run yet", hint: "Commands the agent runs show here." } })
				: Terminal(h, {
					label: `Terminal ${runTab}`, entries: tabRun === undefined ? [] : [runEntry(tabRun)], streaming: runLive, scroll: true,
					empty: { title: `Terminal ${runTab} is free`, hint: canRun ? `Press Run to start ${runAction.name}.` : "Only people who can change this workspace run actions." },
				}),
			runTab === 0 && w.terminal.length > 0 && h.text.style(s.hint).children("What the agent ran, with its output."),
		)

		const away = onMain ? (model.away ?? 0) : 0
		const finishedCount = conv.turns.filter((t) => t.state !== "running").length
		const card = model.catchUp != null && model.catchUp.chat === conv.id ? model.catchUp : null
		const newer = card?.summary == null ? 0 : newSince(conv.turns, card.summary.through)
		// "Catch me up" reads in a sheet over the chat: what the agent wrote, how much it covers, and Update once more has finished
		// what a server serves, as the agent last saw it: the page, its address, and the run behind it
		const previewSheet = Sheet(h, {
			key: "preview",
			open: model.previewOpen === true && w.preview !== null,
			title: w.preview?.title ?? "Preview",
			onOpenChange: (open) => WorkspaceScreenMessage.ToggledPreview({ open }),
			children: w.preview === null ? [] : [
				h.text.style(s.hint).prop("selectable", true).prop("testID", "preview-url").children(w.preview.url),
				Image(h, { source: { uri: w.preview.image }, resizeMode: "contain" }).style(s.previewImage).prop("accessibilityLabel", `${w.preview.title} on ${w.preview.url}`).prop("accessible", true).prop("role", "img"),
			],
		})
		const catchUpSheet = Sheet(h, {
			key: "catch-up",
			open: card !== null,
			title: card?.whole === false ? "Caught up on what’s new" : "Caught up",
			onOpenChange: (open) => (open ? undefined : WorkspaceScreenMessage.ClosedCatchUp()),
			children: card === null ? [] : [
				card.state === "asking" && card.summary === null && h.text.style(s.hint).prop("accessibilityLiveRegion", "polite").children("Reading the chat…"),
				card.state === "failed" && h.view.style(s.catchUpFailed).children(
					h.text.style(s.catchUpReason).prop("role", "alert").children(card.reason === "" ? "The summary wasn’t written." : card.reason),
					Button(h, { label: "Try again", size: "sm", emphasis: "outline", onPress: WorkspaceScreenMessage.PressedCatchUp({ whole: card.whole }) }),
				),
				card.summary !== null && card.state !== "failed" && h.view.style(card.state === "asking" ? s.catchUpStale : s.catchUpBody).prop("testID", "catch-up-summary").children(
					Prose(h, { key: "catch-up-summary", props: { text: card.summary.summary } }),
					h.text.style(s.hint).children(`${catchUpScope(card.summary)}${newer > 0 ? ` ${formatCount(newer, "newer turn")} since.` : ""} Written by an agent; it can be wrong.`),
					newer > 0 && card.state === "ready" && Button(h, { label: "Update", size: "sm", emphasis: "outline", onPress: WorkspaceScreenMessage.PressedCatchUp({ whole: card.whole }) }),
				),
			],
		})

		const ceiling = AsyncResult.getOrElse(h.queries.settings, () => undefined)?.repos.find((r) => r.repo === w.repo)?.permission ?? "accept_edits"
		const actions: Array<MenuEntry> = [
			...(pane === "chat" && conv.turns.length > 0 ? [{ _tag: "Item" as const, value: "find", label: "Find in chat" }] : []),
			...(pane === "chat" && can?.catchUp === true && mayCatchUp(conv.turns, away) ? [{ _tag: "Item" as const, value: "catch-up", label: away > 0 ? "Catch me up on what’s new" : "Catch me up", description: "A short summary of this chat, by an agent" }] : []),
			...(pane === "chat" && can?.catchUp === true && away > 0 && finishedCount > away ? [{ _tag: "Item" as const, value: "catch-up-all", label: "Catch me up on the whole chat" }] : []),
			...(can?.arrange === true ? [{ _tag: "Item" as const, value: "organize", label: model.organizing === true ? "Done organizing" : "Organize", description: "Pin it, file it, give it a status" }] : []),
			...(canShare ? [{ _tag: "Item" as const, value: "share", label: w.share != null ? "Shared link" : "Share", description: "A read-only link, and who can change it" }] : []),
			// what the agent may do alone, for this workspace only: the repository's mode or tighter
			...(mayChange && !w.archived ? [{ _tag: "Submenu" as const, value: "permissions", label: "Permissions", entries: [{ _tag: "Radio" as const, group: "permission", value: modeIn(ceiling, w.permission), options: modesUnder(ceiling).map((p) => ({ value: p.value, label: p.label, description: p.hint })) }] }] : []),
			...(mayChange && !(w.archived && can?.reopen === true) ? [{ _tag: "Item" as const, value: "archive", label: w.archived ? "Restore" : "Archive" }] : []),
			...(mayChange && w.archived && can?.reopen === true && w.reopenedAs === undefined ? [{ _tag: "Item" as const, value: "reopen", label: "Reopen", description: "Continue on its branch in a new workspace" }] : []),
		]

		// the chats in this worktree: pick one, start another, name a side chat
		const chatMenu: Array<MenuEntry> = [
			...(chats.length > 1 ? [{ _tag: "Radio" as const, group: "chat", label: "Chats", value: conv.id, options: chats.map((c) => ({ value: c.id, label: chatRunning(c) ? `${c.title} •` : c.title })) }] : []),
			...(can?.chats === true && mayChange && !w.archived ? [{ _tag: "Item" as const, value: "new", label: "New chat", description: "Another agent in this worktree, for a side question" }] : []),
			...(!onMain && can?.renameChats === true && mayChange && !w.archived ? [{ _tag: "Item" as const, value: "rename", label: "Rename chat" }] : []),
		]
		const naming = model.chatName ?? null

		// the composer rises above the keyboard, so what's typed stays in sight
		return KeyboardAvoidingView(h, {
			props: { behavior: "padding" },
			view: (avoiding) => avoiding.root(h.view.style(s.screen).prop("testID", `workspace-screen-${w.id}`)).children(
				h.view.style({ ...s.head, ...(themeOf(h).os === "android" ? s.headTabs : {}) }).children(
					h.view.style(s.meta).children(
						// as on its row in the list, a workspace whose agent rests shows no badge; the badge keeps
						// to the top of a column, so here a view centers it on the row
						status !== "idle" && h.view.children(StatusBadge(h, { tone: statusTone(status), label: statusWords[status] })),
						h.text.style(s.branch).prop("numberOfLines", 1).children([w.owner, w.branch, harnesses.length > 1 ? harnessOf(w)?.name : undefined].filter((x) => x !== undefined && x !== "").join(" · ")),
						pane === "chat" && chatMenu.length > 0 && Menu(h, {
							key: `chats:${w.id}`,
							props: { label: conv.title, title: "Chats", emphasis: "ghost", size: "sm", disabled: model.busy === "OpenChat", entries: chatMenu },
							onEmit: only({
								RequestedPick: ({ value }) => WorkspaceScreenMessage.PickedChat({ chat: value }),
								RequestedPickRadio: ({ value }) => WorkspaceScreenMessage.PickedChat({ chat: value }),
							}),
						}),
						// the branch keeps the row; what's done to the workspace waits behind one button
						actions.length > 0 && Menu(h, {
							key: `actions:${w.id}`,
							props: { label: "Workspace actions", title: w.title, iconOnly: true, icon: "more", emphasis: "ghost", size: "sm", entries: actions },
							onEmit: only({ RequestedPickRadio: ({ value }) => { const mode = modesUnder(ceiling).find((m) => m.value === value)?.value; return mode === undefined ? undefined : act({ _tag: "Hold", permission: mode }) }, RequestedPick: ({ value }) => value === "find" ? WorkspaceScreenMessage.OpenedFind() : value === "catch-up" || value === "catch-up-all" ? WorkspaceScreenMessage.PressedCatchUp({ whole: value === "catch-up-all" }) : value === "organize" ? WorkspaceScreenMessage.ToggledOrganize() : value === "share" ? WorkspaceScreenMessage.ToggledShare() : value === "archive" ? act({ _tag: "Archive", archived: !w.archived }) : value === "reopen" ? act({ _tag: "Reopen" }) : undefined }),
						}),
					),
					// a routine's run says which, and opens it
					w.routine !== undefined && Pressable(h, { onPress: WorkspaceScreenMessage.PressedRoutine({ routine: w.routine.id }), props: { ...pressFeedback(s.routinePressed) } })
						.key("routine").style(s.routine).prop("role", "link").prop("accessibilityLabel", startedByWords(w.routine)).prop("testID", "started-by-routine")
						.children(
							Icon(h, "clock", { size: 14, color: themeOf(h).color.muted }),
							h.text.style(s.routineText).prop("numberOfLines", 1).children(startedByWords(w.routine)),
							Icon(h, "forward", { size: 12, color: themeOf(h).color.faint }),
						),
					naming !== null && !onMain && h.view.key("chat-name").style(s.organize).children(
						TextField(h, { key: `chat-name:${conv.id}`, label: "Chat name", value: naming, autoFocus: true, returnKey: "done", onSubmit: act({ _tag: "RenameChat", chat: conv.id, title: naming }), onChange: (title) => WorkspaceScreenMessage.EditedChatName({ title }), testID: "chat-name" }),
						h.view.style(s.actions).children(
							Button(h, { label: "Save", size: "sm", tone: "accent", busy: model.busy === "RenameChat", disabled: naming.trim() === "" || naming.trim() === conv.title, onPress: act({ _tag: "RenameChat", chat: conv.id, title: naming }), testID: "chat-name-save" }),
							Button(h, { label: "Cancel", size: "sm", emphasis: "ghost", onPress: WorkspaceScreenMessage.EditedChatName({ title: null }) }),
						),
					),
					// an archived workspace reads as it ended; a reopened one links to where the work went on, and back
					w.archived && h.view.key("archived").style(s.notice).children(
						h.text.style(s.small).children("Archived and read-only. Its conversation and changes stay as they ended."),
						w.reopenedAs !== undefined && Button(h, { label: "Open the reopened workspace", size: "sm", emphasis: "outline", onPress: WorkspaceScreenMessage.PressedOpen({ id: w.reopenedAs }) }),
						mayChange && can?.reopen === true && w.reopenedAs === undefined && Button(h, { label: "Reopen", size: "sm", tone: "accent", busy: model.busy === "Reopen", onPress: act({ _tag: "Reopen" }), testID: "reopen" }),
					),
					!w.archived && w.reopenedFrom !== undefined && h.view.key("continues").style(s.notice).children(
						h.text.style(s.small).children("Continues an archived workspace on the same branch."),
						Button(h, { label: "Open the archived one", size: "sm", emphasis: "ghost", onPress: WorkspaceScreenMessage.PressedOpen({ id: w.reopenedFrom }) }),
					),
					// this person's own list: pin it, file it in a section, give it a status
					can?.arrange === true && model.organizing === true && h.view.key("organize").style(s.organize).children(
						Button(h, { label: arrangement.pinned.includes(w.id) ? "Unpin" : "Pin to the top", size: "sm", emphasis: "outline", onPress: WorkspaceScreenMessage.PickedOrganize({ value: arrangement.pinned.includes(w.id) ? "org:unpin" : "org:pin" }), testID: "pin" }),
						SettingList(h, {
							key: `organize:${w.id}`,
							props: { label: "Your list", items: organizeSettings(arrangement, w.id) },
							onEmit: only({ RequestedChoice: ({ id, value }) => WorkspaceScreenMessage.PickedOrganize({ group: id, value }) }),
						}),
					),
					canShare && model.sharing === true && can?.share === true && PublicLink(h, {
						key: `share:${w.id}`,
						props: {
							id: w.id,
							title: "Share read-only",
							url: w.share == null ? null : webUrl("agent-studio", sharedHref(w.share)),
							scope: "Anyone with the link can read the chats and see the change. Tool output, the terminal and drafts stay private.",
							can: mayChange ? ["share"] : [],
							pending: model.busy === "Share" ? (w.share == null ? "make" : "stop") : null,
						},
						onEmit: only({ RequestedLink: () => act({ _tag: "Share", on: true }), RequestedStop: () => act({ _tag: "Share", on: false }) }),
					}),
					canShare && model.sharing === true && can?.policy === true && mayChange && SettingList(h, {
						key: `policy:${w.id}`,
						props: {
							label: "Who can change this workspace",
							items: [changePolicySetting({
								id: "policy", value: w.policy ?? "owner", standing: w.owner === undefined ? "owner" : "member", owner: w.owner ?? "its owner",
								policies: ownerOrAnyone, description: "Everyone can still read it, comment and open its link.",
								...(model.busy === "SetPolicy" ? { outcome: { _tag: "Pending" as const, request: "policy" } } : {}),
							})],
						},
						onEmit: only({ RequestedChoice: ({ value }) => (isChangePolicy(value) ? act({ _tag: "SetPolicy", policy: value }) : undefined) }),
					}),
					// the panes are views of one workspace: tabs on Android, as its apps draw them; a segmented control on
					// iOS, until a fifth pane (Pages) needs the row to scroll
					themeOf(h).os === "android" || panes.length > 4
						? TabRow(h, { label: "Workspace", value: pane, items: panes, onChange: pickedPane })
						: SegmentedControl(h, { value: pane, label: "Workspace", fullWidth: true, options: panes, onChange: pickedPane }),
				),
				...(pane === "chat" ? chat : [pane === "changes" ? changes : pane === "checks" ? checks : pane === "pages" ? pagesPane : terminal]),
				catchUpSheet,
				previewSheet,
			),
		})
	},
}).pipe(Component.provide(deviceClipboard))
