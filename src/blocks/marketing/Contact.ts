import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../Button.ts"
import { Outcome } from "../../domain/Outcome.ts"
import { FormField, Input, Select, Textarea } from "../../FormControls.ts"
import { sx, liveRegion, visuallyHidden } from "../../Sx.ts"
import { color, corner, font, leading, space, stroke, tracking, weight } from "../../tokens.stylex.ts"
import { emailProblem, errorOf, isPending, outcomeOf, requiredProblem } from "../saas/form.ts"
import { PathIcon, alertIcon, checkIcon } from "../saas/Icons.ts"
import { Section, SectionHeader } from "./Section.ts"
import { localeOf, localeSource } from "../../Locale.ts"

// "Talk to us": a short form beside the other ways to reach the team and how soon they answer.
// Fields check themselves once a send was tried, and focus goes to the first one to fix. The app
// answers the `RequestedContact` it emits with an Outcome: pending holds the button, accepted
// thanks the person by name and says when to expect a reply, refused keeps everything to retry.

export const ContactChannel = /* @__PURE__ */ Schema.Struct({
	/** a drawing from the blocks' set: `mailIcon`, `chatIcon` */
	icon: Schema.Array(Schema.String),
	label: Schema.String,
	/** "sales@tidewater.example" */
	value: Schema.String,
	href: Schema.optional(Schema.String),
	/** "Replies within a day" */
	detail: Schema.optional(Schema.String),
})
export type ContactChannel = typeof ContactChannel.Type

export const ContactFormProps = /* @__PURE__ */ Schema.Struct({
	title: Schema.String,
	lede: Schema.optional(Schema.String),
	/** what the message is about; the first is chosen to start */
	topics: Schema.Array(Schema.String),
	channels: Schema.Array(ContactChannel),
	/** how soon the team answers, said after a send: "within one business day" */
	reply: Schema.String,
	outcome: Schema.optional(Schema.NullOr(Outcome)),
})
export type ContactFormProps = typeof ContactFormProps.Type

export const ContactFormModel = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	email: Schema.String,
	company: Schema.String,
	topic: Schema.NullOr(Schema.String),
	message: Schema.String,
	tried: Schema.Boolean,
	attempt: Schema.Number,
})
export type ContactFormModel = typeof ContactFormModel.Type

export const ContactFormMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedField: { field: Schema.Literals(["name", "email", "company", "message"]), value: Schema.String },
	PickedTopic: { topic: Schema.String },
	SubmittedForm: {},
	ClickedSendAnother: {},
})

export const ContactFormEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedContact: {
		request: Schema.String,
		name: Schema.String,
		email: Schema.String,
		company: Schema.String,
		topic: Schema.String,
		message: Schema.String,
	},
})

/** The first problem per field, in the form's order, or none. */
export const contactProblems = (model: Pick<ContactFormModel, "name" | "email" | "message">) => ({
	name: requiredProblem(model.name, "Enter your name."),
	email: emailProblem(model.email),
	message: model.message.trim() === "" ? "Write a few words about what you need." : model.message.trim().length > 4000 ? "Keep it under 4,000 characters, or attach a doc later." : undefined,
})

