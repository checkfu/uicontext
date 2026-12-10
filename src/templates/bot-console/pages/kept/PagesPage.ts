import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { SidebarButton } from "../../../../AppShell.ts"
import { FrameIcon } from "../../../../AppFrame.ts"
import { Button } from "../../../../Button.ts"
import { ConfirmDialog } from "../../../../Dialog.ts"
import { formatStamp } from "../../../../domain/Time.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { PersonaAvatar } from "../../../../Persona.ts"
import { Prose } from "../../../../Prose.ts"
import { PublicLink } from "../../../../PublicLink.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { liveRegion, sx } from "../../../../Sx.ts"
import { color, corner, density, font, leading, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { only } from "../../../../Emit.ts"
import { Bot, type KeptPage, timeZone } from "../../domain/Bot.ts"
import { ListPages, ReloadPages } from "../../queries/ListPages.ts"
import { BotsRoute, pageHref, pagesHref } from "../../routes.ts"
import { ChangePage } from "../../writes.ts"
import { BotsLive } from "../../services/Bots.ts"

// `/pages` and `/pages/:page`: what bots build and keep up to date, such as a price watch or a week's
// support. Each page is private until you make a link; turning the link off retires that address, and
// Remove takes the page away after asking.

const Change = Schema.Literals(["Share", "Unshare", "Remove"])

export const PagesPageMessage = UiSchema.TaggedEnum({
	RequestedChange: { page: Schema.String, change: Change },
	CompletedChange: { page: Schema.String, change: Change },
	FailedChange: { page: Schema.String, reason: Schema.String },
	ClickedRemove: { page: Schema.String },
	CancelledRemove: {},
	ClickedRetry: {},
})

const phone = "@container pages (max-width: 639px)"

const styles = stylex.create({
	root: { containerName: "pages", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: density.header, paddingInline: { default: space.xxl, [phone]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, flexGrow: 1, minWidth: 0, fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	back: { display: "inline-flex", alignItems: "center", gap: space.xs, fontSize: font.sm, textDecoration: "none", color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } } },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.lg, width: "100%", maxWidth: 720, marginInline: "auto", boxSizing: "border-box", padding: { default: space.xxl, [phone]: space.lg } },
	lead: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: space.sm },
	card: {
		display: "flex", gap: space.md, alignItems: "flex-start", padding: space.lg, borderRadius: corner.card, textDecoration: "none", color: color.fg,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	cardText: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0, flexGrow: 1 },
	cardTitle: { fontWeight: weight.semibold, fontSize: font.base, overflowWrap: "anywhere" },
	summary: { color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	meta: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, color: color.faint, fontSize: font.xs },
	shared: { display: "inline-flex", alignItems: "center", gap: space.xxs, color: color.success },
	page: { display: "flex", flexDirection: "column", gap: space.md },
	byline: { display: "flex", alignItems: "center", gap: space.sm, color: color.muted, fontSize: font.sm },
	article: { paddingBlock: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	remove: { alignSelf: "flex-start" },
	refusal: { margin: 0, color: color.danger, fontSize: font.sm },
})

const Props = Schema.Struct({ page: Schema.NullOr(Schema.String), bots: Schema.Array(Bot), now: Schema.String, sidebarId: Schema.String })
const Model = Schema.Struct({
	/** the change on its way */
	pending: Schema.NullOr(Schema.Struct({ page: Schema.String, change: Change })),
	refusal: Schema.NullOr(Schema.Struct({ page: Schema.String, reason: Schema.String })),
	removing: Schema.NullOr(Schema.String),
})

