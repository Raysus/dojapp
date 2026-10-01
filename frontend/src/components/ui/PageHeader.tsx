import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

type PageHeaderProps = {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  /** Desktop only: on the phone the top bar already has its back arrow. */
  back?: { to: string; label: string };
};

export default function PageHeader({ title, subtitle, action, back }: PageHeaderProps) {
  return (
    <header className="pageHeader">
      <div>
        {back ? (
          <Link className="pageBack desktopOnly" to={back.to}>
            ← {back.label}
          </Link>
        ) : null}
        <h1 className="pageTitle">{title}</h1>
        {subtitle ? <p className="pageSubtitle">{subtitle}</p> : null}
      </div>
      {action ? <div className="pageHeaderAction">{action}</div> : null}
    </header>
  );
}
