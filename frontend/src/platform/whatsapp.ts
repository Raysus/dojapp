import { weekdayLabel } from './schedule';

/** Digits for wa.me. Chilean mobiles written as 9 digits (9XXXXXXXX) get the 56 prefix. */
export function whatsappNumber(phone: string | null | undefined) {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 9 && digits.startsWith('9')) digits = `56${digits}`;
  if (digits.length === 8 && !phone.trim().startsWith('+')) digits = `569${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

export function whatsappLink(phone: string | null | undefined, text: string) {
  const number = whatsappNumber(phone);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

type NextClass = { name: string; weekday: number; startTime: string } | null;

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name;
}

function nextClassText(next: NextClass) {
  if (!next) return '';
  return ` La próxima clase es el ${weekdayLabel(next.weekday).toLowerCase()} a las ${next.startTime} (${next.name}).`;
}

export function followUpMessage(input: {
  kind: 'beginner' | 'inactive';
  studentName: string;
  toGuardian: boolean;
  dojoName: string;
  nextClass: NextClass;
}) {
  const name = firstName(input.studentName);
  const greeting = input.toGuardian ? `¡Hola! Te escribo del dojo ${input.dojoName} por ${name}.` : `¡Hola ${name}! Te escribo del dojo ${input.dojoName}.`;
  const next = nextClassText(input.nextClass);
  if (input.kind === 'beginner') {
    return input.toGuardian
      ? `${greeting} Queríamos saber cómo se ha sentido en sus primeras clases y si tienen alguna duda.${next} ¡Lo esperamos!`
      : `${greeting} ¿Cómo te has sentido en tus primeras clases? Si tienes cualquier duda, pregúntame.${next} ¡Te esperamos!`;
  }
  return input.toGuardian
    ? `${greeting} Lo echamos de menos en el tatami. ¿Está todo bien?${next} Nos encantaría verlo de vuelta.`
    : `${greeting} Te echamos de menos en el tatami. ¿Está todo bien?${next} Nos encantaría verte de vuelta.`;
}
