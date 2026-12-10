import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Option, Schema } from "effect"
import { FormField, Input, InputGroup, Select, Textarea } from "../../../../src/FormControls.ts"
import { fieldId, focusField, make } from "../../../../src/forms/Form.ts"
import { ErrorSummary, FieldGrid, FormBody, FormSection, LeaveDialog, LeaveGuard, SaveBar, type SaveState } from "../../../../src/forms/FormLayout.ts"
import { ShowText } from "../../../../src/ShowText.ts"
import { sx } from "../../../../src/Sx.ts"
import { Switch } from "../../../../src/Switch.ts"
import { color, corner, density, font, space, stroke, tracking } from "../../../../src/tokens.stylex.ts"

// A workspace's settings page: sections with their heading beside the fields on a wide screen and
// above them on a phone, two fields to a row where they fit, and a bar that rises once something
// changes. Leaving with unsaved changes asks first, whether by a link in the page or by closing the tab.

const email = (message: string) => Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/u, { message }))

const Settings = make(
	Schema.Struct({
		name: Schema.Trim.check(
			Schema.isNonEmpty({ message: "Name the workspace" }),
			Schema.isMaxLength(48, { message: "Keep the name to 48 characters" }),
		).annotate({ title: "Workspace name" }),
		slug: Schema.String.check(
			Schema.isNonEmpty({ message: "Choose a URL" }),
			Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u, { message: "Use lowercase letters, numbers and single dashes" }),
		).annotate({ title: "Workspace URL" }),
		about: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(280, { message: "Keep it to 280 characters" }))).annotate({ title: "About" }),
		role: Schema.Literals(["member", "guest"]).annotate({ title: "Default role" }),
		zone: Schema.String.annotate({ title: "Time zone" }),
		digest: Schema.Boolean,
		mentions: Schema.Boolean,
		billing: email("Enter an email address for invoices, like finance@northwind.example").annotate({ title: "Billing email" }),
		support: Schema.optionalKey(email("Enter an email address, like help@northwind.example")).annotate({ title: "Support email" }),
	}),
)

const saved = {
	name: "Northwind Freight",
	slug: "northwind",
	about: "Scheduling and tracking for regional freight carriers.",
	role: "member",
	zone: "America/Chicago",
	digest: true,
	mentions: true,
	billing: "finance@northwind.example",
	support: "",
} as const

const zones = [
	["America/Los_Angeles", "Pacific Time (Los Angeles)"],
	["America/Chicago", "Central Time (Chicago)"],
	["America/New_York", "Eastern Time (New York)"],
	["Europe/London", "London"],
	["Europe/Berlin", "Berlin"],
	["Asia/Tokyo", "Tokyo"],
	["Australia/Sydney", "Sydney"],
] as const

const pages = [
	["general", "General"],
	["members", "Members"],
	["billing", "Billing"],
] as const
type Page = (typeof pages)[number][0]

const Message = UiSchema.TaggedEnum({
	UpdatedField: { name: Schema.String, value: Schema.String },
	ToggledField: { name: Schema.Literals(["digest", "mentions"]), on: Schema.Boolean },
	BlurredField: { name: Schema.String },
	Submitted: {},
	ClickedDiscard: {},
	SucceededSaveSettings: {},
	FailedSaveSettings: { field: Schema.String, message: Schema.String },
	ElapsedSavedNotice: {},
	ClickedPage: { page: Schema.String },
	RequestedLeave: { href: Schema.String },
	ClickedStay: {},
	ClickedLeave: {},
})

// stands in for the server: some URLs are reserved
class SaveSettings extends Command.Service<SaveSettings>()("example/SaveSettings", {
	args: { slug: Schema.String },
	success: Message,
}) {
	static readonly layer = this.toLayer(({ slug }) =>
		Effect.sleep("800 millis").pipe(
			Effect.as(
				["admin", "settings", "api"].includes(slug)
					? Message.FailedSaveSettings({ field: "slug", message: `“${slug}” is reserved. Choose another URL.` })
					: Message.SucceededSaveSettings(),
			),
		))
}

const WaitBeforeHidingSaved = Command.make("example/WaitBeforeHidingSaved", {}, () => Effect.sleep("2500 millis").pipe(Effect.as(Message.ElapsedSavedNotice())))

const styles = stylex.create({
	frame: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 760px)": "11rem minmax(0, 1fr)" },
		inlineSize: "100%",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.app,
	},
	outer: { containerType: "inline-size", inlineSize: "100%" },
	nav: {
		display: "flex",
		flexDirection: { default: "row", "@container (min-width: 760px)": "column" },
		gap: space.xxs,
		padding: space.lg,
		borderBlockEndWidth: { default: 1, "@container (min-width: 760px)": 0 },
		borderInlineEndWidth: { default: 0, "@container (min-width: 760px)": 1 },
		borderStyle: "solid",
		borderColor: color.line,
		overflowX: "auto",
	},
	link: {
		display: "flex",
		alignItems: "center",
		minBlockSize: { default: 32, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderRadius: corner.control,
		color: color.muted,
		fontSize: font.sm,
		textDecorationLine: "none",
		whiteSpace: "nowrap",
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	current: { color: color.fg, fontWeight: 500, backgroundColor: color.selected },
	main: { display: "grid", gap: space.xxl, padding: { default: space.xl, "@container (min-width: 760px)": space.xxl }, minInlineSize: 0 },
	title: { margin: 0, fontSize: font.xl, fontWeight: 600, letterSpacing: tracking.title },
	lead: { margin: 0, marginBlockStart: space.xs, fontSize: font.sm, color: color.muted },
	other: { margin: 0, fontSize: font.sm, color: color.muted },
	card: { display: "grid", gap: space.lg, padding: space.lg, borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control, backgroundColor: color.panel },
})

