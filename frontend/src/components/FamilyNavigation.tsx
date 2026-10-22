import { Link, useNavigate } from 'react-router-dom';
import '../styles/family-navigation.css';

type NavigationItem = {
  to: string;
  label: string;
  active: boolean;
  badge?: number;
};

/** Links remain usable with keyboard navigation, browser history and bookmarks. */
export default function FamilyNavigation({
  label,
  sections = [],
}: {
  label: string;
  sections?: NavigationItem[];
}) {
  const navigate = useNavigate();
  const current = sections.find(item => item.active)?.to ?? sections[0]?.to;
  if (sections.length < 2) return null;
  return (
    <div className="familyNavigation">
      {sections.length > 1 ? (
        <>
          <nav className="familyNavigation-sections" aria-label={label}>
            {sections.map(item => (
              <Link
                key={item.to}
                to={item.to}
                className={item.active ? 'is-active' : undefined}
                aria-current={item.active ? 'page' : undefined}
              >
                {item.label}
                {item.badge ? <span className="familyNavigation-badge">{item.badge}</span> : null}
              </Link>
            ))}
          </nav>
          <label className="familyNavigation-select fieldLabel">
            En esta sección
            <select className="input" value={current} onChange={event => navigate(event.target.value)}>
              {sections.map(item => (
                <option key={item.to} value={item.to}>
                  {item.label}{item.badge ? ` (${item.badge} pendientes)` : ''}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : null}
    </div>
  );
}
