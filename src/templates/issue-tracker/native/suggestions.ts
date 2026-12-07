import type * as Native from "@effect/ui-native/Native"
import { only } from "../../../Emit.ts"
import type { SuggestEvents } from "../../../Suggest.core.ts"
import { Suggest } from "../../../native/Suggest.ts"
import { themed, themeOf } from "../../../native/Theme.ts"
import { SUGGESTER, type TriageSuggestion } from "../domain/Suggestions.ts"

// An issue's triage suggestions on a phone: the same as the browser's (../components/TriageSuggestions.ts),
// a card for a likely duplicate and a chip per field.

const styles = themed((t) => ({
	section: { gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
} as const))

export const TriageSuggestions = <M>(h: Native.H<M>, options: {
	readonly issue: string
	readonly suggestions: ReadonlyArray<TriageSuggestion>
	readonly notices: Readonly<Record<string, string>>
	readonly onDecide: (id: string, accept: boolean, value: string) => M
}) => {
	const mine = options.suggestions.filter((s) => s.issue === options.issue && s.status === "pending")
	if (mine.length === 0) return null
	const s = styles(themeOf(h))
	const duplicate = mine.find((x) => x.key === "duplicateOf")
	const fields = mine.filter((x) => x.key !== "duplicateOf")
	const props = (x: TriageSuggestion) => ({
		id: x.id, field: x.field, value: x.value, status: x.status, reason: x.reason, source: SUGGESTER,
		...(options.notices[x.id] === undefined ? {} : { notice: options.notices[x.id]! }),
	})
	const onEmit = only<typeof SuggestEvents.Type, M>({
		RequestedAccept: ({ id, value }) => options.onDecide(id, true, value),
		RequestedDismiss: ({ id }) => options.onDecide(id, false, ""),
	})
	return h.view.key(`suggestions:${options.issue}`).style(s.section).children(
		h.text.style(s.heading).prop("role", "heading").children("Suggested"),
		duplicate !== undefined && Suggest(h, {
			key: duplicate.id,
			props: { ...props(duplicate), layout: "card", title: `Looks like a duplicate of ${duplicate.value.value}`, acceptLabel: `Merge into ${duplicate.value.value}`, dismissLabel: "Not a duplicate" },
			onEmit,
		}),
		fields.length > 0 && h.view.style(s.chips).children(...fields.map((x) => Suggest(h, { key: x.id, props: props(x), onEmit }))),
	)
}
