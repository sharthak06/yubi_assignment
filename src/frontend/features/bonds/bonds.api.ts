import type { BondRecord } from "../../../backend/modules/bonds/bonds.interface.ts";
import { apiFetch } from "../../shared/api-client.ts";

export const listBonds = (signal?: AbortSignal): Promise<string[]> =>
  apiFetch<{ bonds: string[] }>("/v1/bonds", { signal }).then((r) => r.bonds);

export const getBond = (id: string, signal?: AbortSignal): Promise<BondRecord> =>
  apiFetch<BondRecord>(`/v1/bonds/${encodeURIComponent(id)}`, { signal });
