import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, UiSchema } from "effect/ui"
import { AsyncResult } from "effect/reactivity"
import { Layer, Option, Schema } from "effect"
import { only } from "../../../../Emit.ts"
import { Favorite, favoriteKey } from "../../../../domain/Favorites.ts"
import { pushTo } from "../../../../layout/stack.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Icon } from "../../../../native/Icon.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Menu } from "../../../../native/Menu.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { pressFeedback, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { favoriteHref, favoriteIcon, favoriteKindName } from "../../domain/Favorites.ts"
import { favoritesChange } from "../../favorites.ts"
import { ListFavorites } from "../../queries/Favorites.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { ChangeFavorites } from "../../writes.ts"

// Favorites on a phone: what the person starred, in the drawer's order. A tap opens one; its menu
// moves it up or down, or takes the star off.

const push = pushTo(IssueTrackerRoute)

const FavoritesMessage = UiSchema.TaggedEnum({
	PressedFavorite: { href: Schema.String },
	PickedAction: { favorite: Favorite, action: Schema.String },
	Refused: { reason: Schema.String },
	Saved: {},
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { gap: t.space.md, padding: t.space.lg, paddingBottom: t.space.xxl },
	lede: { ...t.type.meta, color: t.color.muted },
	list: { borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingEnd: t.space.xs },
	main: { flex: 1, flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + t.space.md, paddingVertical: t.space.sm, paddingStart: t.space.lg },
	text: { flex: 1, gap: t.space.xxs },
	name: { ...t.type.body, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	pressed: { backgroundColor: t.color.hover },
	problem: { ...t.type.meta, color: t.color.danger },
} as const))

const ACTIONS = ["up", "down", "remove"] as const

const FavoritesScreenNoDeps = Native.component({
	name: "TrackerFavorites",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ problem: Schema.NullOr(Schema.String) }),
	message: FavoritesMessage,
	reads: { theme: themeSource },
	queries: {
		favorites: { query: ListFavorites, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
	},
}).make({
	init: () => ({ problem: null }),
	update: {
		PressedFavorite: ($, { href }) => Option.match(IssueTrackerRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		PickedAction: ($, { favorite, action }) => {
			const picked = ACTIONS.find((a) => a === action)
			const change = picked === undefined ? null : favoritesChange(AsyncResult.getOrElse($.queries.favorites, () => []), favorite, picked)
			return change === null ? $.model : $.evolve({ problem: null }).run(ChangeFavorites.make({ change }).pipe(Command.match({
				onSuccess: () => FavoritesMessage.Saved(),
				onFailure: ({ reason }) => FavoritesMessage.Refused({ reason }),
			})))
		},
		Saved: ($) => $.model,
		Refused: ($, { reason }) => $.evolve({ problem: reason }),
		PressedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const page = h.props.page
		const favorites = AsyncResult.getOrElse(h.queries.favorites, () => [])
		const first = AsyncResult.getOrElse(h.queries.views, () => [])[0]?.id
		if (!AsyncResult.isSuccess(h.queries.favorites)) {
			return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.favorites, { label: "Loading your favorites", fill: true, retry: FavoritesMessage.PressedRetry(), ready: () => null }))
		}
		const body = favorites.length === 0
			? EmptyState(h, { title: "Nothing starred yet", hint: "Tap the star on an issue, a project, a cycle or a view, and it shows here and in the drawer." })
			: h.view.style(s.list).children(...favorites.map((f, i) => {
				const href = favoriteHref(f, first)
				return h.view.key(favoriteKey(f)).children(
					h.view.style(s.row).prop("testID", `favorite-row-${favoriteKey(f)}`).children(
						Pressable(h, { onPress: FavoritesMessage.PressedFavorite({ href }), props: { ...pressFeedback(s.pressed) } })
							.style(s.main).prop("role", "link").prop("accessibilityLabel", `${f.label}, ${favoriteKindName(f.kind)}`)
							.children(
								Icon(h, favoriteIcon(f.kind), { size: 18, color: theme.color.muted }),
								h.view.style(s.text).children(
									h.text.style(s.name).prop("numberOfLines", 1).children(f.label),
									h.text.style(s.meta).children(favoriteKindName(f.kind)),
								),
							),
						Menu(h, {
							key: `menu:${favoriteKey(f)}`,
							props: {
								label: `${f.label} options`, iconOnly: true, emphasis: "ghost", size: "sm", align: "end",
								entries: [
									{ _tag: "Item", value: "up", label: "Move up", disabled: i === 0 },
									{ _tag: "Item", value: "down", label: "Move down", disabled: i === favorites.length - 1 },
									{ _tag: "Item", value: "remove", label: "Remove from favorites", tone: "danger" },
								],
							},
							onEmit: only({ RequestedPick: ({ value }) => FavoritesMessage.PickedAction({ favorite: f, action: value }) }),
						}),
					),
					i < favorites.length - 1 && RowSeparator(h, { inset: theme.space.lg + 18 + theme.space.md }),
				)
			}))
		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).pipe(pageScroll(h, page)).children(
				LargeTitle(h, page),
				h.view.style(s.content).children(
					h.text.style(s.lede).children("What you starred, in the drawer's order. Only you see these."),
					model.problem !== null && h.text.style(s.problem).prop("role", "alert").children(model.problem),
					body,
				),
			),
		)
	},
})

export const FavoritesScreen = FavoritesScreenNoDeps.pipe(Component.provide(Layer.mergeAll(ListFavorites.layer, ListViews.layer, ChangeFavorites.layer).pipe(Layer.provide(IssuesLive))))
