const legacyOrigin = "https://media-pi-eight.vercel.app";
const currentOrigin = "https://media.khanhduy.id.vn";

export function currentProofUrl(url: URL) {
  if (url.origin !== legacyOrigin || !/^\/api\/v1\/minhchung\/(stream|thumbnail)(?:\/|$)/.test(url.pathname)) {
    return url;
  }
  const current = new URL(url.href);
  current.host = new URL(currentOrigin).host;
  return current;
}

export function isStoredProof(value: string) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) &&
      ["res.cloudinary.com", "media.khanhduy.id.vn", "media-pi-eight.vercel.app"].includes(url.hostname);
  } catch {
    return false;
  }
}
