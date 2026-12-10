import { Command, Component, Mount, Router, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../agent/Agent.ts"
import { buttonStyle } from "../../../Button.ts"
import { type Citation, CitedProse } from "../../../Cite.ts"
import { Menu } from "../../../Menu.ts"
import { Chip, ChipList } from "../../../Chip.ts"
import { sx, visuallyHidden } from "../../../Sx.ts"
import { color, corner, density, elevation, family, font, leading, motion, space, stroke, tracking, weight } from "../../../tokens.stylex.ts"
import { parseInline, plainText } from "../../../Blocks.ts"
import { toBase64 } from "../../../FilePicker.core.ts"
import { FrameIcon } from "../../../AppFrame.ts"
import { AskScope, AskSources, type AskTurn, askStarters, chatOpening, everywhere, historyEntries, openSources, pickedSource, attachEntries, attached, attachedFiles, attachKey, attachName, ATTACH_ACCEPT, detached, MAX_FILE_BYTES, reachOf, scopeOfValue, scopeValue, sourceEntries, sourcesLabel, teamspaceOf, toggledSource } from "../domain/Brain.ts"
import { company, me, people } from "../domain/Doc.ts"
import { GetChat, GetChats } from "../queries/GetChat.ts"
import { GetWorkspace } from "../queries/GetWorkspace.ts"
import { GetAskApps } from "../queries/Settings.ts"
import { askChatHref, askHref, DocWorkspaceRoute, pageHref } from "../routes.ts"
import { Docs, DocsLive } from "../services/Docs.ts"
import { formatCount, formatNumber } from "../../../domain/Format.ts"
import { iconStroke } from "../../../IconStroke.ts"
import { only } from "../../../Emit.ts"
import { localeSource } from "../../../Locale.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { AskQuestion, ClearChat, DeleteChat, LabelChat, OpenChat } from "../writes.ts"
import { ConversationList } from "../../../chat/ConversationList.ts"

// Ask: questions answered from the workspace. Each answer cites the pages it read with `[n]`
// markers, and lists them as cards that open the page at the cited block. Follow-ups, Copy and Try
// again sit under each answer. Where it looks is the composer's scope: everything, the current
// page's teamspace, the current page or database; the sources menu narrows it to pages edited lately,
// by someone, or in one teamspace. The conversation lives in the service, so the panel and
// the full page show the same one; this component holds only the draft and the question in flight.

export const AskPanelMessage = UiSchema.TaggedEnum({
	UpdatedDraft: { text: Schema.String },
	PressedComposerKey: { key: Schema.String, shift: Schema.Boolean, composing: Schema.Boolean },
	ClickedSend: {},
	PickedSuggestion: { question: Schema.String, scope: Schema.optional(AskScope) },
	PickedScope: { value: Schema.String },
	PickedSource: { group: Schema.String, value: Schema.String },
	/** the web or a connected app switched on or off in the sources menu */
	ToggledSource: { value: Schema.String, checked: Schema.Boolean },
	PickedAttach: { value: Schema.String },
	RemovedAttachment: { id: Schema.String },
	PickedFiles: { files: Schema.Array(Schema.instanceOf(File)) },
	ReadFiles: { files: Schema.Array(Schema.Struct({ name: Schema.String, mime: Schema.String, data: Schema.String })) },
	FailedAttach: { reason: Schema.String },
	ClickedTryAgain: { turn: Schema.String },
	ClickedCopy: { turn: Schema.String, text: Schema.String },
	CompletedCopyAnswer: { turn: Schema.String },
	ClickedNewChat: {},
	PickedHistory: { value: Schema.String },
	RequestedRenameChat: { id: Schema.String, title: Schema.String },
	RequestedPinChat: { id: Schema.String, pinned: Schema.Boolean },
	RequestedDeleteChat: { id: Schema.String },
	ClickedClose: {},
	SucceededAskQuestion: { turn: Schema.String },
})

export const AskPanelEvents = UiSchema.TaggedEnum({
	/** the panel's close button */
	RequestedClose: {},
})

const CopyAnswer = Command.make("doc-workspace/CopyAnswer", { args: { turn: Schema.String, text: Schema.String } }, ({ turn, text }) =>
	Effect.tryPromise(() => navigator.clipboard.writeText(text)).pipe(Effect.ignore, Effect.as(AskPanelMessage.CompletedCopyAnswer({ turn }))))

/** Reads files picked to attach as base64, the way a real service sends them with the question. */
const ReadFiles = Command.make("doc-workspace/ReadAttachedFiles", { args: { files: Schema.Array(Schema.instanceOf(File)) } }, ({ files }) =>
	Effect.tryPromise(() => Promise.all(files.map(async (f) => ({ name: f.name, mime: f.type, data: toBase64(new Uint8Array(await f.arrayBuffer())) })))).pipe(
		Effect.match({ onSuccess: (read) => AskPanelMessage.ReadFiles({ files: read }), onFailure: () => AskPanelMessage.FailedAttach({ reason: "Couldn’t read that file." }) })))

/** Keeps the newest question in view as answers arrive. */
const ScrollIntoView = Mount.make("AskPanel.ScrollIntoView", { args: { key: Schema.String } }, (node: HTMLElement) =>
	Effect.sync(() => {
		node.scrollIntoView({ block: "end", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
		return Component.noop
	}))

const Composer = Html.ref("AskPanel.composer", "textarea")
const CHAT_ID = "chat-id"
const silent = () => Component.noop

const AskPanelProps = Schema.Struct({
	layout: Schema.Literals(["panel", "page"]),
	/** the page on screen: the scope menu offers it and its teamspace */
	page: Schema.NullOr(Schema.String),
	/** a question to ask as it opens, from search's "Ask AI" */
	initialQuestion: Schema.NullOr(Schema.String),
	/** a past chat to open, from its address */
	chat: Schema.NullOr(Schema.String),
	/** the present, for the history's date headings */
	now: Schema.String,
})
type AskPanelProps = typeof AskPanelProps.Type

const AskPanelModel = Schema.Struct({
	draft: Schema.String,
	scope: AskScope,
	sources: AskSources,
	/** the question being answered */
	pending: Schema.NullOr(Schema.Struct({ question: Schema.String, again: Schema.NullOr(Schema.String) })),
	copied: Schema.NullOr(Schema.String),
	/** why the last files couldn't be attached */
	attachError: Schema.NullOr(Schema.String),
})
type AskPanelModel = typeof AskPanelModel.Type

const plainAnswer = (turn: AskTurn) =>
	`${turn.answer.replaceAll(/\s*\[\d+\]/gu, "").replaceAll("**", "")}\n\nSources:\n${turn.sources.map((s) => `${s.n}. ${s.title}`).join("\n")}`

const AskAgent = Agent.contract({
	component: "AskPanel",
	message: AskPanelMessage,
	id: (props: AskPanelProps) => `doc-workspace-ask:${props.layout}`,
	label: () => "Ask AI",
	snapshot: {
		schema: Schema.Struct({ draft: Schema.String, scope: Schema.String, waiting: Schema.Boolean }),
		from: (model: AskPanelModel) => ({ draft: model.draft, scope: scopeValue(model.scope), waiting: model.pending !== null }),
	},
	actions: {
		PickedSuggestion: { description: "Ask a question of the workspace; the answer cites its pages" },
		ClickedNewChat: { description: "Start a new conversation" },
	},
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	// the full page keeps the history beside the chat, when there's room
	split: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 960px)": "260px minmax(0, 1fr)" }, flexGrow: 1, minHeight: 0 },
	history: { display: { default: "none", "@container (min-width: 960px)": "flex" }, flexDirection: "column", minHeight: 0, padding: space.md,
		borderInlineEndWidth: stroke.hairline, borderInlineEndStyle: "solid", borderInlineEndColor: color.line, backgroundColor: color.panel },
	// the history menu stands in for the list where the list doesn't fit
	historyMenu: { display: { default: "contents", "@container (min-width: 960px)": "none" } },
	head: { display: "flex", alignItems: "center", gap: space.xs, minHeight: density.header, paddingInline: space.lg, flexShrink: 0,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	headHidden: { minHeight: 0, paddingInline: 0, borderBottomWidth: 0 },
	headTitle: { flexGrow: 1, margin: 0, fontSize: font.base, fontWeight: weight.semibold, display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	spark: { color: color.agent, display: "inline-flex" },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	thread: { display: "flex", flexDirection: "column", gap: space.xxl, padding: space.xl, marginInline: "auto", width: "100%", boxSizing: "border-box" },
	threadPage: { maxWidth: 760, paddingTop: space.xxl },
	empty: { display: "grid", gap: space.lg, paddingBlock: space.xl },
	hello: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: tracking.title },
	helloHint: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	suggestions: { display: "grid", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	suggestion: {
		display: "flex", alignItems: "center", gap: space.md, width: "100%", minHeight: density.row,
		paddingInline: space.md, borderWidth: 0, borderRadius: corner.control, textAlign: "start",
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg, fontFamily: "inherit", fontSize: font.sm, cursor: "pointer",
		transform: { default: null, ":active": `scale(${motion.press})` }, transitionProperty: "transform, background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	suggestionIcon: { color: color.muted, display: "inline-flex", flexShrink: 0 },
	turn: { display: "grid", gap: space.lg, minWidth: 0 },
	question: { justifySelf: "end", maxWidth: "85%", margin: 0, paddingBlock: space.md, paddingInline: space.lg, borderRadius: corner.card,
		backgroundColor: color.selected, fontSize: font.base, lineHeight: leading.body, overflowWrap: "anywhere", whiteSpace: "pre-wrap" },
	answer: { minWidth: 0, fontSize: font.base, lineHeight: leading.prose },
	thinking: { display: "flex", alignItems: "center", gap: space.md, color: color.muted, fontSize: font.sm },
	dot: { width: 8, height: 8, borderRadius: corner.pill, backgroundColor: color.agent,
		animationName: { default: stylex.keyframes({ "0%": { opacity: 0.3 }, "50%": { opacity: 1 }, "100%": { opacity: 0.3 } }), "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: motion.pulse, animationIterationCount: "infinite", animationTimingFunction: motion.easeInOut },
	sourcesHead: { margin: 0, color: color.faint, fontSize: font.meta, fontWeight: weight.medium, fontVariantNumeric: "tabular-nums" },
	sources: { display: "grid", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	source: {
		display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", columnGap: space.md, rowGap: space.xxs, alignItems: "baseline",
		paddingBlock: space.md, paddingInline: space.md, borderRadius: corner.control, textDecoration: "none", color: color.fg,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		backgroundColor: { default: color.panel, "@media (hover: hover) and (pointer: fine)": { default: color.panel, ":hover": color.hover } },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	sourceStill: { backgroundColor: color.panel },
	sourceIcon: { flexShrink: 0 },
	sourceTitle: { minWidth: 0, fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	sourceN: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	sourceMeta: { gridColumnStart: "2", gridColumnEnd: "4", minWidth: 0, color: color.muted, fontSize: font.xs, lineHeight: leading.body,
		display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" },
	quoteCode: { fontFamily: family.mono, fontVariantLigatures: "none", fontSize: "0.92em", paddingInline: space.xxs, borderRadius: corner.tag, backgroundColor: color.selected, overflowWrap: "anywhere" },
	quoteBold: { fontWeight: weight.semibold },
	quoteItalic: { fontStyle: "italic" },
	actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xs },
	followUps: { display: "flex", flexWrap: "wrap", gap: space.sm },
	followUp: {
		display: "inline-flex", alignItems: "center", gap: space.xs, minHeight: { default: 28, "@media (pointer: coarse)": density.control }, maxWidth: "100%",
		paddingInline: space.md, borderWidth: 0, borderRadius: corner.pill, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.lineStrong}`,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg, fontFamily: "inherit", fontSize: font.sm, textAlign: "start", cursor: "pointer",
		transform: { default: null, ":active": `scale(${motion.press})` }, transitionProperty: "transform, background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	notFound: { margin: 0, color: color.muted, fontSize: font.base, lineHeight: leading.prose },
	composerWrap: { flexShrink: 0, padding: space.lg, paddingTop: 0 },
	composerPage: { maxWidth: 760, marginInline: "auto", width: "100%", boxSizing: "border-box" },
	composer: { display: "grid", gap: space.sm, padding: space.md, borderRadius: corner.card, backgroundColor: color.panel,
		boxShadow: { default: `inset 0 0 0 ${stroke.hairline} ${color.lineStrong}, ${elevation.card}`, ":focus-within": `inset 0 0 0 ${stroke.hairline} ${color.focusRing}, ${elevation.card}` },
		outline: { default: "none", ":focus-within": "2px solid transparent" } },
	input: { width: "100%", boxSizing: "border-box", minHeight: density.field, maxHeight: 180, resize: "none", padding: space.xs, borderWidth: 0,
		backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" }, lineHeight: leading.body, outline: "none", fieldSizing: "content" },
	composerRow: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0 },
	grow: { flexGrow: 1 },
	pickFile: { position: "relative", cursor: "pointer", outline: { default: "none", ":focus-within": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap },
	attachError: { margin: 0, color: color.danger, fontSize: font.sm },
	send: { width: density.control, height: density.control, borderWidth: 0, borderRadius: corner.pill, display: "grid", placeItems: "center", flexShrink: 0,
		backgroundColor: { default: color.accent, ":disabled": color.selected }, color: { default: color.accentFg, ":disabled": color.faint },
		cursor: { default: "pointer", ":disabled": "default" },
		transform: { default: null, ":active:not(:disabled)": `scale(${motion.press})` }, transitionProperty: "transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap },
})

/** A quoted passage's inline Markdown: code, bold and italics drawn, the marks gone. */
const quoteRuns = <M>(h: Html.H<M>, quote: string) =>
	parseInline(quote).map((run) => {
		const marks = run.marks ?? []
		return marks.includes("code") ? h.code.attrs(sx(styles.quoteCode)).children(run.text)
			: marks.length === 0 ? run.text
			: h.span.attrs(sx(marks.includes("bold") && styles.quoteBold, marks.includes("italic") && styles.quoteItalic)).children(run.text)
	})

const Spark = <M>(h: Html.H<M>) => h.span.attrs(sx(styles.spark)).children(FrameIcon(h, "spark", 16))

const answered = Command.map((turn: string) => AskPanelMessage.SucceededAskQuestion({ turn }))

const ask = ($: { readonly model: AskPanelModel }, question: string, scope: AskScope, again: string | null = null) => ({
	model: { ...$.model, draft: again === null ? "" : $.model.draft, pending: { question, again }, copied: null },
	command: AskQuestion.make({ question, scope, sources: $.model.sources, ...(again === null ? {} : { again }) }).pipe(answered),
})

export const AskPanelNoDeps = Html.component({
	name: "AskPanel",
	props: AskPanelProps,
	model: AskPanelModel,
	message: AskPanelMessage,
	events: AskPanelEvents,
	reads: { locale: localeSource },
	queries: {
		chat: { query: GetChat, args: () => ({}) },
		chats: { query: GetChats, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		apps: { query: GetAskApps, args: () => ({}) },
	},
	restore: (model) => ({ ...model, pending: null, copied: null, attachError: null }),
}).make({
	init: ($) => {
		const question = $.props.initialQuestion?.trim() ?? ""
		const start: AskPanelModel = { draft: "", scope: everywhere, sources: openSources, pending: null, copied: null, attachError: null }
		if (question === "" && $.props.chat !== null) return $.set(start).run(OpenChat.make({ id: $.props.chat })).run(HtmlCommand.focus(Composer, silent))
		if (question === "") return $.set(start).run(HtmlCommand.focus(Composer, silent))
		return $.set({ ...start, pending: { question, again: null } }).run(AskQuestion.make({ question, scope: everywhere }).pipe(answered))
	},
	subscriptions: ($) => [AskAgent($)],
	update: {
		UpdatedDraft: ($, { text }) => $.evolve({ draft: text }),
		PressedComposerKey: ($, { key, shift, composing }) => {
			if (key !== "Enter" || shift || composing) return $.model
			const question = $.model.draft.trim()
			if (question === "" || $.model.pending !== null) return $.model
			const next = ask($, question, $.model.scope)
			return $.set(next.model).run(next.command)
		},
		ClickedSend: ($) => {
			const question = $.model.draft.trim()
			if (question === "" || $.model.pending !== null) return $.model
			const next = ask($, question, $.model.scope)
			return $.set(next.model).run(next.command)
		},
		PickedSuggestion: ($, { question, scope }) => {
			if ($.model.pending !== null) return $.model
			const next = ask($, question, scope ?? $.model.scope)
			return $.set(next.model).run(next.command)
		},
		PickedScope: ($, { value }) => $.evolve({ scope: scopeOfValue(value) }).run(HtmlCommand.focus(Composer, silent)),
		PickedSource: ($, { group, value }) => $.evolve({ sources: pickedSource($.model.sources, group, value) }),
		ToggledSource: ($, { value, checked }) => $.evolve({ sources: toggledSource($.model.sources, value, checked, AsyncResult.getOrElse($.queries.apps, () => [])) }),
		PickedAttach: ($, { value }) => {
			const page = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value.pages.find((p) => `attach:${p.id}` === value) : undefined
			return page === undefined ? $.model : $.evolve({ sources: attached($.model.sources, page) }).run(HtmlCommand.focus(Composer, silent))
		},
		RemovedAttachment: ($, { id }) => $.evolve({ sources: detached($.model.sources, id), attachError: null }).run(HtmlCommand.focus(Composer, silent)),
		PickedFiles: ($, { files }) => {
			const big = files.find((f) => f.size > MAX_FILE_BYTES)
			if (big !== undefined) return $.evolve({ attachError: `${big.name} is over ${MAX_FILE_BYTES / 1_000_000} MB.` })
			return files.length === 0 ? $.model : $.run(ReadFiles.make({ files }))
		},
		ReadFiles: ($, { files }) => {
			const next = attachedFiles($.model.sources, files)
			return typeof next === "string" ? $.evolve({ attachError: next }) : $.evolve({ sources: next, attachError: null }).run(HtmlCommand.focus(Composer, silent))
		},
		FailedAttach: ($, { reason }) => $.evolve({ attachError: reason }),
		ClickedTryAgain: ($, { turn }) => {
			const found = AsyncResult.isSuccess($.queries.chat) ? $.queries.chat.value.find((t) => t.id === turn) : undefined
			if (found === undefined || $.model.pending !== null) return $.model
			const next = ask($, found.question, found.scope, turn)
			return $.set(next.model).run(next.command)
		},
		ClickedCopy: ($, { turn, text }) => $.run(CopyAnswer.make({ turn, text })),
		CompletedCopyAnswer: ($, { turn }) => $.evolve({ copied: turn }),
		ClickedNewChat: ($) => {
			const next = $.evolve({ pending: null, draft: "", copied: null }).run(ClearChat.make())
			// a new chat has no address of its own: leave the old chat's
			return $.props.chat === null ? next.run(HtmlCommand.focus(Composer, silent)) : next.run(Router.push(DocWorkspaceRoute, DocWorkspaceRoute.Ask()).pipe(Command.asNoop))
		},
		RequestedRenameChat: ($, { id, title }) => $.run(LabelChat.make({ id, title })),
		RequestedPinChat: ($, { id, pinned }) => $.run(LabelChat.make({ id, pinned })),
		RequestedDeleteChat: ($, { id }) => {
			const next = $.evolve({ pending: null, copied: null }).run(DeleteChat.make({ id }))
			return id === $.props.chat ? next.run(Router.push(DocWorkspaceRoute, DocWorkspaceRoute.Ask()).pipe(Command.asNoop)) : next
		},
		PickedHistory: ($, { value }) => {
			const [action, ...rest] = value.split(":")
			const id = rest.join(":")
			if (action === "delete") return $.evolve({ pending: null, copied: null }).run(DeleteChat.make({ id }))
			return $.model.pending !== null ? $.model : $.evolve({ copied: null }).run(OpenChat.make({ id })).run(HtmlCommand.focus(Composer, silent))
		},
		ClickedClose: ($) => $.emit(AskPanelEvents.RequestedClose()),
		SucceededAskQuestion: ($) => $.evolve({ pending: null }).run(HtmlCommand.focus(Composer, silent)),
	},
	view: (h, model) => {
		const { layout, page } = h.props
		const chat = AsyncResult.isSuccess(h.queries.chat) ? h.queries.chat.value : []
		const chats = AsyncResult.isSuccess(h.queries.chats) ? h.queries.chats.value : []
		// a chat's own address before its turns arrive: not the empty intro, which would flash first
		const opening = chatOpening(h.props.chat, chat.length, model.pending !== null, AsyncResult.isSuccess(h.queries.chats) ? chats : null)
		const workspace = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value : null
		const onPage = page === null ? undefined : workspace?.pages.find((p) => p.id === page)
		const teamspace = page === null || workspace === null ? undefined : teamspaceOf({ tree: workspace.pages, teamspaces: workspace.teamspaces }, page)
		const scopeLabel = model.scope.kind === "all" ? "All sources"
			: model.scope.kind === "teamspace" ? (workspace?.teamspaces.find((t) => t.id === model.scope.id)?.name ?? "Teamspace")
			: (workspace?.pages.find((p) => p.id === model.scope.id)?.title || (model.scope.kind === "database" ? "This database" : "This page"))
		const onDatabase = onPage !== undefined && workspace?.info[onPage.id]?.database === true
		const shown = model.pending?.again == null ? chat : chat.filter((t) => t.id !== model.pending?.again)
		const pendingIndex = model.pending?.again == null ? shown.length : chat.findIndex((t) => t.id === model.pending?.again)

		const turnView = (turn: AskTurn, last: boolean) => {
			const citations: ReadonlyArray<Citation> = turn.sources.map((s) => ({
				id: `${turn.id}:${s.n}`, label: String(s.n), title: s.title, kind: s.file === true ? "file" : s.from === "web" ? "web" : s.url !== undefined ? "app" : "page",
				...(s.file === true ? {} : { href: s.url ?? pageHref(s.page, s.block) }),
				...(s.path === "" ? {} : { source: s.path }), ...(s.quote === "" ? {} : { snippet: plainText(parseInline(s.quote)) }),
			}))
			const pages = new Set(turn.sources.filter((s) => s.file !== true && s.url === undefined).map((s) => s.page)).size
			const files = new Set(turn.sources.filter((s) => s.file === true).map((s) => s.page)).size
			const web = turn.sources.filter((s) => s.from === "web").length
			const fromApps = turn.sources.filter((s) => s.url !== undefined && s.from !== "web").length
			return h.article.key(turn.id).attrs({ "aria-label": turn.question, ...sx(styles.turn) }).children(
				h.p.attrs(sx(styles.question)).children(turn.question),
				turn.found
					? h.div.attrs(sx(styles.answer)).children(CitedProse(h, turn.answer, citations))
					: h.p.attrs(sx(styles.notFound)).children(turn.answer),
				turn.sources.length > 0 && h.section.attrs({ "aria-label": "Sources", ...sx(styles.turn) }).children(
					h.h3.attrs(sx(styles.sourcesHead)).children(
						[`Searched ${formatNumber(turn.searched, "en")} ${turn.searched === 1 ? "page" : "pages"}`, `cited ${[pages > 0 ? formatCount(pages, "page") : "", files > 0 ? formatCount(files, "file") : "", web > 0 ? formatCount(web, "web page") : "", fromApps > 0 ? `${formatCount(fromApps, "item")} from apps` : ""].filter(Boolean).join(", ")}`, ...(turn.reach === undefined ? [] : [turn.reach]), ...(turn.attached === undefined ? [] : [`with ${turn.attached.join(", ")}`])].join(" · ")),
					h.ol.attrs(sx(styles.sources)).children(turn.sources.map((s) => {
						const card = [
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.sourceIcon) }).children(s.icon ?? "📄"),
							h.span.attrs(sx(styles.sourceTitle)).children(s.title),
							h.span.attrs({ "aria-label": `source ${s.n}`, ...sx(styles.sourceN) }).children(String(s.n)),
							// an outside source says where it lives: the site, or the app
							h.span.attrs(sx(styles.sourceMeta)).children(s.quote === "" ? s.path : s.url !== undefined ? [`${s.path} · `, ...quoteRuns(h, s.quote)] : quoteRuns(h, s.quote)),
						]
						// an attached file has no page to open
						// a web page or an app's item opens where it lives, in a new tab
						return h.li.key(String(s.n)).children(s.file === true
							? h.div.attrs(sx(styles.source, styles.sourceStill)).children(...card)
							: s.url !== undefined
								? h.a.attrs({ href: s.url, target: "_blank", rel: "noopener noreferrer", ...sx(styles.source) }).children(...card)
								: h.a.attrs({ href: pageHref(s.page, s.block), ...sx(styles.source) }).children(...card))
					})),
				),
				h.div.attrs(sx(styles.actions)).children(
					turn.found && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
						.on("click", AskPanelMessage.ClickedCopy({ turn: turn.id, text: plainAnswer(turn) }))
						.children(model.copied === turn.id ? "Copied" : "Copy"),
					h.button.attrs({ type: "button", disabled: model.pending !== null ? "" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
						.on("click", AskPanelMessage.ClickedTryAgain({ turn: turn.id })).children("Try again"),
					!turn.found && turn.scope.kind !== "all" && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
						.on("click", AskPanelMessage.PickedSuggestion({ question: turn.question, scope: everywhere })).children("Ask the whole workspace"),
				),
				last && turn.followUps.length > 0 && h.div.attrs({ role: "group", "aria-label": "Ask next", ...sx(styles.followUps) }).children(
					turn.followUps.map((q) => h.button.key(q).attrs({ type: "button", disabled: model.pending !== null ? "" : undefined, ...sx(styles.followUp) })
						.on("click", AskPanelMessage.PickedSuggestion({ question: q })).children(`↳ ${q}`)),
				),
			)
		}
		const choices = {
			apps: AsyncResult.getOrElse(h.queries.apps, () => []),
			people: people.filter((p) => p.kind === "person"),
			teamspaces: workspace?.teamspaces.filter((t) => t.members.some((m) => m.person === me.id)) ?? [],
			everywhere: model.scope.kind === "all",
		}
		// a teamspace narrows only an answer from everything
		const narrow = model.scope.kind === "all" ? model.sources : { ...model.sources, teamspace: null }
		const reach = reachOf(narrow, choices.teamspaces)
		const pendingView = model.pending !== null && h.article.key(`pending:${model.pending.again ?? "new"}`).attrs({ "aria-busy": "true", ...sx(styles.turn) }).children(
			h.p.attrs(sx(styles.question)).children(model.pending.question),
			h.p.attrs({ role: "status", ...sx(styles.thinking) }).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }),
				`Reading ${[model.scope.kind === "all" ? `${company}’s pages` : scopeLabel, ...reach].join(" · ")}…`),
		)
		const suggestions: ReadonlyArray<{ readonly icon: "doc" | "clock" | "search" | "person"; readonly label: string; readonly question: string; readonly scope?: AskScope }> = [
			...(onPage === undefined ? [] : [{ icon: "doc" as const, label: `Summarize ${onPage.title || "this page"}`, question: "Summarize this page", scope: { kind: "page" as const, id: onPage.id } }]),
			...askStarters.map((s) => ({ ...s, label: s.question })),
		]
		const items = [...shown.map((t, i) => ({ key: t.id, view: turnView(t, i === shown.length - 1 && model.pending === null) }))]
		if (pendingView !== false) items.splice(pendingIndex < 0 ? items.length : pendingIndex, 0, { key: "pending", view: pendingView })
		const entries = [
			{ _tag: "Radio" as const, group: "scope", label: "Answer from", value: scopeValue(model.scope), options: [
				{ value: "all", label: "All sources" },
				...(teamspace === undefined ? [] : [{ value: `teamspace:${teamspace.id}`, label: `${teamspace.icon} ${teamspace.name}` }]),
				...(onPage === undefined ? [] : [{ value: `${onDatabase ? "database" : "page"}:${onPage.id}`, label: `${onPage.icon ?? "📄"} ${onPage.title || "Untitled"}${onDatabase ? " (database)" : ""}` }]),
			] },
		]
		const current = chats.find((c) => c.current)?.id
		const body = h.div.attrs(sx(styles.root)).children(
			// as a page, the bar above already says Ask AI: the header shows only once there's a chat to start over or reopen
			h.header.attrs(sx(styles.head, ...(layout === "page" && chat.length === 0 && chats.length === 0 ? [visuallyHidden, styles.headHidden] : []))).children(
				h.h2.attrs(sx(styles.headTitle)).children(Spark(h), layout === "page" ? "Ask" : "Ask AI"),
				chats.length > 0 && h.span.attrs(sx(layout === "page" && styles.historyMenu)).children(Menu(h, {
					key: "history",
					props: { label: "History", entries: historyEntries(chats), emphasis: "ghost", size: "sm", align: "end" },
					onEmit: only({ RequestedPick: ({ value }) => AskPanelMessage.PickedHistory({ value }) }),
				})),
				chat.length > 0 && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", AskPanelMessage.ClickedNewChat()).children("New chat"),
				layout === "panel" && h.a.attrs({ href: askHref(), "aria-label": "Open as a full page", title: "Open as a full page", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
					.children(FrameIcon(h, "stage", 15)),
				layout === "panel" && h.button.attrs({ type: "button", "aria-label": "Close Ask AI", title: "Close", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
					.on("click", AskPanelMessage.ClickedClose()).children(FrameIcon(h, "close", 15)),
			),
			h.div.attrs({ "aria-live": "polite", ...sx(styles.scroll) }).children(
				h.div.attrs(sx(styles.thread, layout === "page" && styles.threadPage)).children(
					items.length === 0 && opening
						? SkeletonList(h, { label: "Opening the chat", count: 4 })
						: items.length === 0
						? h.div.attrs(sx(styles.empty)).children(
							h.p.attrs(sx(styles.hello)).children("What do you want to know?"),
							h.p.attrs(sx(styles.helloHint)).children(`Answers come from ${company}’s pages, the web and your connected apps, with links to where each part came from.`),
							h.ul.attrs(sx(styles.suggestions)).children(suggestions.map((s) => h.li.key(s.label).children(
								h.button.attrs({ type: "button", ...sx(styles.suggestion) })
									.on("click", AskPanelMessage.PickedSuggestion({ question: s.question, ...(s.scope === undefined ? {} : { scope: s.scope }) }))
									.children(h.span.attrs(sx(styles.suggestionIcon)).children(FrameIcon(h, s.icon, 15)), s.label),
							))),
						)
						: items.map((item) => item.view),
					items.length > 0 && h.div.key(`end:${chat.length}:${model.pending?.question ?? ""}`).onMount(ScrollIntoView({ key: `${chat.length}` })),
				),
			),
			h.div.attrs(sx(styles.composerWrap, layout === "page" && styles.composerPage)).children(
				h.div.attrs(sx(styles.composer)).children(
					model.sources.attach.length > 0 && ChipList(h, { label: "Attached" }, model.sources.attach.map((a) =>
						Chip(h, { label: `${a.kind === "file" ? "📎" : "📄"} ${attachName(a)}`, onRemove: AskPanelMessage.RemovedAttachment({ id: attachKey(a) }), removeLabel: `Remove ${attachName(a)}` }))),
					model.attachError !== null && h.p.attrs({ role: "alert", ...sx(styles.attachError) }).children(model.attachError),
					h.textarea.ref(Composer).attrs({
						"aria-label": "Ask a question", placeholder: `Ask anything about ${company}…`, rows: "1", ...sx(styles.input),
					}).value(model.draft)
						.on("input", ({ value }) => AskPanelMessage.UpdatedDraft({ text: value }))
						.on("keydown", ({ key, shift, composing }) => (key === "Enter" && !shift && !composing ? AskPanelMessage.PressedComposerKey({ key, shift, composing }) : undefined), { preventDefault: true }),
					h.div.attrs(sx(styles.composerRow)).children(
						Menu(h, {
							key: "scope",
							props: { label: scopeLabel, entries, emphasis: "ghost", size: "sm" },
							onEmit: only({ RequestedPickRadio: ({ value }) => AskPanelMessage.PickedScope({ value }) }),
						}),
						Menu(h, {
							key: "sources",
							props: { label: sourcesLabel(narrow), entries: sourceEntries(model.sources, choices), emphasis: reach.length === 0 ? "ghost" : "outline", size: "sm" },
							onEmit: only({
								RequestedPickRadio: ({ group, value }) => AskPanelMessage.PickedSource({ group, value }),
								RequestedToggle: ({ value, checked }) => AskPanelMessage.ToggledSource({ value, checked }),
							}),
						}),
						Menu(h, {
							key: "attach",
							props: { label: "Attach", entries: attachEntries(model.sources, workspace?.pages ?? []), emphasis: "ghost", size: "sm", search: { placeholder: "Find a page", empty: "No pages match." } },
							onEmit: only({ RequestedPick: ({ value }) => AskPanelMessage.PickedAttach({ value }) }),
						}),
						h.label.attrs({ title: "Attach a file", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), styles.pickFile) }).children(
							h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }).children(
								h.path.attrs({ d: "m13.5 7.5-5.3 5.3a3.2 3.2 0 0 1-4.5-4.5l5.6-5.6a2.1 2.1 0 0 1 3 3L6.7 11.3a1 1 0 0 1-1.5-1.5l5-5", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" })),
							h.input.key(`files:${model.sources.attach.length}`).attrs({ type: "file", multiple: "", accept: ATTACH_ACCEPT, "aria-label": "Attach a file", ...sx(visuallyHidden) })
								.on("change", ({ files }) => AskPanelMessage.PickedFiles({ files: [...files] })),
						),
						h.span.attrs(sx(styles.grow)),
						h.button.attrs({ type: "button", "aria-label": "Send", disabled: model.draft.trim() === "" || model.pending !== null ? "" : undefined, ...sx(styles.send) })
							.on("click", AskPanelMessage.ClickedSend())
							.children(h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w220) })
								.children(h.path.attr("d", "M12 19V5m0 0-6 6m6-6 6 6"))),
					),
				),
			),
		)
		if (layout === "panel") return body
		return h.div.attrs(sx(styles.split)).children(
			h.nav.attrs({ "aria-label": "Chats", ...sx(styles.history) }).children(ConversationList(h, {
				key: "chats",
				props: {
					conversations: chats.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, ...(c.pinned === true ? { pinned: true } : {}) })),
					...(current === undefined ? {} : { current }),
					now: h.props.now,
					// a chat's address, with its id where ":id" is
					href: askChatHref(CHAT_ID).replace(CHAT_ID, ":id"),
					share: false,
				},
				onEmit: only({
					RequestedRename: ({ id, title }) => AskPanelMessage.RequestedRenameChat({ id, title }),
					RequestedPin: ({ id, pinned }) => AskPanelMessage.RequestedPinChat({ id, pinned }),
					RequestedDelete: ({ id }) => AskPanelMessage.RequestedDeleteChat({ id }),
				}),
			})),
			body,
		)
	},
})

/** Ask with its queries and Commands, over the root's `Docs`. */
export const AskPanel = AskPanelNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetChat.layer, GetChats.layer, GetWorkspace.layer, GetAskApps.layer, AskQuestion.layer, ClearChat.layer, OpenChat.layer, DeleteChat.layer, LabelChat.layer).pipe(Layer.provide(DocsLive)),
))