const styles = stylex.create({
	layout: {
		display: "grid",
		gap: { default: 40, "@container (min-width: 1024px)": 64 },
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 1024px)": "minmax(0, 5fr) minmax(0, 7fr)" },
		alignItems: "start",
	},
	side: { display: "grid", gap: 32, alignContent: "start" },
	channels: { display: "grid", gap: space.xl, margin: 0, padding: 0, listStyle: "none" },
	channel: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: space.lg, rowGap: space.xxs },
	channelIcon: {
		display: "grid",
		placeItems: "center",
		gridRow: "span 3",
		inlineSize: 36,
		blockSize: 36,
		borderRadius: corner.control,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.raised,
	},
	channelLabel: { fontSize: font.sm, color: color.muted },
	channelValue: { fontSize: font.base, fontWeight: `calc(${weight.medium} + 50)`, color: color.fg, overflowWrap: "anywhere", textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, textUnderlineOffset: 3 },
	channelDetail: { fontSize: font.sm, color: color.muted },
	card: {
		display: "grid",
		gap: space.xl,
		padding: { default: space.xxl, "@container (min-width: 768px)": 32 },
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		backgroundColor: color.panel,
	},
	pair: { display: "grid", gap: space.xl, gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 768px)": "repeat(2, minmax(0, 1fr))" } },
	textarea: { minBlockSize: 140, resize: "vertical" },
	big: { blockSize: 40, fontSize: { default: 16, "@media (pointer: fine)": font.base } },
	footer: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.lg },
	fine: { margin: 0, fontSize: font.sm, color: color.muted, maxInlineSize: "36ch" },
	submit: { flexGrow: { default: 1, "@container (min-width: 768px)": 0 } },
	alert: { margin: 0, display: "flex", gap: space.sm, padding: space.lg, borderRadius: `calc(${corner.card} - 4px)`, fontSize: font.sm, color: color.danger, backgroundColor: `color-mix(in srgb, ${color.danger} 8%, ${color.panel})` },
	done: { display: "grid", gap: space.lg, justifyItems: "start", textAlign: "start" },
	doneIcon: { display: "grid", placeItems: "center", inlineSize: 40, blockSize: 40, borderRadius: corner.pill, backgroundColor: `color-mix(in srgb, ${color.success} 14%, ${color.panel})`, color: color.success },
	doneTitle: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: tracking.title, overflowWrap: "anywhere" },
	doneText: { margin: 0, fontSize: font.base, lineHeight: leading.prose, color: color.muted, overflowWrap: "anywhere" },
})

const Name = /* @__PURE__ */ Html.ref("ContactForm.name", "input")
const Email = /* @__PURE__ */ Html.ref("ContactForm.email", "input")
const Message = /* @__PURE__ */ Html.ref("ContactForm.message", "textarea")
const silent = () => Component.noop

