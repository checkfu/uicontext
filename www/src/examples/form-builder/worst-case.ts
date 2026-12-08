import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { Property } from "../../../../src/domain/Record.ts"
import { FormBuilder } from "../../../../src/FormBuilder.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({
	frame: { inlineSize: "min(100%, 20rem)" },
})

const fields: ReadonlyArray<Property> = Array.from({ length: 9 }, (_, i) => ({
	key: `f${i}`,
	label: i === 2 ? "Which of the regional compliance frameworks applies to this request, if any at all" : `Field ${i + 1}`,
	kind: "text" as const,
}))

// a narrow column, a long field name, a long question, a closed form
export const FormBuilderWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		FormBuilder(h, {
			props: {
				label: "Intake",
				fields,
				form: {
					title: "Vendor security and compliance intake for the platform migration",
					fields: [{ key: "f2", required: true }, { key: "title", label: "Describe the request in as much detail as you can, including deadlines" }, { key: "f0" }],
					closed: "Closed for the quarter.",
				},
			},
		}),
	)

export const example = { title: "Worst case" }
