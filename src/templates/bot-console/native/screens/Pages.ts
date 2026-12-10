import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { relativeTime } from "../../../../domain/Time.ts"
import { Button } from "../../../../native/Button.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { PersonaAvatar } from "../../../../native/Persona.ts"
import { Prose } from "../../../../native/Prose.ts"
import { PublicLink } from "../../../../native/PublicLink.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type KeptPage, timeZone } from "../../domain/Bot.ts"
import { ListPages, ReloadPages } from "../../queries/ListPages.ts"
import { WatchBots } from "../../queries/WatchBots.ts"
import { BotsRoute } from "../../routes.ts"
import { ChangePage } from "../../writes.ts"
import { Row } from "../Row.ts"

// The pages bots keep, on a phone: the list, and one page to read with its link card and Remove.
// The same query, service and rules as the browser's /pages.

const Change = Schema.Literals(["Share", "Unshare", "Remove"])

const PagesMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedPage: { page: Schema.String },
	RequestedChange: { page: Schema.String, change: Change },
	CompletedChange: { change: Change },
	FailedChange: { page: Schema.String, reason: Schema.String },
	PressedRemove: { page: Schema.String },
	CancelledRemove: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	page: { padding: t.space.xl, gap: t.space.lg, paddingBottom: t.space.xxl },
	byline: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	bylineText: { ...t.type.meta, color: t.color.muted, flex: 1 },
	title: { ...t.type.pageTitle, color: t.color.fg },
	lead: { ...t.type.body, color: t.color.muted, paddingHorizontal: t.space.xl, paddingVertical: t.space.lg },
	article: { paddingTop: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	remove: { alignSelf: "flex-start" },
} as const))

const push = (route: BotsRoute) => Router.push(BotsRoute, route).pipe(Command.asNoop)

