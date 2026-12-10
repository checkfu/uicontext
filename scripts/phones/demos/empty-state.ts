import { Button } from "../../../src/native/Button.ts"
import { EmptyState } from "../../../src/native/EmptyState.ts"
import { noop, screen } from "../demo.ts"

export default screen((h) => EmptyState(h, { art: "views", title: "No saved views", hint: "Save a filter to come back to it.", actions: Button(h, { label: "New view", tone: "accent", onPress: noop }) }))
