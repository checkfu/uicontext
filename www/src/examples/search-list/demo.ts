import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { SearchList } from "../../../../src/SearchList.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 26rem)" },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
})

const projects = [
	{ value: "web", key: "WEB", label: "Website refresh" },
	{ value: "app", key: "APP", label: "Mobile app 3.0" },
	{ value: "bill", key: "BIL", label: "Billing migration" },
	{ value: "onb", key: "ONB", label: "Onboarding checklist" },
	{ value: "search", key: "SRC", label: "Search relevance" },
	{ value: "help", key: "HLP", label: "Help center rewrite" },
	{ value: "perf", key: "PRF", label: "Page speed" },
	{ value: "a11y", key: "A11", label: "Accessibility audit" },
	{ value: "old", key: "OLD", label: "Legacy importer", disabled: true },
]

const Message = UiSchema.TaggedEnum({ Moved: { value: Schema.String } })

// the body of a "Move to project…" dialog: type, arrow down, Enter
export const MoveToProject = Html.component({
	name: "MoveToProject",
	model: Schema.Struct({ moved: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ moved: null }),
	update: { Moved: ($, { value }) => $.evolve({ moved: value }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			SearchList(h, {
				key: "projects",
				props: { label: "Find a project", placeholder: "Find a project by name or key…", items: projects },
				onEmit: only({ Picked: ({ value }) => Message.Moved({ value }) }),
			}),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.note) }).children(
				model.moved === null ? "Nothing moved yet." : `Moved to ${projects.find((p) => p.value === model.moved)?.label}.`,
			),
		),
})

export const example = { title: "Move to a project" }
