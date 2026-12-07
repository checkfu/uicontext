import * as stylex from "@stylexjs/stylex"
import { family } from "../../../tokens.stylex.ts"

// The chat app's display type: a serif for its greeting and its project titles, so the first thing
// people read is calm and set apart from the interface around it. The theme's serif: Newsreader where
// the app loads it, the system's own where it doesn't.

export const chatType = stylex.create({
	serif: { fontFamily: family.serif },
})
