import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Value } from "../../../../domain/Record.ts"
import { only } from "../../../../Emit.ts"
import { FormView } from "../../../../FormView.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { company } from "../../domain/Doc.ts"
import { GetPublicForm } from "../../queries/GetPublicForm.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { DocsLive } from "../../services/Docs.ts"
import { SubmitForm } from "../../writes.ts"

// `/forms/:collection`: a database's form as anyone with its link fills it, with no sign-in and no
// app around it. Each response lands as a record in the database; the records themselves never
// show here. A closed form says so and takes nothing.

const FormPageMessage = UiSchema.TaggedEnum({
	ClickedRetry: {},
	Submitted: { request: Schema.String, values: Schema.Record(Schema.String, Value) },
	Settled: { request: Schema.String, refusal: Schema.NullOr(Schema.String) },
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", blockSize: "100%", minBlockSize: 0, backgroundColor: color.app, color: color.fg },
	bar: { flexShrink: 0, paddingBlock: space.md, paddingInline: space.xl, borderBottomWidth: 1, borderBottomStyle: "solid", borderBottomColor: color.line, fontSize: font.sm, fontWeight: weight.semibold },
	scroll: { flexGrow: 1, minBlockSize: 0, overflowY: "auto", overscrollBehavior: "contain", containerType: "inline-size" },
	card: {
		inlineSize: "100%", maxInlineSize: 620, marginInline: "auto", marginBlock: { default: space.xxl, "@container (max-width: 639px)": space.lg }, boxSizing: "border-box",
		padding: { default: space.xxl, "@container (max-width: 639px)": space.lg },
		borderRadius: corner.card, backgroundColor: color.panel, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
	},
	page: { paddingBlock: { default: space.xxl, "@container (max-width: 639px)": space.lg }, paddingInline: space.lg },
	foot: { textAlign: "center", fontSize: font.xs, color: color.faint, paddingBlockEnd: space.xl },
})

export const FormPageNoDeps = Html.component({
	name: "DocFormPage",
	props: Schema.Struct({ collection: Schema.String, view: Schema.NullOr(Schema.String) }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }),
	message: FormPageMessage,
	queries: { form: { query: GetPublicForm, args: ({ props }) => ({ collection: props.collection, view: props.view }) } },
}).make({
	init: () => ({ outcome: null }),
	update: {
		ClickedRetry: ($) => $.run(ReloadDocs.make()),
		Submitted: ($, { request, values }) => $.evolve({ outcome: pending(request) }).run(SubmitForm.make({ collection: $.props.collection, view: AsyncResult.isSuccess($.queries.form) ? $.queries.form.value.view : ($.props.view ?? ""), values }).pipe(Command.match({
			onSuccess: () => FormPageMessage.Settled({ request, refusal: null }),
			onFailure: () => FormPageMessage.Settled({ request, refusal: "This form isn’t taking responses right now." }),
		}))),
		Settled: ($, { request, refusal }) => $.evolve({ outcome: refusal === null ? accepted(request) : refused(request, refusal) }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.root)).children(
			h.header.attrs(sx(styles.bar)).children(company),
			h.div.attrs(sx(styles.scroll)).children(
				QueryView(h, h.queries.form, {
					label: "Loading the form",
					fill: true,
					loading: () => h.div.attrs(sx(styles.card)).children(SkeletonList(h, { label: "Loading the form", shape: "text", count: 6 })),
					copy: { Unreachable: "Couldn’t load this form.", PageNotFound: "This form doesn’t exist, or its link changed." },
					retry: FormPageMessage.ClickedRetry(),
					ready: ({ label, fields, form }) => h.div.attrs(sx(styles.page)).children(FormView(h, {
						key: `form:${h.props.collection}`,
						props: { label, records: [], fields, view: { layout: "form", form }, outcome: model.outcome },
						onEmit: only({ RequestedSubmit: ({ request, values }) => FormPageMessage.Submitted({ request, values }) }),
					})),
				}),
				h.p.attrs(sx(styles.foot)).children(`A form from ${company}`),
			),
		),
})

export const FormPage = FormPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetPublicForm.layer, SubmitForm.layer).pipe(Layer.provide(DocsLive))))
