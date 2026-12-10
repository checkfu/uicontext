import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../Avatar.ts"
import { Button } from "../../../../Button.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, motion, space, weight, stroke } from "../../../../tokens.stylex.ts"
import { since } from "../../../shared/clock.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { pathOf } from "../../domain/Brain.ts"
import { type InboxItem, isNotice, nameOf, roleVerb, unreadNotices } from "../../domain/Doc.ts"
import { GetInbox } from "../../queries/GetInbox.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { pageHref, SIDEBAR } from "../../routes.ts"
import { DocsLive } from "../../services/Docs.ts"
import { AnswerRequest, ReadNotices } from "../../writes.ts"
import { formatTime } from "../../../../domain/Time.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/inbox`: what's waiting on you. People asking for access to a page come first, to let in or
// decline; then pages you own whose verification has run out or runs out within two weeks, as
// reminders to check them and verify again; then the places people mentioned you. Each row opens
// the page, at the mention's block. A notice reads as unread (a dot, its title in bold) until it's
// opened; Mark all as read reads them all.

const styles = stylex.create({
	body: { width: "100%", maxWidth: 760, marginInline: "auto", boxSizing: "border-box", paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, paddingBlock: space.xl, display: "grid", gap: space.xl },
	group: { display: "grid", gap: space.xs },
	heading: { margin: 0, color: color.muted, fontSize: font.sm, fontWeight: weight.medium },
	list: { display: "grid", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	row: {
		display: "grid", gridTemplateColumns: "28px minmax(0, 1fr) auto", columnGap: space.md, rowGap: space.xxs, alignItems: "center",
		minHeight: { default: `calc(${density.row} + 16px)`, "@media (pointer: coarse)": 60 }, paddingBlock: space.md, paddingInline: space.md, borderRadius: corner.control, color: color.fg, textDecoration: "none",
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	icon: { fontSize: font.lg, textAlign: "center" },
	title: { minWidth: 0, fontSize: font.base, fontWeight: weight.regular, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	unread: { fontWeight: weight.semibold },
	end: { display: "flex", alignItems: "center", gap: space.sm },
	dot: { width: 8, height: 8, borderRadius: corner.pill, backgroundColor: color.accent, flexShrink: 0 },
	tools: { display: "flex", justifyContent: "flex-end", marginBlockEnd: `calc(-1 * ${space.lg})` },
	when: { flexShrink: 0, color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	detail: { gridColumnStart: "2", gridColumnEnd: "4", minWidth: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5, overflowWrap: "anywhere",
		display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" },
	warn: { color: color.warning, fontWeight: weight.medium },
	ask: {
		display: "grid", gridTemplateColumns: "28px minmax(0, 1fr)", columnGap: space.md, rowGap: space.sm, alignItems: "center",
		paddingBlock: space.md, paddingInline: space.md, borderRadius: corner.control,
	},
	askTitle: { minWidth: 0, fontSize: font.base, color: color.fg, overflowWrap: "anywhere" },
	pageLink: { color: color.fg, fontWeight: weight.medium, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	note: { gridColumnStart: "2", margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5, overflowWrap: "anywhere" },
	answers: { gridColumnStart: "2", display: "flex", flexWrap: "wrap", gap: space.sm },
})

const day = (iso: string) => formatTime(Date.parse(iso), { locale: "en" }, { month: "short", day: "numeric" })

const InboxPageMessage = UiSchema.TaggedEnum({
	ClickedRetry: {},
	/** let someone in at the role they asked for, or decline (`role` null) */
	ClickedAnswer: { request: Schema.String, role: Schema.NullOr(Schema.String) },
	/** a notice opened: it's read */
	OpenedNotice: { id: Schema.String },
	ClickedMarkAllRead: { ids: Schema.Array(Schema.String) },
})

export const InboxPageNoDeps = Html.component({
	name: "InboxPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({}),
	message: InboxPageMessage,
	reads: { locale: localeSource },
	queries: {
		inbox: { query: GetInbox, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		ClickedRetry: ($) => $.run(ReloadDocs.make()),
		ClickedAnswer: ($, { request, role }) => $.run(AnswerRequest.make({ request, role })),
		OpenedNotice: ($, { id }) => $.run(ReadNotices.make({ ids: [id], read: true })),
		ClickedMarkAllRead: ($, { ids }) => $.run(ReadNotices.make({ ids, read: true })),
	},
	view: (h) => {
		const tree = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value.pages : []
		const { now } = h.props
		const row = (item: InboxItem) => {
			const page = tree.find((p) => p.id === item.page)
			const title = item.title ?? (page?.title || "Untitled")
			const path = pathOf(tree, item.page)
			const told = item.kind === "automation"
			const unread = isNotice(item) && item.read !== true
			const headline = item.kind === "mention" ? `${nameOf(item.actor ?? "")} mentioned you in ${title}` : item.kind === "reminder" ? `Reminder in ${title}` : told ? `Automation on ${title}` : title
			const link = h.a.attrs({ href: pageHref(item.page, item.block ?? null), ...(unread ? { "aria-label": `Unread: ${headline}` } : {}), ...sx(styles.row) })
			return h.li.key(item.id).children(
				(unread ? link.on("click", InboxPageMessage.OpenedNotice({ id: item.id })) : link).children(
					item.kind === "mention" && item.actor !== undefined
						? Avatar(h, { id: item.actor, name: nameOf(item.actor), size: "sm", decorative: true })
						: h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(item.kind === "reminder" ? "⏰" : told ? "⚡" : (page?.icon ?? "📄")),
					h.span.attrs(sx(styles.title, unread && styles.unread)).children(headline),
					h.span.attrs(sx(styles.end)).children(
						h.span.attrs(sx(styles.when)).children(item.kind === "mention" || item.kind === "reminder" || told ? since(item.at, now, localeOf(h, undefined) ?? "en-US") : day(item.at)),
						unread && h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }),
					),
					h.span.attrs(sx(styles.detail)).children(item.kind === "mention" || item.kind === "reminder" || told
						? (item.excerpt ?? "")
						: [h.span.attrs(sx(styles.warn)).children(item.kind === "expired" ? `Verification ran out ${since(item.at, now, localeOf(h, undefined) ?? "en-US")}.` : `Verification runs out ${since(item.at, now, localeOf(h, undefined) ?? "en-US")}.`),
							` Check it’s still right, then verify it again.${path === "" ? "" : ` In ${path}.`}`]),
				),
			)
		}
		const ask = (item: InboxItem) => {
			const page = tree.find((p) => p.id === item.page)
			const access = item.access!
			const who = nameOf(item.actor ?? "")
			return h.li.key(item.id).attrs(sx(styles.ask)).children(
				Avatar(h, { id: item.actor ?? "", name: who, size: "sm", decorative: true }),
				h.span.attrs(sx(styles.askTitle)).children(
					`${who} asks to ${roleVerb(access.role)} `,
					h.a.attrs({ href: pageHref(item.page), ...sx(styles.pageLink) }).children(`${page?.icon === undefined ? "" : `${page.icon} `}${page?.title || "Untitled"}`),
					h.span.attrs(sx(styles.when)).children(` · ${since(item.at, now, localeOf(h, undefined) ?? "en-US")}`),
				),
				item.excerpt !== undefined && h.p.attrs(sx(styles.note)).children(`“${item.excerpt}”`),
				h.div.attrs(sx(styles.answers)).children(
					Button(h, { size: "sm", tone: "primary" }).on("click", InboxPageMessage.ClickedAnswer({ request: access.request, role: access.role })).children("Let in"),
					Button(h, { size: "sm", emphasis: "ghost" }).on("click", InboxPageMessage.ClickedAnswer({ request: access.request, role: null })).children("Decline"),
				),
			)
		}
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Inbox" }] }),
			h.div.attrs(sx(frame.scroll)).children(QueryView(h, h.queries.inbox, {
				label: "Loading inbox",
				fill: true,
				loading: () => h.div.attrs(sx(styles.body)).children(SkeletonList(h, { label: "Loading inbox", shape: "rows", count: 5 })),
				copy: { Unreachable: "Couldn’t load your inbox." },
				retry: InboxPageMessage.ClickedRetry(),
				isEmpty: (items) => items.length === 0,
				empty: () => EmptyState(h, { headingLevel: 2, title: "Nothing waiting on you", hint: "Requests for access, your reminders, what automations tell you, pages to verify, and mentions of you show up here." }),
				ready: (items) => {
					const asks = items.filter((i) => i.kind === "access" && i.access !== undefined)
					const reminders = items.filter((i) => i.kind === "expiring" || i.kind === "expired")
					const mentions = items.filter((i) => i.kind === "mention")
					const due = items.filter((i) => i.kind === "reminder")
					const told = items.filter((i) => i.kind === "automation")
					const unread = unreadNotices(items)
					return h.div.attrs(sx(styles.body)).children(
						unread.length > 0 && h.div.attrs(sx(styles.tools)).children(
							Button(h, { size: "sm", emphasis: "ghost" }).on("click", InboxPageMessage.ClickedMarkAllRead({ ids: unread })).children("Mark all as read"),
						),
						asks.length > 0 && h.section.attrs({ "aria-labelledby": "inbox-access", ...sx(styles.group) }).children(
							h.h2.attrs({ id: "inbox-access", ...sx(styles.heading) }).children("Access requests"),
							h.ul.attrs(sx(styles.list)).children(asks.map(ask)),
						),
						due.length > 0 && h.section.attrs({ "aria-labelledby": "inbox-reminders", ...sx(styles.group) }).children(
							h.h2.attrs({ id: "inbox-reminders", ...sx(styles.heading) }).children("Reminders"),
							h.ul.attrs(sx(styles.list)).children(due.map(row)),
						),
						told.length > 0 && h.section.attrs({ "aria-labelledby": "inbox-automations", ...sx(styles.group) }).children(
							h.h2.attrs({ id: "inbox-automations", ...sx(styles.heading) }).children("From automations"),
							h.ul.attrs(sx(styles.list)).children(told.map(row)),
						),
						reminders.length > 0 && h.section.attrs({ "aria-labelledby": "inbox-verify", ...sx(styles.group) }).children(
							h.h2.attrs({ id: "inbox-verify", ...sx(styles.heading) }).children("Pages to verify"),
							h.ul.attrs(sx(styles.list)).children(reminders.map(row)),
						),
						mentions.length > 0 && h.section.attrs({ "aria-labelledby": "inbox-mentions", ...sx(styles.group) }).children(
							h.h2.attrs({ id: "inbox-mentions", ...sx(styles.heading) }).children("Mentions"),
							h.ul.attrs(sx(styles.list)).children(mentions.map(row)),
						),
					)
				},
			})),
		)
	},
})

export const InboxPage = InboxPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetInbox.layer, GetWorkspace.layer, AnswerRequest.layer, ReadNotices.layer).pipe(Layer.provide(DocsLive))))
