import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type WorkspaceGroup, WorkspaceList } from "../../../../src/WorkspaceList.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({ side: { inlineSize: "min(100%, 18rem)", padding: space.sm, borderRadius: corner.card, backgroundColor: color.raised, borderWidth: 1, borderStyle: "solid", borderColor: color.line } })

const groups: ReadonlyArray<WorkspaceGroup> = [
	{ id: "web", name: "fieldwork/web", workspaces: [
		{ id: "hotkeys", title: "Improve hotkeys", branch: "maya/hotkeys", href: "#hotkeys", status: "running", age: "4m" },
	] },
	{ id: "api", name: "fieldwork/api", workspaces: [] },
]

// the list names its rows: "New session", "No sessions yet"
export const WorkspaceListSessions = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.side)).children(
		WorkspaceList(h, { props: { label: "Sessions", groups, noun: "session" } }),
	)

export const example = {
	title: "Your own noun",
	description: "Call the rows what your app calls them. `noun` names the New row and an empty group; give `nouns` when an s won't do.",
	order: 1,
}
