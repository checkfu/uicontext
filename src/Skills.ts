import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Button, buttonStyle, ButtonLabel } from "./Button.ts"
import { field } from "./FormControls.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke } from "./tokens.stylex.ts"
import { PaneSwitcher } from "./Shell.ts"
import { EmptyState } from "./States.ts"
import { SkeletonList } from "./Skeleton.ts"
import { ConfirmDialog } from "./Dialog.ts"
import { Notice } from "./domain/Notice.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { Outcome, pendingOf, refusalOf } from "./domain/Outcome.ts"
import { Callout } from "./Callout.ts"
import { labels, localeSource } from "./Locale.ts"
import { skillsLabels } from "./locale/en/skills.ts"

const { t } = labels(skillsLabels)

// Skills: a library of reusable skills (playbooks, plugins): list them by scope, read and edit one,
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

export const SkillAction = Schema.Literals(["create", "edit", "delete", "publish", "sync", "enable", "default", "accept", "import"])
export type SkillAction = typeof SkillAction.Type

export const SkillLibraryProps = Schema.Struct({
	/** identifies the library in the events it sends */
	id: Schema.String,
	/** the library's heading: "Skills" */
	label: Schema.String,
	/** the skills in the current scope */
	skills: Schema.Array(Skill),
	/** "loading" shows a placeholder; "ready" by default */
	status: Schema.optional(Schema.Literals(["loading", "ready"])),
	/** tabs: personal, team, organization, repository */
	scopes: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String }))),
	/** the id of the scope tab showing */
	scope: Schema.optional(Schema.String),
	/** what this person may do: create, edit, delete, publish, sync, enable, set defaults, accept drafts and import files */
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
	/** what shows when there are no skills */
	empty: Schema.optional(Schema.Struct({ title: Schema.String, hint: Schema.optionalKey(Schema.String) })),
	/**
	 * the app's answer to the request in flight. Its request is the action, and the skill's id after a
	 * colon when it's about one skill: "save", "delete:notes" (see `skillRequest`).
	 */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** the id agents see this library by; `skills:<id>` when left out */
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
	/** what the person typed in the search box: skills whose name, description or origin match */
	query: Schema.String,
})
type SkillLibraryModel = typeof SkillLibraryModel.Type

const SkillLibraryMessage = UiSchema.TaggedEnum({
	PickedScope: { scope: Schema.String },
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
	UpdatedQuery: { query: Schema.String },
	ClickedClearQuery: {},
	PickedImport: { files: Schema.Array(Schema.instanceOf(File)) },
})

export const SkillLibraryEvents = UiSchema.TaggedEnum({
	/** the person picked another scope tab */
	RequestedScope: { id: Schema.String, scope: Schema.String },
	/** `skill` is null for a new one */
	RequestedSave: {
		id: Schema.String,
		skill: Schema.NullOr(Schema.String),
		name: Schema.String,
		description: Schema.String,
		body: Schema.String,
	},
	/** the person switched a skill on or off */
	RequestedEnable: { id: Schema.String, skill: Schema.String, on: Schema.Boolean },
	/** the person shared a skill, or stopped sharing it */
	RequestedPublish: { id: Schema.String, skill: Schema.String, publish: Schema.Boolean },
	/** the person sent a published skill's edits to the shared copy */
	RequestedSync: { id: Schema.String, skill: Schema.String },
	/** the person made a skill a default, or took that back */
	RequestedDefault: { id: Schema.String, skill: Schema.String, on: Schema.Boolean },
	/** the person kept a skill an agent drafted */
	RequestedAccept: { id: Schema.String, skill: Schema.String },
	/** the person turned down a skill an agent drafted */
	RequestedDecline: { id: Schema.String, skill: Schema.String },
	/** the person confirmed deleting a skill */
	RequestedDelete: { id: Schema.String, skill: Schema.String },
	/** the person picked skill files to import (Markdown); the app reads them */
	RequestedImport: { id: Schema.String, files: Schema.Array(Schema.instanceOf(File)) },
})

