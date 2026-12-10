import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { Chip } from "../../../../native/Chip.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Prose, ProseLine, proseWords } from "../../../../native/Prose.ts"
import { Icon } from "../../../../native/Icon.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { AskScope, AskSources, type AskTurn, askStarters, chatOpening, ATTACH_ACCEPT, attachEntries, attached, attachedFiles, attachKey, attachName, detached, everywhere, openSources, pickedSource, scopeOfValue, scopeValue, sourceEntries, sourcesLabel, toggledSource } from "../../domain/Brain.ts"
import { GetChat, GetChats } from "../../queries/GetChat.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { GetAskApps } from "../../queries/Settings.ts"
import { Open } from "@effect/ui-native/kit/Linking"
import { me, people } from "../../domain/Doc.ts"
import { Menu } from "../../../../native/Menu.ts"
import { only } from "../../../../Emit.ts"
import { DocWorkspaceRoute, pageRoute } from "../../routes.ts"
import { AskQuestion, ClearChat, DeleteChat, LabelChat, OpenChat } from "../../writes.ts"
import { ConversationList } from "../../../../native/ConversationList.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { PickFiles } from "../../../../FilePicker.core.ts"

// Ask on a phone: a question to the whole workspace, answered from its pages with numbered sources.
// A source opens its page at the cited block; a follow-up asks it next. Above, where it looks (all
// pages or one teamspace) and what narrows it (edited lately, by someone), past chats to reopen, and
// New chat.

const AskMessage = UiSchema.TaggedEnum({
	ChangedQuestion: { text: Schema.String },
	PressedAsk: {},
	PressedFollowUp: { question: Schema.String },
	Answered: {},
	PressedSource: { page: Schema.String, block: Schema.NullOr(Schema.String) },
	/** a web page or an app's item: it opens where it lives */
	PressedAddress: { url: Schema.String },
	ToggledSource: { value: Schema.String, checked: Schema.Boolean },
	PressedNewChat: {},
	PressedHistory: {},
	ClosedHistory: {},
	OpenedChat: { id: Schema.String },
	RenamedChat: { id: Schema.String, title: Schema.String },
	PinnedChat: { id: Schema.String, pinned: Schema.Boolean },
	DeletedChat: { id: Schema.String },
	PickedScope: { value: Schema.String },
	PickedSource: { group: Schema.String, value: Schema.String },
	PickedAttach: { value: Schema.String },
	RemovedAttachment: { id: Schema.String },
	PickedFiles: { files: Schema.Array(Schema.Struct({ name: Schema.String, mime: Schema.String, data: Schema.String })) },
	FailedAttach: { reason: Schema.String },
})

/** The attach menu's first item: a file from the phone. */
const ATTACH_FILE = "attach-file"

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, paddingBottom: t.space.xxl, gap: t.space.xl },
	turn: { gap: t.space.md },
	question: { alignSelf: "flex-end", maxWidth: "85%", paddingHorizontal: t.space.lg, paddingVertical: t.space.md, borderRadius: t.corner.card, backgroundColor: t.color.selected },
	questionText: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	missing: { ...t.type.body, fontSize: t.font.lg, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.muted },
	source: { flexDirection: "row", gap: t.space.md, padding: t.space.md, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	sourcePressed: { backgroundColor: t.color.hover },
	n: { ...t.type.meta, color: t.color.accent, fontWeight: t.weight.semibold, minWidth: 16 },
	sourceText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	sourceTitle: { ...t.type.body, fontWeight: t.weight.medium, color: t.color.fg },
	quote: { ...t.type.meta, color: t.color.muted },
	site: { ...t.type.meta, color: t.color.faint },
	follow: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	bar: { flexDirection: "row", alignItems: "flex-end", gap: t.space.sm, padding: t.space.lg, borderTopWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	field: { flex: 1 },
	loading: { padding: t.space.xl, gap: t.space.lg },
	empty: { flexGrow: 1, justifyContent: "center", padding: t.space.xl, gap: t.space.lg },
	starters: { borderRadius: t.corner.card, backgroundColor: t.color.panel, overflow: "hidden" },
	starter: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.lg },
	starterText: { ...t.type.body, flex: 1, color: t.color.fg },
	tools: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingHorizontal: t.space.md, paddingVertical: t.space.xs, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	grow: { flex: 1 },
	historyBody: { maxHeight: 520 },
	attachError: { ...t.type.meta, width: "100%", color: t.color.danger },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs, paddingHorizontal: t.space.lg, paddingTop: t.space.sm, backgroundColor: t.color.panel, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
} as const))

