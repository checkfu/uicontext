import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { DiffStat, type DiffStatOptions } from "../../../../src/DiffStat.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space, family } from "../../../../src/tokens.stylex.ts"

// No change, one line, a vendored upgrade in the millions, both sides zero with `hideZero`, and stats
// in Arabic digits and German separators, in a column too narrow for the names.

const styles = stylex.create({
	list: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", columnGap: space.xl, rowGap: space.md, inlineSize: "min(100%, 20rem)", margin: 0 },
	term: { margin: 0, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: family.mono, fontSize: font.sm, color: color.fg },
	value: { margin: 0, justifySelf: "end" },
})

const rows: ReadonlyArray<{ readonly name: string; readonly stat: DiffStatOptions }> = [
	{ name: "README.md (whitespace only)", stat: { additions: 0, deletions: 0 } },
	{ name: "VERSION", stat: { additions: 1, deletions: 1, size: "xs" } },
	{ name: "vendor/generated/protobuf/definitions/billing/v2/invoice_line_item_adjustments_pb.ts", stat: { additions: 1_284_903, deletions: 976_412 } },
	{ name: "empty.txt", stat: { additions: 0, deletions: 0, hideZero: true } },
	{ name: "agent/upgrade-every-dependency-in-the-monorepo-to-the-latest-major", stat: { additions: 56_591, deletions: 19_914, boxed: true } },
	{ name: "locales/ar.json (ar-EG)", stat: { additions: 1_284, deletions: 7, locale: "ar-EG" } },
	{ name: "locales/de.json (de-DE)", stat: { additions: 1_284_903, deletions: 7, locale: "de-DE" } },
]

export const DiffStatWorstCase = <M>(h: Html.H<M>) =>
	h.dl.attrs(sx(styles.list)).children(rows.flatMap((row) => [
		h.dt.key(`${row.name}:t`).attrs({ title: row.name, ...sx(styles.term) }).children(row.name),
		h.dd.key(`${row.name}:d`).attrs(sx(styles.value)).children(DiffStat(h, row.stat)),
	]))

export const example = { title: "Worst case" }
