import type { Glyph } from "./domain/Glyph.ts"

// What a settings window is, on any host: its sections in groups, and the ones a search finds.
// The browser's view is SettingsDialog.ts, the phone's native/SettingsDialog.ts.

export interface SettingsPage {
	/** names the page in `value` and `onChange` */
	readonly value: string
	readonly label: string
	readonly glyph?: Glyph | undefined
	/** more words the search finds it by: "theme dark light" for Appearance */
	readonly keywords?: string | undefined
}

export interface SettingsGroup {
	/** the group's heading: "Account", "Workspace"; none for the first */
	readonly label?: string | undefined
	readonly pages: ReadonlyArray<SettingsPage>
}

const fold = (text: string) => text.normalize("NFD").replaceAll(/\p{M}/gu, "").toLocaleLowerCase()

/** The groups with only the pages whose label or keywords hold every word typed; empty groups go. */
export const matchingPages = (groups: ReadonlyArray<SettingsGroup>, query: string): ReadonlyArray<SettingsGroup> => {
	const words = fold(query).split(/\s+/u).filter((w) => w !== "")
	if (words.length === 0) return groups
	return groups.flatMap((group) => {
		const pages = group.pages.filter((page) => {
			const text = fold(`${page.label} ${page.keywords ?? ""}`)
			return words.every((w) => text.includes(w))
		})
		return pages.length === 0 ? [] : [{ ...group, pages }]
	})
}
