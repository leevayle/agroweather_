import { api } from "./api.js";

/** Save a task. The server de-duplicates identical tasks. */
export const addTask = ({ crop, activity, date, reason }) =>
  api.post("/calendar/tasks", { crop, activity, timing: date, reason: reason || "Added from the crop advisor" });

/** Planting and harvest tasks for one recommendation. Returns the created task ids. */
export async function addPlan({ crop, plantOn, harvestOn, reason }) {
  const made = [];
  const first = await addTask({ crop, activity: `Plant ${crop}`, date: plantOn, reason });
  if (first.created && first.task) made.push(first.task.id);
  if (harvestOn) {
    const second = await addTask({ crop, activity: `Harvest ${crop}`, date: harvestOn, reason: `Expected about ${crop} is ready to harvest` });
    if (second.created && second.task) made.push(second.task.id);
  }
  return { ids: made, already: made.length === 0 };
}
