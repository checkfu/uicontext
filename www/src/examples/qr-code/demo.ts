import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { CopyButton } from "../../../../src/CopyButton.ts"
import { QrCode } from "../../../../src/QrCode.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke, family } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	card: {
		display: "grid", justifyItems: "center", gap: space.md, inlineSize: "min(100%, 20rem)", padding: space.xl, boxSizing: "border-box",
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, textAlign: "center",
	},
	title: { margin: 0, fontSize: font.lg, fontWeight: 600 },
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
	link: { margin: 0, fontSize: font.sm, fontFamily: family.mono, overflowWrap: "anywhere" },
})

const link = "https://birchwood.example/join/7Hq2-Rk9w"

export const OpenOnPhone = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.card)).children(
		h.h3.attrs(sx(styles.title)).children("Open on your phone"),
		h.p.attrs(sx(styles.hint)).children("Point your camera at the code, or copy the link."),
		QrCode(h, { value: link, label: "Invite link" }),
		h.p.attrs(sx(styles.link)).children(link),
		CopyButton(h, { props: { value: link, label: "Copy link" } }),
	)

export const example = { title: "Open on a phone", uses: "copy-button", description: "A link as a code, with the link itself and Copy beside it for whoever can't scan." }
