import { Command, Component, Query, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../src/Button.ts"
import { FormField, Input, InputGroup } from "../../../../src/FormControls.ts"
import { fieldId, focusField, make } from "../../../../src/forms/Form.ts"
import { ErrorSummary, FormActions } from "../../../../src/forms/FormLayout.ts"
import { RadioGroup } from "../../../../src/RadioGroup.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, family, tracking } from "../../../../src/tokens.stylex.ts"

// Create a workspace: a name, the URL it lives at, and where its data is kept. The URL follows the
// name until it's edited, and a debounced check asks the server whether it's free while you type;
// a newer keystroke interrupts the check in flight. The server checks again on submit, and its
// answer lands on the field it's about.

const Workspace = make(
	Schema.Struct({
		name: Schema.Trim.check(
			Schema.isNonEmpty({ message: "Name your workspace" }),
			Schema.isMaxLength(48, { message: "Keep the name to 48 characters" }),
		).annotate({ title: "Workspace name" }),
		slug: Schema.String.check(
			Schema.isNonEmpty({ message: "Choose a URL for the workspace" }),
			Schema.isMinLength(3, { message: "Use at least 3 characters" }),
			Schema.isMaxLength(32, { message: "Keep the URL to 32 characters" }),
			Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u, { message: "Use lowercase letters, numbers and single dashes" }),
		).annotate({ title: "Workspace URL" }),
		region: Schema.Literals(["us", "eu", "ap"]).annotate({ title: "Data region", message: "Choose where your data is kept" }),
	}),
)

const regions = [
	{ value: "us", label: "United States", description: "Virginia. Fastest for the Americas." },
	{ value: "eu", label: "European Union", description: "Frankfurt. Data stays in the EU." },
	{ value: "ap", label: "Asia Pacific", description: "Singapore." },
]

// stands in for the server: some URLs are taken, and one more is taken between the check and the submit
const taken = new Set(["acme", "design", "admin", "support", "northwind", "studio"])
const takenOnSubmit = new Set(["acme-design"])

class IsSlugTaken extends Query.Service<IsSlugTaken>()("example/IsSlugTaken", {
	args: { slug: Schema.String },
	success: Schema.Boolean,
	staleTime: "30 seconds",
}) {
	// a slow network: the answer takes most of a second, and a newer keystroke interrupts it
	static readonly layer = this.toLayer(({ slug }) => Effect.sleep("700 millis").pipe(Effect.as(taken.has(slug))))
}

const Field = Schema.Literals(["name", "slug", "region"])

const Message = UiSchema.TaggedEnum({
	UpdatedField: { name: Field, value: Schema.String },
	BlurredField: { name: Field },
	Submitted: {},
	AnsweredSlugCheck: {},
	SucceededCreateWorkspace: { slug: Schema.String },
	FailedCreateWorkspace: { field: Field, message: Schema.String },
	ClickedStartOver: {},
})

class CreateWorkspace extends Command.Service<CreateWorkspace>()("example/CreateWorkspace", {
	args: { name: Schema.String, slug: Schema.String, region: Schema.String },
	success: Message,
}) {
	static readonly layer = this.toLayer(({ slug, region }) =>
		Effect.sleep("900 millis").pipe(
			Effect.as(
				taken.has(slug) || takenOnSubmit.has(slug)
					? Message.FailedCreateWorkspace({ field: "slug", message: "Someone took this URL a moment ago. Try another." })
					: region === "ap"
						? Message.FailedCreateWorkspace({ field: "region", message: "New workspaces can't be created in Asia Pacific this week. Choose another region." })
						: Message.SucceededCreateWorkspace({ slug }),
			),
		))
}

const slugify = (name: string) =>
	name.normalize("NFKD").replaceAll(/[̀-ͯ]/gu, "").toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-").replaceAll(/^-+|-+$/gu, "").slice(0, 32)

