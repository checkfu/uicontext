import type { IconName } from "./icons/paths.ts"

// An app's places, as its frame lists them: the browser's sidebar and the phone's drawer and tab bar
// draw the same links, printed from the same routes.

export interface FrameLink {
	readonly id: string
	readonly label: string
	/** a printed route */
	readonly href: string
	readonly icon?: IconName | undefined
	/** a colored dot in place of the icon (a channel, a project) */
	readonly dot?: string | undefined
	readonly count?: number | undefined
}

export interface FrameSection {
	/** shown above the links; leave it out for the top group */
	readonly label?: string | undefined
	readonly items: ReadonlyArray<FrameLink>
	/** true: the group sits at the foot of the sidebar, above the account */
	readonly end?: boolean | undefined
}
