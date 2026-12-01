import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Button } from "../Button.ts"
import { field } from "../Controls.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { PaneSwitcher } from "./Shell.ts"
import { Empty, Skeleton } from "./States.ts"
import { ConfirmDialog, Notice, NoticeView, StatusBadge } from "./Status.ts"

// K-SKILLS: a library of reusable skills (playbooks, plugins): list them by scope, read and edit one,
// publish it to others and sync later edits, turn it on per agent, make it a default, accept a draft
// an agent wrote, and delete it after a confirmation. A skill that lives elsewhere (a repository file)
// is read-only with a link to where it changes.
//
// The app owns the skills; every change is an event, and the list comes back through props.

export const Skill = Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	description: Schema.String,
	/** the instructions themselves, shown when expanded and in the editor */
	body: Schema.optional(Schema.String),
	/** its own page */
	href: Schema.optional(Schema.String),
	/** "Saved by the client", "From acme/web" */
	origin: Schema.optional(Schema.String),
	version: Schema.optional(Schema.String),
	/** shared with others; undefined hides publishing */
	published: Schema.optional(Schema.Boolean),
	/** published, with edits not yet synced to the shared copy */
	unsynced: Schema.optional(Schema.Boolean),
	/** an agent wrote it and it waits for accept or decline */
	draft: Schema.optional(Schema.Boolean),
	/** on for this agent; undefined hides the switch */
	enabled: Schema.optional(Schema.Boolean),
	isDefault: Schema.optional(Schema.Boolean),
	/** why it can't be changed here, with where it changes */
	readOnly: Schema.optional(Notice),
	/** "Used in 3 runs this week" */
	usage: Schema.optional(Schema.String),
	error: Schema.optional(Schema.String),
})
export type Skill = typeof Skill.Type

export const SkillAction = Schema.Literals(["create", "edit", "delete", "publish", "sync", "enable", "default", "accept"])
export type SkillAction = typeof SkillAction.Type

export const SkillLibraryProps = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	skills: Schema.Array(Skill),
	status: Schema.optional(Schema.Literals(["loading", "ready"])),
	/** tabs: personal, team, organization, repository */
	scopes: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String }))),
	scope: Schema.optional(Schema.String),
	can: Schema.Array(SkillAction),
	/** "12 of 200 skills" */
	limit: Schema.optional(Schema.Struct({ used: Schema.Number, max: Schema.Number })),
	/** the word for what's listed: "skill", "playbook", "plugin" */
	noun: Schema.optional(Schema.String),
	/** Copy for a removal such as taking a plugin off the current account. */
	deleteCopy: Schema.optional(Schema.Struct({
		label: Schema.String,
		pendingLabel: Schema.String,
		description: Schema.String,
	})),
	empty: Schema.optional(Schema.Struct({ title: Schema.String, hint: Schema.optionalKey(Schema.String) })),
	pending: Schema.optional(Schema.NullOr(Schema.Struct({ action: Schema.String, skill: Schema.optional(Schema.String) }))),
	refusal: Schema.optional(Schema.NullOr(Notice)),
	agentId: Schema.optional(Schema.String),
})
export type SkillLibraryProps = typeof SkillLibraryProps.Type

const Draft = Schema.Struct({
	/** null for a new skill */
	id: Schema.NullOr(Schema.String),
	name: Schema.String,
	description: Schema.String,
	body: Schema.String,
	/** the person tried to save: show what's missing */
	tried: Schema.Boolean,
})
type Draft = typeof Draft.Type

const SkillLibraryModel = Schema.Struct({
	editing: Schema.NullOr(Draft),
	deleting: Schema.NullOr(Schema.String),
})
type SkillLibraryModel = typeof SkillLibraryModel.Type

const SkillLibraryMessage = UiSchema.TaggedEnum({
	ChoseScope: { scope: Schema.String },
	ClickedNew: {},
	ClickedEdit: { skill: Schema.String },
	UpdatedDraft: {
		name: Schema.optional(Schema.String),
		description: Schema.optional(Schema.String),
		body: Schema.optional(Schema.String),
	},
	SubmittedDraft: {},
	ClickedCancelEdit: {},
	ToggledEnabled: { skill: Schema.String, on: Schema.Boolean },
	ClickedPublish: { skill: Schema.String, publish: Schema.Boolean },
	ClickedSync: { skill: Schema.String },
	ClickedDefault: { skill: Schema.String, on: Schema.Boolean },
	ClickedAccept: { skill: Schema.String },
	ClickedDecline: { skill: Schema.String },
	ClickedDelete: { skill: Schema.String },
	ConfirmedDelete: {},
	ClickedCancelDelete: {},
})

