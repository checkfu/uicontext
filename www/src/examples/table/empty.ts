import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Table } from "../../../../src/Table.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({
	frame: { inlineSize: "min(100%, 32rem)" },
})

interface Deploy {
	readonly id: string
	readonly service: string
	readonly at: string
}

const deploys: ReadonlyArray<Deploy> = []

export const NoDeploys = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		Table(h, {
			caption: "Deploys today",
			rows: deploys,
			rowKey: (deploy) => deploy.id,
			// one row across every column, so the headings still say what will be here
			empty: "Nothing deployed today.",
			columns: [
				{ key: "service", heading: "Service", rowHeader: true, cell: (deploy) => deploy.service },
				{ key: "at", heading: "Time", cell: (deploy) => deploy.at },
			],
		}),
	)

export const example = { title: "Empty", description: "With no rows, the table keeps its headings and says why it's empty.", order: 1 }
