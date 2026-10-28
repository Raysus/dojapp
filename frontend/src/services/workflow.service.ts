import { api } from "../api/axios";
export type Preference<T> = { payload: T | null; version: string | null };
export const readPreference = async <T>(scope: string, kind: string) =>
  (
    await api.get<Preference<T>>(
      `/workflow/preferences/${encodeURIComponent(scope)}/${kind}`,
    )
  ).data;
export const savePreference = async <T>(
  scope: string,
  kind: string,
  payload: T,
  expectedVersion: string | null,
) =>
  (
    await api.put<Preference<T>>(
      `/workflow/preferences/${encodeURIComponent(scope)}/${kind}`,
      { payload, expectedVersion },
    )
  ).data;
export type SearchResult = {
  id: string;
  label: string;
  type: string;
  school: string;
  to: string;
};
export const searchEverything = async (q: string) =>
  (
    await api.get<{ results: SearchResult[] }>("/workflow/search", {
      params: { q },
    })
  ).data;
