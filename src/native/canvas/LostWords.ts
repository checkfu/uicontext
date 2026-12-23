import { Alert } from "@effect/ui-native/kit/Alert"
import { Command } from "effect/ui"

/** Says back, in the system's alert, the words a canvas's `LostDraft` hands over: someone removed the shape they were typed in. */
export const lostWords = (text: string) =>
	Alert.make({ title: "Someone removed what you were typing in", message: `You had: “${text.trim()}”` }).pipe(Command.asNoop)