export const PagesPageNoDeps = Html.component({
	name: "PagesPage",
	props: Props,
	model: Model,
	message: PagesPageMessage,
	reads: { locale: localeSource },
	queries: { pages: { query: ListPages, args: () => ({}) } },
	restore: () => ({ pending: null, refusal: null, removing: null }),
}).make({
	init: () => ({ pending: null, refusal: null, removing: null }),
	update: {
		RequestedChange: ($, { page, change }) =>
			$.model.pending !== null ? $.model : $.evolve({ pending: { page, change }, refusal: null, removing: null }).run(ChangePage.make({ page, change }).pipe(Command.match({
				onSuccess: () => PagesPageMessage.CompletedChange({ page, change }),
				onFailure: (e) => PagesPageMessage.FailedChange({ page, reason: e.reason }),
			}))),
		// a removed page has nothing left to show: back to the list
		CompletedChange: ($, { change }) =>
			change === "Remove" ? $.evolve({ pending: null }).run(Router.push(BotsRoute, BotsRoute.Pages()).pipe(Command.asNoop)) : $.evolve({ pending: null }),
		FailedChange: ($, { page, reason }) => $.evolve({ pending: null, refusal: { page, reason } }),
		ClickedRemove: ($, { page }) => ($.model.pending === null ? $.evolve({ removing: page }) : $.model),
		CancelledRemove: ($) => $.evolve({ removing: null }),
		ClickedRetry: ($) => $.run(ReloadPages.make({})),
	},
	view: (h, model) => {
		const { bots, now } = h.props
		const stamp = (iso: string) => formatStamp(iso, now, { timeZone, locale: localeOf(h, undefined) ?? "en-US" })
		const botOf = (page: KeptPage) => bots.find((b) => b.id === page.bot)
		const pages = AsyncResult.getOrElse(h.queries.pages, (): ReadonlyArray<KeptPage> => [])
		const open = h.props.page === null ? undefined : pages.find((p) => p.id === h.props.page)
		const removing = model.removing === null ? undefined : pages.find((p) => p.id === model.removing)

		const card = (p: KeptPage) => {
			const bot = botOf(p)
			return h.li.key(p.id).children(h.a.attrs({ href: pageHref(p.id), ...sx(styles.card) }).children(
				bot !== undefined && h.span.attrs({ "aria-hidden": "true" }).children(PersonaAvatar(h, { persona: bot.persona, size: "sm" })),
				h.span.attrs(sx(styles.cardText)).children(
					h.span.attrs(sx(styles.cardTitle)).children(p.title),
					h.span.attrs(sx(styles.summary)).children(p.summary),
					h.span.attrs(sx(styles.meta)).children(
						`${bot?.name ?? "A bot"} · updated ${stamp(p.updatedAt)}`,
						p.url !== null && h.span.attrs(sx(styles.shared)).children(FrameIcon(h, "globe", 12), "Shared by link"),
					),
				),
			))
		}

		const list = () => QueryView(h, h.queries.pages, {
			label: "Loading pages",
			loading: () => SkeletonList(h, { label: "Loading pages", shape: "rows", count: 3 }),
			copy: { Unreachable: "Couldn’t load the pages." },
			retry: PagesPageMessage.ClickedRetry(),
			isEmpty: (all) => all.length === 0,
			empty: () => EmptyState(h, { headingLevel: 2, art: "docs", title: "No pages yet", hint: "Ask a bot to keep a page, such as a weekly price watch, and it shows here." }),
			ready: (all) => h.ul.attrs({ "aria-label": "Pages", ...sx(styles.list) }).children(all.map(card)),
		})

		const detail = (p: KeptPage) => {
			const bot = botOf(p)
			const busy = model.pending?.page === p.id ? model.pending.change : null
			const refusal = model.refusal?.page === p.id ? model.refusal.reason : null
			return h.div.attrs(sx(styles.page)).children(
				h.div.attrs(sx(styles.byline)).children(
					bot !== undefined && h.span.attrs({ "aria-hidden": "true" }).children(PersonaAvatar(h, { persona: bot.persona, size: "sm" })),
					`Kept by ${bot?.name ?? "a bot"} · updated ${stamp(p.updatedAt)} · ${p.revisions === 1 ? "first version" : `version ${p.revisions}`}`,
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
						RequestedLink: () => PagesPageMessage.RequestedChange({ page: p.id, change: "Share" }),
						RequestedStop: () => PagesPageMessage.RequestedChange({ page: p.id, change: "Unshare" }),
					}),
				}),
				h.article.attrs({ "aria-label": p.title, ...sx(styles.article) }).children(Prose(h, p.body)),
				Button(h, { size: "sm", emphasis: "outline", tone: "danger", style: styles.remove })
					.attrs({ "aria-disabled": model.pending !== null ? "true" : undefined })
					.on("click", PagesPageMessage.ClickedRemove({ page: p.id }))
					.children(busy === "Remove" ? "Removing…" : "Remove page"),
			)
		}

		const missing = h.props.page !== null && open === undefined && AsyncResult.isSuccess(h.queries.pages)
		return h.section.attrs({ "aria-labelledby": "pages-title", ...sx(styles.root) }).children(
			h.header.attrs(sx(styles.head)).children(
				SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show bots" }),
				h.props.page !== null && h.a.attrs({ href: pagesHref(), "aria-label": "All pages", ...sx(styles.back) }).children(FrameIcon(h, "back", 15)),
				h.h1.attrs({ id: "pages-title", ...sx(styles.title) }).children(open?.title ?? "Pages"),
			),
			h.div.attrs(sx(styles.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.refusal) }).children(model.refusal !== null && open === undefined ? model.refusal.reason : null),
				missing
					? EmptyState(h, { headingLevel: 2, title: "This page is gone", hint: "It was removed, or the link is mistyped.", actions: [h.a.attrs({ href: pagesHref() }).children("See all pages")] })
					: open !== undefined
						? detail(open)
						: h.props.page === null && h.p.attrs(sx(styles.lead)).children("Pages your bots build and keep up to date. Only you see one until you share it by link."),
				!missing && open === undefined && h.props.page === null && list(),
			)),
			ConfirmDialog(h, {
				key: "remove-page",
				open: removing !== undefined,
				title: removing === undefined ? "Remove this page?" : `Remove “${removing.title}”?`,
				description: removing?.url === null || removing === undefined
					? "The bot stops keeping it. This can't be undone."
					: "The bot stops keeping it, and its link stops working. This can't be undone.",
				confirmLabel: "Remove page",
				onCancel: PagesPageMessage.CancelledRemove(),
				onConfirm: removing === undefined ? PagesPageMessage.CancelledRemove() : PagesPageMessage.RequestedChange({ page: removing.id, change: "Remove" }),
			}),
		)
	},
})

export const PagesPage = PagesPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListPages.layer, ChangePage.layer).pipe(Layer.provide(BotsLive))))
