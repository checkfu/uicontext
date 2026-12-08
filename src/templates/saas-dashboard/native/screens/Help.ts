import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Accordion } from "../../../../native/Accordion.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { phoneArticles } from "../../domain/Help.ts"

// The team's help on a phone: the browser's articles, folded until a tap opens one. The first starts
// open; the keyboard's are left out.

const HelpMessage = UiSchema.TaggedEnum({ Toggled: { open: Schema.Array(Schema.String) } })

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	column: { padding: t.space.lg, gap: t.space.lg, paddingBottom: 0, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	// the large title sits right under the bar, with no padding over it
	under: { paddingTop: 0 },
	para: { ...t.type.body, color: t.color.muted },
	text: { gap: t.space.md },
} as const))

export const HelpScreen = Native.component({
	name: "SaasHelpScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ open: Schema.Array(Schema.String) }),
	message: HelpMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ open: phoneArticles.slice(0, 1).map((a) => a.id) }),
	update: { Toggled: ($, { open }) => $.evolve({ open }) },
	view: (h, model) => {
		const s = styles(themeOf(h))
		const byId = new Map(phoneArticles.map((a) => [a.id, a]))
		const page = h.props.page
		return h.view.style(s.screen).children(h.scroll.style(s.scroll).contentContainerStyle(s.content).prop("testID", "help").pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.view.key("column").style(drawsLargeTitle(h, page) ? { ...s.column, ...s.under } : s.column).children(Accordion(h, {
				boxed: true,
				items: phoneArticles.map((a) => ({ value: a.id, title: a.title })),
				open: model.open,
				onOpenChange: (open) => HelpMessage.Toggled({ open }),
				panel: (item) => h.view.style(s.text).children(...(byId.get(item.value)?.body ?? []).map((p, i) => h.text.key(String(i)).style(s.para).children(p))),
			})),
		))
	},
})