const styles = stylex.create({
	card: { display: "grid", gap: space.xl, inlineSize: "min(100%, 30rem)", containerType: "inline-size" },
	head: { display: "grid", gap: space.xs },
	title: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: tracking.title },
	lead: { margin: 0, fontSize: font.sm, color: color.muted },
	done: { display: "grid", gap: space.md, padding: space.xl, borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	url: { fontFamily: family.mono, fontSize: font.sm, overflowWrap: "anywhere" },
})

const FORM = "create"
const DOMAIN = "app.northpeak.dev/"

const validated = (form: typeof Workspace.State.Type, check: AsyncResult.AsyncResult<boolean>) =>
	Workspace.validate(form, {
		slug: AsyncResult.map(check, (isTaken) => (isTaken ? [`${form.values.slug} is taken. Try ${form.values.slug}-team or ${form.values.slug}-hq.`] : [])),
	})

// a submit goes through when every field passes; while the URL check is still out it waits for the
// answer; otherwise focus moves to the first field to fix
const attempt = (form: typeof Workspace.State.Type, check: AsyncResult.AsyncResult<boolean>) => {
	const checked = validated(form, check)
	if (Option.isSome(checked.value)) return { form, queued: false, submitting: true, command: CreateWorkspace.make(checked.value.value) }
	if (checked.validating && !checked.invalid) return { form, queued: true, submitting: false, command: undefined }
	const first = checked.firstError()
	return { form, queued: false, submitting: false, command: first === undefined ? undefined : focusField(FORM, first) }
}

