const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));

/** Only the hash is stored, so reading the database doesn't give a usable link. */
export const hashToken = async (token: string) =>
  hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))));
