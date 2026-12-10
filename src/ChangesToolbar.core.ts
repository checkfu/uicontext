// Changes Toolbar's core, on any host. The bar over a change under review: whether it shows the
// changed files or the commits that made them, each with its count, the change's size, and the
// app's own controls at the end (unified or split, a filter). The view is the caller's.

export type ChangesView = "files" | "commits"

export const CHANGES_VIEWS: ReadonlyArray<ChangesView> = ["files", "commits"]

/** The view a key steps to from `view`, wrapping. */
export const stepView = (view: ChangesView, by: 1 | -1): ChangesView => {
	const at = CHANGES_VIEWS.indexOf(view)
	return CHANGES_VIEWS[(at + by + CHANGES_VIEWS.length) % CHANGES_VIEWS.length]!
}
