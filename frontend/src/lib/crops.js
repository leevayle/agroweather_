import { api } from "./api.js";
import { useQuery } from "./cache.js";
import { diffDays, today } from "./dates.js";

export const CATEGORY_LABEL = {
  cereal: "Cereals", legume: "Legumes", tuber: "Roots and tubers", vegetable: "Vegetables",
  fruit: "Fruit", cash_crop: "Cash crops", oilseed: "Oilseeds",
};

// The catalogue rarely changes, so keep it for a day.
export function useCropCatalog() {
  const q = useQuery("crops-catalog", () => api.get("/crops/catalog", { auth: false }), { staleMs: 86400000 });
  return q.data ? q.data.crops : [];
}

export function findCrop(catalog, name) {
  if (!name) return null;
  const key = name.trim().toLowerCase();
  return catalog.find((c) => c.name.toLowerCase() === key || c.id === key) || null;
}

/** Where a crop is in its life, from planting date and days to maturity. */
export function growthInfo(planting, catalog) {
  const crop = findCrop(catalog, planting.crop);
  if (!planting.planting_date) return { stage: "Date needed", tone: "warn", age: null, crop };
  const age = diffDays(today(), planting.planting_date);
  if (planting.status === "harvested") return { stage: "Harvested", tone: "ok", age, crop };
  if (!crop) return { stage: "Growing", tone: "plain", age, crop };
  if (crop.perennial) {
    const months = Math.floor(age / 30);
    return { stage: months < 12 ? "Establishing" : "Established", tone: "plain", age, crop, progress: null };
  }
  const progress = age / crop.days;
  let stage = "Establishing";
  let tone = "plain";
  if (progress >= 1.15) { stage = "Past expected harvest"; tone = "warn"; }
  else if (progress >= 0.9) { stage = "Ready to harvest"; tone = "ok"; }
  else if (progress >= 0.6) stage = "Filling and ripening";
  else if (progress >= 0.25) stage = "Growing";
  return { stage, tone, age, crop, progress: Math.min(progress, 1) };
}

export const activityKind = (text = "") => {
  const t = text.toLowerCase();
  if (/(harvest|pick|reap)/.test(t)) return "harvest";
  if (/(plant|sow|transplant|seed)/.test(t)) return "plant";
  if (/(prepare|plough|till|clear|weed|land)/.test(t)) return "land";
  return "other";
};
export const KIND_LABEL = { land: "Prepare land", plant: "Plant", harvest: "Harvest", other: "Other" };
