import fc from "fast-check";

// Fixed seed: every property run is reproducible. Override with FC_SEED to explore.
export const SEED = Number(process.env.FC_SEED ?? 20261206);
fc.configureGlobal({ seed: SEED });
