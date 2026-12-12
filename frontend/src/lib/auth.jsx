import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, getToken, setToken } from "./api.js";
import { clearCache } from "./cache.js";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

const USER_KEY = "aw.user";
const readUser = () => {
  try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch { return null; }
};
const saveUser = (user) => {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
  } catch { /* ignore */ }
};

export function AuthProvider({ children }) {
  const [user, setUserState] = useState(() => (getToken() ? readUser() : null));
  // "checking" only when there is a token but no saved profile to show yet
  const [checking, setChecking] = useState(() => Boolean(getToken()) && !readUser());

  const setUser = useCallback((next) => { saveUser(next); setUserState(next); }, []);

  const logout = useCallback(() => {
    setToken(null);
    saveUser(null);
    clearCache();
    try { sessionStorage.clear(); } catch { /* ignore */ }
    setUserState(null);
  }, []);

  // Confirm the saved session in the background.
  useEffect(() => {
    if (!getToken()) { setChecking(false); return; }
    let live = true;
    api.get("/auth/me")
      .then((me) => { if (live) setUser(me); })
      .catch((err) => { if (live && err.status === 401) logout(); })
      .finally(() => { if (live) setChecking(false); });
    return () => { live = false; };
  }, [logout, setUser]);

  useEffect(() => {
    const onOut = () => logout();
    window.addEventListener("aw:unauthorized", onOut);
    return () => window.removeEventListener("aw:unauthorized", onOut);
  }, [logout]);

  const login = useCallback(async (email, password) => {
    const res = await api.post("/auth/login", { email, password }, { auth: false });
    clearCache();
    setToken(res.access_token);
    setUser(res.user);
    return res.user;
  }, [setUser]);

  const signup = useCallback(async (payload) => {
    const res = await api.post("/auth/signup", payload, { auth: false });
    clearCache();
    setToken(res.access_token);
    setUser(res.user);
    return res.user;
  }, [setUser]);

  const value = useMemo(
    () => ({ user, checking, login, signup, logout, setUser }),
    [user, checking, login, signup, logout, setUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
