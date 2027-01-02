# Favorites database

A small website that shows the things its owner has, such as computers, clothes and books. They sit on a desk and in a closet, and each one is a 3D model drawn on an HTML canvas, without Three.js.

Anyone can look. Only someone with access to the Convex project can add or change things, with a command or in the Convex dashboard. There is no sign-up and no admin page.

## How it works

- The site is Svelte and Tailwind, built with Vite. Convex holds the data and can serve the site too.
- An item is a name, a category, a spot (desk or closet), an optional link to the product and a list of simple 3D parts. There are no model files or product photos to load.
- To add something, open this repository with a coding agent and show it a photo, or describe the thing. The agent writes the 3D parts itself and sends only those and the text. Photos stay with the agent, and Convex has nowhere to put them.
- A new item is a private draft. It appears on the site after `items:setVisibility` publishes it.
- In browsers that support HTML in Canvas, the text in the room, such as the heading and the marker next to a thing, is drawn into the canvas. Other browsers show the same text as normal HTML.

## Looking around

- Click a thing and the camera glides into it. From there, click anything else you can see to go straight to it. A small marker says what it is, and it's a link if the item has one.
- Scroll, swipe, or press the arrow keys or j and k to glide to the next thing. The closet comes after the desk.
- Press Escape or click the wall, the desk or the floor to see the whole desk again.

## Tables

- `items`: name, spot, link, place on the desk, status and the id of its category
- `categories`: one row per category name
- `models`: the 3D parts of each item

The static hosting component keeps its own tables for the built site.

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

This updates your **development** deployment. It pushes the Convex functions, builds the site and uploads it with [`@convex-dev/static-hosting`](https://www.npmjs.com/package/@convex-dev/static-hosting). A cloud deployment then serves it at `https://<deployment>.convex.site`. The link preview tags in `index.html` hold the full address of the site, so change them if yours is different.

For production, run this instead. Production has its own items.

```sh
npx @convex-dev/static-hosting deploy
```

## Add and change things

These commands work for anyone signed in with access to the Convex project. They use your development deployment. Add `--prod` after `run` for production.

Write the item to a JSON file outside the repository, for example `/tmp/mug.json`:

```json
{
  "name": "Blue mug",
  "category": "home",
  "spot": "desk",
  "parts": [
    { "shape": "cylinder", "at": [0, 4.5, 0], "size": [8, 9, 8], "color": "#2f5d8a", "finish": "satin" },
    { "shape": "torus", "at": [4.5, 4.5, 0], "size": [6, 1, 6], "rot": [90, 0, 0], "color": "#2f5d8a", "finish": "satin" }
  ]
}
```

```sh
npx convex run items:add "$(cat /tmp/mug.json)"
npx convex run items:listForOwner
npx convex run items:setVisibility '{"id":"<id>","public":true}'
npx convex run items:update '{"id":"<id>","name":"Mug"}'
npx convex run items:remove '{"id":"<id>"}'
```

- `add` saves a private draft and prints its id.
- `listForOwner` lists all items, drafts included, without their models. Send `{"status":"draft"}` to see only drafts.
- `setVisibility` publishes an item, or takes it off the site with `"public":false`. The site shows at most 200.
- `update` changes only the fields you send. On a public item, the change is live at once. Send `null` to clear `link` or `stand`.
- `remove` deletes an item and its model for good.

### Rules for agents

- Look at the photo yourself and send only the model and the text. Never upload, commit or send the photo, or any part of it.
- The name is the only text shown, so use the owner's own words and add nothing.
- Leave out places, addresses, people's names, serial numbers, labels, prices, dates, anything shown on a screen, and anything about the room.
- Tell the owner the name and what you left out. Publish only after they agree.

### Fields

- `name`: up to 60 characters
- `category`: a plain word such as technology, home, clothes, shoes, bag or book. Use one that exists when it fits, as a new word makes a new category.
- `spot`: `desk` or `closet`. In the closet, clothes hang on the rail and shoes stand under them.
- `link` (optional): the maker's own page, as a plain `https` address. Anything with a `?` or `#` is refused, which keeps out most tracking and affiliate codes.
- `stand` (optional): `{ x, z, turn }`, the middle of the item in cm from the left and back edges of the desk, and the degrees it's turned. Without it, the item gets the first free space. The cables between the devices have fixed ends in `src/lib/cables.ts`, so move those too when a monitor, the MacBook, the Mac mini or the dock moves.
- `parts`: the 3D model, described below

### Models

A model is a list of 1 to 160 solid parts. Units are centimetres at real size. y is up, the item rests on y = 0, is centred on x = 0 and z = 0, and its front faces +z. Clothes hang, with the collar at the top and the hem at y = 0.

Each part has:

- `shape`: box, cylinder, sphere, torus, extrude, lathe or shell
- `at`: `[x, y, z]`, the centre of the part
- `size`: `[width, height, depth]`, the full size before rotation. A torus lies flat, so width and depth are the outside and height is the tube.
- `color`: `#rrggbb`
- `rot` (optional): `[x, y, z]` in degrees, applied x first, then y, then z
- `finish` (optional): matte, leather, satin, metal, pearl (glass with a rainbow sheen) or glow (for screens and lights)
- `round` (optional, box only): 0 to 1, how round the four upright edges are. 1 makes a pill.
- `taper` (optional, cylinder only): top width divided by bottom width. 0 makes a cone.
- `points` (extrude, lathe and shell): up to 64 points
  - extrude: an outline of 3 or more `[x, y]` points from -0.5 to 0.5, in order, seen from the front and pushed through the depth. It can't cross itself.
  - lathe: 2 or more `[radius, height]` points from 0 to 1, bottom to top, spun around y
  - shell: a smooth body such as a mouse or a shoe. 3 or more cross-sections `[along, width, height, lean]` from the back (-0.5) to the front (0.5). Width and height go from 0 to 1, and lean moves the ridge sideways, from -0.5 to 0.5.
- `bend` (optional, extrude only): the radius in cm of an upright cylinder to wrap the shape around, such as a label on a bottle. `at` is then the middle of the shape, on the curve.
- `holes` (optional, shell only): up to 120 six-sided openings in its top, each `[x, z, width]` in cm from its middle

Let parts overlap slightly so there are no gaps, and raise details by at least 0.1 cm so two faces never share a plane.

## Privacy

For every published item, the name, category, spot, link, 3D parts and id are public. Drafts can only be read by people with access to the Convex project.

- Anything public can be read, copied and kept by anyone. Taking an item off the site doesn't remove copies that others made.
- The agent is told to leave out names, places and serial numbers, but it can miss something. Read each draft before you publish it.
- A link can hint at where you live, for example through a shop's country. Prefer the maker's global page.