export const SkillLibraryEvents = UiSchema.TaggedEnum({
	RequestedScope: { id: Schema.String, scope: Schema.String },
	/** `skill` is null for a new one */
	RequestedSave: {
		id: Schema.String,
		skill: Schema.NullOr(Schema.String),
		name: Schema.String,
		description: Schema.String,
		body: Schema.String,
	},
	RequestedEnable: { id: Schema.String, skill: Schema.String, on: Schema.Boolean },
	RequestedPublish: { id: Schema.String, skill: Schema.String, publish: Schema.Boolean },
	RequestedSync: { id: Schema.String, skill: Schema.String },
	RequestedDefault: { id: Schema.String, skill: Schema.String, on: Schema.Boolean },
	RequestedAccept: { id: Schema.String, skill: Schema.String },
	RequestedDecline: { id: Schema.String, skill: Schema.String },
	RequestedDelete: { id: Schema.String, skill: Schema.String },
})

const idle = (p: SkillLibraryProps) => (p.pending ?? null) === null
const skillOf = (p: SkillLibraryProps, id: string) => p.skills.find((s) => s.id === id)
const full = (p: SkillLibraryProps) => p.limit !== undefined && p.limit.used >= p.limit.max
/** May this person do `action` to this skill now? */
const may = (p: SkillLibraryProps, action: SkillAction, id: string) => {
	const s = skillOf(p, id)
	if (s === undefined || !idle(p) || !p.can.includes(action) || s.readOnly !== undefined) return false
	switch (action) {
		case "accept":
			return s.draft === true
		case "publish":
			return s.published !== undefined && s.draft !== true
		case "sync":
			return s.published === true && s.unsynced === true
		case "enable":
			return s.enabled !== undefined && s.draft !== true
		case "default":
			return s.draft !== true
		default:
			return true
	}
}
const missing = (d: Draft) =>
	[d.name.trim() === "" && "a name", d.description.trim() === "" && "a description"].filter((x) => x !== false)
const canSave = (m: SkillLibraryModel, p: SkillLibraryProps) =>
	m.editing !== null &&
	idle(p) &&
	missing(m.editing).length === 0 &&
	(m.editing.id === null ? p.can.includes("create") && !full(p) : may(p, "edit", m.editing.id))

