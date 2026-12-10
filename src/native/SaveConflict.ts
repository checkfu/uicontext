import type * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { saveConflictLabels } from "../locale/en/saveConflict.ts"
import { Button } from "./Button.ts"
import { Callout } from "./Callout.ts"
import { themed, themeOf } from "./Theme.ts"

const { t: say } = labels(saveConflictLabels)

// Save Conflict on a phone: someone else saved the record while the person was typing. It says who
// and when, and that nothing typed is lost; the person saves theirs over the other or takes the
// other. The rules are src/domain/SaveConflict.ts.
//
//   inConflict(model.save, doc.version) && SaveConflict(h, { who: "Ana", when: "2 minutes ago", onKeepMine: Msg.KeptMine(), onTakeTheirs: Msg.TookTheirs() })

export interface SaveConflictOptions<M> {
	/** who saved the other version: "Ana" */
	readonly who: string
	/** when they saved it, as the app says it: "2 minutes ago" */
	readonly when?: string | undefined
	readonly onKeepMine: M
	readonly onTakeTheirs: M
	/** names it for tests; its buttons are `<testID>-mine` and `<testID>-theirs`. "save-conflict" by default */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	body: { gap: t.space.sm },
	message: { ...t.type.body, color: t.color.fg },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
} as const))

export const SaveConflict = <M>(h: Native.H<M>, options: SaveConflictOptions<M>) => {
	const s = styles(themeOf(h))
	const id = options.testID ?? "save-conflict"
	return Callout(h, { tone: "warning", title: say(h, "saveConflict.title"), testID: id }, h.view.style(s.body).children(
		h.text.style(s.message).children(options.when === undefined
			? say(h, "saveConflict.saved", { who: options.who })
			: say(h, "saveConflict.savedWhen", { who: options.who, when: options.when })),
		h.view.style(s.actions).children(
			Button(h, { label: say(h, "saveConflict.keepMine"), size: "sm", tone: "primary", onPress: options.onKeepMine, testID: `${id}-mine` }),
			Button(h, { label: say(h, "saveConflict.takeTheirs"), size: "sm", emphasis: "outline", onPress: options.onTakeTheirs, testID: `${id}-theirs` }),
		),
	))
}
