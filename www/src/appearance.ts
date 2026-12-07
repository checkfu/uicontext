import * as stylex from "@stylexjs/stylex"

// Markup that differs by appearance renders both ways (the page is prerendered once); these show the
// reader's. index.html sets data-appearance on <html> before the first paint.
export const whenAppearance = stylex.create({
	light: { display: { default: "block", ":is([data-appearance=dark] *)": "none" } },
	dark: { display: { default: "none", ":is([data-appearance=dark] *)": "block" } },
})
