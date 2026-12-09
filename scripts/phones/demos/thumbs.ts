import type { Thumb } from "../../../src/domain/Thumb.ts"
import { Thumbs } from "../../../src/native/Thumbs.ts"
import { row, screen } from "../demo.ts"

export default screen(row(
	(h, s) => Thumbs(h, { rating: s.get<Thumb | null>("a", "up"), label: "Rate this proposal", onRate: (rating) => s.to("a", rating) }),
	(h, s) => Thumbs(h, { rating: s.get<Thumb | null>("b", null), onRate: (rating) => s.to("b", rating) }),
))
