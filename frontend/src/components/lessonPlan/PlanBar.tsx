import { BLOCK_LABEL } from '../../platform/lessonPlan';
import type { LessonBlock } from '../../services/lessonPlans.service';

export default function PlanBar({ blocks }: { blocks: LessonBlock[] }) {
  const valid = blocks.filter(b => b.minutes > 0);
  if (!valid.length) return null;
  return (
    <div className="planBar" aria-hidden="true">
      {valid.map((b, i) => (
        <span
          key={i}
          className={`planBar-seg planBar-seg--${b.kind}`}
          style={{ flexGrow: b.minutes }}
          title={`${BLOCK_LABEL[b.kind]} · ${b.minutes} min`}
        />
      ))}
    </div>
  );
}
