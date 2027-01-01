import { LIMITS } from "./model";

export const PRIVACY_GUIDE = `Privacy: names and summaries are public, so keep them general. Say "a navy hoodie", not the shop, team, school, event or city on it. Never include serial numbers, names, addresses, labels, prices, dates, places, languages that hint at a region, or anything about the room.`;

export const PLACE_GUIDE = `category is a plain word such as technology, home, clothes, shoes, bag or book. Use one that list_items already shows when it fits, as a new word makes a new category. In the closet, clothes hang on the rail and shoes stand under them. link (optional) is the maker's own page for it, a plain https address with no ? or #, and never a page for one country if there's a global one. stand (optional) is { x, z, turn }: its middle in cm from the left and back edges of the desk, and degrees turned. Without it, the item gets the first free space.`;

export const MODEL_GUIDE = `The model is a list of 1 to ${LIMITS.parts} solid parts.
Units are centimetres at real size. y is up, the item rests on y = 0, is centred on x = 0 and z = 0, and its front faces +z. Clothes hang: the collar is at the top, and the hem is at y = 0.
Each part has:
- shape: box, cylinder, sphere, torus, extrude, lathe or shell
- at: [x, y, z], the centre of the part
- size: [width, height, depth], the full size before rotation. A torus lies flat: width and depth are the outside, height is the tube thickness.
- color: "#rrggbb"
- rot (optional): [x, y, z] in degrees, applied x first, then y, then z
- finish (optional): matte, leather, satin, metal, pearl (glass with a rainbow sheen) or glow (for screens and lights)
- round (optional, box only): 0 to 1, how round the four upright edges are. 1 makes a pill.
- taper (optional, cylinder only): top width divided by bottom width. 0 makes a cone.
- points: for extrude, an outline of 3 to ${LIMITS.points} [x, y] points from -0.5 to 0.5, in order around the shape, seen from the front and pushed through the depth. It may be concave but may not cross itself. For lathe, 2 to ${LIMITS.points} [radius, height] points from 0 to 1, bottom to top, spun around y. For shell, a smooth body such as a computer mouse or a shoe: 3 to ${LIMITS.points} cross-sections [along, width, height, lean] from the back (-0.5) to the front (0.5). Width and height go from 0 to 1, and lean moves the ridge sideways, from -0.5 to 0.5. It stands flat on its bottom.
- bend (optional, extrude only): wraps the shape around an upright cylinder of this radius in cm, such as a label on a bottle. "at" is the middle of the shape, on the curve.
- holes: only for shell. Up to ${LIMITS.holes} six-sided openings in its top, each [x, z, width] in cm from its middle.
Let parts overlap slightly so there are no gaps. Keep two faces from sharing the same plane: raise details by at least 0.1 cm. Use extrude for clothes, bags and shoes, and add parts for collars, pockets, seams, straps, ports and buttons.`;
