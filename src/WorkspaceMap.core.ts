import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { MapColumn, MapKind, MapLink } from "./domain/WorkspaceMap.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// A workspace map on any host: the parts of a workspace in columns and the lines between them, read
// from what runs. Pointing at a part (or focusing it) lights up what it connects to and fades the
// rest. The browser's view is WorkspaceMap.ts, a map that turns into a list on a narrow screen; the
// phone's, native/WorkspaceMap.ts, is that list.

export const WorkspaceMapProps = /* @__PURE__ */ Schema.Struct({
	/** what the map shows, for assistive tech: "Workspace map" */
	label: Schema.String,
	/** left to right: what starts things, the things, what they change */
	columns: Schema.Array(MapColumn),
	links: Schema.Array(MapLink),
	/** each item kind's name and color, for the legend */
	kinds: Schema.Array(MapKind),
})
export type WorkspaceMapProps = typeof WorkspaceMapProps.Type

export const WorkspaceMapModel = /* @__PURE__ */ Schema.Struct({ focus: Schema.NullOr(Schema.String) })

export const WorkspaceMapMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PointedItem: { id: Schema.String },
	LeftItem: { id: Schema.String },
	PressedItem: { id: Schema.String },
})

export const WorkspaceMapEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** open the part; the browser follows its href instead */
	RequestedOpen: { id: Schema.String },
})

const WorkspaceMapDefinition = /* @__PURE__ */ Component.define({
	name: "WorkspaceMap",
	props: WorkspaceMapProps,
	model: WorkspaceMapModel,
	message: WorkspaceMapMessage,
	events: WorkspaceMapEvents,
	reads: { locale: localeSource, theme: themeSource },
})

export const WorkspaceMapLogic = /* @__PURE__ */ WorkspaceMapDefinition.logic({
	init: () => ({ focus: null }),
	update: ($, message) =>
		WorkspaceMapMessage.match(message, {
			PointedItem: ({ id }) => ($.model.focus === id ? $.model : $.evolve({ focus: id })),
			// leaving one part for another can arrive after the next one's pointing; only clear what's still lit
			LeftItem: ({ id }) => ($.model.focus === id ? $.evolve({ focus: null }) : $.model),
			PressedItem: ({ id }) => $.emit(WorkspaceMapEvents.RequestedOpen({ id })),
		}),
})
