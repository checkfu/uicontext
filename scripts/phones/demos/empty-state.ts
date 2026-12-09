import { Button } from "../../../src/native/Button.ts"
import { EmptyState } from "../../../src/native/EmptyState.ts"
import { noop, screen } from "../demo.ts"

export default screen((h) => EmptyState(h, { title: "No connectors yet", hint: "Connected apps show here.", icon: "∅", actions: Button(h, { label: "Connect an app", onPress: noop }) }))
