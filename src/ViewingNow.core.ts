import { formatList } from "./domain/Format.ts"
import { type Viewer, viewingNow } from "./domain/Viewers.ts"
import { countLabel, labels, type LabelOwner } from "./locale/labels.ts"
import { viewingNowLabels } from "./locale/en/viewingNow.ts"

const { t } = labels(viewingNowLabels)

// Viewing now's words, on any host. The browser draws them in ./ViewingNow.ts, a phone in ./native/ViewingNow.ts.

/** "Ana and Bo are viewing", "Cy, Di and 3 others are editing". */
export const viewingWords = (from: LabelOwner, viewers: ReadonlyArray<Viewer>, shown = 2, locale?: string): string => {
	const { doing, names } = viewingNow(viewers)
	// one name left over reads better spelled out than as "1 other"
	const spelled = names.length <= shown + 1 ? names : names.slice(0, shown)
	const rest = names.length - spelled.length
	const list = formatList(rest === 0 ? spelled : [...spelled, countLabel(from, rest, "other", locale)], locale)
	return t(from, `viewingNow.${doing}.${names.length === 1 ? "one" : "other"}`, { names: list })
}
