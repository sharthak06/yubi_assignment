import type { ZeroCurve } from "../../../backend/engine/types.ts";
import { apiFetch } from "../../shared/api-client.ts";

export const listCurves = (signal?: AbortSignal): Promise<ZeroCurve[]> =>
  apiFetch<{ curves: ZeroCurve[] }>("/v1/curves", { signal }).then((r) => r.curves);
