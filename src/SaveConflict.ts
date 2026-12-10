import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { Callout } from "./Callout.ts"
import { labels } from "./locale/labels.ts"
import { saveConflictLabels } from "./locale/en/saveConflict.ts"
import { sx } from "./Sx.ts"
import { space } from "./tokens.stylex.ts"

export { acceptsSave, changedSince, inConflict, type SaveEvent, SaveState, savedState, stepSave } from "./domain/SaveConflict.ts"

const { t } = labels(saveConflictLabels)

// Save Conflict: what an editor shows when someone else saved the record while the person was
// typing. It says who and when, and that nothing typed is lost; the person saves theirs over the
// other or takes the other. The rules are src/domain/SaveConflict.ts: `stepSave` decides when to
// save and when to show this, and `inConflict` says whether it's up.
//
//   inConflict(model.save, doc.version) && SaveConflict(h, { who: "Ana", when: "2 minutes ago", onKeepMine: Msg.KeptMine(), onTakeTheirs: Msg.TookTheirs() })

export interface SaveConflictOptions<M> {
	/** who saved the other version: "Ana" */
	readonly who: string
	/** when they saved it, as the app says it: "2 minutes ago" */
	readonly when?: string | undefined
	/** save what's typed over the other version */
	readonly onKeepMine: M
	/** drop what's typed and show the other version */
	readonly onTakeTheirs: M
}

const styles = stylex.create({
	text: { display: "block" },
	actions: { display: "flex", flexWrap: "wrap", gap: space.sm, marginBlockStart: space.sm },
})

export const SaveConflict = <M>(h: Html.H<M>, options: SaveConflictOptions<M>) =>
	Callout(h, { tone: "warning", title: t(h, "saveConflict.title") }, h.span.children(
		h.span.attrs(sx(styles.text)).children(options.when === undefined
			? t(h, "saveConflict.saved", { who: options.who })
			: t(h, "saveConflict.savedWhen", { who: options.who, when: options.when })),
		h.span.attrs(sx(styles.actions)).children(
			Button(h, { size: "sm", tone: "primary" }).on("click", options.onKeepMine).children(t(h, "saveConflict.keepMine")),
			Button(h, { size: "sm" }).on("click", options.onTakeTheirs).children(t(h, "saveConflict.takeTheirs")),
		),
	))
