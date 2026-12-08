import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Skill, SkillAction, skillMatches, skillRequest } from "./domain/Skill.ts"
import { Outcome, pendingOf } from "./domain/Outcome.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// Skills' core: a library of reusable skills and the rules for editing, switching, publishing,
// accepting and deleting them. The browser draws it in ./Skills.ts, a phone in ./native/Skills.ts.
// The app owns the skills; every change is an event, and the list comes back through props.

export { Skill, SkillAction, skillMatches, skillRequest }

/** A file picked to import: a browser's File; a host without one never sends any. */
const PickedFile = /* @__PURE__ */ Schema.declare((u): u is File => typeof File !== "undefined" && u instanceof File, { expected: "File" })

export const SkillLibraryProps = /* @__PURE__ */ Schema.Struct({
	/** identifies the library in the events it sends */
	id: Schema.String,
	/** the library's heading: "Skills" */
	label: Schema.String,
	/** the host's title already names the library: the heading is read aloud but not shown */
	hideLabel: Schema.optional(Schema.Boolean),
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

export const Draft = /* @__PURE__ */ Schema.Struct({
	/** null for a new skill */
	id: Schema.NullOr(Schema.String),
	name: Schema.String,
	description: Schema.String,
	body: Schema.String,
	/** the person tried to save: show what's missing */
	tried: Schema.Boolean,
})
export type Draft = typeof Draft.Type

export const SkillLibraryModel = /* @__PURE__ */ Schema.Struct({
	editing: Schema.NullOr(Draft),
	deleting: Schema.NullOr(Schema.String),
	/** what the person typed in the search box: skills whose name, description or origin match */
	query: Schema.String,
})
export type SkillLibraryModel = typeof SkillLibraryModel.Type

export const SkillLibraryMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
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
	PickedImport: { files: Schema.Array(PickedFile) },
})

export const SkillLibraryEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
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
	RequestedImport: { id: Schema.String, files: Schema.Array(PickedFile) },
})

export const idle = (p: SkillLibraryProps) => pendingOf(p.outcome) === null
export const skillOf = (p: SkillLibraryProps, id: string) => p.skills.find((s) => s.id === id)
export const full = (p: SkillLibraryProps) => p.limit !== undefined && p.limit.used >= p.limit.max
/** May this person do `action` to this skill now? */
export const may = (p: SkillLibraryProps, action: SkillAction, id: string) => {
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
export const missing = (d: Draft) =>
	[d.name.trim() === "" && "a name", d.description.trim() === "" && "a description"].filter((x) => x !== false)
export const canSave = (m: SkillLibraryModel, p: SkillLibraryProps) =>
	m.editing !== null &&
	idle(p) &&
	missing(m.editing).length === 0 &&
	(m.editing.id === null ? p.can.includes("create") && !full(p) : may(p, "edit", m.editing.id))

const SkillLibraryDefinition = /* @__PURE__ */ Component.define({
	name: "SkillLibrary",
	props: SkillLibraryProps,
	model: SkillLibraryModel,
	message: SkillLibraryMessage,
	events: SkillLibraryEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The library with no view: hosts finish it with `Html.component(SkillLibraryLogic)` or `Native.component(SkillLibraryLogic)`. */
export const SkillLibraryLogic = /* @__PURE__ */ SkillLibraryDefinition.logic({
	init: () => ({ editing: null, deleting: null, query: "" }),
	update: ($, message) =>
		SkillLibraryMessage.match(message, {
			PickedScope: ({ scope }) =>
				(($.props.scopes ?? []).some((s) => s.id === scope))
					? $.evolve({ editing: null }).emit(SkillLibraryEvents.RequestedScope({ id: $.props.id, scope }))
					: $.model,
			ClickedNew: () =>
				$.props.can.includes("create") && !full($.props)
					? $.evolve({ editing: { id: null, name: "", description: "", body: "", tried: false } })
					: $.model,
			ClickedEdit: ({ skill }) => {
				const s = skillOf($.props, skill)
				return s !== undefined && may($.props, "edit", skill)
					? $.evolve({ editing: { id: skill, name: s.name, description: s.description, body: s.body ?? "", tried: false } })
					: $.model
			},
			UpdatedDraft: (change) =>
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
			SubmittedDraft: () => {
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
			ClickedCancelEdit: () => $.evolve({ editing: null }),
			ToggledEnabled: ({ skill, on }) =>
				may($.props, "enable", skill) ? $.emit(SkillLibraryEvents.RequestedEnable({ id: $.props.id, skill, on })) : $.model,
			ClickedPublish: ({ skill, publish }) =>
				may($.props, "publish", skill) ? $.emit(SkillLibraryEvents.RequestedPublish({ id: $.props.id, skill, publish })) : $.model,
			ClickedSync: ({ skill }) =>
				may($.props, "sync", skill) ? $.emit(SkillLibraryEvents.RequestedSync({ id: $.props.id, skill })) : $.model,
			ClickedDefault: ({ skill, on }) =>
				may($.props, "default", skill) ? $.emit(SkillLibraryEvents.RequestedDefault({ id: $.props.id, skill, on })) : $.model,
			ClickedAccept: ({ skill }) =>
				may($.props, "accept", skill) ? $.emit(SkillLibraryEvents.RequestedAccept({ id: $.props.id, skill })) : $.model,
			ClickedDecline: ({ skill }) =>
				may($.props, "accept", skill) ? $.emit(SkillLibraryEvents.RequestedDecline({ id: $.props.id, skill })) : $.model,
			ClickedDelete: ({ skill }) => (may($.props, "delete", skill) ? $.evolve({ deleting: skill }) : $.model),
			ConfirmedDelete: () => {
				const skill = $.model.deleting
				return skill !== null && may($.props, "delete", skill)
					? $.evolve({ deleting: null }).emit(SkillLibraryEvents.RequestedDelete({ id: $.props.id, skill }))
					: $.evolve({ deleting: null })
			},
			ClickedCancelDelete: () => $.evolve({ deleting: null }),
			UpdatedQuery: ({ query }) => $.evolve({ query }),
			ClickedClearQuery: () => $.evolve({ query: "" }),
			PickedImport: ({ files }) =>
				files.length > 0 && $.props.can.includes("import") && idle($.props)
					? $.emit(SkillLibraryEvents.RequestedImport({ id: $.props.id, files }))
					: $.model,
		}),
})
