function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}

export async function publishPromosToGithub(snapshot: unknown): Promise<void> {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
  if (!token) return;
  const path = "data/live-promos.json";
  const endpoint = `https://api.github.com/repos/chreol/chreolempireweb/contents/${path}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "chreol-shop",
  };
  try {
    const current = await fetch(`${endpoint}?ref=main`, { headers });
    const sha = current.ok ? (await current.json() as { sha?: string }).sha : undefined;
    await fetch(endpoint, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        message: "chore(promo): publish the latest admin promo",
        content: toBase64(JSON.stringify(snapshot, null, 2) + "\n"),
        branch: "main",
        sha,
      }),
    });
  } catch {
    // La boutique lit Supabase tout de suite. Un échec GitHub ne bloque pas la promo.
  }
}
