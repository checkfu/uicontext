import type { Html } from "effect/ui/html"
import type { MapColumn, MapLink } from "../../../../src/domain/WorkspaceMap.ts"
import { WorkspaceMap } from "../../../../src/WorkspaceMap.ts"

// derive the columns and links from what runs (each workflow's steps), never keep them by hand
export const Map = <M>(h: Html.H<M>, columns: ReadonlyArray<MapColumn>, links: ReadonlyArray<MapLink>) =>
	WorkspaceMap(h, {
		props: {
			label: "Workspace map", columns, links,
			kinds: [{ id: "form", label: "Form", tone: "info" }, { id: "workflow", label: "Workflow", tone: "neutral" }, { id: "table", label: "Table", tone: "success" }],
		},
	})