/** Whether a skill matches the search, by its name, description or origin, ignoring case. */
export const skillMatches = (skill: Skill, query: string) => {
	const q = query.trim().toLowerCase()
	if (q === "") return true
	return [skill.name, skill.description, skill.origin].some((v) => v !== undefined && v.toLowerCase().includes(q))
}

/** The request id of `action` on one skill, as the library's `outcome` names it: "delete:notes". */
export const skillRequest = (action: string, skill: string) => `${action}:${skill}`

const idle = (p: SkillLibraryProps) => pendingOf(p.outcome) === null
const Search = Html.ref("SkillLibrary.search", "input")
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
			outcome: Schema.NullOr(Outcome),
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
			outcome: p.outcome ?? null,
		}),
	},
	choices: (_m: SkillLibraryModel, p: SkillLibraryProps) => [
		...p.skills.map((s) => ({ value: s.id, label: `${s.name}: ${s.description.slice(0, 60)}` })),
		...(p.scopes ?? []).map((s) => ({ value: `scope:${s.id}`, label: `Scope: ${s.label}` })),
	],
	actions: {
		PickedScope: {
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
	importLabel: { position: "relative", ":focus-within": { outline: `2px solid ${color.focusRing}`, outlineOffset: 2 } },
	// the file input covers its label, so a click anywhere on it opens the picker
	fileInput: { position: "absolute", inset: 0, opacity: 0, cursor: "pointer", fontSize: 0 },
	noMatch: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", color: color.muted, fontSize: font.sm },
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
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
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
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		textUnderlineOffset: 2,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	description: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: 1.45 },
	meta: { margin: 0, fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
	body: { margin: 0, fontSize: font.sm },
	// one line, as tall as a finger needs on a touch screen
	summary: { cursor: "pointer", fontSize: font.xs, lineHeight: { default: null, "@media (pointer: coarse)": density.control }, color: color.muted, outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	pre: {
		marginTop: space.sm,
		marginBottom: 0,
		padding: space.md,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		fontFamily: font.mono,
		fontVariantLigatures: "none",
		fontSize: font.xs,
		lineHeight: 1.55,
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
		maxHeight: 240,
		overflow: "auto",
		overscrollBehavior: "contain",
	},
	actions: { display: "flex", alignItems: "center", gap: space.xs, flexWrap: "wrap" },
	// on a touch screen the small toggle sits in a 44px target
	switch: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: space.sm, fontSize: font.sm, flexShrink: 0, cursor: "pointer", minBlockSize: { default: null, "@media (pointer: coarse)": density.control }, minInlineSize: { default: null, "@media (pointer: coarse)": density.control } },
	toggle: {
		appearance: "none",
		position: "relative",
		flexShrink: 0,
		width: 30,
		height: 18,
		margin: 0,
		borderRadius: corner.pill,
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
			insetInlineStart: 2,
			width: 14,
			height: 14,
			borderRadius: corner.pill,
			backgroundColor: color.panel,
			transitionProperty: "translate",
			transitionDuration: motion.move,
			transitionTimingFunction: motion.easeInOut,
		},
		":checked::before": { translate: "12px 0" },
	},
	editor: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.lg,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	textarea: { height: "auto", minHeight: 140, paddingBlock: space.sm, lineHeight: 1.5, resize: "vertical", fontFamily: font.mono, fontVariantLigatures: "none", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" } },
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
	reads: { locale: localeSource },
}).make({
	init: () => ({ editing: null, deleting: null, query: "" }),
	subscriptions: ($) => [SkillLibraryAgent($)],
	update: {
		PickedScope: ($, { scope }) =>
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
		UpdatedQuery: ($, { query }) => $.evolve({ query }),
		ClickedClearQuery: ($) => $.evolve({ query: "" }).run(HtmlCommand.focus(Search, () => Component.noop)),
		PickedImport: ($, { files }) =>
			files.length > 0 && $.props.can.includes("import") && idle($.props)
				? $.emit(SkillLibraryEvents.RequestedImport({ id: $.props.id, files }))
				: $.model,
	},
	view: (h, model) => {
		const p = h.props
		const noun = p.noun ?? "skill"
		const deleteLabel = p.deleteCopy?.label ?? "Delete"
		const pending = pendingOf(p.outcome)
		const busy = (action: string, skill: string) => pending === skillRequest(action, skill)
		const deleting = model.deleting === null ? undefined : skillOf(p, model.deleting)
		const shown = p.skills.filter((s) => skillMatches(s, model.query))
		const editor = (d: Draft) => {
			const lacking = missing(d)
			return h.form
				.key(`editor-${d.id ?? "new"}`)
				.attrs({ "aria-label": d.id === null ? t(h, "skills.newNoun", { noun }) : t(h, "skills.editName", { name: d.name }), novalidate: "", ...sx(styles.editor) })
				.on("submit", SkillLibraryMessage.SubmittedDraft())
				.children(
					h.label.attrs(sx(field.label)).children(
						t(h, "skills.name"),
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
						t(h, "skills.descriptionWhenShouldIt"),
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
						t(h, "skills.instructions"),
						h.textarea
							.attrs({ spellcheck: "false", ...sx(field.input, styles.textarea) })
							.value(d.body)
							.on("input", ({ value }) => SkillLibraryMessage.UpdatedDraft({ body: value })),
					),
					d.tried && lacking.length > 0 && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(t(h, "skills.addLackingToSave", { lacking: lacking.join(" and ") })),
					h.div
						.attrs(sx(styles.row))
						.children(
							Button(h, { size: "sm", tone: "primary", type: "submit" })
								.disabled(!idle(p))
								.children(ButtonLabel(h, pending === "save", t(h, "skills.save"), t(h, "skills.saving"))),
							Button(h, { size: "sm", emphasis: "ghost" }).on("click", SkillLibraryMessage.ClickedCancelEdit()).children(t(h, "skills.cancel")),
						),
				)
		}
		const skillView = (s: Skill) => {
			if (model.editing !== null && model.editing.id === s.id) return h.li.key(s.id).attrs(sx(styles.item, styles.itemEditing)).children(editor(model.editing))
			const titleId = `skill-${p.id}-${s.id}`
			const meta = [s.origin, s.version, s.usage].filter((x) => x !== undefined).join(" · ")
			const deletePending = busy("delete", s.id)
			return h.li.key(s.id).attrs(sx(styles.item)).children(
				h.article.attrs({ "aria-labelledby": titleId, ...sx(styles.skill, s.draft && styles.draft) }).children(
					h.div.attrs(sx(styles.top)).children(
						h.div.attrs(sx(styles.titles)).children(
							h.div
								.attrs(sx(styles.nameRow))
								.children(
									h.h4
										.attrs({ id: titleId, ...sx(styles.name) })
										.children(s.href === undefined ? s.name : h.a.attrs({ href: s.href, ...sx(styles.link) }).children(s.name)),
									s.draft === true && StatusBadge(h, { tone: "accent", label: t(h, "skills.draftFromTheAgent") }),
									s.isDefault === true && StatusBadge(h, { tone: "info", label: t(h, "skills.default") }),
									s.published === true &&
										StatusBadge(
											h,
											s.unsynced === true ? { tone: "warning", label: t(h, "skills.changesNotSynced") } : { tone: "success", label: t(h, "skills.published") },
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
									.attrs({ type: "checkbox", role: "switch", "aria-label": t(h, "skills.useName", { name: s.name }), ...sx(styles.toggle) })
									.checked(s.enabled)
									.disabled(!may(p, "enable", s.id))
									.on("change", ({ checked }) => SkillLibraryMessage.ToggledEnabled({ skill: s.id, on: checked })),
							),
					),
					s.body !== undefined &&
						s.body !== "" &&
						h.details
							.attrs(sx(styles.body))
							.children(h.summary.attrs(sx(styles.summary)).children(t(h, "skills.instructions")), h.pre.attrs({ dir: "auto", ...sx(styles.pre) }).children(s.body)),
					s.readOnly !== undefined && Callout(h, s.readOnly, s.readOnly.text),
					s.error !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(s.error),
					s.readOnly === undefined &&
						h.div.attrs(sx(styles.actions)).children(
							s.draft === true &&
								p.can.includes("accept") &&
								Button(h, { size: "sm", tone: "primary" })
									.disabled(!may(p, "accept", s.id))
									.on("click", SkillLibraryMessage.ClickedAccept({ skill: s.id }))
									.children(ButtonLabel(h, busy("accept", s.id), t(h, "skills.accept"), t(h, "skills.accepting"))),
							s.draft === true &&
								p.can.includes("accept") &&
								Button(h, { size: "sm" })
									.disabled(!may(p, "accept", s.id))
									.on("click", SkillLibraryMessage.ClickedDecline({ skill: s.id }))
									.children(t(h, "skills.decline")),
							p.can.includes("edit") &&
								Button(h, { size: "sm", emphasis: "ghost" })
									.attrs({ "aria-label": t(h, "skills.editName", { name: s.name }) })
									.disabled(!may(p, "edit", s.id) || model.editing !== null)
									.on("click", SkillLibraryMessage.ClickedEdit({ skill: s.id }))
									.children(t(h, "skills.edit")),
							s.published === true &&
								s.unsynced === true &&
								p.can.includes("sync") &&
								Button(h, { size: "sm", tone: "primary", emphasis: "soft" })
									.attrs({ "aria-label": t(h, "skills.syncName", { name: s.name }) })
									.disabled(!may(p, "sync", s.id))
									.on("click", SkillLibraryMessage.ClickedSync({ skill: s.id }))
									.children(ButtonLabel(h, busy("sync", s.id), t(h, "skills.syncChanges"), t(h, "skills.syncing"))),
							s.published !== undefined &&
								s.draft !== true &&
								p.can.includes("publish") &&
								Button(h, { size: "sm", emphasis: "ghost" })
									.attrs({ "aria-label": `${(s.published ? t(h, "skills.unpublish") : t(h, "skills.publish"))} ${s.name}` })
									.disabled(!may(p, "publish", s.id))
									.on("click", SkillLibraryMessage.ClickedPublish({ skill: s.id, publish: !s.published }))
									.children(ButtonLabel(h, busy("publish", s.id), (s.published ? t(h, "skills.unpublish") : t(h, "skills.publish")), t(h, "skills.publishing"))),
							s.draft !== true &&
								p.can.includes("default") &&
								Button(h, { size: "sm", emphasis: "ghost" })
									.attrs({ "aria-label": `${(s.isDefault === true ? t(h, "skills.removeDefault") : t(h, "skills.makeDefault"))}: ${s.name}` })
									.disabled(!may(p, "default", s.id))
									.on("click", SkillLibraryMessage.ClickedDefault({ skill: s.id, on: s.isDefault !== true }))
									.children(s.isDefault === true ? t(h, "skills.removeDefault") : t(h, "skills.makeDefault")),
							s.draft !== true &&
								p.can.includes("delete") &&
								Button(h, { size: "sm", emphasis: "ghost", tone: "danger" })
									.attrs({ "aria-label": `${deleteLabel} ${s.name}`, "aria-busy": deletePending ? "true" : undefined })
									.disabled(!may(p, "delete", s.id))
									.on("click", SkillLibraryMessage.ClickedDelete({ skill: s.id }))
									.children(deletePending ? (p.deleteCopy?.pendingLabel ?? t(h, "skills.deleting")) : deleteLabel),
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
						.children(t(h, "skills.formatOfFormat", { format: new Intl.NumberFormat().format(p.limit.used), format2: new Intl.NumberFormat().format(p.limit.max) })),
				// at the limit, the reason New is off shows beside it rather than in a title
				p.can.includes("create") &&
					full(p) &&
					h.span
						.attrs({ id: `skills-${p.id}-full`, ...sx(styles.full) })
						.children(t(h, "skills.youVeReachedThe", { value: p.limit?.max, noun })),
				p.can.includes("import") &&
					// a label styled as a button: the native file picker, reachable by keyboard
					h.label.attrs(sx(...buttonStyle({ size: "sm", emphasis: "outline" }), styles.importLabel)).children(
						pending === "import" ? t(h, "skills.importing") : t(h, "skills.import"),
						h.input
							.key(`import-${p.skills.length}`)
							.attrs({ type: "file", multiple: "", accept: ".md,text/markdown", "aria-label": t(h, "skills.importNounSFrom", { noun }), ...sx(styles.fileInput) })
							.disabled(!idle(p) || full(p))
							.on("change", ({ files }) => SkillLibraryMessage.PickedImport({ files: [...files] })),
					),
				p.can.includes("create") &&
					Button(h, { size: "sm", tone: "primary" })
						.attrs({ "aria-describedby": full(p) ? `skills-${p.id}-full` : undefined })
						.disabled(full(p) || model.editing !== null || !idle(p))
						.on("click", SkillLibraryMessage.ClickedNew())
						.children(t(h, "skills.newNoun", { noun })),
			),
			(p.scopes ?? []).length > 1 &&
				h.div.key("scopes").children(
					PaneSwitcher(h, {
						label: t(h, "skills.scope"),
						panes: (p.scopes ?? []).map((s) => ({ id: s.id, label: s.label })),
						current: p.scope ?? p.scopes?.[0]?.id ?? "",
						onCurrentChange: (scope) => SkillLibraryMessage.PickedScope({ scope }),
					}),
				),
			refusalOf(p.outcome) !== null && h.div.key("refusal").children(Callout(h, { tone: "danger" }, refusalOf(p.outcome) ?? "")),
			full(p) &&
				h.div.key("full").children(Callout(h, { tone: "warning" }, `You've reached the limit of ${p.limit?.max} ${noun}s. ${deleteLabel} one to add another.`)),
			model.editing !== null && model.editing.id === null && h.div.key("new").children(editor(model.editing)),
			p.status !== "loading" &&
				p.skills.length > 0 &&
				h.input
					.key("search")
					.ref(Search)
					.attrs({ type: "search", placeholder: t(h, "skills.searchNounS", { noun }), "aria-label": t(h, "skills.searchNounS", { noun }), ...sx(field.input) })
					.value(model.query)
					.on("input", ({ value }) => SkillLibraryMessage.UpdatedQuery({ query: value }))
					.on("keydown", ({ key }) => (key === "Escape" && model.query !== "" ? SkillLibraryMessage.ClickedClearQuery() : undefined)),
			h.div.key("list").children(
				p.status === "loading"
					? SkeletonList(h, { label: t(h, "skills.loadingNounS", { noun }), shape: "rows", count: 4 })
					: p.skills.length === 0
						? EmptyState(h, p.empty ?? { title: t(h, "skills.noNounSYet", { noun }) })
						: shown.length === 0
							? h.div.attrs(sx(styles.noMatch)).children(
									h.p.attrs({ role: "status" }).children(t(h, "skills.noNounSMatch", { noun, query: model.query.trim() })),
									Button(h, { size: "sm", emphasis: "ghost" }).on("click", SkillLibraryMessage.ClickedClearQuery()).children(t(h, "skills.clearSearch")),
								)
							: h.ul.attrs(sx(styles.list)).children(...shown.map(skillView)),
			),
			ConfirmDialog(h, {
				open: deleting !== undefined,
				title: deleting === undefined ? t(h, "skills.deletelabelThisNoun", { deleteLabel, noun }) : `${deleteLabel} “${deleting.name}”?`,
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