/** Agents list skills (page_query), edit and save them, publish, sync, enable and accept drafts; deleting needs a person's confirmation. */
const SkillLibraryAgent = Agent.contract({
	component: "SkillLibrary",
	message: SkillLibraryMessage,
	id: (props: SkillLibraryProps) => props.agentId ?? `skills:${props.id}`,
	label: (_model: SkillLibraryModel, props: SkillLibraryProps) => props.label,
	snapshot: {
		schema: Schema.Struct({
			scope: Schema.NullOr(Schema.String),
			skills: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, state: Schema.String })),
			more: Schema.Number,
			limit: Schema.NullOr(Schema.String),
			editing: Schema.NullOr(Schema.Struct({ id: Schema.NullOr(Schema.String), name: Schema.String, missing: Schema.Array(Schema.String) })),
			pending: Schema.NullOr(Schema.String),
			refusal: Schema.NullOr(Schema.String),
		}),
		from: (m: SkillLibraryModel, p: SkillLibraryProps) => ({
			scope: p.scope ?? null,
			skills: p.skills.slice(0, 20).map((s) => ({
				id: s.id,
				name: s.name,
				state: [
					s.draft === true && "draft",
					s.published === true && (s.unsynced === true ? "published, not synced" : "published"),
					s.enabled === true && "on",
					s.enabled === false && "off",
					s.isDefault === true && "default",
					s.readOnly !== undefined && "read-only",
				]
					.filter((x) => x !== false)
					.join(", "),
			})),
			more: Math.max(0, p.skills.length - 20),
			limit: p.limit === undefined ? null : `${p.limit.used} of ${p.limit.max}`,
			editing: m.editing === null ? null : { id: m.editing.id, name: m.editing.name, missing: missing(m.editing) },
			pending: p.pending?.action ?? null,
			refusal: p.refusal?.text ?? null,
		}),
	},
	choices: (_m: SkillLibraryModel, p: SkillLibraryProps) => [
		...p.skills.map((s) => ({ value: s.id, label: `${s.name}: ${s.description.slice(0, 60)}` })),
		...(p.scopes ?? []).map((s) => ({ value: `scope:${s.id}`, label: `Scope: ${s.label}` })),
	],
	actions: {
		ChoseScope: {
			description: "Show another scope by id",
			enabled: (_m, p) => (p.scopes ?? []).length > 1,
			check: (_m, p, message: { readonly scope: string }) =>
				(p.scopes ?? []).some((s) => s.id === message.scope) ? undefined : `${message.scope} isn't a scope here.`,
		},
		ClickedNew: { description: "Start a new skill", enabled: (m, p) => m.editing === null && p.can.includes("create") && !full(p) },
		ClickedEdit: {
			description: "Edit a skill by id",
			enabled: (m) => m.editing === null,
			check: (_m, p, message: { readonly skill: string }) => (may(p, "edit", message.skill) ? undefined : `${message.skill} can't be edited.`),
		},
		UpdatedDraft: { description: "Type the name, description or body of the skill being edited", enabled: (m) => m.editing !== null },
		SubmittedDraft: { description: "Save the skill being edited (name and description are required)", enabled: (m, p) => canSave(m, p) },
		ToggledEnabled: {
			description: "Turn a skill on or off for this agent",
			check: (_m, p, message: { readonly skill: string }) => (may(p, "enable", message.skill) ? undefined : `${message.skill} can't be switched.`),
		},
		ClickedPublish: {
			description: "Publish a skill to others, or stop publishing it",
			check: (_m, p, message: { readonly skill: string }) => (may(p, "publish", message.skill) ? undefined : `${message.skill} can't be published.`),
		},
		ClickedSync: {
			description: "Sync a published skill's edits to the shared copy",
			check: (_m, p, message: { readonly skill: string }) => (may(p, "sync", message.skill) ? undefined : `${message.skill} has nothing to sync.`),
		},
		ClickedDefault: {
			description: "Make a skill a default, or stop",
			check: (_m, p, message: { readonly skill: string }) => (may(p, "default", message.skill) ? undefined : `${message.skill} can't be a default.`),
		},
		ClickedAccept: {
			description: "Accept a draft skill an agent wrote",
			check: (_m, p, message: { readonly skill: string }) => (may(p, "accept", message.skill) ? undefined : `${message.skill} isn't a draft.`),
		},
		ClickedDecline: {
			description: "Decline a draft skill an agent wrote",
			check: (_m, p, message: { readonly skill: string }) => (may(p, "accept", message.skill) ? undefined : `${message.skill} isn't a draft.`),
		},
		ClickedDelete: {
			description: "Open confirmation to remove an entry from the library",
			enabled: (m, p) => m.deleting === null && p.can.includes("delete"),
			check: (_m, p, message: { readonly skill: string }) => (may(p, "delete", message.skill) ? undefined : `${message.skill} can't be deleted.`),
		},
		ConfirmedDelete: {
			description: "Remove the library entry being confirmed. Name it as your target.",
			consequential: true,
			enabled: (m, p) => m.deleting !== null && may(p, "delete", m.deleting),
			target: (m, p) => ({ skill: m.deleting, name: m.deleting === null ? null : (skillOf(p, m.deleting)?.name ?? null) }),
		},
	},
})

