import { Schema } from "effect"

// Save conflicts: two people edit one record and both save. Each save names the version it started
// from, so it can't silently undo the other's. A save that finds a newer version waits: the person
// saves theirs over it or takes the other. What they typed stays until they choose. The rules are
// here; the app keeps the record's version (a count of its saves) and runs `stepSave`.

/** Where an editor's unsaved work stands. */
export const SaveState = /* @__PURE__ */ Schema.Struct({
	/** the version the person started from, counting each of their own saves as it's sent; null before they type */
	base: Schema.NullOr(Schema.Number),
	unsaved: Schema.Boolean,
	/** someone else saved first: what's typed waits for the person to choose */
	conflict: Schema.Boolean,
})
export type SaveState = typeof SaveState.Type

/** Nothing typed, nothing waiting. */
export const savedState: SaveState = { base: null, unsaved: false, conflict: false }

/** Someone else saved since `base`. */
export const changedSince = (version: number, base: number | null) => base !== null && version > base

/** Whether the store takes a save that started from `base`; a save without one always goes. */
export const acceptsSave = (version: number, base?: number | null) => base === undefined || base === null || version <= base

/** What happened to the editor. `version` is the record's version as the app last read it. */
export type SaveEvent =
	| { readonly _tag: "Edited"; readonly version: number }
	/** typing stopped or focus left: time to save */
	| { readonly _tag: "Paused"; readonly version: number }
	/** the store refused the save: someone saved first */
	| { readonly _tag: "Refused" }
	/** the save failed for another reason */
	| { readonly _tag: "Failed" }
	/** save what's typed over the other save */
	| { readonly _tag: "KeptMine"; readonly version: number }
	/** drop what's typed and read the other save */
	| { readonly _tag: "TookTheirs" }

/** The state after an event, and the version to send a save against, or null for no save. */
export const stepSave = (state: SaveState, event: SaveEvent): { readonly state: SaveState; readonly save: number | null } => {
	switch (event._tag) {
		case "Edited":
			return { state: { ...state, unsaved: true, base: state.base ?? event.version }, save: null }
		case "Paused": {
			if (!state.unsaved || state.conflict) return { state, save: null }
			if (changedSince(event.version, state.base)) return { state: { ...state, conflict: true }, save: null }
			const base = state.base ?? event.version
			return { state: { ...state, unsaved: false, base: base + 1 }, save: base }
		}
		case "Refused":
			return { state: { ...state, unsaved: true, conflict: true }, save: null }
		case "Failed":
			// a save that didn't go isn't a version
			return { state: { ...state, unsaved: true, base: state.base === null ? null : state.base - 1 }, save: null }
		case "KeptMine":
			return { state: { base: event.version + 1, unsaved: false, conflict: false }, save: event.version }
		case "TookTheirs":
			return { state: savedState, save: null }
	}
}

/** Whether to show the conflict: unsaved work, and a newer version than it started from. */
export const inConflict = (state: SaveState, version: number) => state.unsaved && (state.conflict || changedSince(version, state.base))
