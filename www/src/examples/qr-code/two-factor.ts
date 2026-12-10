import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { CopyButton } from "../../../../src/CopyButton.ts"
import { QrCode } from "../../../../src/QrCode.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space, family, tracking } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xl, inlineSize: "min(100%, 36rem)" },
	steps: { display: "grid", gap: space.sm, flexBasis: "14rem", flexGrow: 1, minInlineSize: 0 },
	title: { margin: 0, fontSize: font.lg, fontWeight: 600 },
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
	key: { margin: 0, fontFamily: family.mono, fontSize: font.base, letterSpacing: tracking.caps, overflowWrap: "anywhere" },
})

// the app makes the secret; the code is only its otpauth URI
const secret = "JBSWY3DPEHPK3PXPJBSWY3DP"
const uri = `otpauth://totp/Birchwood:ana%40birchwood.example?secret=${secret}&issuer=Birchwood&digits=6&period=30`
const grouped = secret.match(/.{1,4}/g)!.join(" ")

export const AuthenticatorSetup = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.row)).children(
		QrCode(h, { value: uri, label: "Authenticator setup", size: 168 }),
		h.div.attrs(sx(styles.steps)).children(
			h.h3.attrs(sx(styles.title)).children("Scan with your authenticator app"),
			h.p.attrs(sx(styles.hint)).children("Can't scan? Type this key instead:"),
			h.p.attrs({ "aria-label": `Setup key: ${secret.split("").join(" ")}`, ...sx(styles.key) }).children(grouped),
			CopyButton(h, { props: { value: secret, label: "Copy key" } }),
		),
	)

export const example = { title: "Authenticator setup", uses: "copy-button", description: "The secret's otpauth URI as a code, and the key in groups of four for typing by hand.", order: 1 }