const styles = stylex.create({
	wrap: { display: "flex", flexDirection: "column", gap: space.lg, maxWidth: 760, color: color.fg, fontSize: font.base },
	head: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	h: { margin: 0, flexGrow: 1, fontSize: font.lg, fontWeight: 600, letterSpacing: "-0.01em" },
	count: { fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	full: { fontSize: font.xs, color: color.muted },
	// one card of hairline-separated rows
	list: {
		display: "flex",
		flexDirection: "column",
		margin: 0,
		padding: 0,
		listStyle: "none",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
		overflow: "hidden",
	},
	item: {
		borderTopWidth: { default: 1, ":first-child": 0 },
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	itemEditing: { padding: space.md },
	skill: {
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		paddingBlock: space.lg,
		paddingInline: space.xl,
	},
	draft: { backgroundColor: color.raised },
	top: { display: "flex", alignItems: "flex-start", gap: space.md },
	titles: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	nameRow: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	name: { margin: 0, fontSize: font.base, fontWeight: 600, overflowWrap: "anywhere" },
	link: {
		color: "inherit",
		textDecoration: { default: "none", ":hover": "underline" },
		textUnderlineOffset: 2,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	description: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: 1.45 },
	meta: { margin: 0, fontSize: font.xs, color: color.faint },
	body: { margin: 0, fontSize: font.sm },
	summary: { cursor: "pointer", fontSize: font.xs, color: color.muted, outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	pre: {
		marginTop: space.sm,
		marginBottom: 0,
		padding: space.md,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		fontFamily: font.mono,
		fontSize: font.xs,
		lineHeight: 1.55,
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
		maxHeight: 240,
		overflow: "auto",
	},
	actions: { display: "flex", alignItems: "center", gap: space.xs, flexWrap: "wrap" },
	switch: { display: "inline-flex", alignItems: "center", gap: space.sm, fontSize: font.sm, flexShrink: 0, cursor: "pointer" },
	toggle: {
		appearance: "none",
		position: "relative",
		flexShrink: 0,
		width: 30,
		height: 18,
		margin: 0,
		borderRadius: radius.full,
		backgroundColor: { default: color.lineStrong, ":checked": color.fg },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		opacity: { default: 1, ":disabled": 0.5 },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
		"::before": {
			content: '""',
			position: "absolute",
			top: 2,
			left: 2,
			width: 14,
			height: 14,
			borderRadius: radius.full,
			backgroundColor: color.panel,
			transitionProperty: "translate",
			transitionDuration: motion.fast,
		},
		":checked::before": { translate: "12px 0" },
	},
	editor: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.lg,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
	},
	textarea: { height: "auto", minHeight: 140, paddingBlock: space.sm, lineHeight: 1.5, resize: "vertical", fontFamily: font.mono, fontSize: font.sm },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	invalid: { borderColor: color.danger },
	row: { display: "flex", gap: space.sm, alignItems: "center" },
})

/** A skill library for one agent, person or workspace. */
export const SkillLibrary = Html.component({
	name: "SkillLibrary",
	props: SkillLibraryProps,
	model: SkillLibraryModel,
	message: SkillLibraryMessage,
	events: SkillLibraryEvents,
}).make({
	init: () => ({ editing: null, deleting: null }),
	subscriptions: ($) => [SkillLibraryAgent($)],
	update: {
		ChoseScope: ($, { scope }) =>
			(($.props.scopes ?? []).some((s) => s.id === scope))
				? $.evolve({ editing: null }).emit(SkillLibraryEvents.RequestedScope({ id: $.props.id, scope }))
				: $.model,
		ClickedNew: ($) =>
			$.props.can.includes("create") && !full($.props)
				? $.evolve({ editing: { id: null, name: "", description: "", body: "", tried: false } })
				: $.model,
		ClickedEdit: ($, { skill }) => {
			const s = skillOf($.props, skill)
			return s !== undefined && may($.props, "edit", skill)
				? $.evolve({ editing: { id: skill, name: s.name, description: s.description, body: s.body ?? "", tried: false } })
				: $.model
		},
		UpdatedDraft: ($, change) =>
			$.model.editing === null
				? $.model
				: $.evolve({
						editing: {
							...$.model.editing,
							name: change.name ?? $.model.editing.name,
							description: change.description ?? $.model.editing.description,
							body: change.body ?? $.model.editing.body,
						},
					}),
		SubmittedDraft: ($) => {
			const d = $.model.editing
			if (d === null) return $.model
			if (!canSave($.model, $.props)) return $.evolve({ editing: { ...d, tried: true } })
			return $.evolve({ editing: null }).emit(
				SkillLibraryEvents.RequestedSave({
					id: $.props.id,
					skill: d.id,
					name: d.name.trim(),
					description: d.description.trim(),
					body: d.body,
				}),
			)
		},
		ClickedCancelEdit: ($) => $.evolve({ editing: null }),
		ToggledEnabled: ($, { skill, on }) =>
			may($.props, "enable", skill) ? $.emit(SkillLibraryEvents.RequestedEnable({ id: $.props.id, skill, on })) : $.model,
		ClickedPublish: ($, { skill, publish }) =>
			may($.props, "publish", skill) ? $.emit(SkillLibraryEvents.RequestedPublish({ id: $.props.id, skill, publish })) : $.model,
		ClickedSync: ($, { skill }) =>
			may($.props, "sync", skill) ? $.emit(SkillLibraryEvents.RequestedSync({ id: $.props.id, skill })) : $.model,
		ClickedDefault: ($, { skill, on }) =>
			may($.props, "default", skill) ? $.emit(SkillLibraryEvents.RequestedDefault({ id: $.props.id, skill, on })) : $.model,
		ClickedAccept: ($, { skill }) =>
			may($.props, "accept", skill) ? $.emit(SkillLibraryEvents.RequestedAccept({ id: $.props.id, skill })) : $.model,
		ClickedDecline: ($, { skill }) =>
			may($.props, "accept", skill) ? $.emit(SkillLibraryEvents.RequestedDecline({ id: $.props.id, skill })) : $.model,
		ClickedDelete: ($, { skill }) => (may($.props, "delete", skill) ? $.evolve({ deleting: skill }) : $.model),
		ConfirmedDelete: ($) => {
			const skill = $.model.deleting
			return skill !== null && may($.props, "delete", skill)
				? $.evolve({ deleting: null }).emit(SkillLibraryEvents.RequestedDelete({ id: $.props.id, skill }))
				: $.evolve({ deleting: null })
		},
		ClickedCancelDelete: ($) => $.evolve({ deleting: null }),
	},
	view: (h, model) => {
		const p = h.props
		const noun = p.noun ?? "skill"
		const deleteLabel = p.deleteCopy?.label ?? "Delete"
		const pending = p.pending ?? null
		const busy = (action: string, skill: string) => pending?.action === action && pending.skill === skill
		const deleting = model.deleting === null ? undefined : skillOf(p, model.deleting)
		const editor = (d: Draft) => {
			const lacking = missing(d)
			return h.form
				.key(`editor-${d.id ?? "new"}`)
				.attrs({ "aria-label": d.id === null ? `New ${noun}` : `Edit ${d.name}`, novalidate: "", ...sx(styles.editor) })
				.on("submit", SkillLibraryMessage.SubmittedDraft())
				.children(
					h.label.attrs(sx(field.label)).children(
						"Name",
						h.input
							.attrs({
								type: "text",
								required: "",
								autocomplete: "off",
								"aria-invalid": d.tried && d.name.trim() === "" ? "true" : undefined,
								...sx(field.input, d.tried && d.name.trim() === "" && styles.invalid),
							})
							.value(d.name)
							.on("input", ({ value }) => SkillLibraryMessage.UpdatedDraft({ name: value })),
					),
					h.label.attrs(sx(field.label)).children(
						"Description: when should it be used?",
						h.input
							.attrs({
								type: "text",
								required: "",
								autocomplete: "off",
								"aria-invalid": d.tried && d.description.trim() === "" ? "true" : undefined,
								...sx(field.input, d.tried && d.description.trim() === "" && styles.invalid),
							})
							.value(d.description)
							.on("input", ({ value }) => SkillLibraryMessage.UpdatedDraft({ description: value })),
					),
					h.label.attrs(sx(field.label)).children(
						"Instructions",
						h.textarea
							.attrs({ spellcheck: "false", ...sx(field.input, styles.textarea) })
							.value(d.body)
							.on("input", ({ value }) => SkillLibraryMessage.UpdatedDraft({ body: value })),
					),
					d.tried && lacking.length > 0 && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(`Add ${lacking.join(" and ")} to save.`),
					h.div
						.attrs(sx(styles.row))
						.children(
							Button(h, { size: "sm", tone: "primary", type: "submit" })
								.disabled(!idle(p))
								.children(pending?.action === "save" ? "Saving…" : "Save"),
							Button(h, { size: "sm", emphasis: "ghost" }).on("click", SkillLibraryMessage.ClickedCancelEdit()).children("Cancel"),
						),
				)
		}
		const skillView = (s: Skill) => {
			if (model.editing !== null && model.editing.id === s.id) return h.li.key(s.id).attrs(sx(styles.item, styles.itemEditing)).children(editor(model.editing))
			const titleId = `skill-${p.id}-${s.id}`
			const meta = [s.origin, s.version, s.usage].filter((x) => x !== undefined).join(" · ")
			const deletePending = busy("delete", s.id)
			return h.li.key(s.id).attrs(sx(styles.item)).children(
				h.article.attrs({ "aria-labelledby": titleId, ...sx(styles.skill, s.draft === true && styles.draft) }).children(
					h.div.attrs(sx(styles.top)).children(
						h.div.attrs(sx(styles.titles)).children(
							h.div
								.attrs(sx(styles.nameRow))
								.children(
									h.h4
										.attrs({ id: titleId, ...sx(styles.name) })
										.children(s.href === undefined ? s.name : h.a.attrs({ href: s.href, ...sx(styles.link) }).children(s.name)),
									s.draft === true && StatusBadge(h, { tone: "accent", label: "Draft from the agent" }),
									s.isDefault === true && StatusBadge(h, { tone: "info", label: "Default" }),
									s.published === true &&
										StatusBadge(
											h,
											s.unsynced === true ? { tone: "warning", label: "Changes not synced" } : { tone: "success", label: "Published" },
										),
								),
							h.p.attrs(sx(styles.description)).children(s.description),
							meta !== "" && h.p.attrs(sx(styles.meta)).children(meta),
						),
						s.enabled !== undefined &&
							p.can.includes("enable") &&
							s.draft !== true &&
							h.label.attrs(sx(styles.switch)).children(
								h.input
									.attrs({ type: "checkbox", role: "switch", "aria-label": `Use ${s.name}`, ...sx(styles.toggle) })
									.checked(s.enabled)
									.disabled(!may(p, "enable", s.id))
									.on("change", ({ checked }) => SkillLibraryMessage.ToggledEnabled({ skill: s.id, on: checked })),
							),
					),
					s.body !== undefined &&
						s.body !== "" &&
						h.details
							.attrs(sx(styles.body))
							.children(h.summary.attrs(sx(styles.summary)).children("Instructions"), h.pre.attrs(sx(styles.pre)).children(s.body)),
					s.readOnly !== undefined && NoticeView(h, s.readOnly),
					s.error !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(s.error),
					s.readOnly === undefined &&
						h.div.attrs(sx(styles.actions)).children(
							s.draft === true &&
								p.can.includes("accept") &&
								Button(h, { size: "sm", tone: "primary" })
									.disabled(!may(p, "accept", s.id))
									.on("click", SkillLibraryMessage.ClickedAccept({ skill: s.id }))
									.children(busy("accept", s.id) ? "Accepting…" : "Accept"),
							s.draft === true &&
								p.can.includes("accept") &&
								Button(h, { size: "sm" })
									.disabled(!may(p, "accept", s.id))
									.on("click", SkillLibraryMessage.ClickedDecline({ skill: s.id }))
									.children("Decline"),
							p.can.includes("edit") &&
								Button(h, { size: "sm", emphasis: "ghost" })
									.attrs({ "aria-label": `Edit ${s.name}` })
									.disabled(!may(p, "edit", s.id) || model.editing !== null)
									.on("click", SkillLibraryMessage.ClickedEdit({ skill: s.id }))
									.children("Edit"),
							s.published === true &&
								s.unsynced === true &&
								p.can.includes("sync") &&
								Button(h, { size: "sm", tone: "primary", emphasis: "soft" })
									.attrs({ "aria-label": `Sync ${s.name}` })
									.disabled(!may(p, "sync", s.id))
									.on("click", SkillLibraryMessage.ClickedSync({ skill: s.id }))
									.children(busy("sync", s.id) ? "Syncing…" : "Sync changes"),
							s.published !== undefined &&
								s.draft !== true &&
								p.can.includes("publish") &&
								Button(h, { size: "sm", emphasis: "ghost" })
									.attrs({ "aria-label": `${s.published ? "Unpublish" : "Publish"} ${s.name}` })
									.disabled(!may(p, "publish", s.id))
									.on("click", SkillLibraryMessage.ClickedPublish({ skill: s.id, publish: !s.published }))
									.children(busy("publish", s.id) ? "Publishing…" : s.published ? "Unpublish" : "Publish"),
							s.draft !== true &&
								p.can.includes("default") &&
								Button(h, { size: "sm", emphasis: "ghost" })
									.attrs({ "aria-label": `${s.isDefault === true ? "Remove default" : "Make default"}: ${s.name}` })
									.disabled(!may(p, "default", s.id))
									.on("click", SkillLibraryMessage.ClickedDefault({ skill: s.id, on: s.isDefault !== true }))
									.children(s.isDefault === true ? "Remove default" : "Make default"),
							s.draft !== true &&
								p.can.includes("delete") &&
								Button(h, { size: "sm", emphasis: "ghost", tone: "danger" })
									.attrs({ "aria-label": `${deleteLabel} ${s.name}`, "aria-busy": deletePending ? "true" : undefined })
									.disabled(!may(p, "delete", s.id))
									.on("click", SkillLibraryMessage.ClickedDelete({ skill: s.id }))
									.children(deletePending ? (p.deleteCopy?.pendingLabel ?? "Deleting…") : deleteLabel),
						),
				),
			)
		}
		return h.section.attrs({ "aria-labelledby": `skills-${p.id}-title`, ...sx(styles.wrap) }).children(
			h.header.key("head").attrs(sx(styles.head)).children(
				h.h3.attrs({ id: `skills-${p.id}-title`, ...sx(styles.h) }).children(p.label),
				p.limit !== undefined &&
					h.span
						.attrs(sx(styles.count))
						.children(`${new Intl.NumberFormat().format(p.limit.used)} of ${new Intl.NumberFormat().format(p.limit.max)}`),
				// at the limit, the reason New is off shows beside it rather than in a title
				p.can.includes("create") &&
					full(p) &&
					h.span
						.attrs({ id: `skills-${p.id}-full`, ...sx(styles.full) })
						.children(`You've reached the limit of ${p.limit?.max} ${noun}s.`),
				p.can.includes("create") &&
					Button(h, { size: "sm", tone: "primary" })
						.attrs({ "aria-describedby": full(p) ? `skills-${p.id}-full` : undefined })
						.disabled(full(p) || model.editing !== null || !idle(p))
						.on("click", SkillLibraryMessage.ClickedNew())
						.children(`New ${noun}`),
			),
			(p.scopes ?? []).length > 1 &&
				h.div.key("scopes").children(
					PaneSwitcher(h, {
						label: "Scope",
						panes: (p.scopes ?? []).map((s) => ({ id: s.id, label: s.label })),
						selected: p.scope ?? p.scopes?.[0]?.id ?? "",
						onSelect: (scope) => SkillLibraryMessage.ChoseScope({ scope }),
					}),
				),
			(p.refusal ?? null) !== null && h.div.key("refusal").children(NoticeView(h, p.refusal ?? { tone: "danger", text: "" })),
			full(p) &&
				h.div.key("full").children(NoticeView(h, { tone: "warning", text: `You've reached the limit of ${p.limit?.max} ${noun}s. ${deleteLabel} one to add another.` })),
			model.editing !== null && model.editing.id === null && h.div.key("new").children(editor(model.editing)),
			h.div.key("list").children(
				p.status === "loading"
					? Skeleton(h, { label: `Loading ${noun}s`, shape: "rows", count: 4 })
					: p.skills.length === 0
						? Empty(h, p.empty ?? { title: `No ${noun}s yet` })
						: h.ul.attrs(sx(styles.list)).children(...p.skills.map(skillView)),
			),
			ConfirmDialog(h, {
				open: deleting !== undefined,
				title: `${deleteLabel} “${deleting?.name ?? ""}”?`,
				description:
					p.deleteCopy?.description ?? (deleting?.published === true
						? "It's removed here and from everyone it was published to. Agents stop using it."
						: "Agents stop using it. This can't be undone."),
				confirmLabel: deleteLabel,
				onCancel: SkillLibraryMessage.ClickedCancelDelete(),
				onConfirm: SkillLibraryMessage.ConfirmedDelete(),
			}),
		)
	},
})
