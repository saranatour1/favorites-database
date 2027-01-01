# Favorites database

A small website that shows the things its owner has, such as computers, clothes and books. They sit on a desk and in a closet, and each one is a 3D model drawn on an HTML canvas, without Three.js.

Anyone can look. Only someone with the owner's API key can add or change things, and they do it through an AI agent connected over MCP. There is no sign-up and no admin page.

## How it works

- The site is Svelte and Tailwind, built with Vite. Convex holds the data and can serve the site too.
- An item is a name, a category, a spot (desk or closet), an optional link to the product and a list of simple 3D parts. There are no model files or product photos to load.
- To add something, show your agent a photo or describe the thing. The agent writes the 3D parts itself and sends only those and the text. Photos stay with the agent, and Convex has nowhere to put them.
- A new item is a private draft. It appears on the site after the agent calls `set_visibility`.
- In browsers that support HTML in Canvas, the text in the room, such as the heading and the marker next to a thing, is drawn into the canvas. Other browsers show the same text as normal HTML.

## Looking around

- Click a thing and the camera glides into it. A small marker says what it is, and it's a link if the item has one.
- Scroll, swipe, or press the arrow keys or j and k to glide to the next thing. The closet comes after the desk.
- Press Escape or click away to see the whole desk again.

## Tables

- `items`: name, spot, link, place on the desk, status and the id of its category
- `categories`: one row per category name
- `models`: the 3D parts of each item

The MCP and static hosting components keep their own tables, such as the hashes of API keys.

## Run it locally

You need Node.js 22.12 or later.

```sh
npm install
npx convex dev
```

Leave that running. In a second terminal:

```sh
npm run dev
```

The room is empty until you add something.

Run the checks with `npm test` and `npm run check`.

## Deploy

```sh
npx convex login
npm run deploy
```

This updates your **development** deployment. It pushes the Convex functions, builds the site and uploads it with [`@convex-dev/static-hosting`](https://www.npmjs.com/package/@convex-dev/static-hosting). A cloud deployment then serves it at `https://<deployment>.convex.site`.

For production, run this instead. Production has its own items and keys.

```sh
npx @convex-dev/static-hosting deploy
```

## Connect your agent

Create the owner's key:

```sh
npx convex run mcp:createApiKeyForUser '{"userId":"owner"}'
```

The user id has to be `owner`. Keys for any other id are refused by every tool. The key is printed once and only its hash is stored, so save it in a password manager.

Keys belong to one deployment. The command uses your development deployment. Add `--prod` after `run` to make a key for production.

Then connect the agent. For Claude Code:

```sh
claude mcp add --transport http favorites https://<deployment>.convex.site/mcp --header "Authorization: Bearer <key>"
```

Never commit the key or paste it into an issue. Anyone who has it can read your drafts and change, publish or delete your items. Keep it out of project files such as `.mcp.json`.

## Tools

- `add_item`: adds a private draft with the 3D model the agent wrote
- `list_items`: lists all items, drafts included
- `update_item`: changes any part of an item. On a public item, the change is live at once
- `set_visibility`: publishes an item or takes it off the site, which shows at most 200
- `delete_item`: deletes an item and its model for good

Links have to be plain `https` addresses. Anything with a `?` or `#` is refused, which keeps out most tracking and affiliate codes.

## Privacy

For every published item, the name, category, spot, link, 3D parts and id are public. Drafts can only be read with the key, or by people with access to the Convex project.

- Anything public can be read, copied and kept by anyone. Taking an item off the site doesn't remove copies that others made.
- The agent is told to leave out names, places and serial numbers, but it can miss something. Read each draft before you publish it.
- A link can hint at where you live, for example through a shop's country. Prefer the maker's global page.
