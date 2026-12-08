// A view's accessibility state, the same object for the same flags. The renderer resends an object
// prop whenever it's a new object, so a row that builds `{ selected }` inline is updated on every
// render, even when nothing changed; this keeps it to the rows whose state did.

export interface State {
	readonly selected?: boolean | undefined
	readonly checked?: boolean | "mixed" | undefined
	readonly disabled?: boolean | undefined
	readonly busy?: boolean | undefined
	readonly expanded?: boolean | undefined
}

const known = new Map<string, State>()

/** The one `accessibilityState` object for these flags. */
export const a11yState = (state: State): State => {
	const key = `${state.selected}|${state.checked}|${state.disabled}|${state.busy}|${state.expanded}`
	const found = known.get(key)
	if (found !== undefined) return found
	known.set(key, state)
	return state
}

/**
 * The role of one tab of a set. iOS gives a view with the tab role no trait, so VoiceOver reads only
 * its name; as a button with its selected state it says "button, selected", as the system's own
 * segmented controls do. Android announces a tab as one.
 */
export const tabRole = (os: "ios" | "android") => (os === "android" ? "tab" : "button")
