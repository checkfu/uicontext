import { DiffStat } from "../../../src/native/DiffStat.ts"
import { themeOf } from "../../../src/native/Theme.ts"
import { type Draw, screen } from "../demo.ts"

const rows = [
	{ name: "src/api/client.ts", stat: { additions: 112, deletions: 84 } },
	{ name: "maya/add-themes", stat: { additions: 297, deletions: 2, boxed: true } },
	{ name: "src/ui/Slider.tsx (new)", stat: { additions: 83, deletions: 0, hideZero: true } },
	{ name: "docs/old-guide.md (deleted)", stat: { additions: 0, deletions: 418, hideZero: true } },
	{ name: "vendor/ upgrade", stat: { additions: 56_591, deletions: 19_914, size: "sm" } },
] as const

export default screen(...rows.map((row): Draw => (h) => {
	const t = themeOf(h)
	return h.view.style({ flexDirection: "row", alignItems: "center", gap: t.space.xl }).children(
		h.text.style({ ...t.type.code, color: t.color.fg, flex: 1, minWidth: 0 }).prop("numberOfLines", 1).children(row.name),
		DiffStat(h, row.stat),
	)
}))