const FORM = "settings"

type Values = typeof Settings.State.Type.values

const stateOf = (dirty: boolean, saving: boolean, notice: "saved" | "failed" | null): SaveState | "clean" =>
	saving ? "saving" : notice === "failed" ? "failed" : dirty ? "dirty" : notice === "saved" ? "saved" : "clean"

const WorkspaceSettingsPageNoDeps = Html.component({
	name: "WorkspaceSettingsPage",
	model: Schema.Struct({
		page: Schema.String,
		form: Settings.State,
		saving: Schema.Boolean,
		notice: Schema.NullOr(Schema.Literals(["saved", "failed"])),
		// where a press was going when unsaved changes held it back
		leavingTo: Schema.NullOr(Schema.String),
	}),
	message: Message,
}).make({
	init: () => ({ page: "general", form: Settings.init(saved), saving: false, notice: null, leavingTo: null }),
	update: {
		UpdatedField: ($, { name, value }) => ($.model.saving ? $.model : $.evolve({ form: (form) => Settings.change(form, name, value), notice: null })),
		ToggledField: ($, { name, on }) => ($.model.saving ? $.model : $.evolve({ form: (form) => Settings.change(form, name, on), notice: null })),
		BlurredField: ($, { name }) => $.evolve({ form: (form) => Settings.blur(form, name) }),
		Submitted: ($) => {
			if ($.model.saving) return $.model
			const form = Settings.submit($.model.form)
			const checked = Settings.validate(form)
			if (!checked.dirty) return $.model
			return Option.match(checked.value, {
				onNone: () => {
					const first = checked.firstError()
					return first === undefined ? $.evolve({ form }) : $.evolve({ form }).run(focusField(FORM, first))
				},
				onSome: (values) => $.evolve({ form, saving: true, notice: null }).run(SaveSettings.make({ slug: values.slug })),
			})
		},
		ClickedDiscard: ($) => ($.model.saving ? $.model : $.evolve({ form: Settings.discard, notice: null })),
		SucceededSaveSettings: ($) => $.evolve({ saving: false, notice: "saved", form: (form) => Settings.saved(form) }).run(WaitBeforeHidingSaved.make()),
		FailedSaveSettings: ($, { field, message }) =>
			$.evolve({ saving: false, notice: "failed", form: (form) => Settings.reject(form, { [field]: message }) }).run(focusField(FORM, field)),
		ElapsedSavedNotice: ($) => ($.model.notice === "saved" ? $.evolve({ notice: null }) : $.model),
		ClickedPage: ($, { page }) => $.evolve({ page }),
		RequestedLeave: ($, { href }) => $.evolve({ leavingTo: href }),
		ClickedStay: ($) => $.evolve({ leavingTo: null }),
		// the page the held-back link was for, with the changes dropped
		ClickedLeave: ($) => {
			const page = pages.find(([id]) => $.model.leavingTo?.endsWith(`#/settings/${id}`) === true)?.[0] ?? $.model.page
			return $.evolve({ leavingTo: null, page, form: Settings.discard, notice: null })
		},
	},
	view: (h, model) => {
		const checked = Settings.validate(model.form)
		const values: Values = model.form.values
		const state = stateOf(checked.dirty, model.saving, model.notice)
		const error = (name: string) => {
			const e = checked.field(name).error
			return e === undefined ? {} : { error: e }
		}
		const text = (name: "name" | "billing" | "support", label: string, type: string, autocomplete: string, extra: { readonly optional?: boolean; readonly description?: string } = {}) =>
			FormField(h, { id: fieldId(FORM, name), label, required: checked.field(name).required, ...extra, ...error(name) }, (attrs) =>
				Input(h, { invalid: checked.field(name).error !== undefined })
					.attrs({ ...attrs, type, autocomplete })
					.value(values[name])
					.on("input", ({ value }) => Message.UpdatedField({ name, value }))
					.on("blur", Message.BlurredField({ name })))
		const toggle = (name: "digest" | "mentions", label: string, description: string) =>
			FormField(h, { id: fieldId(FORM, name), label, description, layout: "inline-end" }, (field) =>
				Switch(h, { key: name, checked: values[name], field, onToggle: (on) => Message.ToggledField({ name, on }) }))
		const page = pages.find(([id]) => id === model.page) ?? pages[0]
		return h.div.attrs(sx(styles.outer)).children(
			h.div.attrs(sx(styles.frame)).children(
				LeaveGuard(h, { when: checked.dirty, scope: "parent", onLeave: (href) => Message.RequestedLeave({ href }) }),
				h.nav.attrs({ "aria-label": "Settings", ...sx(styles.nav) }).children(
					pages.map(([id, label]) =>
						h.a
							.key(id)
							.attrs({ href: `#/settings/${id}`, "aria-current": id === model.page ? "page" : undefined, ...sx(styles.link, id === model.page && styles.current) })
							.on("click", Message.ClickedPage({ page: id as Page }), { preventDefault: true })
							.children(label)),
				),
				model.page !== "general"
					? h.div.attrs(sx(styles.main)).children(
							h.h2.attrs(sx(styles.title)).children(page[1]),
							h.p.attrs(sx(styles.other)).children("Nothing to edit here in this example. Go back to General."),
						)
					: h.form
							.attrs({ id: FORM, novalidate: "", "aria-labelledby": `${FORM}-title`, ...sx(styles.main) })
							.on("submit", Message.Submitted())
							.children(
								h.div.children(
									h.h2.attrs({ id: `${FORM}-title`, ...sx(styles.title) }).children("General"),
									h.p.attrs(sx(styles.lead)).children("Changes apply to everyone in Northwind Freight once you save."),
								),
								ErrorSummary(h, { form: FORM, errors: checked.errors, submits: model.form.submits }),
								FormBody(h, [
									FormSection(h, {
										title: "Workspace",
										description: "How the workspace shows to members and in links.",
										children: [
											text("name", "Workspace name", "text", "organization"),
											FormField(h, { id: fieldId(FORM, "slug"), label: "Workspace URL", required: true, description: "Changing it breaks old links.", ...error("slug") }, (attrs) =>
												InputGroup(h, { start: "northpeak.dev/" }, Input(h, { invalid: checked.field("slug").error !== undefined })
													.attrs({ ...attrs, autocapitalize: "none", spellcheck: "false" })
													.value(values.slug)
													.on("input", ({ value }) => Message.UpdatedField({ name: "slug", value: value.toLowerCase() }))
													.on("blur", Message.BlurredField({ name: "slug" })))),
											FormField(h, {
												id: fieldId(FORM, "about"),
												label: "About",
												optional: true,
												hint: `${values.about.length}/280`,
												hintOver: values.about.length > 280,
												...error("about"),
											}, (attrs) =>
												Textarea(h, { invalid: checked.field("about").error !== undefined })
													.attrs({ ...attrs, rows: "3" })
													.value(values.about)
													.onMount(ShowText({ value: values.about }))
													.on("input", ({ value }) => Message.UpdatedField({ name: "about", value }))
													.on("blur", Message.BlurredField({ name: "about" }))),
										],
									}),
									FormSection(h, {
										title: "Defaults",
										description: "What new members start with. They can change their own time zone.",
										children: [
											FieldGrid(h, [
												FormField(h, { id: fieldId(FORM, "role"), label: "Default role" }, (attrs) =>
													Select(h).attrs(attrs).value(values.role).on("change", ({ value }) => Message.UpdatedField({ name: "role", value })).children(
														h.option.attrs({ value: "member" }).children("Member"),
														h.option.attrs({ value: "guest" }).children("Guest"),
													)),
												FormField(h, { id: fieldId(FORM, "zone"), label: "Time zone" }, (attrs) =>
													Select(h).attrs({ ...attrs, autocomplete: "off" }).value(values.zone).on("change", ({ value }) => Message.UpdatedField({ name: "zone", value })).children(
														zones.map(([value, label]) => h.option.key(value).attrs({ value }).children(label)),
													)),
											]),
										],
									}),
									FormSection(h, {
										title: "Notifications",
										description: "Sent to every member unless they turn them off.",
										children: [
											h.div.attrs(sx(styles.card)).children(
												toggle("digest", "Weekly digest", "A summary of activity every Monday morning."),
												toggle("mentions", "Mentions", "An email when someone mentions you and you're away."),
											),
										],
									}),
									FormSection(h, {
										title: "Contacts",
										children: [
											FieldGrid(h, [
												text("billing", "Billing email", "email", "email", { description: "Invoices and receipts go here." }),
												text("support", "Support email", "email", "email", { optional: true, description: "Shown to guests who need help." }),
											]),
										],
									}),
								]),
								SaveBar(h, {
									state,
									changes: checked.changed.length,
									onDiscard: Message.ClickedDiscard(),
									...(state === "failed" ? { error: "Couldn't save. Fix the highlighted field and try again." } : {}),
								}),
							),
				LeaveDialog(h, {
					open: model.leavingTo !== null,
					subject: "workspace settings",
					onStay: Message.ClickedStay(),
					onLeave: Message.ClickedLeave(),
				}),
			),
		)
	},
})

export const WorkspaceSettingsPage = WorkspaceSettingsPageNoDeps.pipe(Component.provide(SaveSettings.layer))

export const example = {
	title: "Workspace settings",
	description: "Change anything and the save bar rises. Try the URL “admin”, or switch to Members with changes unsaved.",
	order: 1,
	uses: "switch",
}
