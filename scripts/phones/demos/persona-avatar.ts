import { PersonaAvatar } from "../../../src/native/Persona.ts"
import { padded } from "../demo.ts"

export default padded((h) => h.view.style({ flexDirection: "row", flexWrap: "wrap", gap: 16, alignItems: "center" }).children(
	PersonaAvatar(h, { persona: { shape: "drop", color: "teal" }, size: "xl", label: "Wren" }),
	PersonaAvatar(h, { persona: { shape: "hexagon", color: "amber" }, size: "lg", state: "working" }),
	PersonaAvatar(h, { persona: { shape: "cloud", color: "purple" }, size: "lg", state: "waiting" }),
	PersonaAvatar(h, { persona: { shape: "square", color: "red" }, size: "lg", state: "blocked" }),
	PersonaAvatar(h, { persona: { shape: "triangle", color: "green" }, size: "md", state: "thinking" }),
	PersonaAvatar(h, { persona: { shape: "pill", color: "blue" }, size: "md" }),
	PersonaAvatar(h, { persona: { shape: "circle", color: "pink" }, size: "sm" }),
	PersonaAvatar(h, { persona: { shape: "blob", color: "brown" }, size: "xs" }),
))
