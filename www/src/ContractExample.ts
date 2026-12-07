import { Html } from "effect/ui/html"
import { Schema } from "effect"
import composerSource from "../../verification/registry-consumer/cases/composer/src/entry.ts?raw"
import toolsSource from "../../verification/registry-consumer/cases/contracts/src/entry.ts?raw"
import editorSource from "../../verification/registry-consumer/cases/contracts/src/notes.ts?raw"
import tableSource from "../../verification/registry-consumer/cases/contracts/src/workflows.ts?raw"
import { CodeLines } from "./Code.ts"
import { sourceHref } from "./components.ts"
import { contracts, type ContractSlug } from "./ComponentContracts.ts"
import { highlight } from "./Highlight.ts"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../src/Sx.ts"
import { color, weight } from "../../src/tokens.stylex.ts"

const styles = stylex.create({
	root: { minWidth: 0, display: "grid", gap: "0.75rem" },
	summary: { width: "fit-content", fontSize: "0.875rem", fontWeight: weight.medium, cursor: "pointer" },
	code: { maxBlockSize: "32rem", borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: "0.75rem" },
	link: { fontSize: "0.875rem" },
})

const source: Record<ContractSlug, string> = {
	editor: editorSource,
	"data-grid": tableSource,
	composer: composerSource,
	"agent-tools": toolsSource,
}

export const ContractExample = Html.component({
	name: "ContractExample",
	props: Schema.Struct({ slug: Schema.Literals(Object.keys(contracts) as Array<ContractSlug>) }),
	model: Schema.Null,
	message: Schema.Never,
}).make({
	init: () => null,
	update: {},
	view: (h) => {
		const slug = h.props.slug
		const { file, fixture } = contracts[slug]
		return h.details.attrs(sx(styles.root)).children(
			h.summary.attrs(sx(styles.summary)).children("View a complete app example"),
			CodeLines(h, { lines: highlight(source[slug].trimEnd()), lang: "ts", label: `${file}, a complete example`, style: styles.code }),
			h.a.attrs({ href: sourceHref(`verification/registry-consumer/cases/${fixture}/src/${file}`), ...sx(styles.link) }).children(file + " on GitHub"),
		)
	},
})
