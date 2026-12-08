import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Icon } from "../../../../native/Icon.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { ListBoards } from "../../queries/ListBoards.ts"
import { ReloadBoards } from "../../queries/ReloadBoards.ts"
import { BoardRoute } from "../../routes.ts"

// The team's boards on a phone: a row each, with its team and how many shapes it holds. A row opens
// the board over the list.

const BoardListMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedBoard: { id: Schema.String } })

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingVertical: t.space.md },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row + 16, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	tile: { width: 40, height: 40, borderRadius: t.corner.control, alignItems: "center", justifyContent: "center", backgroundColor: t.color.raised },
	text: { flex: 1, minWidth: 0, gap: 2 },
	name: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, fontWeight: t.weight.medium },
	meta: { ...t.type.meta, color: t.color.muted },
} as const))

export const BoardList = Native.component({
	name: "BoardList",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: BoardListMessage,
	reads: { theme: themeSource },
	queries: { boards: { query: ListBoards, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadBoards.make()),
		PressedBoard: ($, { id }) => $.run(Router.push(BoardRoute, BoardRoute.Board({ params: { id }, search: {} })).pipe(Command.asNoop)),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.boards
		const page = h.props.page
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, result, { label: "Loading boards", fill: true, retry: BoardListMessage.PressedRetry(), ready: () => null }))
		if (result.value.length === 0) return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "No boards yet", hint: "Start one in the browser; it shows up here." }))
		// the large title sits right under the bar
		return h.scroll.style(s.screen).contentContainerStyle({ ...s.content, ...(drawsLargeTitle(h, page) ? { paddingTop: 0 } : {}) }).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			...result.value.map((board, i) =>
				Pressable(h, { onPress: BoardListMessage.PressedBoard({ id: board.id }), props: { ...pressFeedback(s.rowPressed) } })
					.key(board.id)
					.style(s.row)
					.prop("role", "button")
					.prop("accessibilityLabel", `${board.name}, ${board.team}`)
					.prop("testID", `board-row-${board.id}`)
					.children(
						h.view.style(s.tile).children(Icon(h, "board", { size: 20, color: theme.color.muted })),
						h.view.style(s.text).children(
							h.text.style(s.name).prop("numberOfLines", 1).children(board.name),
							h.text.style(s.meta).prop("numberOfLines", 1).children(`${board.team} · ${board.shapes} ${board.shapes === 1 ? "shape" : "shapes"}`),
						),
						Icon(h, "forward", { size: 16, color: theme.color.faint }),
						i < result.value.length - 1 && RowSeparator(h, { inset: theme.space.xl + 40 + theme.space.md }),
					)),
		)
	},
})
