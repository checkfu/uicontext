import { Typeahead } from "effect/ui/kit"

// Type to jump in a list, tree or grid: one behavior across the kit. Matching, cycling through items
// that share a first letter and the pause that clears what was typed are the library's Typeahead; a
// host keeps `Typeahead.State` in its model, calls `typeTo` on a printable key, and runs
// `Typeahead.waitReset(Message.PausedTyping)` while `Typeahead.isTyping` holds.

export { Typeahead }

/** The item a printable `key` lands on, searching from the one after index `at`, and the buffer to keep. */
export const typeTo = <T>(
	state: Typeahead.State,
	key: string,
	items: ReadonlyArray<T>,
	at: number,
	item: (entry: T) => Typeahead.Item,
): { readonly state: Typeahead.State; readonly hit: T | undefined } => {
	const { state: next, index } = Typeahead.step(state, key, items.map(item), at)
	return { state: next, hit: index === -1 ? undefined : items[index] }
}
