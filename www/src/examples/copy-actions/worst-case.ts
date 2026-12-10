import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { CopyActions } from "../../../../src/CopyActions.ts"
import { sx } from "../../../../src/Sx.ts"
import { germanLabel, longUrl } from "../_shared/worst-data.ts"

// six actions in a column as narrow as a phone's: they wrap; a long German name, Arabic, emoji, a
// 2,048-character value and one that's a single character
const styles = stylex.create({ column: { inlineSize: 140 } })

const token = `live_${"9f8e7d6c5b4a3210".repeat(128)}`

export const CopyActionsWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.column)).children(CopyActions(h, {
		props: {
			label: "Copy",
			items: [
				{ id: "url", label: "Copy link", value: longUrl, icon: "link" },
				{ id: "token", label: "Copy secret key (2,048 characters)", value: token, icon: "key" },
				{ id: "german", label: germanLabel, value: "Kundendienst", icon: "doc" },
				{ id: "rtl", label: "نسخ رمز الدعوة", value: "ABCD-1234", icon: "tag" },
				{ id: "emoji", label: "Copy 🎉", value: "🎉" },
				{ id: "one", label: "Copy initial", value: "J", icon: "terminal" },
			],
		},
	}))

export const example = { title: "Worst case" }
