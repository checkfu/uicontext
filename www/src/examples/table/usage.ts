import type { Html } from "effect/ui/html"
import { Table } from "../../../../src/Table.ts"

interface Project {
	readonly id: string
	readonly name: string
	readonly owner: string
}

export const ProjectTable = <M>(h: Html.H<M>, projects: ReadonlyArray<Project>) =>
	Table(h, {
		caption: "Projects",
		rows: projects,
		rowKey: (project) => project.id,
		empty: "No projects yet.",
		columns: [
			{ key: "name", heading: "Name", rowHeader: true, cell: (project) => project.name },
			{ key: "owner", heading: "Owner", cell: (project) => project.owner },
		],
	})
