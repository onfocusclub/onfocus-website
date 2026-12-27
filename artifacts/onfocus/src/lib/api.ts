export function getApiBase(): string {
  const fromVite = (import.meta.env.VITE_API_URL || "").trim();
  const fromProcess =
    typeof process !== "undefined" && process.env
      ? (process.env.VITE_API_URL || process.env.API_URL || "").trim()
      : "";
  const raw = typeof window === "undefined" ? fromProcess || fromVite : fromVite || fromProcess;
  if (raw) {
    return raw.replace(/\/+$/, "");
  }
  return "http://localhost:3000";
}

export async function parseSafeJson(res: Response, fallbackMsg: string): Promise<any> {
  const text = await res.text();
  const trimmed = text.trim();

  if (
    trimmed.startsWith("<") ||
    trimmed.includes("<!DOCTYPE") ||
    trimmed.includes("Cannot POST") ||
    trimmed.includes("Cannot GET")
  ) {
    throw new Error(
      `API endpoint returned HTML instead of JSON (HTTP ${res.status}). Ensure the api-server is running on ${getApiBase()}.`
    );
  }

  if (!trimmed) {
    if (!res.ok) {
      throw new Error(`${fallbackMsg} (${res.status})`);
    }
    return {};
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    throw new Error(
      res.ok
        ? "Invalid JSON response received from server."
        : `${fallbackMsg} (${res.status})`
    );
  }
}

