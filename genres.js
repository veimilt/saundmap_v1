const hashtagPattern = /^[\p{L}\p{N}_-]{1,32}$/u;

export function parseHashtags(value) {
  if (typeof value !== "string") {
    return { tags: [], error: "Genres must be supplied as hashtag text." };
  }

  const entries = value.trim().split(/[\s,]+/).filter(Boolean);
  if (entries.length > 10) {
    return { tags: [], error: "Add no more than 10 hashtags." };
  }

  const tags = [];
  for (const entry of entries) {
    const tag = (entry.startsWith("#") ? entry.slice(1) : entry).normalize("NFKC");
    if (!hashtagPattern.test(tag)) {
      return { tags: [], error: "Hashtags may contain only letters, numbers, underscores, and hyphens (max 32 characters)." };
    }
    const normalized = tag.toLowerCase();
    if (!tags.includes(normalized)) tags.push(normalized);
  }

  return { tags };
}
