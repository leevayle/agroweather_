import { NavLink, Outlet } from "react-router-dom";
import { api } from "../../lib/api.js";
import { useQuery } from "../../lib/cache.js";
import { Icon } from "../../lib/icons.jsx";

export default function AdminLayout() {
  const overview = useQuery("admin:overview", () => api.get("/admin/overview"), { staleMs: 20000, refreshMs: 60000 });
  const unread = overview.data?.totals.messages_new || 0;
  const items = [
    { to: "/admin", label: "Overview", icon: "today", end: true },
    { to: "/admin/users", label: "Users", icon: "users" },
    { to: "/admin/messages", label: "Messages", icon: "mail", badge: unread },
    { to: "/admin/stations", label: "Stations", icon: "station" },
    { to: "/admin/system", label: "System", icon: "server" },
    { to: "/admin/activity", label: "Activity log", icon: "list" },
  ];
  return (
    <div>
      <div className="admin-bar">
        <span className="tag admin-tag"><Icon name="shield" size={14} />Admin area</span>
        <span className="xs muted">Changes here affect real farmers and are written to the activity log.</span>
      </div>
      <nav className="subnav" aria-label="Admin sections">
        {items.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.end}>
            <Icon name={i.icon} size={18} />{i.label}
            {i.badge > 0 && <span className="badge" aria-label={`${i.badge} new`}>{i.badge}</span>}
          </NavLink>
        ))}
      </nav>
      <Outlet context={{ overview }} />
    </div>
  );
}
