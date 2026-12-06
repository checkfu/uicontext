// What each component page says about the keyboard, screen readers and agents. Plain sentences about
// using the component, for the page's Accessibility section.

export const accessibility: Readonly<Record<string, ReadonlyArray<string>>> = {
	editor: [
		"The page is one `textbox` with `aria-multiline`; the `/` and `@` menus keep focus in the text and mark the active option with `aria-activedescendant`.",
		"Escape chooses the blocks the caret is in: Up and Down move, Shift extends, Alt+Shift+Up and Down move them, Mod+D duplicates, Backspace deletes and Enter goes back to the text.",
		"Mod+/ opens the block menu, and Escape then Tab reaches the add button and the handle, so every pointer action has a keyboard path.",
		"Each comment bubble names how many comments it holds and the text they're about.",
	],
	"page-tree": [
		"Each section is a WAI-ARIA tree and one Tab stop: Up and Down move, Right opens or moves in, Left closes or moves out, Home and End jump, and typing jumps to a title.",
		"F2 renames in place (Enter keeps it, Escape cancels) and Shift+F10 opens a row's menu. Alt with the arrow keys moves a page, and focus follows it.",
		"Drops show a line before or after a row, or highlight the row for inside, and every drag has a keyboard twin.",
	],
	breadcrumbs: [
		"A `nav` landmark named Breadcrumb holding an ordered list; the page itself is `aria-current=\"page\"`.",
		"Folded steps sit in a menu button that names how many it holds.",
	],
	"page-title": [
		"The title is a labelled text field; Enter or Down at its end moves into the page's body.",
		"Add icon and Add cover show on hover and on keyboard focus. The icon and cover pickers are popovers that close with Escape.",
		"A database page's properties are a description list of names and values.",
	],
	"inline-database": [
		"The views are tabs: one Tab stop, the arrow keys move between them and show each.",
		"The title is a button that turns into a field; Enter keeps the new name and Escape cancels.",
	],
	button: [
		"Renders a native `<button>` (type `button` unless you set it), so Enter and Space press it and it shows a focus ring on keyboard focus. `ButtonLink` renders a real `<a>` with the same look.",
		"An icon-only button needs an `aria-label`.",
	],
	input: [
		"Each field connects its label, hint and error to the control with `for`, `aria-describedby` and `aria-invalid`.",
		"Errors are announced as they appear. Forms set `novalidate`, so your validation decides what to show.",
	],
	dialog: [
		"A modal `<dialog>` in the top layer: focus moves inside and stays there, and the page behind takes no presses and is hidden from screen readers.",
		"Escape and a click on the dimmed page call `onOpenChange(false)`; your Model decides whether it closes. An alert dialog closes only on Escape or its buttons.",
		"Menus opened from inside it and toasts posted while it's open show above it and stay usable.",
		"Its `title` names it and its `description` describes it; the ids that link them are generated. `hideTitle` keeps the name for screen readers only.",
		"With `onSubmit`, the body and footer are one form: Enter in a field, the submit button or Cmd/Ctrl+Enter sends it.",
	],
	tabs: [
		"Follows the tabs pattern: arrow keys move between tabs, Home and End jump to the ends, Enter or Space selects.",
		"Each panel is labelled by its tab. Set `keepMounted` on a tab whose panel holds unsaved input.",
	],
	conversation: [
		"The conversation is a list; each message names its author and time for screen readers, and agent messages say who they acted for.",
		"Message actions appear on hover and on keyboard focus, and always on touch screens.",
		"Agents can read recent messages and take an action, naming the message it applies to.",
	],
	composer: [
		"Enter sends and Shift+Enter adds a line. The send button says why it's disabled when you can't send.",
		"A refused message keeps its draft, so the person can fix it and send again.",
	],
	approval: [
		"The exact action shows before the choices, so the person reads what they're allowing.",
		"An answer applies only to the action named by `digest`: an agent can't answer a different action than the one it read.",
		"After an answer the card says who answered and when, and its buttons go away.",
	],
	"data-grid": [
		"A grid: arrow keys move between cells and headers, Enter or F2 edits, typing starts an edit, Escape cancels, Tab saves and moves on.",
		"Mod+C copies the selected cells, and pasting tab-separated text fills a block.",
		"Shift+F10 on a header opens its column actions; Alt+Left and Alt+Right resize a column.",
		"A refused edit puts the old value back and says why.",
		"A cell that can't be edited is read-only, and says why as its description and in a tip under it while it has focus, by keyboard or touch.",
	],
	board: [
		"Each card is a button. Mod+Left and Mod+Right move it between columns; Alt+Up and Alt+Down reorder it in a column.",
		"Every move is announced, and a refused move puts the card back with the reason.",
		"A locked card says why when it has focus or is tapped, and screen readers read the reason as its description.",
	],
	"record-list": [
		"A tree grid: arrows move between rows and cells, Enter edits or opens, Space or X selects, Shift extends the selection, Mod+A selects all.",
		"A locked cell, a refused edit or a note on a value shows its reason when the cell has focus or is tapped, and is read as the cell's description.",
	],
	calendar: [
		"Previous, Today and Next move by a month; PageUp and PageDown do the same from anywhere in the calendar, and Shift moves by a year.",
		"The month is a table: each weekday is a column header, each day says its full date, and today is marked as the current date.",
		"Each record is a link or a button named by its title; its other fields are in its tooltip.",
	],
	timeline: [
		"Each bar is focusable and says its dates and what blocks it. A locked bar says why when it has focus or is tapped.",
	],
	"record-detail": [
		"Each field is a button that opens its editor; Escape closes it without saving.",
		"A read-only field says why when it has focus or is tapped, read as its description, and a refused edit restores the old value.",
	],
	"command-menu": [
		"⌘K or Ctrl+K opens it anywhere on the page. Arrows move, Enter runs, Escape goes back a level or closes.",
		"The input is a combobox and the commands its listbox, so screen readers announce the active command.",
		"Disabled commands stay in the list and say why they can't run.",
	],
	"flow-diagram": [
		"Each step is a button that says its number, kind and title, and whether its setup is open (`aria-pressed`).",
		"A step moves from its handle without a pointer: press the handle to pick it up, the arrow keys move it, the handle again drops it and Escape cancels. Each move is announced.",
		"Removing a step asks first, and every add button names the step it adds after.",
		"The up and down arrows move between steps, and each step's menu duplicates, turns off, moves or deletes it without a pointer.",
		"The bar above the board announces how many steps need setup, and its button opens the next one.",
	],
	"step-picker": [
		"The search box is a combobox: the arrows move through the results, Enter opens an app or picks an event, and Escape clears the search, then goes back, then asks to close.",
		"Results are a listbox in labelled groups; the number of results is announced as you type.",
		"Apps and events the workspace doesn't allow stay listed, marked unavailable, with the reason.",
	],
	"step-panel": [
		"Setup, fields and test are fieldsets with legends; each field's hint, type warning and error are tied to it with `aria-describedby`.",
		"A field's text and pills are one labelled group. Backspace at the start of a text run removes the pill before it, and the arrow keys step over pills.",
		"Insert data opens a searchable list of earlier steps' outputs; the arrows and Enter insert one at the caret.",
		"A text field sends its value when you leave it, so typing never sends a request per key. The test result is announced when it arrives.",
	],
	routines: [
		"Each routine is a labelled card; its schedule, time zone and next run are a description list, and every time is a `<time>`.",
		"Editing a schedule is a form: the app's reading of it and its next runs are announced as you type.",
		"Deleting asks first, and agents must name the routine they end.",
	],
	settings: [
		"The page title is the page's `h1`, and each section is a region named by its heading.",
		"Sections hold native controls, so they keep the browser's keyboard and form behavior.",
	],
	"setting-list": [
		"On and off rows are switches (`role=\"switch\"`); choice rows are native selects. Each is described by its row's description.",
		"A row waiting on the app is marked busy, and a refusal is announced under it.",
		"A read-only list says why once, above it.",
	],
	"inherited-settings": [
		"The setting is a fieldset with radios for a few options or a select for many; where its value comes from is tied to it with `aria-describedby`.",
		"Locked options stay in the list and say why they can't be chosen.",
		"The tree is a `nav` of links, the scope being edited marked `aria-current=\"page\"`.",
	],
	members: [
		"Roles are native selects named for the person they change.",
		"Removing someone asks first, inline; the invite link is copied with a button that says whether it worked.",
		"Refusals are announced, and agents must name the person they remove.",
	],
	connections: [
		"Each connector is a labelled group; its status is text, never color alone.",
		"Disconnecting asks first and says what stops.",
		"The catalog's search is a `search` landmark, and its count of results is announced as you filter.",
	],
	secrets: [
		"The value is a masked input with a Show button (`aria-pressed`); nothing typed is kept after it's sent.",
		"Saved secrets show their name and who saved them, never their value.",
		"A value shown once is selected when focused, and copying it says whether it worked.",
	],
	"audit-log": [
		"The log is a captioned table; each time is a `<time>` in the reader's time zone.",
		"Filters are native selects inside a `search` landmark, and loading older entries is announced.",
	],
	usage: [
		"Usage is a native `<meter>` whose text says the figures, and near or at the limit is said in words too.",
		"The limit editor is a form with a labelled number input; an invalid limit is announced and marked `aria-invalid`.",
	],
	"upgrade-prompt": [
		"The prompt is a note beside the feature, or a named region over a screen, with its next step as a real button or link.",
	],
	"run-history": [
		"The history is a captioned table with times in the reader's time zone.",
		"Replaying a run that has side effects, and deleting runs, ask first.",
		"Agents must name the runs they replay or delete.",
	],
	themes: [
		"Every theme sets `color-scheme`, so native controls and scrollbars match light or dark, and its focus ring color keeps 3:1 contrast against the theme's surfaces.",
		"With reduced motion, fades keep their timing and nothing travels or grows: the motion distances and `move` drop to zero.",
	],
	"app-frame": [
		"The page sits in a `main` landmark named by `mainLabel`, and the sidebar is a `nav` named for the app.",
		"The link for `current` is `aria-current=\"page\"`. PageBar's breadcrumbs are a `nav` named Breadcrumb, and the separators are hidden from screen readers.",
		"On a phone the sidebar is a drawer that closes with Escape or a press outside; ⌘. toggles the side panel.",
	],
	toggle: [
		"Renders a native `<button>` with `aria-pressed`, so Enter and Space press it and screen readers say whether it's on.",
		"An icon-only toggle needs an `aria-label`.",
	],
	status: [
		"A status badge's dot is hidden from screen readers; its words carry the status.",
		"`VisuallyHidden` holds text for screen readers only.",
		"The confirm dialog is a modal that names what goes; Escape and Cancel back out.",
	],
	glyphs: [
		"A ring or bars glyph is an image named by its `label`, so a screen reader hears \"In progress\" or \"High priority\", not a shape.",
		"An avatar shows initials, or a picture with empty `alt`, and carries the name as a tooltip; say the name in text beside it where it matters. A swatch is decoration only.",
	],
	alert: [
		"A danger callout is an `alert`, announced when it appears; any other is a polite `status`. The tone's dot is hidden from screen readers.",
		"The words must carry the meaning; the tone only colors it.",
	],
	"empty-state": [
		"An empty state's title can be an `h2` or `h3` when it stands for a whole page.",
		"An error banner is an `alert`, or a polite `status` with `urgent: false`; its next step is a real button or link and its dismiss button is labelled.",
		"Agents read the banner's sentence, next step and action, and can take the next step or dismiss it, as a person would.",
	],
	"copy-button": [
		"A native button; give it an `accessibleName` such as \"Copy API key\" when several copy buttons share a label.",
		"Whether the copy worked is announced in a `status` beside it. If the browser refuses, it says to select the text instead.",
	],
	checkbox: [
		"A button with `role=\"checkbox\"`: Tab reaches it and Space toggles it. A mixed box is announced as mixed.",
		"The visible label names it; without one, give it an `ariaLabel`. Inside a field, the field's label, hint and error are tied to it.",
		"A disabled checkbox can't be focused and is skipped when its form submits.",
	],
	switch: [
		"A button with `role=\"switch\"`: Tab reaches it, and Space or Enter flips it. Screen readers say on or off.",
		"The visible label names it; without one, give it an `ariaLabel`. Inside a field, the field's label, hint and error are tied to it.",
	],
	"radio-group": [
		"A radio group and one Tab stop: the arrow keys move between options and pick as they go, and Space picks.",
		"The group is named by its label and each option is described by its own description. Disabled options are skipped.",
	],
	"segmented-control": [
		"A radio group and one Tab stop: the arrow keys move and pick, and screen readers hear \"radio, 2 of 3\".",
		"The group is named by `label`; the sliding indicator and any icons are hidden from screen readers.",
	],
	"page-keys": [
		"A key someone types into a field, an editor or a role=textbox stays a letter, and keys pressed inside a dialog, menu or popover stay theirs.",
		"Shortcuts are single keys, so name each one where people see the action (a Kbd beside it, or in the command menu) for those who can't find them otherwise.",
	],
	kbd: [
		"A combination is a `<kbd>` of `<kbd>`s. The caps show symbols, and screen readers hear words instead: \"Command K\", never \"⌘ K\".",
		"`mod` shows ⌘ on a Mac and Ctrl elsewhere, and is spoken to match.",
	],
	badge: [
		"Screen readers hear only its text, so the words must carry the meaning; color and the dot only add to it.",
	],
	menu: [
		"Follows the menu button pattern: the arrow keys move, typing jumps to an item, Enter or Space picks, Right opens a submenu and Left closes it.",
		"Escape closes the menu and puts focus back on its button. Checkbox and radio items say whether they're checked, and shortcuts are read through `aria-keyshortcuts`.",
		"An icon-only trigger is named by its `label`.",
	],
	sheet: [
		"A modal dialog named by its title: focus moves in and stays, and goes back to what opened it when it closes.",
		"Escape, a press on the dimmed page, a swipe toward its edge or the Close button ask to close; your Model decides whether it does.",
	],
	toast: [
		"Toasts are read out politely, without interrupting, and never take focus.",
		"F6 moves focus to the stack and back. The timer pauses while focus or the pointer is on it, so there's time to reach an action like Undo.",
		"Each toast has a Dismiss button, and the stack stays usable above an open dialog.",
	],
	popover: [
		"The trigger is a real button, and the popover is a `dialog`; give it a `label` when its content has no heading.",
		"Escape, a click outside or another popover opening closes it, and focus goes back to the trigger.",
	],
	combobox: [
		"The trigger is a button that names the field and its value, such as \"Status: In progress\". Opening it puts focus in a filter field over the list.",
		"Typing filters, the arrow keys move, Enter picks and Escape closes; the chosen option is marked checked.",
		"Agents read the current value and the choices, and pick one by value.",
	],
	"app-shell": [
		"Each region is a named landmark: the rail's `nav`, the sidebar and side panel as labelled `aside`s, the tabs and status bar as labelled regions, and the page in `main`.",
		"F6 moves focus to the next region and Shift+F6 back, landing on what's current there. ⌘B (or Mod+\\) shows or hides the sidebar, ⌘. asks for the side panel, and ⌘/ lists every shortcut.",
		"The sidebar's button says whether it's shown (`aria-expanded`). Its edge is a focusable separator: Left and Right resize it, Home and End jump, and Enter collapses it.",
		"On a narrow frame the sidebar is a drawer that closes with Escape or a click outside, and the side panel a sheet that takes focus and closes with Escape. Agents can show or hide the sidebar and the panel.",
	],
	"tab-strip": [
		"A `tablist` with one Tab stop on the open tab: Left and Right move, Home and End jump, Enter or Space shows the focused tab, Delete closes it and Alt+Shift with the arrows moves it.",
		"Each × is named for its tab (“Close Billing”) and left out of the Tab order, since Delete does the same; a tab with unsaved changes reads “(edited)”.",
		"Agents read the tabs and show, close or move one by id.",
	],
	sidebar: [
		"A `nav` landmark whose sections are each a WAI-ARIA tree and one Tab stop: Up and Down move, Right opens or moves in, Left closes or moves out, Home and End jump, and typing jumps to an item.",
		"Enter follows the link, and the current page is `aria-current=\"page\"`. Shift+F10 opens an item's actions; Alt with the arrow keys moves a movable item.",
		"Counts and attention dots are read as words. Agents read the visible items and open one by id.",
	],
	"page-header": [
		"The title is a heading (`h1` unless you set `headingLevel`); with `focus`, it takes focus after navigation so screen readers start there.",
		"The breadcrumb is a `nav` landmark named Breadcrumb.",
	],
	"route-tabs": [
		"A `nav` landmark named by its `label`, holding real links; the current page is `aria-current=\"page\"`.",
	],
	"account-menu": [
		"A button named for the workspace or person opens a menu: the arrow keys move, Enter picks, and Escape closes with focus back on the button.",
		"Workspaces are a radio group, so the current one reads as checked. Items with an `href` are real links.",
		"Agents can choose an item or switch workspace, but signing out is left to the person.",
	],
	search: [
		"The field is a combobox inside a `search` landmark: Up and Down move through the results and Enter opens one, while focus stays in the field.",
		"The source filters are toggle buttons (`aria-pressed`), the result count is a status, and the AI answer is a live region that says when it's still being written.",
		"Agents search, filter, open a result, and ask for or stop an answer.",
	],
	table: [
		"A native table with a `caption`; column headers have `scope=\"col\"` and row headers `scope=\"row\"`.",
		"With no rows, it says so in one cell across the table.",
	],
	gallery: [
		"Cards are a labelled list; each card's title is a link or a button that opens the record.",
		"Covers are decorative, and outside links say which field and record they belong to.",
		"Agents read the cards and open one by id.",
	],
	peek: [
		"A modal dialog named by the record, opened with Space on a focused row or card; Escape closes it and focus goes back to the row.",
		"J and K or Up and Down move to the next or previous record, and the position is announced. Mod+Enter opens the record's page.",
	],
	fields: [
		"Every value reads as words: a rating is an image named like \"4 of 5\", an empty value says what's missing (\"No assignee\"), and a broken formula reads its error.",
		"The marks beside a value say who filled it, whether it's still being filled and whether its inputs changed, as named images with the same words in a tooltip.",
	],
	"view-toolbar": [
		"The filter bar is a `search` landmark named for its records; saved views are a `nav` of links with the open one marked `aria-current`, and an unsaved view says so.",
		"Each filter chip is a button named for the whole condition (\"Status is Done: edit filter\") with a Remove button beside it; a rating value is a radio group.",
		"The count of matching records is a status, so it's announced as filters change. Sort, group and fields are menus.",
		"Agents add and remove conditions, switch and save views, and get the reason when a field doesn't exist or can't group.",
	],
	"form-view": [
		"Each field ties its label, help and error to the control, and marks it `aria-required` and `aria-invalid`.",
		"Choice cards and stars are radio groups: one Tab stop, and the arrow keys, Home and End move the choice.",
		"A field shows its error once you leave it. Submitting with errors lists them in an alert and moves focus to the first one; a refused response keeps what was typed.",
		"Agents fill fields by key, submit, and read any errors back from the page.",
	],
	"field-editor": [
		"A modal dialog titled for the field; its name field takes focus when it opens, and Escape closes it without saving.",
		"Each choice has a labelled text field, Move up, Move down and Remove buttons named for it, and a color picker whose swatches say their color.",
		"Problems and refusals are alerts, and the preview is announced as it changes. Deleting a field asks first, inline.",
		"Agents rename, change the kind, save or delete; deleting is marked as consequential.",
	],
	"document-blocks": [
		"Headings are real `h2` to `h4`, code is `pre` and `code`, quotes are `blockquote`, and links are real links.",
		"A to-do's box is a disabled checkbox named Done, so screen readers say whether it's checked. Nothing in it is editable or focusable except its links.",
	],
	markdown: [
		"Markdown becomes real paragraphs, headings, lists, quotes and code blocks, so screen readers can move by them.",
		"Links open in a new tab. Raw HTML and syntax it doesn't know show as plain text, never as markup.",
	],
	diff: [
		"Removed text is a `<del>` and added text an `<ins>`, so the change reads as words, not only as color.",
		"Each change has Accept and Reject buttons that name the line they apply to, and a decided change says so as a status.",
		"Agents accept or reject one change by its key, or all of them; with `final`, accepting is marked as consequential.",
	],
	citations: [
		"A chip is named for what it points to (\"Source 2: Q3 forecast\"), not only its number, and shows the quote or title as a tooltip.",
		"It's a link when the source has one and a button when the app opens it; a source that's gone is plain text that says so.",
		"The list of sources is an ordered list named Sources.",
	],
	comments: [
		"Comments are a named region; each thread is a section named for the text it's about, and each comment an article named for its author, with a `<time>`.",
		"Mod+Enter posts. Typing `@` opens a list of people and agents: Up and Down move, Enter or Tab picks, Escape closes, and the count of matches is announced.",
		"While editing, Escape cancels and Mod+Enter saves. A refused post puts the draft back with the reason as an alert.",
		"Agents post, edit, delete, resolve and stop, only on comments the reader owns; deleting is marked as consequential.",
	],
	"activity-feed": [
		"The history is an ordered list in a named section, and each time is a `<time>` with the full date as a tooltip.",
		"Restore is a real button; when restoring is off, the reason is tied to it as its description.",
		"Agents read the entries, who acted for whom, and must name the entry they restore.",
	],
	attribution: [
		"The line is plain text: what happened, who did it, who for and who approved it, with the time as a `<time>`.",
		"The compact mark is an image named with that whole sentence. Agents, routines and integrations have their own mark, so an agent never reads as a person.",
	],
	sharing: [
		"Opens as a modal dialog or sits inline, titled either way. Adding someone is a form with labelled selects for the person and the role.",
		"Each person has a role select and a Remove button named for them; roles above your own access are disabled, and locked entries say why.",
		"Removing someone and widening general access ask first, inline. Copying a link, a pending change and a refusal are announced.",
		"Agents read who has which role; adding, changing, removing and widening access are consequential and name the entry they change.",
	],
	"pull-request": [
		"The card is an article named by its title, a heading. Its state and each check's status are written in words, not shown by color alone.",
		"Request review is a real button, disabled when a review can't be asked for, and a refusal shows its reason.",
		"Agents read the state, checks and review, and the one action they can take is asking for a review.",
	],
	"diff-stat": [
		"The stat is one image named in words, \"297 lines added, 2 removed\", so color is never the only signal.",
		"Numbers use tabular figures and never shorten, so a column of stats lines up.",
	],
	"code-review": [
		"Every changed file is a diff with line numbers; Tab reaches one comment button and the arrow keys move it from line to line.",
		"A comment box takes focus as it opens: Mod+Enter adds the comment and Escape closes it. Each comment says whether it's a draft, sent or addressed in words.",
		"The drafts bar is a named region with one Send button. Agents read the comments and can write one on a named line.",
	],
	"workspace-list": [
		"A `nav` landmark with a list per repository; each row is a link whose name says the title, status, unread and change size aloud.",
		"Alt+Up and Alt+Down open the workspace before or after from anywhere on the page. Group headers are buttons with `aria-expanded`.",
		"Archive is a real button that shows on hover and keyboard focus; agents must name the workspace they archive, and a person confirms.",
	],
	"tool-call-group": [
		"The fold is a button with `aria-expanded`; the calls are an ordered list, each saying what it did in words, past tense once done.",
		"A running call has a spinner named Running, and a failed one says Failed with its output beside it. Reduced motion stops the spinner.",
	],
	"changed-files": [
		"The card is a section named by its heading, \"Edited 6 files\"; Review and each file are real buttons.",
		"+N more is a button with `aria-expanded`. A new or deleted file says so in words.",
	],
	"turn-footer": [
		"While the turn runs the footer is a status that says Working and for how long. The finish time is a `<time>` element.",
		"The file chips are a named group of buttons, each titled with the full path.",
	],
	"ci-checks": [
		"The counts are a description list; each check says its status in words beside its mark.",
		"Re-run is a button named for its check, and the switches are labelled. Auto-merge is consequential for agents: a person confirms.",
	],
	"branch-strip": [
		"The strip is a named group: the branch into its base, the change size in words, and how it stands against the base.",
		"The checks chip is a real button that opens a popover; Escape or a press outside closes it and focus returns to the chip.",
	],
	"conversation-viewport": [
		"The conversation is a named region that takes keyboard focus, so the arrow keys and Page Up and Page Down scroll it.",
		"Scrolling up stops following new messages; Jump to latest scrolls to the end and moves focus back to the conversation.",
		"If the app already owns the scroll region, mount `AttachConversationViewport` on that same named, focusable element. Keep the growing content in its first child and use the mount's `canJump` state to render the Jump to latest button.",
	],
	"streaming-text": [
		"Screen readers hear the end state, not every word: the footer is a status that says Writing, then done, stopped (and by whom) or failed (and why).",
		"The message is marked busy while it runs, and Stop is a real button.",
		"The agent's reasoning folds into a `<details>` that opens with Enter or Space.",
	],
	"agent-plan": [
		"The plan is an ordered list, and each step is a native disclosure: Enter or Space on its title shows its input and result.",
		"Each step's status is said in words beside its title, never by color alone.",
		"A checklist is a live list, so screen readers hear the plan change as the agent works through it.",
	],
	"tool-call": [
		"Each call is a native disclosure: Enter or Space on its row shows the sources it read, each a link that opens in a new tab.",
		"A running call's words are a polite live region, so the change from “Searching” to “Searched” is heard once, not every frame.",
		"The sweep of light over a running call stops under reduced motion; the words still say it's running.",
	],
	"composer-controls": [
		"Research is a toggle button: its pressed state is announced, and its tooltip says what the next answer will do.",
		"Effort is a menu of radio items, each with what it's for; agents set it by level and read the current one.",
	],
	"project-knowledge": [
		"Add is a real file input behind a label, so it works from the keyboard and with a screen reader. Dropping files on the card does the same.",
		"Long file names are cut in the middle so the extension stays; the full name is the row's tooltip.",
		"Instructions count their characters as you type and refuse to save past the limit; Escape cancels.",
	],
	question: [
		"The question is a region named by the question. Its options are buttons; without options it's a labelled text field that Enter sends.",
		"Once answered, the card says the answer and who gave it, and the choices go away.",
		"Agents read the question and whether it's answered, and must answer with one of its options.",
	],
	suggestions: [
		"Accept and Dismiss are buttons, and Why opens a popover with the reason that closes with Escape.",
		"Accepting, undoing and a refusal are announced as they happen.",
		"Agents see the field, the value and why it's suggested; accepting or dismissing must name the suggestion they read.",
	],
	artifact: [
		"Each card is an article named by its title; its status is announced, and a failure is read as an alert.",
		"Its actions sit behind a button named for the artifact, in a popover that closes with Escape.",
		"The viewer's version picker is a labelled select, and unsaved edits are announced. Agents can open, switch versions and run actions, and a destructive action waits for a person to confirm.",
		"The panel's Preview and Code are a radio group; its versions are buttons in a group that says which version shows. A page previews in a sandboxed frame that can't reach the app.",
	],
	channel: [
		"Each day is a named region with an ordered list of messages; each message names its author and time, and says when only you can see it.",
		"Message actions show on hover and on keyboard focus: quick reactions, find a reaction, reply in thread, save, and a menu with the rest. On a touch screen a long press opens them as a sheet.",
		"A message that mentions you, didn't send or was deleted says so in its name; a failed send's Retry is a button. The New line says how many messages are new, and a button jumps back to it.",
		"Who's typing is announced. Agents read the newest messages and can react, open a thread or take a message's action, naming the message.",
	],
	"thread-pane": [
		"The pane is a landmark named by its title; opening it moves focus to the title, and closing it returns focus to what opened it.",
		"Escape or the Close thread button closes it. On a narrow screen it opens as a sheet from the bottom instead.",
	],
	reactions: [
		"Each reaction is a toggle button (`aria-pressed`) that says the emoji, the count and who reacted, including you.",
		"Add a reaction opens a grid of emoji buttons in a popover that closes with Escape; emoji you've already used are marked pressed.",
	],
	"emoji-picker": [
		"The search field takes focus as the picker opens; Down moves into the grid, the arrows move by row and column, and Enter in the field picks the first match.",
		"Each emoji is a button named for it (`tada`), pressed when it's already yours. Categories are toggle buttons.",
	],
	"workspace-rail": [
		"The rail and the tab bar are navigation landmarks of links; the current place has `aria-current`.",
		"A count or a dot is read with the place's name: “DMs, 3 new”, “Activity, unread”.",
	],
	"channel-sidebar": [
		"Each section's heading is a button that folds it (`aria-expanded`); Unreads is a toggle button.",
		"Rows are links that say what they are and what they want: “channel design-crit, 1 mention, muted”. Alt+Up and Alt+Down move between conversations from anywhere; Alt+Shift with the arrows moves a focused row.",
	],
	"channel-header": [
		"The name is a heading; the members, call and options are named buttons, and the call button says when a call is going on.",
		"Messages, Files and Pins are tabs; notifications are a radio group in the options menu, and Mute a checkbox item.",
	],
	"activity-inbox": [
		"Filters are toggle buttons with their unread counts. Each row is a link that says who did what where, with its time and Mark read.",
		"Mark all read applies to what the filter shows; the empty state says what lands here.",
	],
	"status-and-presence": [
		"The status form names its field and its Clear after select; suggestions are buttons. Away is a toggle button, and paused notifications are announced with when they resume.",
		"A profile card names the person and reads their presence, status and local time as text; Message is a link and Call a button.",
	],
	call: [
		"The call is a region named for where it is. Mute, camera and share are toggle buttons; Leave and Open are named buttons.",
		"Who's speaking is announced politely; each person's tile or face says when they're muted or speaking.",
	],
	"agent-tools": [
		"Agents in the browser get three tools: `page_snapshot` lists what's on the page and the actions they may take, `page_query` lists a component's choices, and `page_act` acts as a person would.",
		"Nothing is allowed until the app's allow list names it, and every action goes through the same controls and checks a person's click does.",
		"A consequential action names the exact state it applies to, and a person confirms it before it runs.",
	],
	"tool-confirmation": [
		"The request shows in a modal alert dialog that says what the agent wants to do, on what, and the exact values it applies to.",
		"Deny has focus first, and Escape denies. A step nobody answers in time is refused.",
		"An action that can be undone can be allowed for the rest of the session; one that can't is asked every time. Agents can't answer it.",
	],
	"agent-settings": [
		"The settings are a labelled form: name, description and instructions are fields, and model, tools and knowledge are fieldsets with legends.",
		"The primary star is a toggle button (`aria-pressed`), and a disabled control says why.",
		"Deleting asks first, and can ask you to type the agent's name. Agents can edit, save and publish, and must name the agent they delete.",
	],
	computer: [
		"The screen is an image, video or frame named for the computer and the page it shows; what the agent is doing is announced as it changes.",
		"When the agent needs you, an alert says so with a Take over button. Taking control from a working agent asks first, and Hand back returns it.",
		"Agents can take or return control and run its actions, and must name the computer when a step can't be undone.",
	],
	terminal: [
		"The file tree is a `nav`: folders open and close as disclosures, and the open file is marked `aria-current`.",
		"The terminal is a focusable `log`, so new lines are announced and the keyboard can scroll it.",
		"The editor is a labelled text area; Mod+S saves. The pane switcher is a row of toggle buttons (`aria-pressed`).",
	],
	memory: [
		"Each entry's buttons name the entry they act on: approve, reject, correct or forget.",
		"Using memory is a switch, and a refusal or error is announced. Cancelling a correction returns focus to the heading.",
		"Forgetting asks first, and resetting asks twice. Agents must name the entry or memory they remove.",
	],
	skills: [
		"Each skill is an article named by its title; its on and off control is a switch, and every button names the skill it acts on.",
		"Scopes are a row of toggle buttons (`aria-pressed`). A missing name or description is announced and marked `aria-invalid`.",
		"Removing a skill asks first, and agents must name the skill they remove.",
	],
	"inline-ai": [
		"The prompt is a labelled field with a Send button, and the quick actions are a named group of buttons.",
		"The answer is announced as it's written. Escape stops it while it runs, and discards the proposal after.",
		"Keeping text in the document is consequential, so an agent must name what it keeps.",
	],
	"ai-summary": [
		"The summary is a region named by its title, marked busy while it's written; why it's out of date is said in words.",
		"Show more says whether it's expanded, and its sources are a disclosure of numbered citations.",
		"Agents can generate, regenerate or stop it.",
	],
	inbox: [
		"The rows are links in a list with one Tab stop: Up and Down (or J and K) move, Home and End jump, and Enter opens.",
		"E marks a row done and moves to the next, U toggles read, and S snoozes. Each row says whether it's unread or needs you.",
		"A row that waits on you carries its answers as buttons. Agents must name the row they answer.",
	],
	"agent-permissions": [
		"Each tool is a fieldset whose modes are radio buttons; a mode that can't be chosen says why, read as its description.",
		"A read-only list says why above it, and a refused change is announced.",
		"Plain-language rules are a list with a labelled field to add one, and each Remove button names its rule. Agents must name the rule or tool they change.",
	],
	"chart-foundations": [
		"Every chart is a named figure with a hidden table of its data, and View as table shows that table instead of the plot.",
		"The legend's entries are toggle buttons (`aria-pressed`). A hidden series keeps its color when it comes back.",
		"Loading is a status, a failure is an alert with Retry, and both keep the plot's height so nothing moves.",
	],
	"line-chart": [
		"Tab to the plot, then Left and Right step through the points, Home and End jump to the ends, and Page Up and Page Down move a tenth. Each step is announced with every series' value.",
		"Enter selects the point being read; Escape stops reading. Hover and tap show the same values in a tooltip, which never holds anything the table doesn't.",
	],
	"area-chart": [
		"The arrow keys step through each x and announce every series and the total; percent stacks read each share with its count.",
		"The hidden table lists every value, and View as table shows it.",
	],
	"bar-chart": [
		"The arrow keys step through the categories, Up and Down for sideways bars, and announce every series at that category.",
		"Long category names are shortened on the axis only; the tooltip, the announcement and the table use them in full.",
	],
	"combo-chart": [
		"Each axis is titled with the series it measures, and every value is announced in its own format as the arrow keys move.",
	],
	"donut-chart": [
		"Tab to the donut, then the arrow keys read each slice's value and share of the total. Enter selects it.",
		"The total in the middle is part of the chart's name, and the table lists every slice, including those folded into Other.",
	],
	"progress-ring": [
		"Each ring is a `meter` with its value, maximum and a spoken value such as “72 of 100, 72%”.",
	],
	sparkline: [
		"A sparkline is one image whose name says where the trend went: from, to, low and high.",
	],
	"activity-heatmap": [
		"Tab to the calendar: Left and Right move a week, Up and Down a day, and each day is announced with its count.",
		"The shade is never the only cue: the tooltip, the announcement and the table give every day's number.",
	],
	funnel: [
		"An ordered list: each step reads its count, its share of the first step and of the step before.",
		"When steps can be picked they're toggle buttons (`aria-pressed`).",
	],
	stat: [
		"The change is read in words, with its direction and whether that's good: “Up 8.4% vs October, an improvement”. Color only repeats it.",
	],
}
