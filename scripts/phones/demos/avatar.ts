import { Avatar } from "../../../src/native/Avatar.ts"
import { row, screen } from "../demo.ts"

export default screen(row(
	(h) => Avatar(h, { id: "ada", name: "Ada Lovelace", presence: "active", size: "lg" }),
	(h) => Avatar(h, { id: "ben", name: "Ben Ito", presence: "away", size: "lg" }),
	(h) => Avatar(h, { id: "bot", name: "Triage agent", agent: true, size: "lg" }),
	(h) => Avatar(h, { id: "cy", name: "Cy Park" }),
))