const CreateWorkspaceFormNoDeps = Html.component({
	name: "CreateWorkspaceForm",
	model: Schema.Struct({
		form: Workspace.State,
		// the URL follows the name until someone edits it
		slugEdited: Schema.Boolean,
		submitting: Schema.Boolean,
		// submitted while the URL check was still out: it goes through when the answer comes
		queued: Schema.Boolean,
		created: Schema.NullOr(Schema.String),
	}),
	message: Message,
	queries: {
		slugTaken: {
			query: IsSlugTaken,
			debounce: "350 millis",
			args: ({ model }) => (Workspace.passes(model.form, "slug") ? { slug: model.form.values.slug } : undefined),
			onChange: () => Message.AnsweredSlugCheck(),
		},
	},
}).make({
	init: () => ({ form: Workspace.init({ name: "", slug: "", region: "" }), slugEdited: false, submitting: false, queued: false, created: null }),
	update: {
		UpdatedField: ($, { name, value }) => {
			if ($.model.submitting) return $.model
			if (name === "slug") return $.evolve({ queued: false, form: (form) => Workspace.change(form, "slug", value.toLowerCase()), slugEdited: value !== "" })
			const form = Workspace.change($.model.form, name, value)
			return $.evolve({ queued: false, form: name === "name" && !$.model.slugEdited ? Workspace.change(form, "slug", slugify(value)) : form })
		},
		BlurredField: ($, { name }) => $.evolve({ form: (form) => Workspace.blur(form, name) }),
		Submitted: ($) => {
			// a second press while it's being created does nothing
			if ($.model.submitting) return $.model
			const { command, ...next } = attempt(Workspace.submit($.model.form), $.queries.slugTaken)
			return command === undefined ? $.evolve(next) : $.evolve(next).run(command)
		},
		AnsweredSlugCheck: ($) => {
			if (!$.model.queued || $.model.submitting) return $.model
			const { command, ...next } = attempt($.model.form, $.queries.slugTaken)
			return command === undefined ? $.evolve(next) : $.evolve(next).run(command)
		},
		SucceededCreateWorkspace: ($, { slug }) => $.evolve({ submitting: false, created: slug }),
		FailedCreateWorkspace: ($, { field, message }) =>
			$.evolve({ submitting: false, form: (form) => Workspace.reject(form, { [field]: message }) }).run(focusField(FORM, field)),
		ClickedStartOver: ($) => $.set({ form: Workspace.init({ name: "", slug: "", region: "" }), slugEdited: false, submitting: false, queued: false, created: null }),
	},
	view: (h, model) => {
		if (model.created !== null) {
			return h.div.attrs(sx(styles.card)).children(
				h.div.attrs({ role: "status", ...sx(styles.done) }).children(
					h.h3.attrs(sx(styles.title)).children(`${model.form.values.name.trim()} is ready`),
					h.p.attrs(sx(styles.url)).children(`${DOMAIN}${model.created}`),
					h.div.children(Button(h, {}).on("click", Message.ClickedStartOver()).children("Create another")),
				),
			)
		}
		const checked = validated(model.form, h.queries.slugTaken)
		const name = checked.field("name")
		const slug = checked.field("slug")
		const region = checked.field("region")
		const slugStatus = slug.checking
			? { tone: "pending" as const, text: "Checking…" }
			: slug.checked
				? { tone: "success" as const, text: `${DOMAIN}${slug.value as string} is free` }
				: undefined
		const blur = (field: typeof Field.Type) => Message.BlurredField({ name: field })
		return h.form
			.attrs({ id: FORM, novalidate: "", "aria-labelledby": `${FORM}-title`, "aria-busy": model.submitting ? "true" : undefined, ...sx(styles.card) })
			.on("submit", Message.Submitted())
			.children(
				h.div.attrs(sx(styles.head)).children(
					h.h3.attrs({ id: `${FORM}-title`, ...sx(styles.title) }).children("Create a workspace"),
					h.p.attrs(sx(styles.lead)).children("Your team's projects, docs and chat live here."),
				),
				ErrorSummary(h, { form: FORM, errors: checked.errors, submits: model.form.submits }),
				FormField(h, {
					id: fieldId(FORM, "name"),
					label: "Workspace name",
					required: name.required,
					hint: `${model.form.values.name.length}/48`,
					hintOver: model.form.values.name.length > 48,
					...(name.error === undefined ? {} : { error: name.error }),
				}, (attrs) =>
					Input(h, { invalid: name.error !== undefined })
						.attrs({ ...attrs, autocomplete: "organization", placeholder: "Acme Design", readonly: model.submitting ? "" : undefined })
						.value(model.form.values.name)
						.on("input", ({ value }) => Message.UpdatedField({ name: "name", value }))
						.on("blur", blur("name"))),
				FormField(h, {
					id: fieldId(FORM, "slug"),
					label: "Workspace URL",
					required: slug.required,
					description: "Lowercase letters, numbers and dashes. You can change it later.",
					...(slug.error === undefined ? {} : { error: slug.error }),
					...(slugStatus === undefined ? {} : { status: slugStatus }),
				}, (attrs) =>
					InputGroup(h, { start: DOMAIN }, Input(h, { invalid: slug.error !== undefined })
						.attrs({ ...attrs, autocapitalize: "none", autocomplete: "off", spellcheck: "false", placeholder: "acme-design", readonly: model.submitting ? "" : undefined })
						.value(model.form.values.slug)
						.on("input", ({ value }) => Message.UpdatedField({ name: "slug", value }))
						.on("blur", blur("slug")))),
				FormField(h, {
					id: fieldId(FORM, "region"),
					label: "Data region",
					required: region.required,
					group: true,
					...(region.error === undefined ? {} : { error: region.error }),
				}, (field) =>
					RadioGroup(h, {
						id: fieldId(FORM, "region"),
						value: model.form.values.region === "" ? null : model.form.values.region,
						options: regions,
						field,
						readOnly: model.submitting,
						onChange: (value) => Message.UpdatedField({ name: "region", value }),
					})),
				FormActions(h, [
					Button(h, { tone: "primary", type: "submit" })
						.attrs({ "aria-disabled": model.submitting || model.queued ? "true" : undefined })
						.children(model.submitting ? "Creating…" : model.queued ? "Checking URL…" : "Create workspace"),
				]),
			)
	},
})

export const CreateWorkspaceForm = CreateWorkspaceFormNoDeps.pipe(Component.provide([IsSlugTaken.layer, CreateWorkspace.layer]))

export const example = {
	title: "Create a workspace",
	description: "Type a name: the URL follows it and the server checks it's free. Try “Acme”, then submit empty, or pick Asia Pacific to see the server refuse.",
	order: 1,
	uses: "radio-group",
}
