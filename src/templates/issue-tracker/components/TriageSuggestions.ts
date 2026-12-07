import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { only } from "../../../Emit.ts"
import { Suggest, type SuggestEvents } from "../../../Suggest.ts"
import { sx } from "../../../Sx.ts"
import { color, font, space, weight } from "../../../tokens.stylex.ts"
import { SUGGESTER, type TriageSuggestion } from "../domain/Suggestions.ts"

// An issue's triage suggestions, as the triage queue and the issue page show them: a chip per field
// (accept, dismiss, or ask why) and a card for a likely duplicate, whose Merge closes the issue into
// the other. The page owns the writes; `notices` are the refusals it got back, by suggestion.

const styles = stylex.create({
	section: { display: "grid", gap: space.sm, minWidth: 0 },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	chips: { display: "flex", flexWrap: "wrap", gap: space.sm },
})

export const TriageSuggestions = <M>(h: Html.H<M>, options: {
	readonly issue: string
	readonly suggestions: ReadonlyArray<TriageSuggestion>
	readonly notices: Readonly<Record<string, string>>
	readonly onDecide: (id: string, accept: boolean, value: string) => M
}) => {
	const mine = options.suggestions.filter((s) => s.issue === options.issue && s.status === "pending")
	if (mine.length === 0) return null
	const duplicate = mine.find((s) => s.key === "duplicateOf")
	const fields = mine.filter((s) => s.key !== "duplicateOf")
	const props = (s: TriageSuggestion) => ({
		id: s.id,
		field: s.field,
		value: s.value,
		status: s.status,
		reason: s.reason,
		source: SUGGESTER,
		...(options.notices[s.id] === undefined ? {} : { notice: options.notices[s.id]! }),
	})
	const onEmit = only<typeof SuggestEvents.Type, M>({
		RequestedAccept: ({ id, value }) => options.onDecide(id, true, value),
		RequestedDismiss: ({ id }) => options.onDecide(id, false, ""),
	})
	return h.section.attrs({ "aria-labelledby": `suggestions-${options.issue}`, ...sx(styles.section) }).children(
		h.h3.attrs({ id: `suggestions-${options.issue}`, ...sx(styles.heading) }).children("Suggested"),
		duplicate !== undefined &&
			Suggest(h, {
				key: duplicate.id,
				props: { ...props(duplicate), layout: "card", title: `Looks like a duplicate of ${duplicate.value.value}`, acceptLabel: `Merge into ${duplicate.value.value}`, dismissLabel: "Not a duplicate" },
				onEmit,
			}),
		fields.length > 0 && h.div.attrs(sx(styles.chips)).children(...fields.map((s) => Suggest(h, { key: s.id, props: props(s), onEmit }))),
	)
}