export const PagesScreen = Native.component({
	name: "PagesScreen",
	// `titlePage`: the list as a first screen, or the kept page heading itself (LargeTitle.ts); `page` is the kept page shown
	props: Schema.Struct({ page: Schema.NullOr(Schema.String), now: Schema.String, titlePage: Schema.optional(PageProp) }),
	model: Schema.Struct({
		pending: Schema.NullOr(Schema.Struct({ page: Schema.String, change: Change })),
		refusal: Schema.NullOr(Schema.Struct({ page: Schema.String, reason: Schema.String })),
		removing: Schema.NullOr(Schema.String),
	}),
	message: PagesMessage,
	reads: { theme: themeSource },
	queries: {
		pages: { query: ListPages, args: () => ({}) },
		bots: { query: WatchBots, args: () => ({}) },
	},
}).make({
	init: () => ({ pending: null, refusal: null, removing: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadPages.make({})),
		PressedPage: ($, { page }) => $.run(push(BotsRoute.Page({ params: { page } }))),
		RequestedChange: ($, { page, change }) =>
			$.model.pending !== null ? $.model : $.evolve({ pending: { page, change }, refusal: null, removing: null }).run(ChangePage.make({ page, change }).pipe(Command.match({
				onSuccess: () => PagesMessage.CompletedChange({ change }),
				onFailure: (e) => PagesMessage.FailedChange({ page, reason: e.reason }),
			}))),
		// a removed page has nothing left to show: back to the list
		CompletedChange: ($, { change }) => (change === "Remove" ? $.evolve({ pending: null }).run(Router.Back.make().pipe(Command.asNoop)) : $.evolve({ pending: null })),
		FailedChange: ($, { page, reason }) => $.evolve({ pending: null, refusal: { page, reason } }),
		PressedRemove: ($, { page }) => ($.model.pending === null ? $.evolve({ removing: page }) : $.model),
		CancelledRemove: ($) => $.evolve({ removing: null }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const list = h.props.page === null ? h.props.titlePage : undefined
		if (!AsyncResult.isSuccess(h.queries.pages)) return h.view.style(s.screen).children(LargeTitle(h, list), QueryView(h, h.queries.pages, { label: "Loading pages", fill: true, retry: PagesMessage.PressedRetry(), ready: () => null }))
		const pages = AsyncResult.getOrElse(h.queries.pages, (): ReadonlyArray<KeptPage> => [])
		const bots = AsyncResult.getOrElse(h.queries.bots, () => [])
		const format = { timeZone, locale: "en-US" }
		const when = (p: KeptPage) => relativeTime(p.updatedAt, h.props.now, format)

		if (h.props.page === null) {
			if (pages.length === 0) return h.view.style(s.screen).children(LargeTitle(h, list), EmptyState(h, { art: "docs", title: "No pages yet", hint: "Ask a bot to keep a page, such as a weekly price watch, and it shows here." }))
			return h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, list)).children(
				LargeTitle(h, list),
				h.text.style(s.lead).children("Pages your bots build and keep up to date. Only you see one until you share it by link."),
				...pages.map((p) => {
					const bot = bots.find((b) => b.id === p.bot)
					return Row(h, {
						key: p.id, bot, showState: false, title: p.title, line: `${p.url === null ? "Only you" : "Shared by link"} · ${p.summary}`, when: when(p),
						onPress: PagesMessage.PressedPage({ page: p.id }), testID: `page-row-${p.id}`,
					})
				}),
			)
		}

		const p = pages.find((x) => x.id === h.props.page)
		if (p === undefined) return h.view.style(s.screen).children(EmptyState(h, { title: "This page is gone", hint: "It was removed, or the link is mistyped." }))
		const bot = bots.find((b) => b.id === p.bot)
		const busy = model.pending?.page === p.id ? model.pending.change : null
		const refusal = model.refusal?.page === p.id ? model.refusal.reason : null
		return h.view.style(s.screen).children(
			h.scroll.style(s.screen).contentContainerStyle(s.page).pipe(pageScroll(h, h.props.titlePage)).children(
				h.text.style(s.title).prop("role", "heading").children(p.title),
				h.view.style(s.byline).prop("accessible", true).children(
					bot !== undefined && PersonaAvatar(h, { persona: bot.persona, size: "sm" }),
					h.text.style(s.bylineText).children(`Kept by ${bot?.name ?? "a bot"} · updated ${when(p)} · ${p.revisions === 1 ? "first version" : `version ${p.revisions}`}`),
				),
				PublicLink(h, {
					key: `link-${p.id}`,
					props: {
						id: p.id, url: p.url, can: ["share"],
						scope: "Anyone with the link can read this page as the bot keeps it. Nothing else.",
						pending: busy === "Share" ? "make" : busy === "Unshare" ? "stop" : null,
						refusal: busy === null ? refusal : null,
					},
					onEmit: only({
						RequestedLink: () => PagesMessage.RequestedChange({ page: p.id, change: "Share" }),
						RequestedStop: () => PagesMessage.RequestedChange({ page: p.id, change: "Unshare" }),
					}),
				}),
				h.view.style(s.article).children(Prose(h, { key: `body-${p.id}`, props: { text: p.body } })),
				h.view.style(s.remove).children(Button(h, {
					label: "Remove page", size: "sm", emphasis: "outline", tone: "danger", busy: busy === "Remove", busyLabel: "Removing…",
					disabled: model.pending !== null && busy !== "Remove", onPress: PagesMessage.PressedRemove({ page: p.id }), testID: "remove-page",
				})),
			),
			ConfirmDialog(h, {
				key: "remove-page",
				open: model.removing === p.id,
				title: `Remove “${p.title}”?`,
				description: p.url === null ? "The bot stops keeping it. This can't be undone." : "The bot stops keeping it, and its link stops working. This can't be undone.",
				confirmLabel: "Remove page",
				onCancel: PagesMessage.CancelledRemove(),
				onConfirm: PagesMessage.RequestedChange({ page: p.id, change: "Remove" }),
			}),
		)
	},
})
