import { only } from "../../../src/Emit.ts"
import type { BoardProps } from "../../../src/Board.core.ts"
import { Board } from "../../../src/native/Board.ts"
import type { Item } from "../../../src/domain/Record.ts"
import { type Draw, scene } from "../demo.ts"

const board: BoardProps = {
	label: "Tasks",
	fields: [
		{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "doing", label: "Doing" }, { value: "done", label: "Done" }] },
		{ key: "points", label: "Points", kind: "number" },
	],
	records: [
		{ id: "t1", title: "Write the brief", prefix: "T-1", values: { status: "todo", points: 3 } },
		{ id: "t2", title: "Draw the flows", prefix: "T-2", values: { status: "todo", points: 5 } },
		{ id: "t3", title: "Ship it", prefix: "T-3", values: { status: "doing", points: 8 } },
	],
	view: { groupBy: "status" },
	total: "points",
	create: "New task",
	shortcuts: [{ key: "s", field: "status" }],
	// a card held and let go in place opens its sheet: Move to, its fields' choices, then these
	menu: { entries: [{ _tag: "Item", value: "archive", label: "Put away" }] },
}

const BoardDemo: Draw = (h, s) => {
	const records = s.get<ReadonlyArray<Item>>("records", board.records)
	return Board(h, {
		key: "board",
		props: { ...board, records },
		onEmit: only({
			RequestedEdit: ({ item, key, value }) => s.to("records", records.map((r) => (r.id === item ? { ...r, values: { ...r.values, [key]: value } } : r))),
			RequestedAction: ({ items }) => s.to("records", records.filter((r) => !items.includes(r.id))),
		}),
	})
}

export default scene(BoardDemo)
