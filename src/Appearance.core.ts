import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import {
	AppearanceDensity,
	AppearanceScheme,
	AppearanceTheme,
	appearanceThemes,
	PersonalAppearance,
	WorkspaceAppearance,
} from "./domain/Appearance.ts"
import { Outcome, pendingOf } from "./domain/Outcome.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The appearance setting's core: the workspace's theme, light or dark and density, which only some
// people may change, and the person's own picks on this device. Every pick is a request; the app
// saves it and passes the new values back. The browser draws it in ./Appearance.ts, a phone in
// ./native/Appearance.ts.

export const AppearanceProps = /* @__PURE__ */ Schema.Struct({
	workspace: WorkspaceAppearance,
	/** this person's picks on this device; absent hides that section */
	personal: Schema.optional(PersonalAppearance),
	/** the themes offered, in order; all of them by default */
	themes: Schema.optional(Schema.Array(AppearanceTheme)),
	/** why the viewer can't change the workspace's look: "Only owners and admins can change this." */
	readOnly: Schema.optional(Schema.String),
	/** the app's answer to the last request: "workspace" or "personal" */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
})
export type AppearanceProps = typeof AppearanceProps.Type

export const AppearanceMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedTheme: { theme: Schema.String },
	PickedScheme: { scheme: Schema.String },
	PickedDensity: { density: Schema.String },
	PickedOwnScheme: { scheme: Schema.String },
	PickedOwnDensity: { density: Schema.String },
})
export type AppearanceMessage = typeof AppearanceMessage.Type

export const AppearanceEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** change the workspace's look, for everyone */
	RequestedWorkspace: { appearance: WorkspaceAppearance },
	/** change this person's picks on this device */
	RequestedPersonal: { personal: PersonalAppearance },
})

/** The themes to list, with their names and words: those offered, or all of them. */
export const themesOf = (offered: AppearanceProps["themes"]) =>
	offered === undefined ? appearanceThemes : appearanceThemes.filter((t) => offered.includes(t.value))

export const personalSchemeChoices = [
	{ value: "workspace", label: "Workspace" },
	{ value: "system", label: "System" },
	{ value: "light", label: "Light" },
	{ value: "dark", label: "Dark" },
] as const

export const personalDensityChoices = [
	{ value: "workspace", label: "Workspace" },
	{ value: "comfortable", label: "Comfortable" },
	{ value: "compact", label: "Compact" },
] as const

const isTheme = Schema.is(AppearanceTheme)
const isScheme = Schema.is(AppearanceScheme)
const isDensity = Schema.is(AppearanceDensity)
const isOwnScheme = Schema.is(PersonalAppearance.fields.scheme)
const isOwnDensity = Schema.is(PersonalAppearance.fields.density)

/** Whether the workspace's look may change now: not read-only, and no change in flight. */
export const workspaceEditable = (props: AppearanceProps) => props.readOnly === undefined && pendingOf(props.outcome) !== "workspace"

const AppearanceDefinition = /* @__PURE__ */ Component.define({
	name: "Appearance",
	props: AppearanceProps,
	model: Schema.Struct({}),
	message: AppearanceMessage,
	events: AppearanceEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The appearance setting with no view: `Html.component(AppearanceLogic)` and `Native.component(AppearanceLogic)` draw it. */
export const AppearanceLogic = /* @__PURE__ */ AppearanceDefinition.logic({
	init: () => ({}),
	update: ($, message) => {
		const { workspace, personal } = $.props
		const ask = (appearance: WorkspaceAppearance) =>
			workspaceEditable($.props) && JSON.stringify(appearance) !== JSON.stringify(workspace) ? $.emit(AppearanceEvents.RequestedWorkspace({ appearance })) : $.model
		const own = (next: PersonalAppearance) =>
			personal !== undefined && (next.scheme !== personal.scheme || next.density !== personal.density)
				? $.emit(AppearanceEvents.RequestedPersonal({ personal: next }))
				: $.model
		return AppearanceMessage.match(message, {
			PickedTheme: ({ theme }) => (isTheme(theme) && themesOf($.props.themes).some((t) => t.value === theme) ? ask({ ...workspace, theme }) : $.model),
			PickedScheme: ({ scheme }) => (isScheme(scheme) ? ask({ ...workspace, scheme }) : $.model),
			PickedDensity: ({ density }) => (isDensity(density) ? ask({ ...workspace, density }) : $.model),
			PickedOwnScheme: ({ scheme }) => (isOwnScheme(scheme) && personal !== undefined ? own({ ...personal, scheme }) : $.model),
			PickedOwnDensity: ({ density }) => (isOwnDensity(density) && personal !== undefined ? own({ ...personal, density }) : $.model),
		})
	},
})
