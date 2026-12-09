import { FavoriteButton } from "../../../src/native/FavoriteButton.ts"
import { row, screen } from "../demo.ts"

export default screen(row(
	(h, s) => FavoriteButton(h, { on: s.get("on", true), onPress: s.to("on", !s.get("on", true)) }),
	(h, s) => FavoriteButton(h, { on: s.get("off", false), onPress: s.to("off", !s.get("off", false)) }),
))
