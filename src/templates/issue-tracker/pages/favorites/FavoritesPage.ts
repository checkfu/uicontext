import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, FrameIcon, PageBar } from "../../../../AppFrame.ts"
import { Button } from "../../../../Button.ts"
import { Favorite, favoriteKey } from "../../../../domain/Favorites.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { liveRegion, sx } from "../../../../Sx.ts"
import { color, corner, density, font, motion, space } from "../../../../tokens.stylex.ts"
import { favoriteHref, favoriteIcon, favoriteKindName } from "../../domain/Favorites.ts"
import { favoritesChange } from "../../favorites.ts"
import { ListFavorites } from "../../queries/Favorites.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { ChangeFavorites } from "../../writes.ts"

// `/favorites`: what the person starred, in the order the sidebar shows it. Move one up or down, or
// take its star off. Only they see it.

export const FavoritesPageMessage = UiSchema.TaggedEnum({
	ClickedMove: { favorite: Favorite, action: Schema.Literals(["up", "down", "remove"]) },
	Refused: { reason: Schema.String },
	Saved: {},
	ClickedRetry: {},
})

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 720, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg }, boxSizing: "border-box", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", alignContent: "start", gap: space.lg },
	lede: { margin: 0, fontSize: font.sm, color: color.muted, maxWidth: "60ch" },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)" },
	row: {
		// no lines between rows: an inset band that arrives at once and lingers as it leaves
		display: "flex", alignItems: "center", gap: space.sm, minHeight: density.listRow, paddingBlock: space.xs, paddingInlineStart: space.md, paddingInlineEnd: space.xs, borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":active": color.pressed, ["@media (hover: hover) and (pointer: fine)"]: { default: "transparent", ":hover": color.hover, ":active": color.pressed } },
		transitionProperty: "background-color", transitionDuration: { default: motion.hover, ["@media (hover: hover) and (pointer: fine)"]: { default: motion.hover, ":hover": "0s" } }, transitionTimingFunction: motion.ease,
	},
	icon: { display: "grid", placeItems: "center", flexShrink: 0, color: color.muted },
	link: { flexGrow: 1, minWidth: 0, color: color.fg, textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textUnderlineOffset: 3, ":hover": { textDecoration: { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	kind: { flexShrink: 0, fontSize: font.xs, color: color.faint, display: { default: null, [narrow]: "none" } },
	tools: { display: "flex", flexShrink: 0, gap: space.xxs },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
	// the chevrons turn to point up and down
	plain: { display: "grid" },
	up: { display: "grid", transform: "rotate(90deg)" },
	down: { display: "grid", transform: "rotate(90deg)" },
})

export const FavoritesPageNoDeps = Html.component({
	name: "TrackerFavoritesPage",
	props: Schema.Struct({}),
	model: Schema.Struct({ problem: Schema.NullOr(Schema.String) }),
	message: FavoritesPageMessage,
	queries: {
		favorites: { query: ListFavorites, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
	},
}).make({
	init: () => ({ problem: null }),
	update: {
		ClickedMove: ($, { favorite, action }) => {
			const change = favoritesChange(AsyncResult.getOrElse($.queries.favorites, () => []), favorite, action)
			return change === null ? $.model : $.evolve({ problem: null }).run(ChangeFavorites.make({ change }).pipe(Command.match({
				onSuccess: () => FavoritesPageMessage.Saved(),
				onFailure: ({ reason }) => FavoritesPageMessage.Refused({ reason }),
			})))
		},
		Saved: ($) => $.model,
		Refused: ($, { reason }) => $.evolve({ problem: reason }),
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h, model) => {
		const favorites = AsyncResult.getOrElse(h.queries.favorites, () => [])
		const first = AsyncResult.getOrElse(h.queries.views, () => [])[0]?.id
		const tool = (favorite: Favorite, action: "up" | "down" | "remove", label: string, icon: "back" | "forward" | "close", disabled: boolean) =>
			Button(h, { size: "sm", emphasis: "ghost", iconOnly: true })
				.attrs({ type: "button", "aria-label": `${label}: ${favorite.label}`, title: label, disabled: disabled ? "" : undefined })
				.on("click", FavoritesPageMessage.ClickedMove({ favorite, action }))
				.children(h.span.attrs(sx(action === "up" ? styles.up : action === "down" ? styles.down : styles.plain)).children(FrameIcon(h, icon, 14)))
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Favorites" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.p.attrs(sx(styles.lede)).children("What you starred, in the order the sidebar shows it. Only you see your favorites."),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.problem) }).children(model.problem),
				QueryView(h, h.queries.favorites, {
					label: "Loading your favorites",
					loading: () => SkeletonList(h, { label: "Loading your favorites", shape: "rows", count: 3 }),
					isEmpty: () => favorites.length === 0,
					empty: () => EmptyState(h, { headingLevel: 2, title: "Nothing starred yet", hint: "Star an issue, a project, a cycle or a view from its page, and it shows here and in the sidebar.", actions: [h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Issues()) }).children("Go to issues")] }),
					copy: { Unreachable: "Couldn’t load your favorites." },
					retry: FavoritesPageMessage.ClickedRetry(),
					ready: () => h.ul.attrs({ "aria-label": "Favorites", ...sx(styles.list) }).children(...favorites.map((f, i) =>
						h.li.key(favoriteKey(f)).attrs(sx(styles.row)).children(
							h.span.attrs(sx(styles.icon)).children(FrameIcon(h, favoriteIcon(f.kind))),
							h.a.attrs({ href: favoriteHref(f, first), title: f.label, ...sx(styles.link) }).children(f.label),
							h.span.attrs(sx(styles.kind)).children(favoriteKindName(f.kind)),
							h.span.attrs(sx(styles.tools)).children(
								tool(f, "up", "Move up", "back", i === 0),
								tool(f, "down", "Move down", "forward", i === favorites.length - 1),
								tool(f, "remove", "Remove from favorites", "close", false),
							),
						))),
				}),
			)),
		)
	},
})

export const FavoritesPage = FavoritesPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListFavorites.layer, ListViews.layer, ChangeFavorites.layer).pipe(Layer.provide(IssuesLive))))
