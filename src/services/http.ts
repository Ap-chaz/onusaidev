const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const RAW_API_BASE_URL = (import.meta.env["VITE_API_BASE_URL"] as string | undefined)?.trim() ?? "";

export const API_SAME_ORIGIN = RAW_API_BASE_URL === "/";
export const API_BASE_URL = API_SAME_ORIGIN ? "" : RAW_API_BASE_URL.replace(/\/$/, "");
export const API_CONFIGURED = API_SAME_ORIGIN || API_BASE_URL.length > 0;

const unauthorizedListeners = new Set<() => void>();

/** Subscribe to 401 responses from protected live endpoints so AuthProvider can clear stale sessions. */
export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

function notifyIfUnauthorized(path: string, status: number) {
  if (status !== 401) return;
  if (
    path.startsWith("/api/auth/login") ||
    path.startsWith("/api/auth/register") ||
    path.startsWith("/api/auth/mfa/") ||
    path.startsWith("/api/auth/me")
  ) {
    return;
  }
  for (const listener of unauthorizedListeners) listener();
}

/** Resolve an API-relative path (including signed file URLs) against the configured base URL. */
export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE_URL}${path}`;
}

/** Format an Express JSON error payload (including field validation hints) into a clear Error. */
function errorFromPayload(payload: unknown): Error {
  let message = "The service could not complete your request. Please try again.";
  if (payload && typeof payload === "object") {
    const obj = payload as { message?: unknown; fields?: unknown };
    if (typeof obj.message === "string" && obj.message.trim()) {
      message = obj.message;
    }
    if (obj.fields && typeof obj.fields === "object") {
      const details = Object.entries(obj.fields as Record<string, unknown>)
        .flatMap(([field, list]) =>
          Array.isArray(list) && typeof list[0] === "string" ? [`${field}: ${list[0]}`] : [],
        )
        .slice(0, 3);
      if (details.length > 0) {
        message = `${message} (${details.join("; ")})`;
      }
    }
  }
  return new Error(message);
}

/** Extract a safe user-facing error message from an Express JSON error payload. */
export async function readApiError(response: Response): Promise<Error> {
  try {
    const payload: unknown = await response.json();
    if (
      response.status === 402 &&
      typeof window !== "undefined" &&
      payload &&
      typeof payload === "object" &&
      (payload as { code?: unknown }).code === "INSUFFICIENT_CREDITS"
    ) {
      window.dispatchEvent(new CustomEvent("onus:insufficient-credits", { detail: payload }));
    }
    return errorFromPayload(payload);
  } catch {
    return errorFromPayload(null);
  }
}

async function fetchCsrfToken(): Promise<string> {
  const issued = await fetch(`${API_BASE_URL}/api/auth/csrf`, { credentials: "include" });
  if (!issued.ok) throw new Error("Could not start a secure request. Please try again.");
  const payload = (await issued.json()) as { csrfToken?: string };
  if (!payload.csrfToken) throw new Error("Could not start a secure request. Please try again.");
  return payload.csrfToken;
}

/**
 * Fetch against the Express service. Unsafe methods first read the CSRF cookie/token pair and
 * echo the token in X-CSRF-Token, which the backend requires on POST/PATCH/PUT/DELETE.
 */
export async function liveFetch(
  path: string,
  method = "GET",
  body?: unknown,
  options?: { signal?: AbortSignal | undefined },
): Promise<Response> {
  if (!API_CONFIGURED) {
    throw new Error(
      "The external service is not connected. Set VITE_API_BASE_URL or enable the demo.",
    );
  }
  const upperMethod = method.toUpperCase();
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const headers: Record<string, string> = {};
  if (body !== undefined && !isFormData && !SAFE_METHODS.has(upperMethod)) {
    headers["Content-Type"] = "application/json";
  }
  if (!SAFE_METHODS.has(upperMethod)) {
    headers["X-CSRF-Token"] = await fetchCsrfToken();
  }
  return fetch(`${API_BASE_URL}${path}`, {
    method: upperMethod,
    credentials: "include",
    headers,
    ...(options?.signal ? { signal: options.signal } : {}),
    ...(body === undefined || SAFE_METHODS.has(upperMethod)
      ? {}
      : { body: isFormData ? body : JSON.stringify(body) }),
  });
}

export async function liveJson<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await liveFetch(path, method, body);
  if (!response.ok) {
    notifyIfUnauthorized(path, response.status);
    throw await readApiError(response);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

/**
 * Upload multipart/form-data with CSRF protection and real upload progress reporting.
 */
export async function liveUpload<T>(
  path: string,
  method: "POST" | "PUT",
  formData: FormData,
  onProgress?: (percent: number) => void,
): Promise<T> {
  if (!API_CONFIGURED) {
    throw new Error(
      "The external service is not connected. Set VITE_API_BASE_URL or enable the demo.",
    );
  }
  const csrfToken = await fetchCsrfToken();

  if (typeof XMLHttpRequest === "undefined") {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      credentials: "include",
      headers: { "X-CSRF-Token": csrfToken },
      body: formData,
    });
    if (!response.ok) {
      notifyIfUnauthorized(path, response.status);
      throw await readApiError(response);
    }
    return response.json() as Promise<T>;
  }

  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, `${API_BASE_URL}${path}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader("X-CSRF-Token", csrfToken);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      let parsed: unknown = null;
      try {
        parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        parsed = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve(parsed as T);
        return;
      }
      notifyIfUnauthorized(path, xhr.status);
      const error = errorFromPayload(parsed);
      reject(error);
    };

    xhr.onerror = () => {
      reject(new Error("Could not upload the file. Check your connection and try again."));
    };

    xhr.send(formData);
  });
}
