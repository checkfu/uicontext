import { GlyphView } from "../../../src/native/Glyph.ts"
import { row, screen } from "../demo.ts"

// each with what it stands for, as a row in a list shows it
export default screen(
	row((h) => GlyphView(h, { _tag: "Ring", color: "#5e6ad2", progress: 0.5, label: "In progress" }, 20), (h) => h.text.children("In progress")),
	row((h) => GlyphView(h, { _tag: "Bars", level: 2, label: "High" }, 20), (h) => h.text.children("High priority")),
	row((h) => GlyphView(h, { _tag: "Person", id: "ada", name: "Ada Lovelace", agent: false, presence: "away" }, 20), (h) => h.text.children("Ada Lovelace, away")),
	row((h) => GlyphView(h, { _tag: "Ring", color: "#8a8f98", progress: 1, mark: "slash", label: "Duplicate" }, 20), (h) => h.text.children("Duplicate")),
	row((h) => GlyphView(h, { _tag: "NoOne", label: "No assignee" }, 20), (h) => h.text.children("No assignee")),
	row((h) => GlyphView(h, { _tag: "Swatch", color: "#e5484d" }, 20), (h) => h.text.children("Bug")),
)
