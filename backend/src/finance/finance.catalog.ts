export const INCOME_CATEGORIES = [
  { id: 'mensualidad', label: 'Mensualidad' },
  { id: 'examen', label: 'Examen' },
  { id: 'inscripcion', label: 'Inscripción' },
  { id: 'tienda', label: 'Tienda / material' },
  { id: 'otro_ingreso', label: 'Otro ingreso' },
] as const;

export const EXPENSE_CATEGORIES = [
  { id: 'arriendo', label: 'Arriendo' },
  { id: 'servicios', label: 'Servicios' },
  { id: 'material', label: 'Material de clase' },
  { id: 'plan', label: 'Plan Dojirapp' },
  { id: 'sueldo', label: 'Honorarios' },
  { id: 'otro_gasto', label: 'Otro gasto' },
] as const;

const INCOME_IDS = new Set<string>(INCOME_CATEGORIES.map((item) => item.id));
const EXPENSE_IDS = new Set<string>(EXPENSE_CATEGORIES.map((item) => item.id));

export function isLedgerCategory(kind: 'INCOME' | 'EXPENSE', category: string) {
  return kind === 'INCOME'
    ? INCOME_IDS.has(category)
    : EXPENSE_IDS.has(category);
}

export function categoryLabel(kind: 'INCOME' | 'EXPENSE', category: string) {
  const list = kind === 'INCOME' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  return list.find((item) => item.id === category)?.label ?? category;
}
