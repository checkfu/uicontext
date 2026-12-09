import { ColorDot } from "../../../src/native/ColorDot.ts"
import { themeOf } from "../../../src/native/Theme.ts"
import { screen } from "../demo.ts"

export default screen((h) =>
	h.view.style({ gap: 12 }).children(
		...[["Work", "#2563eb", "dot"], ["Personal", "#16a34a", "dot"], ["Launch", "#7c3aed", "square"], ["Holidays (hidden)", "#ea580c", "ring"], ["Paper", "#f5f5f4", "dot"]].map(([name, color, shape]) =>
			h.view.key(name!).style({ flexDirection: "row", alignItems: "center", gap: 10 }).children(
				ColorDot(h, { color: color!, shape: shape as "dot" | "square" | "ring", size: "md" }),
				h.text.style({ color: themeOf(h).color.fg }).children(name!),
			)),
	))
