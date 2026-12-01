import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import composerSource from "../../verification/registry-consumer/cases/composer/src/entry.ts?raw"
import toolsSource from "../../verification/registry-consumer/cases/contracts/src/entry.ts?raw"
import editorSource from "../../verification/registry-consumer/cases/contracts/src/notes.ts?raw"
import tableSource from "../../verification/registry-consumer/cases/contracts/src/workflows.ts?raw"
import { sourceHref } from "./components.ts"
import { contracts, type ContractSlug } from "./ComponentContracts.ts"

const source: Record<ContractSlug, string> = {
	editor: editorSource,
	table: tableSource,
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
		return h.details.attr("class", "contract-example").children(
			h.summary.children("View the executable example"),
			h.pre.attrs({ class: "code-sample", tabindex: "0", "aria-label": "Example source" })
				.children(h.code.attr("translate", "no").children(source[slug].trimEnd())),
			h.a.attr("href", sourceHref(`verification/registry-consumer/cases/${fixture}/src/${file}`)).children(file + " on GitHub"),
		)
	},
})
