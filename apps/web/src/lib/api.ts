// Calls the NestJS API through the /api proxy set up in next.config.ts.
import { apiOrigin, type FileInfo } from "@/lib/data";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export async function api<T = unknown>(
  path: string,
  options: { method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown } = {}
): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: options.method ?? "GET",
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  return read<T>(res);
}

async function read<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    const message = Array.isArray(data?.message) ? data.message.join(", ") : data?.message;
    throw new ApiError(res.status, message || "Something went wrong. Is the API running?");
  }
  return res.json();
}

/** Uploads one file and returns its stored id, name, type and size. */
export async function uploadFile(file: File): Promise<FileInfo> {
  const form = new FormData();
  form.append("file", file);
  // Straight to the API: the /api proxy cannot carry large files.
  const res = await fetch(`${apiOrigin()}/files`, { method: "POST", body: form, credentials: "include" });
  if (res.status === 413) throw new ApiError(413, `“${file.name}” is too large to upload`);
  return read<FileInfo>(res);
}
