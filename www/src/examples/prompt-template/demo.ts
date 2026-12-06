import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { PromptTemplate, type TemplateVariable } from "../../../../src/PromptTemplate.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 44rem)" } })

const variables: ReadonlyArray<TemplateVariable> = [
	{ name: "customer.name", description: "The customer's first name", sample: "Ada" },
	{ name: "customer.plan", description: "Their plan: Free, Team or Business", sample: "Team" },
	{ name: "ticket.subject", description: "The ticket's subject line", sample: "Can't export invoices to CSV" },
	{ name: "ticket.body", description: "What they wrote, as plain text", sample: "Every export since Monday comes back empty. We close the month on Friday." },
	{ name: "agent.name", description: "The person the reply is signed by", sample: "Tomás" },
	{ name: "today", description: "Today's date in the customer's language" },
]

// a support team's reply drafter: one variable is misspelled, so it's flagged before it ships
const value = `You draft replies for the support team. Be brief and warm, and never promise dates.

The customer is {{customer.name}}, on the {{customer.plan}} plan.
Subject: {{ticket.subject}}
They wrote:
{{ticket.body}}

Answer what they asked, in their language. If it's a bug, say we've passed it to the team.
Sign off as {{agent.nmae}}.`

const Message = UiSchema.TaggedEnum({ Edited: { text: Schema.String } })

export const ReplyInstructions = Html.component({
	name: "ReplyInstructions",
	model: Schema.Struct({ text: Schema.String }),
	message: Message,
}).make({
	init: () => ({ text: value }),
	update: { Edited: ($, { text }) => $.evolve({ text }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			PromptTemplate(h, {
				key: "reply",
				props: { label: "Reply instructions", value: model.text, variables, rows: 8 },
				onEmit: { RequestedChange: ({ value }) => Message.Edited({ text: value }) },
			}),
		),
})

export const example = { title: "A support reply drafter", description: "Fix {{agent.nmae}} and the warning clears. The Insert buttons put a variable where the cursor is." }
