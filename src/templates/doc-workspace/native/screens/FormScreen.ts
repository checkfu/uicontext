import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Value } from "../../../../domain/Record.ts"
import { only } from "../../../../Emit.ts"
import { FormView } from "../../../../native/FormView.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { company } from "../../domain/Doc.ts"
import { GetPublicForm } from "../../queries/GetPublicForm.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { SubmitForm } from "../../writes.ts"

// `/forms/:collection` on a phone: a database's form as anyone with its link fills it. Each response
// lands as a record; the records never show here.

const FormMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	Submitted: { request: Schema.String, values: Schema.Record(Schema.String, Value) },
	Settled: { request: Schema.String, refusal: Schema.NullOr(Schema.String) },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, paddingBottom: t.space.xxl * 2, gap: t.space.xl, width: "100%", maxWidth: t.density.prose + t.space.xl * 2, alignSelf: "center" },
	foot: { ...t.type.meta, color: t.color.faint, textAlign: "center" },
} as const))

export const FormScreen = Native.component({
	name: "FormScreen",
	props: Schema.Struct({ collection: Schema.String, view: Schema.NullOr(Schema.String) }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }),
	message: FormMessage,
	reads: { theme: themeSource },
	queries: { form: { query: GetPublicForm, args: ({ props }) => ({ collection: props.collection, view: props.view }) } },
}).make({
	init: () => ({ outcome: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadDocs.make()),
		Submitted: ($, { request, values }) => {
			const view = AsyncResult.isSuccess($.queries.form) ? $.queries.form.value.view : ($.props.view ?? "")
			return $.evolve({ outcome: pending(request) }).run(SubmitForm.make({ collection: $.props.collection, view, values }).pipe(Command.match({
				onSuccess: () => FormMessage.Settled({ request, refusal: null }),
				onFailure: () => FormMessage.Settled({ request, refusal: "This form isn’t taking responses right now." }),
			})))
		},
		Settled: ($, { request, refusal }) => $.evolve({ outcome: refusal === null ? accepted(request) : refused(request, refusal) }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		return h.view.style(s.screen).prop("testID", `form-screen-${h.props.collection}`).children(QueryView(h, h.queries.form, {
			label: "Loading the form",
			fill: true,
			copy: { Unreachable: "Couldn’t load this form.", PageNotFound: "This form doesn’t exist, or its link changed." },
			retry: FormMessage.PressedRetry(),
			ready: ({ label, fields, form }) => h.scroll.style({ flex: 1 }).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
				FormView(h, {
					key: `form:${h.props.collection}`,
					props: { label, records: [], fields, view: { layout: "form", form }, outcome: model.outcome },
					onEmit: only({ RequestedSubmit: ({ request, values }) => FormMessage.Submitted({ request, values }) }),
				}),
				h.text.style(s.foot).children(`A form from ${company}`),
			),
		}))
	},
})