export const ContactForm = /* @__PURE__ */ Html.component({
	name: "ContactForm",
	props: ContactFormProps,
	model: ContactFormModel,
	message: ContactFormMessage,
	events: ContactFormEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, tried: false }),
}).make({
	init: () => ({ name: "", email: "", company: "", topic: null, message: "", tried: false, attempt: 0 }),
	update: {
		UpdatedField: ($, { field, value }) => $.evolve({ [field]: value }),
		PickedTopic: ($, { topic }) => $.evolve({ topic }),
		SubmittedForm: ($) => {
			if (isPending(outcomeOf($.props.outcome, `contact:${$.model.attempt}`))) return $.model
			const problems = contactProblems($.model)
			// focus the first field to fix, in the form's order
			if (problems.name !== undefined) return $.evolve({ tried: true }).run(HtmlCommand.focus(Name, silent))
			if (problems.email !== undefined) return $.evolve({ tried: true }).run(HtmlCommand.focus(Email, silent))
			if (problems.message !== undefined) return $.evolve({ tried: true }).run(HtmlCommand.focus(Message, silent))
			const attempt = $.model.attempt + 1
			const m = $.model
			return $.evolve({ tried: true, attempt })
				.emit(ContactFormEvents.RequestedContact({
					request: `contact:${attempt}`,
					name: m.name.trim(),
					email: m.email.trim(),
					company: m.company.trim(),
					topic: m.topic ?? $.props.topics[0] ?? "",
					message: m.message.trim(),
				}))
		},
		ClickedSendAnother: ($) => $.evolve({ message: "", tried: false, attempt: (n) => n + 1 }).run(HtmlCommand.focus(Message, silent)),
	},
	view: (h, model) => {
		const props = h.props
		const outcome = outcomeOf(props.outcome, `contact:${model.attempt}`)
		const problems = model.tried ? contactProblems(model) : { name: undefined, email: undefined, message: undefined }
		const pending = outcome?._tag === "Pending"
		const field = (name: "name" | "email" | "company" | "message") => ({ value: model[name], input: ({ value }: { readonly value: string }) => ContactFormMessage.UpdatedField({ field: name, value }) })
		const form = outcome?._tag === "Accepted"
			? h.div.attrs(sx(styles.card, styles.done)).children(
					h.span.attrs(sx(styles.doneIcon)).children(PathIcon(h, checkIcon, 20)),
					h.h3.attrs(sx(styles.doneTitle)).children(`Thanks, ${model.name.trim().split(/\s+/u)[0]}.`),
					h.p.attrs(sx(styles.doneText)).children(`We’ll reply to ${model.email.trim()} ${props.reply}.`),
					Button(h, { emphasis: "outline" }).on("click", ContactFormMessage.ClickedSendAnother()).children("Send another message"),
				)
			: h.form.attrs({ novalidate: "", "aria-labelledby": "contact-title", ...sx(styles.card) }).on("submit", ContactFormMessage.SubmittedForm()).children(
					outcome?._tag === "Refused" && h.p.attrs({ role: "alert", ...sx(styles.alert) }).children(PathIcon(h, alertIcon, 16), outcome.reason),
					h.div.attrs(sx(styles.pair)).children(
						FormField(h, { id: "contact-name", label: "Name", required: true, ...errorOf(problems.name) }, (attrs) =>
							Input(h, { invalid: problems.name !== undefined, style: styles.big }).ref(Name).attrs({ ...attrs, name: "name", autocomplete: "name" }).value(field("name").value).on("input", field("name").input)),
						FormField(h, { id: "contact-email", label: "Work email", required: true, ...errorOf(problems.email) }, (attrs) =>
							Input(h, { invalid: problems.email !== undefined, style: styles.big }).ref(Email).attrs({ ...attrs, type: "email", name: "email", autocomplete: "email", spellcheck: "false", autocapitalize: "off" }).value(field("email").value).on("input", field("email").input)),
					),
					h.div.attrs(sx(styles.pair)).children(
						FormField(h, { id: "contact-company", label: "Company", optional: true }, (attrs) =>
							Input(h, { style: styles.big }).attrs({ ...attrs, name: "organization", autocomplete: "organization" }).value(field("company").value).on("input", field("company").input)),
						FormField(h, { id: "contact-topic", label: "What it’s about" }, (attrs) =>
							Select(h, { style: styles.big }).attrs({ ...attrs, name: "topic" }).on("change", ({ value }) => ContactFormMessage.PickedTopic({ topic: value })).children(
								props.topics.map((topic) => h.option.key(topic).attrs({ value: topic, selected: (model.topic ?? props.topics[0]) === topic ? "" : undefined }).children(topic)),
							)),
					),
					FormField(h, { id: "contact-message", label: "Message", required: true, ...errorOf(problems.message), ...(model.message.length > 3600 ? { hint: `${model.message.length.toLocaleString(localeOf(h, undefined) ?? "en-US")}/4,000`, hintOver: model.message.length > 4000 } : {}) }, (attrs) =>
						Textarea(h, { invalid: problems.message !== undefined, style: styles.textarea }).ref(Message).attrs({ ...attrs, name: "message", rows: "5", placeholder: "Your team’s size, what you use today, and what you’d like to change." }).value(field("message").value).on("input", field("message").input)),
					h.div.attrs(sx(styles.footer)).children(
						h.p.attrs(sx(styles.fine)).children(`We answer ${props.reply}. We don’t add you to any list.`),
						Button(h, { tone: "primary", size: "lg", type: "submit", style: styles.submit }).attr("aria-disabled", pending ? "true" : undefined).children(pending ? "Sending…" : "Send message"),
					),
				)
		return Section(h, {
			labelledBy: "contact-title",
			muted: true,
			children: h.div.attrs(sx(styles.layout)).children(
				h.div.attrs(sx(styles.side)).children(
					SectionHeader(h, { id: "contact-title", title: props.title, ...(props.lede === undefined ? {} : { lede: props.lede }) }),
					h.ul.attrs({ "aria-label": "Other ways to reach us", ...sx(styles.channels) }).children(
						props.channels.map((channel) =>
							h.li.key(channel.label).attrs(sx(styles.channel)).children(
								h.span.attrs(sx(styles.channelIcon)).children(PathIcon(h, channel.icon, 18)),
								h.span.attrs(sx(styles.channelLabel)).children(channel.label),
								channel.href === undefined ? h.span.attrs(sx(styles.channelValue)).children(channel.value) : h.a.attrs({ href: channel.href, ...sx(styles.channelValue) }).children(channel.value),
								channel.detail !== undefined && h.span.attrs(sx(styles.channelDetail)).children(channel.detail),
							),
						),
					),
				),
				form,
				// heard when the form is sent: a region that was already in the page
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, visuallyHidden) }).children(
					outcome?._tag === "Accepted" ? `Thanks, ${model.name.trim().split(/\s+/u)[0]}. We’ll reply to ${model.email.trim()} ${props.reply}.` : null,
				),
			),
		})
	},
})
