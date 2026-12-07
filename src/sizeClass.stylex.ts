import * as stylex from "@stylexjs/stylex"

// The size classes of src/layout/key.ts as container queries, so a browser view answers them in CSS
// with no script: compact below 640px, medium to 1023px, expanded from 1024px. They ask the nearest
// container, such as AppFrame's page, so a frame shown in a box lays out for the box, not the window.
//
//   paddingInline: { default: space.xl, [sizeClass.compact]: space.lg }

/** @internal */
export const sizeClass = stylex.defineConsts({
	compact: "@container (max-width: 639px)",
	medium: "@container (min-width: 640px) and (max-width: 1023px)",
	expanded: "@container (min-width: 1024px)",
	/** medium or expanded */
	fromMedium: "@container (min-width: 640px)",
	/** compact or medium */
	belowExpanded: "@container (max-width: 1023px)",
})
