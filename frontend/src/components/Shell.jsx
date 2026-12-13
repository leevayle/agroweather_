import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Icon, Logo } from "../lib/icons.jsx";
import { useAuth } from "../lib/auth.jsx";
import { Dialog } from "./Dialog.jsx";
import { ServerWaking } from "./States.jsx";

const MAIN = [
  { to: "/", label: "Today", icon: "today", end: true },
  { to: "/crops", label: "My crops", short: "Crops", icon: "crops" },
  { to: "/advisor", label: "Crop advisor", short: "Advisor", icon: "advisor" },
  { to: "/calendar", label: "Calendar", icon: "calendar" },
  { to: "/ask", label: "Ask the assistant", short: "Ask", icon: "chat" },
];
const MORE = [
  { to: "/station", label: "Weather station", icon: "station" },
  { to: "/help", label: "Help and contact", icon: "help" },
  { to: "/account", label: "Account", icon: "user" },
];
const ADMIN = { to: "/admin", label: "Admin area", icon: "shield" };

export function Shell() {
  const { logout, user } = useAuth();
  const [menu, setMenu] = useState(false);
  const { pathname } = useLocation();
  const main = useRef(null);
  const first = useRef(true);

  // After a page change, move focus to the page so keyboard and screen reader users start at the top.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setMenu(false);
    main.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="app">
      <a href="#main" className="skip-link">Skip to content</a>

      <aside className="rail">
        <NavLink to="/" className="brand"><Logo /> AgroWeather</NavLink>
        <nav className="nav" aria-label="Main">
          {MAIN.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end}><Icon name={l.icon} />{l.label}</NavLink>
          ))}
          <hr style={{ border: 0, borderTop: "1px solid var(--hair)", margin: "8px 0", width: "100%" }} />
          {[...MORE, ...(user?.is_admin ? [ADMIN] : [])].map((l) => (
            <NavLink key={l.to} to={l.to}><Icon name={l.icon} />{l.label}</NavLink>
          ))}
        </nav>
        <div className="rail-foot">
          <p className="xs muted" style={{ padding: "0 12px 8px" }}>{user?.first_name} {user?.farm_name ? `of ${user.farm_name}` : ""}</p>
          <div className="nav"><button type="button" className="navlink" onClick={logout}><Icon name="logout" />Sign out</button></div>
        </div>
      </aside>

      <header className="topbar">
        <NavLink to="/" className="brand"><Logo size={30} /> AgroWeather</NavLink>
        <button type="button" className="btn small" onClick={() => setMenu(true)} aria-haspopup="dialog">
          <Icon name="menu" size={18} />Menu
        </button>
      </header>

      <main id="main" className="main" tabIndex={-1} ref={main} style={{ outline: "none" }}>
        <div className="page">
          <ServerWaking />
          <Outlet />
        </div>
      </main>

      <nav className="tabbar" aria-label="Main">
        {MAIN.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end}><Icon name={l.icon} />{l.short || l.label}</NavLink>
        ))}
      </nav>

      <Dialog open={menu} onClose={() => setMenu(false)} title="Menu"
        footer={<button type="button" className="btn" onClick={() => setMenu(false)}>Close menu</button>}>
        <nav className="nav" aria-label="More">
          {[...MORE, ...(user?.is_admin ? [ADMIN] : [])].map((l) => (
            <NavLink key={l.to} to={l.to} onClick={() => setMenu(false)}><Icon name={l.icon} />{l.label}</NavLink>
          ))}
          <button type="button" className="navlink" onClick={() => { setMenu(false); logout(); }}><Icon name="logout" />Sign out</button>
        </nav>
      </Dialog>
    </div>
  );
}