export const AskScreen = Native.component({
	name: "AskScreen",
	/** a question search handed over, asked as the screen opens */
	props: Schema.Struct({
		question: Schema.NullOr(Schema.String),
		/** a past chat to open, from its address */
		chat: Schema.optional(Schema.String),
		/** the present, for the history's date headings */
		now: Schema.String,
	}),
	model: Schema.Struct({ question: Schema.String, asking: Schema.Boolean, scope: AskScope, sources: AskSources, history: Schema.Boolean, attachError: Schema.NullOr(Schema.String), pending: Schema.NullOr(Schema.String) }),
	message: AskMessage,
	reads: { theme: themeSource },
	queries: { chat: { query: GetChat, args: () => ({}) }, chats: { query: GetChats, args: () => ({}) }, workspace: { query: GetWorkspace, args: () => ({}) }, apps: { query: GetAskApps, args: () => ({}) } },
}).make({
	init: ($) => {
		const question = $.props.question?.trim() ?? ""
		const start = { question: "", asking: false, scope: everywhere, sources: openSources, history: false, attachError: null, pending: null }
		if (question === "" && $.props.chat !== undefined) return $.set(start).run(OpenChat.make({ id: $.props.chat }))
		return question === ""
			? $.set(start)
			: $.set({ ...start, asking: true, pending: question }).run(AskQuestion.make({ question, scope: everywhere }).pipe(Command.map(() => AskMessage.Answered())))
	},
	update: {
		ChangedQuestion: ($, { text }) => $.evolve({ question: text }),
		PressedAsk: ($) => {
			const question = $.model.question.trim()
			if (question === "" || $.model.asking) return $.model
			return $.evolve({ question: "", asking: true, pending: question }).run(AskQuestion.make({ question, scope: $.model.scope, sources: $.model.sources }).pipe(Command.map(() => AskMessage.Answered())))
		},
		PressedFollowUp: ($, { question }) =>
			$.model.asking ? $.model : $.evolve({ asking: true, pending: question }).run(AskQuestion.make({ question, scope: $.model.scope, sources: $.model.sources }).pipe(Command.map(() => AskMessage.Answered()))),
		Answered: ($) => $.evolve({ asking: false, pending: null }),
		PressedSource: ($, { page, block }) => $.run(Router.push(DocWorkspaceRoute, pageRoute(page, block)).pipe(Command.asNoop)),
		PressedAddress: ($, { url }) => $.run(Open.make({ url }).pipe(Command.asNoop)),
		ToggledSource: ($, { value, checked }) => $.evolve({ sources: toggledSource($.model.sources, value, checked, AsyncResult.getOrElse($.queries.apps, () => [])) }),
		PressedNewChat: ($) => $.run(ClearChat.make()),
		PressedHistory: ($) => $.evolve({ history: true }),
		ClosedHistory: ($) => $.evolve({ history: false }),
		OpenedChat: ($, { id }) => ($.model.asking ? $.model : $.evolve({ history: false }).run(OpenChat.make({ id }))),
		RenamedChat: ($, { id, title }) => $.run(LabelChat.make({ id, title })),
		PinnedChat: ($, { id, pinned }) => $.run(LabelChat.make({ id, pinned })),
		DeletedChat: ($, { id }) => $.run(DeleteChat.make({ id })),
		PickedScope: ($, { value }) => $.evolve({ scope: scopeOfValue(value) }),
		PickedSource: ($, { group, value }) => $.evolve({ sources: pickedSource($.model.sources, group, value) }),
		PickedAttach: ($, { value }) => {
			if (value === ATTACH_FILE) {
				return $.run(PickFiles.make({ from: "files", accept: ATTACH_ACCEPT.split(","), multiple: true, read: "bytes" }).pipe(Command.match({
					onSuccess: (files) => AskMessage.PickedFiles({ files: files.map((f) => ({ name: f.name, mime: f.type, data: f.base64 ?? "" })) }),
					onFailure: (e) => AskMessage.FailedAttach({ reason: e.reason === "denied" ? "Allow access to files to attach one." : e.file === undefined ? "Couldn’t open your files." : `Couldn’t read ${e.file}.` }),
				})))
			}
			const page = AsyncResult.getOrElse($.queries.workspace, () => null)?.pages.find((p) => `attach:${p.id}` === value)
			return page === undefined ? $.model : $.evolve({ sources: attached($.model.sources, page) })
		},
		RemovedAttachment: ($, { id }) => $.evolve({ sources: detached($.model.sources, id), attachError: null }),
		PickedFiles: ($, { files }) => {
			if (files.length === 0) return $.model
			const next = attachedFiles($.model.sources, files)
			return typeof next === "string" ? $.evolve({ attachError: next }) : $.evolve({ sources: next, attachError: null })
		},
		FailedAttach: ($, { reason }) => $.evolve({ attachError: reason }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const chat = h.queries.chat
		const turns = AsyncResult.getOrElse(chat, () => [])
		const chats = AsyncResult.getOrElse(h.queries.chats, () => [])
		const teamspaces = AsyncResult.getOrElse(h.queries.workspace, () => null)?.teamspaces.filter((t) => t.members.some((m) => m.person === me.id)) ?? []
		const scopeName = model.scope.kind === "all" ? "All sources" : (teamspaces.find((t) => t.id === model.scope.id)?.name ?? "Teamspace")
		// a teamspace narrows only an answer from everything
		const narrow = model.scope.kind === "all" ? model.sources : { ...model.sources, teamspace: null }
		const current = chats.find((c) => c.current)?.id
		// a chat's own address before its turns arrive: not the empty state, which would flash first
		const opening = chatOpening(h.props.chat ?? null, turns.length, model.asking, AsyncResult.isSuccess(h.queries.chats) ? chats : null)
		const tools = h.view.key("tools").style(s.tools).children(
			Menu(h, {
				key: "scope",
				props: { label: scopeName, emphasis: "ghost", size: "sm", entries: [{ _tag: "Radio", group: "scope", label: "Answer from", value: scopeValue(model.scope), options: [
					{ value: "all", label: "All sources" },
					...teamspaces.map((t) => ({ value: `teamspace:${t.id}`, label: `${t.icon} ${t.name}` })),
				] }] },
				onEmit: only({ RequestedPickRadio: ({ value }) => AskMessage.PickedScope({ value }) }),
			}),
			Menu(h, {
				key: "sources",
				props: { label: sourcesLabel(narrow), emphasis: "ghost", size: "sm", entries: sourceEntries(model.sources, { apps: AsyncResult.getOrElse(h.queries.apps, () => []), people: people.filter((p) => p.kind === "person"), teamspaces, everywhere: model.scope.kind === "all" }) },
				onEmit: only({ RequestedPickRadio: ({ group, value }) => AskMessage.PickedSource({ group, value }), RequestedToggle: ({ value, checked }) => AskMessage.ToggledSource({ value, checked }) }),
			}),
			h.view.style(s.grow),
			chats.length > 0 && Button(h, { label: "History", size: "sm", emphasis: "ghost", onPress: AskMessage.PressedHistory(), testID: "ask-history" }),
			turns.length > 0 && Button(h, { label: "New chat", size: "sm", emphasis: "ghost", icon: Icon(h, "plus", 14), onPress: AskMessage.PressedNewChat(), testID: "ask-new-chat" }),
		)

		const turn = (t: AskTurn, last: boolean) =>
			h.view.key(t.id).style(s.turn).children(
				h.view.style(s.question).children(h.text.style(s.questionText).children(t.question)),
				// an answer is Markdown, as on the web: code, lists and emphasis draw as such
				t.found
					? h.view.prop("accessibilityLiveRegion", last ? "polite" : "none").children(Prose(h, {
						key: `answer:${t.id}`,
						props: { text: t.answer, size: "reading", citations: t.sources.map((src) => ({ id: String(src.n), label: String(src.n), title: src.title })) },
						onEmit: only({ RequestedOpenCitation: ({ id }) => {
							const src = t.sources.find((x) => String(x.n) === id)
							return src === undefined || src.file === true ? undefined : src.url !== undefined ? AskMessage.PressedAddress({ url: src.url }) : AskMessage.PressedSource({ page: src.page, block: src.block })
						} }),
					}))
					: h.text.style(s.missing).prop("accessibilityLiveRegion", last ? "polite" : "none").children(t.answer),
				(t.sources.length > 0 || t.reach !== undefined || t.attached !== undefined) && h.text.style(s.meta).children(
					[...(t.sources.length > 0 ? [`${formatCount(t.sources.length, "source")} from ${formatCount(t.searched, "page")}`] : []), ...(t.reach === undefined ? [] : [t.reach]), ...(t.attached === undefined ? [] : [`with ${t.attached.join(", ")}`])].join(" · ")),
				...t.sources.map((src) => {
					const card = [
						h.text.style(s.n).children(String(src.n)),
						h.view.style(s.sourceText).children(
							h.text.style(s.sourceTitle).prop("numberOfLines", 1).children(`${src.icon === undefined ? "" : `${src.icon} `}${src.title}`),
							src.url !== undefined && h.text.style(s.site).prop("numberOfLines", 1).children(src.path),
							ProseLine(h, src.quote, { style: s.quote, lines: 2 }),
						),
					]
					const label = `Source ${src.n}: ${src.title}${src.url === undefined ? "" : `, ${src.path}`}. ${proseWords(src.quote)}`
					// an attached file has no page to open
					return src.file === true
						? h.view.key(`${t.id}-${src.n}`).style(s.source).prop("accessible", true).prop("accessibilityLabel", label).children(...card)
						: Pressable(h, { onPress: src.url !== undefined ? AskMessage.PressedAddress({ url: src.url }) : AskMessage.PressedSource({ page: src.page, block: src.block }), props: { ...pressFeedback(s.sourcePressed) } })
							.key(`${t.id}-${src.n}`)
							.style(s.source)
							.prop("role", "link")
							.prop("accessibilityLabel", label)
							.children(...card)
				}),
				last && t.followUps.length > 0 && h.view.style(s.follow).children(
					...t.followUps.map((q) => h.view.key(q).children(Chip(h, { label: q, onPress: AskMessage.PressedFollowUp({ question: q }) }))),
				),
			)

		const history = Sheet(h, {
			key: "history",
			open: model.history,
			title: "History",
			onOpenChange: (open) => (open ? undefined : AskMessage.ClosedHistory()),
			children: h.scroll.style(s.historyBody).keyboardShouldPersistTaps("handled").children(ConversationList(h, {
				key: "chats",
				props: {
					conversations: chats.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, ...(c.pinned === true ? { pinned: true } : {}) })),
					...(current === undefined ? {} : { current }),
					now: h.props.now,
					share: false,
				},
				onEmit: {
					RequestedOpen: ({ id }) => AskMessage.OpenedChat({ id }),
					RequestedRename: ({ id, title }) => AskMessage.RenamedChat({ id, title }),
					RequestedPin: ({ id, pinned }) => AskMessage.PinnedChat({ id, pinned }),
					RequestedDelete: ({ id }) => AskMessage.DeletedChat({ id }),
					// sharing is off here (share: false), so the list never asks
					RequestedShare: () => undefined,
				},
			})),
		})

		return h.view.style(s.screen).children(
			tools,
			history,
			AsyncResult.isInitial(chat) || opening
				? h.view.style(s.loading).children(Skeleton(h, { lines: 3 }))
				: turns.length === 0 && !model.asking
					? h.scroll.style(s.screen).contentContainerStyle(s.empty).keyboardShouldPersistTaps("handled").children(
						EmptyState(h, { title: "Ask the workspace", hint: "Answers come from your pages, the web and your connected apps, with the sources they used.", headingLevel: 2 }),
						// questions to start with, one tap each
						h.view.style(s.starters).children(...askStarters.map((q) =>
							Pressable(h, { onPress: AskMessage.PressedFollowUp({ question: q.question }), props: { ...pressFeedback(s.sourcePressed) } })
								.key(q.question)
								.style(s.starter)
								.prop("role", "button")
								.prop("accessibilityLabel", q.question)
								.children(Icon(h, q.icon, { size: 16, color: theme.color.muted }), h.text.style(s.starterText).children(q.question)))),
					)
					: h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
						...turns.map((t, i) => turn(t, i === turns.length - 1)),
						model.asking && h.view.style(s.turn).children(
							model.pending !== null && h.view.style(s.question).children(h.text.style(s.questionText).children(model.pending)),
							Skeleton(h, { lines: 3 }),
						),
					),
			(model.sources.attach.length > 0 || model.attachError !== null) && h.view.style(s.chips).children(
				...model.sources.attach.map((a) =>
					h.view.key(attachKey(a)).children(Chip(h, { label: `${a.kind === "file" ? "📎" : "📄"} ${attachName(a)}`, onRemove: AskMessage.RemovedAttachment({ id: attachKey(a) }), removeLabel: `Remove ${attachName(a)}` }))),
				model.attachError !== null && h.text.style(s.attachError).prop("role", "alert").children(model.attachError),
			),
			// the chips and the field read as one composer: one line above them
			h.view.style({ ...s.bar, ...(model.sources.attach.length > 0 || model.attachError !== null ? { borderTopWidth: 0 } : {}) }).children(
				Menu(h, {
					key: "attach",
					props: {
						label: "Attach", iconOnly: true, icon: "attach", emphasis: "ghost", title: "Attach a file or page",
						entries: [{ _tag: "Item", value: ATTACH_FILE, label: "📎 A file…" }, { _tag: "Separator" }, ...attachEntries(model.sources, AsyncResult.getOrElse(h.queries.workspace, () => null)?.pages ?? [])],
						search: { placeholder: "Find a page", empty: "No pages match." },
					},
					onEmit: only({ RequestedPick: ({ value }) => AskMessage.PickedAttach({ value }) }),
				}),
				h.view.style(s.field).children(TextField(h, {
					label: "Question",
					value: model.question,
					placeholder: "How many vacation days do we get?",
					onChange: (text) => AskMessage.ChangedQuestion({ text }),
					onSubmit: AskMessage.PressedAsk(),
					returnKey: "send",
					testID: "ask-field",
				})),
				Button(h, { label: "Ask", tone: "primary", iconOnly: true, icon: Icon(h, "send", { size: 16, color: theme.color.accentFg }), busy: model.asking, onPress: AskMessage.PressedAsk(), testID: "ask-send" }),
			),
		)
	},
})
