import { useCallback } from "react";
import { api } from "./api.js";
import { useQuery } from "./cache.js";
import { useAuth } from "./auth.jsx";
import { useToast } from "./toast.jsx";

export function usePlantings() {
  const { user } = useAuth();
  const q = useQuery(user ? `plantings:${user.id}` : null, () => api.get("/plantings"), { staleMs: 20000 });
  const toast = useToast();
  const { mutate, refetch } = q;

  const add = useCallback(async ({ crop, planting_date }) => {
    const res = await api.post("/plantings", { crop, planting_date: planting_date || null });
    mutate((d) => ({ plantings: [...(d?.plantings || []).filter((p) => p.id !== res.planting.id), res.planting] }));
    return res;
  }, [mutate]);

  const update = useCallback(async (id, changes) => {
    const res = await api.patch(`/plantings/${id}`, changes);
    mutate((d) => ({ plantings: d.plantings.map((p) => (p.id === id ? res.planting : p)) }));
    return res.planting;
  }, [mutate]);

  // Remove from the screen at once, delete on the server after the undo window.
  const remove = useCallback((planting) => {
    let undone = false;
    mutate((d) => ({ plantings: d.plantings.filter((p) => p.id !== planting.id) }));
    toast(`${planting.crop} removed from your crops.`, {
      duration: 10000,
      action: { label: "Undo", onClick: () => { undone = true; mutate((d) => ({ plantings: [...d.plantings, planting] })); } },
      onClose: async (reason) => {
        if (undone) return;
        try { await api.del(`/plantings/${planting.id}`); }
        catch (e) { toast(`Could not remove ${planting.crop}. ${e.message}`, { tone: "bad" }); refetch(); }
      },
    });
  }, [mutate, toast, refetch]);

  return { ...q, plantings: q.data ? q.data.plantings : null, add, update, remove };
}
