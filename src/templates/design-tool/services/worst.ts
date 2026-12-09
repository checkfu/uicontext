import type { Shape } from "../../../canvas/Scene.ts"
import type { DesignFile } from "../domain/Design.ts"
import { collaborators, me, teamFile } from "./seed.ts"

// The edge case (`?fixture=worst` in development): names far longer than a card or a row, one
// unbroken word, emoji built from several (a family, a flag, skin tones), Arabic and Hebrew mixed
// with English, a file of many pages, and layers named the same way. Delete it with seed.ts.

const long = "Checkout redesign — payment sheet, saved cards, the wallet row, error states and the receipt screen for review"
const word = "Onboarding_v2_final_FINAL_reallyfinal_approved_by_everyone_on_the_team_2026"
const emoji = "👨‍👩‍👧‍👦 Family plan 🏳️‍🌈 sharing 👋🏽👋🏿"
const arabic = "تطبيق العادات — الشاشة الرئيسية والإعدادات"
const hebrew = "מסך הבית — Home screen, גרסה 3"

const names = [long, word, emoji, arabic, hebrew]

/** A phone frame of rows, each layer named from the list. */
const screen = (n: number, x: number): ReadonlyArray<Shape> => {
	const frame = `ws-${n}`
	return [
		{ id: frame, kind: "frame", name: names[n % names.length]!, x, y: 0, w: 390, h: 844, fills: [{ id: `${frame}-fill`, color: "#FFFFFF" }], clip: true },
		...names.map((name, i): Shape => ({
			id: `${frame}-t${i}`, kind: "text", name, parent: frame, x: x + 24, y: 64 + i * 96, w: 342, h: 72, text: name,
			fills: [{ id: `${frame}-t${i}-fill`, color: "#16181D" }], font: { family: "Inter", size: 17, weight: 600, lineHeight: 1.3, letterSpacing: 0, align: "left" },
		})),
	]
}

const pages = Array.from({ length: 24 }, (_, i) => ({ id: `wp-${i}`, name: i === 0 ? long : `${names[i % names.length]} ${i + 1}`, shapes: i === 0 ? [0, 1, 2, 3, 4].flatMap((n) => screen(n, n * 440)) : [] }))

/** Files named every hard way, one of them many pages long. */
export const worstFiles: ReadonlyArray<DesignFile> = [
	teamFile("w-long", long, long, pages, 3, collaborators[2]!, "owner"),
	teamFile("w-word", word, "Drafts", [{ id: "p", name: word, shapes: screen(1, 0) }], 60, me, "edit"),
	teamFile("w-emoji", emoji, "Mobile", [{ id: "p", name: emoji, shapes: screen(2, 0) }], 60 * 30, collaborators[0]!, "view"),
	teamFile("w-arabic", arabic, "Mobile", [{ id: "p", name: arabic, shapes: screen(3, 0) }], 60 * 24 * 3, collaborators[1]!, "none"),
	teamFile("w-hebrew", hebrew, "Website", [{ id: "p", name: hebrew, shapes: screen(4, 0) }], 60 * 24 * 200, me, "owner"),
]

/** A folder named far past its card. */
export const worstFolders: ReadonlyArray<{ readonly id: string; readonly name: string }> = [{ id: "w-folder", name: `${long} ${word}` }]

/** Where the edge files sit: two in the long folder, one in the trash. */
export const worstPlaces: Readonly<Record<string, { readonly folder: string | null; readonly trashed: boolean }>> = {
	"w-long": { folder: null, trashed: false },
	"w-word": { folder: "w-folder", trashed: false },
	"w-emoji": { folder: "w-folder", trashed: false },
	"w-arabic": { folder: null, trashed: false },
	"w-hebrew": { folder: null, trashed: true },
}
