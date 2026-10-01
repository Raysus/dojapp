import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useBackToClose } from '../hooks/useBackToClose';
import { IconChevron } from './icons';

export type SectionTab = {
  to: string;
  label: string;
  active: boolean;
  badge?: number;
};

/** Horizontal, scrollable segment control for sections inside a screen. */
export function SectionTabs({ items, label }: { items: SectionTab[]; label: string }) {
  return (
    <nav className="sectionTabs" aria-label={label}>
      {items.map(item => (
        <Link
          key={item.to}
          to={item.to}
          replace
          className={`sectionTab${item.active ? ' active' : ''}`}
          aria-current={item.active ? 'page' : undefined}
        >
          {item.label}
          {item.badge ? <span className="sectionTabBadge">{item.badge}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

type TileProps = {
  icon: ReactNode;
  label: string;
  hint?: string;
  badge?: number | string | null;
  tone?: 'default' | 'gold' | 'strike' | 'tatami';
} & ({ to: string; onClick?: never } | { onClick: () => void; to?: never });

export function Tile({ icon, label, hint, badge, tone = 'default', ...action }: TileProps) {
  const body = (
    <>
      <span className={`tileIcon tone-${tone}`} aria-hidden="true">
        {icon}
      </span>
      <span className="tileText">
        <span className="tileLabel">{label}</span>
        {hint ? <span className="tileHint">{hint}</span> : null}
      </span>
      {badge ? <span className="tileBadge">{badge}</span> : null}
    </>
  );
  return action.to ? (
    <Link className="tile" to={action.to}>
      {body}
    </Link>
  ) : (
    <button type="button" className="tile" onClick={action.onClick}>
      {body}
    </button>
  );
}

export function TileGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="tileGroup">
      {title ? <h3 className="tileGroupTitle">{title}</h3> : null}
      <div className="tileGrid">{children}</div>
    </section>
  );
}

type RowProps = {
  icon?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  tone?: 'default' | 'gold' | 'strike' | 'tatami';
  trailing?: ReactNode;
} & ({ to: string } | { to?: undefined });

/** Tappable list row with a chevron; used for alerts and pending items. */
export function ActionRow({ icon, title, detail, tone = 'default', trailing, to }: RowProps) {
  const body = (
    <>
      {icon ? (
        <span className={`actionRowIcon tone-${tone}`} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span className="actionRowText">
        <span className="actionRowTitle">{title}</span>
        {detail ? <span className="actionRowDetail">{detail}</span> : null}
      </span>
      {trailing ?? (to ? <IconChevron className="actionRowChevron" /> : null)}
    </>
  );
  return to ? (
    <Link className={`actionRow tone-${tone}`} to={to}>
      {body}
    </Link>
  ) : (
    <div className={`actionRow tone-${tone}`}>{body}</div>
  );
}

/** Bottom sheet on the phone, centered dialog on desktop. */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useBackToClose(onClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    document.body.classList.add('sheet-open');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      document.body.classList.remove('sheet-open');
    };
  }, [onClose]);

  return (
    <div className="sheetBackdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={e => e.stopPropagation()}
      >
        <div className="sheetHandle" aria-hidden="true" />
        <div className="sheetHead">
          <h2>{title}</h2>
          <button type="button" className="button secondary small" onClick={onClose}>
            Cerrar
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="sectionTitle">
      <h2>{children}</h2>
      {action}
    </div>
  );
}
