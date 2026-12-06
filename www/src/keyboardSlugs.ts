// The pages with a Keyboard section, kept apart from the tables so the docs' entry chunk doesn't load
// them: keymaps.ts imports the record views' keymaps.
const slugs = new Set([
	"sortable-list", "inline-edit", "autocomplete", "search-list",
	"menu", "dialog", "sheet", "popover", "combobox", "time-zone-picker", "tag-input", "command-menu", "tabs",
	"segmented-control", "radio-group", "rating", "accordion", "slider", "number-input", "one-time-code", "carousel",
	"resizable-panels", "toast", "date-field", "date-picker", "date-range-picker", "date-time-picker", "page-tree", "sidebar",
	"menubar",
	"layer-tree", "record-list", "board", "data-grid", "calendar", "timeline", "editor", "composer", "comments",
	"canvas",
	"action-toolbar", "navigation-menu",
	"multi-select", "context-menu", "toggle-group", "tree-view",
	"file-browser", "shift-planner", "time-grid", "tree-select", "org-chart", "tab-strip", "gallery", "lightbox",
	"image-compare", "image-annotator", "text-annotator", "json-viewer", "trace-view", "request-builder",
	"cohort-table", "notification-matrix", "swatch-picker", "field-editor", "form-view", "step-picker", "step-panel",
	"page-title", "inline-database", "deliverable-viewer", "emoji-picker", "inbox", "diff", "flow-diagram",
])

export const hasKeyboard = (slug: string): boolean => slugs.has(slug)
