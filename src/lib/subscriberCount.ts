export async function countAuthUsers(): Promise<number | null> {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return null;

  let page = 1;
  let total = 0;
  while (page <= 50) {
    const response = await fetch(`${url}/auth/v1/admin/users?page=${page}&per_page=200`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    if (!response.ok) return null;
    const data = await response.json() as { users?: unknown[]; total?: unknown };
    if (page === 1 && typeof data.total === "number") return data.total;
    const users = Array.isArray(data.users) ? data.users : [];
    total += users.length;
    if (users.length < 200) return total;
    page += 1;
  }
  return total;
}
