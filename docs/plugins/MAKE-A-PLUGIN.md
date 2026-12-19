# Make your first Leonote plugin

You need Leonote on a computer, a text editor and about fifteen minutes. If you have written a little JavaScript, you
know enough. There is nothing to install and nothing to compile.

By the end you will have a side panel that shows the note you changed last, and you will know how to share it.

## 1. Make the folder

Make a folder called `last-note`, anywhere you like. It holds two files.

**`plugin.json`** says what the plugin is and what it asks for:

```json
{
  "id": "last-note",
  "name": "Last note",
  "version": "1.0.0",
  "author": "Your name",
  "description": "A side panel with the note you changed last.",
  "main": "main.js",
  "permissions": ["commands", "panel", "notes.read"]
}
```

**`main.js`** is the plugin:

```js
const title = document.createElement("h3");
const text = document.createElement("pre");
text.style.whiteSpace = "pre-wrap";
document.body.style.padding = "12px";
document.body.append(title, text);

async function refresh() {
  const notes = await leonote.notes.list();          // [{ path, mtime }], without private notes
  notes.sort((a, b) => b.mtime - a.mtime);
  if (!notes.length) { title.textContent = "No notes yet"; return; }
  title.textContent = notes[0].path;
  text.textContent = await leonote.notes.read(notes[0].path);
}

leonote.commands.add("show", "Show the last changed note", () => {
  leonote.panel.show();
  refresh();
});
```

## 2. Try it

1. In Leonote, open the plugin store: the puzzle button in the left rail.
2. Choose **Install from a folder** and pick `last-note`. The first time, Leonote asks whether to allow unchecked
   plugins, because nobody has looked at this one. Read it, allow them, then choose **Install from a folder** again.
3. Leonote lists what the plugin asks for. Allow it.
4. Press Ctrl+P, type "last changed" and press Enter. The panel opens.

Leonote works from its own copy of the folder. After you change a file, install the folder again.

## 3. Change it

Try one of these:

- Show the five last changed notes: loop over `notes.slice(0, 5)`.
- Match Leonote's colours: `text.style.color = "var(--text-muted)"`.
- Write to a note: add `"notes.write"` to `permissions`, then call
  `await leonote.notes.append("Inbox.md", "A new line", "Why you are adding it")`. Depending on the note's AI access,
  Leonote writes it at once or shows the user a proposal to accept.

[PLUGINS.md](https://github.com/Olexify/Leonote/blob/main/docs/plugins/PLUGINS.md) lists every call, permission and
limit. For finished examples, read [Olexify's plugins](https://github.com/Olexify/leonote-olexify-plugins).

## When something does not work

| What you see | What to check |
|---|---|
| The plugin does nothing | Its card under Installed shows the last error |
| "No such note" for a note that exists | The note is private. Plugins cannot see private notes |
| A box in the panel does not take typing | Click the panel first. Focus your input when `window` gets `focus`, not on load |
| A picture stays empty | Pictures must be `data:` or `blob:` addresses |
| `fetch` fails | Ask for `net:the.host.name` and use `leonote.net.fetch(url)` |

## 4. Share it

1. Put the files in a public GitHub repository, with `plugin.json` at the top, not inside a folder. Add a licence file.
2. On the repository's page, click the gear next to **About** and add the topic `leonote-plugin`.
3. Zip `plugin.json` and `main.js`.
4. Under **Releases**, make a new release with the tag `v1.0.0` and attach the zip.

### Add pictures

Put them in the repository and name them in `plugin.json` before you make the zip:

```json
"preview": "preview.webp",
"pictures": ["1.webp", "2.webp"],
"about": "What is in it, one point a line.\nAnother point."
```

`preview` is the small picture on the store's card: 640 x 400, WebP, under 100 KB, so it loads quickly. `pictures` are
up to three larger ones for the opened card (1280 x 800 works well). Leonote versions after 1.1.2 show them.

For an update, raise `version` in `plugin.json`, commit it, and make a new release with a new zip.

Leonote versions after 1.1.2 show it in the store's Community tab, marked "Unchecked", to people who have allowed
unchecked plugins. GitHub can take a while to list a new topic. In any version, people can also download your files and
use **Install from a folder**.

To be on the official list, where a version can be marked verified, open a pull request that adds your plugin to
`plugins.json`. [LIST-RULES.md](LIST-RULES.md) says what a plugin there must do.

## Be fair to the people who install it

Ask only for permissions you use, say plainly what the plugin does, and do not send notes anywhere without saying so in
the description. Plugins that harm people can be blocked for everyone.
