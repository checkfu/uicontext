import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Icon } from "../../../../native/Icon.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { ListBoards } from "../../queries/ListBoards.ts"
import { BoardRoute } from "../../routes.ts"

// The team's boards on a phone: a row each, with its team and how many shapes it holds. A row opens
// the board over the list.

const BoardListMessage = UiSchema.TaggedEnum({ PressedBoard: { id: Schema.String } })

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingVertical: t.space.md },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row + 16, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	rowPressed: { backgroundColor: t.color.hover },
	tile: { width: 40, height: 40, borderRadius: t.corner.control, alignItems: "center", justifyContent: "center", backgroundColor: t.color.raised },
	text: { flex: 1, minWidth: 0, gap: 2 },
	name: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, fontWeight: t.weight.medium },
	meta: { ...t.type.meta, color: t.color.muted },
	loading: { padding: t.space.xl, gap: t.space.md },
} as const))

export const BoardList = Native.component({
	name: "BoardList",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: BoardListMessage,
	reads: { theme: themeSource },
	queries: { boards: { query: ListBoards, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedBoard: ($, { id }) => $.run(Router.push(BoardRoute, BoardRoute.Board({ params: { id }, search: {} })).pipe(Command.asNoop)),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.boards
		if (AsyncResult.isInitial(result)) return h.view.style(s.screen).children(h.view.style(s.loading).children([0, 1, 2].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 56 })))))
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(EmptyState(h, { title: "Couldn't load your boards", hint: "Check your connection and try again." }))
		if (result.value.length === 0) return h.view.style(s.screen).children(EmptyState(h, { title: "No boards yet", hint: "Start one in the browser; it shows up here." }))
		return h.scroll.style(s.screen).contentContainerStyle(s.content).children(
			...result.value.map((board) =>
				Pressable(h, { onPress: BoardListMessage.PressedBoard({ id: board.id }), props: { pressedStyle: s.rowPressed } })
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
					)),
		)
	},
})
