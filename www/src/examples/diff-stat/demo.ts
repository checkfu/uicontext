import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { DiffStat } from "../../../../src/DiffStat.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space, family } from "../../../../src/tokens.stylex.ts"

export const example = { title: "Change sizes", description: "Plain beside a file, boxed beside a branch name, one side left out when it's zero, and a change too big to read twice." }

const styles = stylex.create({
	list: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", columnGap: space.xl, rowGap: space.md, inlineSize: "min(100%, 26rem)", margin: 0 },
	term: { margin: 0, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: family.mono, fontSize: font.sm, color: color.fg },
	value: { margin: 0, justifySelf: "end" },
})

const rows = [
	{ name: "src/api/client.ts", stat: { additions: 112, deletions: 84 } },
	{ name: "maya/add-themes", stat: { additions: 297, deletions: 2, boxed: true } },
	{ name: "src/ui/Slider.tsx (new)", stat: { additions: 83, deletions: 0, hideZero: true } },
	{ name: "docs/old-guide.md (deleted)", stat: { additions: 0, deletions: 418, hideZero: true } },
	{ name: "vendor/ upgrade", stat: { additions: 56_591, deletions: 19_914 } },
] as const

export const ChangeSizes = <M>(h: Html.H<M>) =>
	h.dl.attrs(sx(styles.list)).children(rows.flatMap((row) => [
		h.dt.key(`${row.name}:t`).attrs(sx(styles.term)).children(row.name),
		h.dd.key(`${row.name}:d`).attrs(sx(styles.value)).children(DiffStat(h, row.stat)),
	]))
