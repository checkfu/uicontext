import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Composer } from "../../src/Composer.ts"
import { LocaleProvider } from "../../src/Locale.ts"
import { de } from "../../src/locale/de.ts"
import { PivotTable } from "../../src/PivotTable.ts"
import { SegmentedControl } from "../../src/SegmentedControl.ts"
import { sx } from "../../src/Sx.ts"
import { preview } from "./previewLayout.ts"
import { DirectionToggle, PreviewDirection } from "./Themes.ts"

// The Locale section's demo: one provider around a composer and a table, switched live.

const Language = Schema.Literals(["en", "de"])
const Message = UiSchema.TaggedEnum({ PickedLanguage: { language: Language }, PickedDirection: { direction: PreviewDirection } })

const languages = { en: { locale: "en-US", currency: "USD", labels: {} }, de: { locale: "de-DE", currency: "EUR", labels: de } } as const

export const LocaleDemo = Html.component({
	name: "LocaleDemo",
	model: Schema.Struct({ language: Language, direction: PreviewDirection }),
	message: Message,
	restore: false,
}).make({
	init: () => ({ language: "en", direction: "ltr" }),
	update: {
		PickedLanguage: ($, { language }) => $.evolve({ language }),
		PickedDirection: ($, { direction }) => $.evolve({ direction }),
	},
	view: (h, { language, direction }) =>
		h.div.attrs(sx(preview.stack)).children(
			h.div.attrs(sx(preview.row)).children(
				SegmentedControl(h, {
					label: "Language",
					value: language,
					options: [{ value: "en", label: "English" }, { value: "de", label: "Deutsch" }],
					onChange: (value) => Message.PickedLanguage({ language: value === "de" ? "de" : "en" }),
				}),
				DirectionToggle(h, direction, (next) => Message.PickedDirection({ direction: next })),
			),
			LocaleProvider(h, {
				props: { ...languages[language], direction },
				view: (l) => h.div.attrs({ lang: l.locale, dir: l.direction, ...sx(preview.stack) }).children(
					PivotTable(h, { key: "pivot", props: {
						label: language === "de" ? "Umsatz nach Region" : "Revenue by region",
						rows: "region",
						value: "amount",
						fixed: true,
						fields: [{ key: "region", label: "Region" }, { key: "amount", label: language === "de" ? "Betrag" : "Amount", measure: true, format: "currency" }],
						records: [{ region: "North", amount: 1234567.5 }, { region: "South", amount: 98210 }],
					} }),
					Composer(h, { key: "composer", props: { label: language === "de" ? "Nachricht" : "Message" } }),
				),
			}),
		),
})
