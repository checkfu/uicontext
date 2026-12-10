import type { Html } from "effect/ui/html"
import type { FrameSection } from "../../../../src/frame.ts"
import { arrangeSections, SidebarCustomizer, type SidebarLayout } from "../../../../src/SidebarCustomizer.ts"

// keep the layout per person in your Model; draw AppFrame with `arrangeSections(sections, layout)` and `badge: layout.badge`
export const Customizer = <M>(h: Html.H<M>, sections: ReadonlyArray<FrameSection>, layout: SidebarLayout, open: boolean, toggled: (open: boolean) => M, changed: (layout: SidebarLayout) => M) => [
	SidebarCustomizer(h, { open, onOpenChange: toggled, sections, layout, onChange: changed }),
	arrangeSections(sections, layout).length,
]
