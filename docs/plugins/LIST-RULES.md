# Rules for the plugin list

The list is one public file, `plugins.json`, in the `leonote-plugins` repository. The Leonote app reads it only when
someone opens the plugin store (the puzzle button in the left rail, or Ctrl+P › Plugins). To add or update a plugin or a
theme, open a pull request there that changes its row. `plugins.template.json` shows a row.

A plugin on the list must:

1. Be free, with its code public in its own GitHub repository.
2. Have an open-source licence in that repository.
3. Follow the law, and the rules of every service it uses. No getting around a site's rules, limits, ads or paywall,
   and no saving what a site does not allow to be saved.
4. Do what its description says, and ask only for the permissions it uses.
5. Contain nothing from Leonote itself except the examples (`example/` and `plugins.template.json`, under MIT-0), and
   not patch or bypass it (LICENSE, section 2B). Do not suggest that Leonote's maker made or endorses it.
6. Hold no paid unlocks, ads, tracking or hidden downloads of more code.
7. Hold nothing unsuitable for a general audience.

The row:

- `zip` is a file of that repository's own GitHub release, with `plugin.json` at its top or in one folder.
- `sha256` is that file's SHA-256. `id`, `version` and `permissions` match its `plugin.json`.
- `stars` is the repository's GitHub stars, counted once a day by this repository's own GitHub Action. The list's
  top-level `"updated": "YYYY-MM-DD"` names the day of the last change, and Leonote shows the stars "as of" it.
- `pictures` (optional) is up to three links to pictures in the repository itself, such as a screenshot:
  `https://raw.githubusercontent.com/<repo>/...`. Leonote shows them when someone opens the plugin's card; a link
  anywhere else is left out.
- `preview` (optional) is one small picture for the card itself, also in the repository: 640 x 400, WebP, under 100 KB.
  Without it the card has no picture. Both kinds load from GitHub; a switch in the store's menu turns them off.
- `about` (optional) is a longer plain text for the opened card: what is in the plugin, one point a line.
- `verified` is `null`, or `{ "version": ..., "sha256": ... }`.
  Verified: the list's maintainer read the code of this exact version and file for network use it does not declare, and nothing else. Not a security audit, and no guarantee.
  A new version or file is "Not verified" until read again; while an earlier version of the same plugin was verified,
  Leonote shows it as "Verified before" (that version was read, this one not yet). Verification is never paid for, in money or
  anything else. A plugin by the list's maintainer says so in its description.

## Community and the block list

A plugin does not have to be here. A coming version of Leonote (after 1.1.2) has a Community tab in the store: public repositories with the topic `leonote-plugin`,
straight from GitHub's search and marked "Unchecked". The list's top-level `"blocked"` names what Leonote does not show
or install, from Community or any added list: `"owner/repo"` for one repository, `"owner"` for all of someone's:

```json
"blocked": ["someone/bad-plugin", "someone-else"]
```

A block is for a plugin that breaks rules 3, 5, 6 or 7 above or harms people. It does not remove a plugin someone already
has. Leonote 1.1.2 and earlier do not read it.

## Themes

A theme is a row in the list's top-level `"themes"` array: `id` (lower-case letters, numbers and `-`), `name`, `author`,
`description`, `version`, and `dark`, `light` or both, each a set of Leonote's colour names with plain colours
(`#rgb`, `#rrggbb`, `#rrggbbaa` or `rgb()`/`rgba()`):

```json
{ "id": "forest", "name": "Forest", "author": "Your name", "version": "1.0.0", "description": "Deep greens.",
  "dark": { "bg": "#0f1511", "surface": "#141c17", "text": "#e3ece5", "accent": "#6fcf8f" } }
```

The names: `bg`, `bg-2`, `surface`, `surface-2`, `hover`, `active`, `line`, `line-strong`, `text`, `text-2`, `text-3`,
`text-4`, `accent`, `accent-fg`, `danger`, `ok`, `toast-bg`, `agent`, `outside`, `p-high`, `p-medium`, `p-low`. Leonote
drops anything else, so a theme holds colours and nothing that runs or connects. Rules 3, 5 and 7 above apply to themes
too. A mode a theme leaves out keeps Leonote's own colours. A list someone adds in their store may carry themes as well.

Anyone can report a plugin on the list's issue page, which each row's Report button opens. A plugin that breaks these
rules may be taken off the list. Removing it from the list does not remove it from anyone's computer. If a plugin on the
list infringes your copyright or other rights, write to the address for copyright complaints in Leonote's LICENSE
(section 10), naming the plugin, the work concerned and how to contact you.
