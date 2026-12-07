import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../Avatar.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, motion, space, weight } from "../../../../tokens.stylex.ts"
import { since } from "../../../shared/clock.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { pathOf } from "../../domain/Brain.ts"
import { type InboxItem, nameOf } from "../../domain/Doc.ts"
import { GetInbox } from "../../queries/GetInbox.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { pageHref, SIDEBAR } from "../../routes.ts"
import { DocsLive } from "../../services/Docs.ts"
import { formatTime } from "../../../../domain/Time.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/inbox`: what's waiting on you. Pages you own whose verification has run out or runs out within
// two weeks come first, as reminders to check them and verify again; then the places people
// mentioned you. Each row opens the page, at the mention's block.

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
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2,
	},
	icon: { fontSize: font.lg, textAlign: "center" },
	title: { minWidth: 0, fontSize: font.base, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	when: { flexShrink: 0, color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	detail: { gridColumnStart: "2", gridColumnEnd: "4", minWidth: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5, overflowWrap: "anywhere",
		display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" },
	warn: { color: color.warning, fontWeight: weight.medium },
})

const day = (iso: string) => formatTime(Date.parse(iso), { locale: "en" }, { month: "short", day: "numeric" })

const InboxPageMessage = UiSchema.TaggedEnum({ ClickedRetry: {} })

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
	update: { ClickedRetry: ($) => $.run(ReloadDocs.make()) },
	view: (h) => {
		const tree = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value.pages : []
		const { now } = h.props
		const row = (item: InboxItem) => {
			const page = tree.find((p) => p.id === item.page)
			const title = page?.title || "Untitled"
			const path = pathOf(tree, item.page)
			return h.li.key(item.id).children(
				h.a.attrs({ href: pageHref(item.page, item.block ?? null), ...sx(styles.row) }).children(
					item.kind === "mention" && item.actor !== undefined
						? Avatar(h, { id: item.actor, name: nameOf(item.actor), size: "sm", decorative: true })
						: h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(page?.icon ?? "📄"),
					h.span.attrs(sx(styles.title)).children(item.kind === "mention" ? `${nameOf(item.actor ?? "")} mentioned you in ${title}` : title),
					h.span.attrs(sx(styles.when)).children(item.kind === "mention" ? since(item.at, now, localeOf(h, undefined) ?? "en-US") : day(item.at)),
					h.span.attrs(sx(styles.detail)).children(item.kind === "mention"
						? (item.excerpt ?? "")
						: [h.span.attrs(sx(styles.warn)).children(item.kind === "expired" ? `Verification ran out ${since(item.at, now, localeOf(h, undefined) ?? "en-US")}.` : `Verification runs out ${since(item.at, now, localeOf(h, undefined) ?? "en-US")}.`),
							` Check it’s still right, then verify it again.${path === "" ? "" : ` In ${path}.`}`]),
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
				empty: () => EmptyState(h, { headingLevel: 2, title: "Nothing waiting on you", hint: "Reminders to verify your pages, and mentions of you, show up here." }),
				ready: (items) => {
					const reminders = items.filter((i) => i.kind !== "mention")
					const mentions = items.filter((i) => i.kind === "mention")
					return h.div.attrs(sx(styles.body)).children(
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

export const InboxPage = InboxPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetInbox.layer, GetWorkspace.layer).pipe(Layer.provide(DocsLive))))
