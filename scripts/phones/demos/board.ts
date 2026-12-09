import type { BoardProps } from "../../../src/Board.core.ts"
import { Board } from "../../../src/native/Board.ts"
import { scene } from "../demo.ts"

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
}

export default scene((h) => Board(h, { props: board }))
