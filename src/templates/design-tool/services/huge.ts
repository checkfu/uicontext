import type { Shape } from "../../../canvas/Scene.ts"
import type { DesignFile } from "../domain/Design.ts"
import { me, teamFile } from "./seed.ts"

// The size case (`?fixture=huge` in development): a file whose one page holds 40 phone screens of
// 25 layers each, 1,000 in all, every screen a chain of groups six deep. Generated, so every load
// is the same. Delete it with seed.ts.

const colors = ["#3D5AFE", "#FF8A3D", "#30A46C", "#E5484D", "#8E4EC6", "#16181D"]
const paint = (id: string, i: number) => [{ id: `${id}-fill`, color: colors[i % colors.length]! }]

/** One screen at (`x`, `y`): a frame holding six nested groups of a card, a dot and a label each. */
const screen = (n: number, x: number, y: number): ReadonlyArray<Shape> => {
	const frame = `hs-${n}`
	const shapes: Array<Shape> = [{ id: frame, kind: "frame", name: `Screen ${n + 1}`, x, y, w: 360, h: 760, fills: [{ id: `${frame}-fill`, color: "#FFFFFF" }], clip: true }]
	let parent = frame
	for (let d = 0; d < 6; d++) {
		const group = `${frame}-g${d}`
		const top = y + 24 + d * 120
		shapes.push({ id: group, kind: "group", name: `Row ${d + 1}`, parent, x: x + 16, y: top, w: 328, h: 104 })
		shapes.push(
			{ id: `${group}-card`, kind: "rect", name: "Card", parent: group, x: x + 16, y: top, w: 328, h: 104, radius: 12, fills: paint(`${group}-card`, n + d) },
			{ id: `${group}-dot`, kind: "ellipse", name: "Avatar", parent: group, x: x + 32, y: top + 28, w: 48, h: 48, fills: paint(`${group}-dot`, n + d + 1) },
			{ id: `${group}-label`, kind: "text", name: "Title", parent: group, x: x + 96, y: top + 40, w: 220, h: 24, text: `Habit ${n * 6 + d + 1}`, fills: [{ id: `${group}-label-fill`, color: "#FFFFFF" }], font: { family: "Inter", size: 17, weight: 600, lineHeight: 1.3, letterSpacing: 0, align: "left" } },
		)
		parent = group
	}
	return shapes
}

// 80 between screens side by side; a row below also clears the screen names, which sit above each frame
const across = 360 + 80
const down = 760 + 160
const layers: ReadonlyArray<Shape> = Array.from({ length: 40 }, (_, n) => screen(n, (n % 8) * across, Math.floor(n / 8) * down)).flat()

/** The 1,000-layer file. */
export const hugeFile: DesignFile = teamFile("huge", "Stress — 1,000 layers", "Drafts", [{ id: "screens", name: "Screens", shapes: layers }], 30, me, "owner")
