# Favorites database

A small website that shows the things its owner has, such as computers, clothes and books. They sit on a desk and in a closet, and each one is a 3D model drawn on an HTML canvas, without Three.js.

Anyone can look. Only someone with the owner's API key can add or change things, and they do it through an AI agent connected over MCP. There is no sign-up and no admin page.

## How it works

- The site is Svelte and Tailwind, built with Vite. Convex holds the data and can serve the site too.
- An item is a name, a short summary, a category, a spot (desk or closet) and a list of simple 3D parts. There are no model files or product photos to load.
- To add something from a photo, the agent calls `add_photo` and gives the owner a one-time link, which works for 15 minutes. The owner opens it on a phone and sends a picture. An AI model turns it into a 3D draft.
- To add something without that step, the agent writes the 3D parts itself with `add_item`.
- Both ways make a private draft. It appears on the site after the agent calls `set_visibility`.

## Run it locally

You need Node.js 22.12 or later.

```sh
npm install
npx convex dev
```

Leave that running. In a second terminal:

```sh
npx convex env set SITE_URL http://localhost:5173
npm run dev
```

To fill an empty room with the samples in `samples/items.json`, run `npm run samples`. `npm run samples:remove` takes them out again.

`SITE_URL` tells Convex where the site is served. Photo links point there, and the photo upload accepts browsers only from there. Without it, sending a photo from the Vite site fails.

A `localhost` link opens only on the same computer, so to use your phone, put the site online first.

## Deploy

```sh
npx convex login
npm run deploy
```

This updates your **development** deployment. It pushes the Convex functions, builds the site and uploads it with [`@convex-dev/static-hosting`](https://www.npmjs.com/package/@convex-dev/static-hosting). A cloud deployment then serves it at `https://<deployment>.convex.site`.

For production, run this instead. Production has its own items, settings and keys.

```sh
npx @convex-dev/static-hosting deploy
```

If that deployment has `SITE_URL` set to localhost, remove it with `npx convex env remove SITE_URL`. Photo links then use the `convex.site` address. Set `SITE_URL` only when the site is served from somewhere else, such as a custom domain.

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

- `add_photo`: makes a one-time link for sending a photo
- `add_item`: adds a draft with a 3D model the agent wrote
- `list_items`: lists all items, drafts included
- `update_item`: changes the name, summary, category, spot or 3D parts. On a public item, the change is live at once. It is refused while the item is being drafted
- `set_visibility`: publishes an item or takes it off the site, which shows at most 200
- `redraft_item`: makes the 3D draft again from the same photo. Take a public item off the site first
- `delete_item`: deletes an item and its photo for good

## Photo drafts need a paid Convex plan

Photo drafts go through the [Convex AI Gateway](https://docs.convex.dev/ai-gateway), which needs a paid Convex plan and a deployment linked to a Convex account. Model use is billed to that account's team.

Without it, a photo draft ends with the status `failed`. Use `add_item` instead: show your agent the photo and it writes the model itself.

A draft that takes more than 10 minutes also ends as `failed`. `redraft_item` tries again.

## Privacy

Public, for every published item:

- the name, summary, category, spot and 3D parts, plus the item's id

Private. Your agent can see drafts and the left-out list with the key. Photos and notes can only be read by people with access to the Convex project:

- drafts
- photos
- notes sent with a photo
- the list of private details that the model saw in a photo and left out

What happens to a photo:

- The photo page redraws it in the browser before sending, which drops its metadata, including location. The server strips metadata again before it stores the file.
- The stored photo goes to an AI model through the gateway, along with any note. The request asks for providers that don't collect data.
- The site never shows it.
- It stays in the Convex project's private storage, also after the item is published. Deleting the item deletes its photo.

Limits to know about:

- Anything public can be read, copied and kept by anyone. Taking an item off the site doesn't remove copies that others made.
- The model is told to leave out names, places, logos and serial numbers, but it can miss something. Read each draft before you publish it.
- The photo upload checks which site a browser request comes from. That is not a security boundary, because other programs can send any origin they like. The one-time link protects uploads, and the API key protects everything else.
