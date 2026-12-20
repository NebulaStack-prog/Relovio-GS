export const API = "/api";
export async function request<T>(
  path: string,
  options?: RequestInit,
  setId?: string,
): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Relovio": "1",
      ...(setId ? { "X-Set-Id": setId } : {}),
      ...(options?.headers || {}),
    },
  });
  if (!response.ok) {
    if (response.status === 401 && !["/me", "/login"].includes(path))
      location.replace("/");
    if (response.status === 422)
      throw new Error("Проверьте длину и формат полей");
    let message = `Ошибка сервера (${response.status})`;
    try {
      const body = await response.json();
      if (typeof body.detail === "string") message = body.detail;
    } catch {
      /* Ответ может быть не в JSON. */
    }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
