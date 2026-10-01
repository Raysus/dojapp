import type { ReactNode } from 'react';
import { IconDojo } from '../icons';

type EmptyStateProps = {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
};

export default function EmptyState({
  icon = <IconDojo />,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="emptyState card">
      <div className="emptyStateIcon" aria-hidden="true">
        {icon}
      </div>
      <h3 className="emptyStateTitle">{title}</h3>
      {description ? <p className="emptyStateDescription">{description}</p> : null}
      {action ? <div className="emptyStateAction">{action}</div> : null}
    </div>
  );
}
