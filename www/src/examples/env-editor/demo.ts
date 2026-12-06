import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { EnvEditor, EnvVar } from "../../../../src/EnvEditor.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 44rem)" } })

const production: ReadonlyArray<EnvVar> = [
	{ key: "DATABASE_URL", value: "postgres://app:hunter2@db.internal:5432/invoices", secret: true },
	{ key: "STRIPE_SECRET_KEY", value: "sk_live_51NbX0aExampleOnly", secret: true },
	{ key: "LOG_LEVEL", value: "info" },
	{ key: "FEATURE_NEW_BILLING", value: "true" },
	{ key: "PUBLIC_APP_URL", value: "https://app.example.com" },
]

// a project's production settings: secrets hidden until their eye is pressed
const Message = UiSchema.TaggedEnum({ Edited: { vars: Schema.Array(EnvVar) } })

export const ProductionEnv = Html.component({
	name: "ProductionEnv",
	model: Schema.Struct({ vars: Schema.Array(EnvVar) }),
	message: Message,
}).make({
	init: () => ({ vars: production }),
	update: { Edited: ($, { vars }) => $.evolve({ vars }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			EnvEditor(h, {
				key: "prod",
				props: { label: "Production", value: model.vars },
				onEmit: { RequestedChange: ({ value }) => Message.Edited({ vars: value }) },
			}),
		),
})

export const example = { title: "A project's production settings" }
