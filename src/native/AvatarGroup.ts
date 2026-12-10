import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { AvatarGroupLogic, AvatarGroupMessage, type AvatarPerson, LISTED, moreText, groupFold, inCallWords, presenceWords } from "../AvatarGroup.core.ts"
import { formatNumber } from "../domain/Format.ts"
import { countLabel, labels } from "../locale/labels.ts"
import { avatarLabels } from "../locale/en/avatar.ts"
import { Avatar, avatarBox } from "./Avatar.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

const { t } = labels(avatarLabels)

// Faces in an overlapping row on a phone, the first `max` of them, and a "+N" that opens the full
// list in a sheet. The browser's opens a popover; the rules are shared (src/AvatarGroup.core.ts).
//
//   AvatarGroup(h, { props: { label: "In this doc", people, max: 4 } })

const styles = themed((t) => ({
	row: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start" },
	// a ring in the surface's color parts one face from the next
	face: { borderRadius: t.corner.pill, borderWidth: 2, borderColor: t.color.panel },
	more: { alignItems: "center", justifyContent: "center", borderRadius: t.corner.pill, borderWidth: 2, borderColor: t.color.panel, backgroundColor: t.color.hover },
	moreText: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.fg, fontVariant: ["tabular-nums"] },
	pressed: { opacity: t.state.pressed },
	listRow: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.listRow },
	name: { ...t.type.body, color: t.color.fg, flex: 1 },
	status: { ...t.type.meta, color: t.color.muted },
	rest: { ...t.type.meta, color: t.color.muted, paddingVertical: t.space.sm },
} as const))

const withoutPresence = ({ presence: _, inCall: __, ...person }: AvatarPerson): AvatarPerson => person

export const AvatarGroup = Native.component(AvatarGroupLogic).make({
	view: (h, { open }) => {
		const s = styles(themeOf(h))
		const people = h.props.people
		const label = h.props.label
		const size = h.props.size ?? "sm"
		const noList = h.props.static === true
		const { folded, shown, hidden } = groupFold(people, h.props.max)
		const box = avatarBox(size)
		const overlap = { marginStart: -Math.round(box / 4) }
		// fixed shape: a 2px ring of the page around each overlapping face
		const tile = { width: box + 4, height: box + 4, margin: -2 }
		const counted = countLabel(h, people.length, "person")
		const more = h.text.style(s.moreText).prop("importantForAccessibility", "no").children(moreText(hidden))
		return h.view.style(s.row).prop("role", "group").prop("accessibilityLabel", `${label}: ${counted}`).children(
			// no presence dots in the stack: the next face would cover them; the list says who's here
			...shown.map((person, i) =>
				h.view.key(person.id).style({ ...s.face, ...(i === 0 ? {} : overlap) }).children(Avatar(h, { ...withoutPresence(person), key: person.id, size })),
			),
			folded &&
				(noList
					? h.view.style({ ...s.more, ...tile, ...overlap }).prop("role", "img").prop("accessibilityLabel", t(h, "avatar.formatnumberMore", { formatNumber: formatNumber(hidden) })).children(more)
					: Pressable(h, { onPress: AvatarGroupMessage.ToggledMore({ open: true }), props: { ...pressFeedback(s.pressed), hitSlop: 8 } })
							.style({ ...s.more, ...tile, ...overlap })
							.prop("role", "button")
							.prop("accessibilityLabel", t(h, "avatar.moretextShowAllFormatcount", { moreText: moreText(hidden), formatCount: counted }))
							.prop("accessibilityState", a11yState({ expanded: open }))
							.children(more)),
			folded &&
				!noList &&
				Sheet(h, {
					key: "more",
					open,
					title: label,
					description: counted,
					onOpenChange: (next) => AvatarGroupMessage.ToggledMore({ open: next }),
					children: h.view.children(
						...people.slice(0, LISTED).map((person) =>
							h.view.key(person.id).style(s.listRow).children(
								Avatar(h, { ...person, key: `list-${person.id}`, size: "md", decorative: true }),
								h.text.style(s.name).prop("numberOfLines", 1).children(person.name),
								(person.inCall === true || person.presence !== undefined) && h.text.style(s.status).children(person.inCall === true ? inCallWords : presenceWords[person.presence!]),
							)),
						people.length > LISTED && h.text.style(s.rest).children(t(h, "avatar.andFormatnumberMore", { formatNumber: formatNumber(people.length - LISTED) })),
					),
				}),
		)
	},
})
