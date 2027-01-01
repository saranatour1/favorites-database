/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as draft from "../draft.js";
import type * as http from "../http.js";
import type * as image from "../image.js";
import type * as items from "../items.js";
import type * as mcp from "../mcp.js";
import type * as model from "../model.js";
import type * as photos from "../photos.js";
import type * as prompt from "../prompt.js";
import type * as samples from "../samples.js";
import type * as token from "../token.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  draft: typeof draft;
  http: typeof http;
  image: typeof image;
  items: typeof items;
  mcp: typeof mcp;
  model: typeof model;
  photos: typeof photos;
  prompt: typeof prompt;
  samples: typeof samples;
  token: typeof token;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  mcp: import("@convex-dev/mcp/_generated/component.js").ComponentApi<"mcp">;
  staticHosting: import("@convex-dev/static-hosting/_generated/component.js").ComponentApi<"staticHosting">;
};
