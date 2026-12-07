import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { expectTypeOf } from "vitest"
import { AspectRatio } from "../src/AspectRatio.ts"
import { Popover } from "../src/Popover.ts"
import { SettingsBody, SettingsSection } from "../src/Settings.ts"
import { FormSection } from "../src/forms/FormLayout.ts"

type Message = { readonly _tag: "Opened" }
type CellService = { readonly _tag: "CellService" }

declare const h: Html.H<Message>
declare const needy: View.Content<Message, CellService>

// one child works where a piece takes children, as it does in h.div.children(x)
const section = SettingsSection(h, { title: "Reminders", children: h.p.children("Weekly") })
expectTypeOf<View.Requirements<typeof section>>().toEqualTypeOf<never>()

const body = SettingsBody(h, { title: "Settings", children: SettingsSection(h, { title: "Reminders", children: needy }) })
expectTypeOf<View.Requirements<typeof body>>().toEqualTypeOf<CellService>()

AspectRatio(h, { ratio: "16 / 9", children: h.img.attrs({ src: "/a.png", alt: "" }) })
FormSection(h, { title: "Billing", children: h.p.children("Card") })
Popover(h, { id: "help", open: true, onOpenChange: () => ({ _tag: "Opened" }), label: "Help", children: "Ask the team" })
