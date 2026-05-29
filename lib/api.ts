import { basePath } from "./config";

/** Client-side API URL (respects NEXT_PUBLIC_BASE_PATH for /staging deploys). */
export function apiUrl(path: string): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${basePath}${p}`;
}
