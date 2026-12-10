import * as Native from "@effect/ui-native/Native"
import { only } from "../Emit.ts"
import { PageOutlineLogic, PageOutlineMessage } from "../PageOutline.core.ts"
import { Menu } from "./Menu.ts"

// A long screen's outline on a phone: a button in its header that lists the sections, from the same
// logic (../PageOutline.core.ts), the one last jumped to marked. A phone has no edge to hang marks on
// and no pointer to open them, so the list waits behind the button. Picking one emits
// `RequestedSection`; the screen scrolls to where that section laid out.

export { OutlineSection, PageOutlineEvents, PageOutlineMessage, type PageOutlineProps, sectionAt } from "../PageOutline.core.ts"

export const PageOutline = Native.component(PageOutlineLogic).make({
	view: (h, { current }) =>
		Menu(h, {
			key: "outline",
			props: {
				label: h.props.label,
				iconOnly: true,
				icon: "issues",
				entries: h.props.sections.map((s) => ({
					_tag: "Item" as const, value: s.id, label: s.label,
					// every row keeps the mark's room, so the names line up
					glyph: { _tag: "Text" as const, text: s.id === current ? "•" : "" },
				})),
			},
			onEmit: only({ RequestedPick: ({ value }) => PageOutlineMessage.PickedSection({ id: value }) }),
		}),
})
