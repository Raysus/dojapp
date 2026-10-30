import type { MailMessage } from './mail.service';

export function appPublicUrl() {
  return (process.env.APP_PUBLIC_URL?.trim() || 'https://dojirapp.cl').replace(
    /\/+$/,
    '',
  );
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout(opts: {
  title: string;
  paragraphs: string[];
  cta: string;
  link: string;
  footer: string;
}) {
  const body = opts.paragraphs
    .map((p) => `<p style="margin:0 0 14px">${p}</p>`)
    .join('');
  return `<!doctype html>
<html lang="es"><body style="margin:0;background:#f7f4ee;font-family:Arial,Helvetica,sans-serif;color:#1b1b18">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:10px;border-top:4px solid #c4452d">
<tr><td style="padding:28px 28px 8px">
<p style="margin:0 0 18px;font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#b8893a;font-weight:bold">Dojirapp</p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.25">${opts.title}</h1>
${body}
<p style="margin:22px 0"><a href="${opts.link}" style="display:inline-block;background:#c4452d;color:#fff8f5;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">${opts.cta}</a></p>
<p style="margin:0 0 14px;font-size:13px;color:#5f5a52">Si el botón no funciona, copia este enlace en el navegador:<br><span style="word-break:break-all">${opts.link}</span></p>
</td></tr>
<tr><td style="padding:14px 28px 24px;font-size:12px;color:#7a746a;border-top:1px solid #eee7da">${opts.footer}</td></tr>
</table></td></tr></table></body></html>`;
}

export function inviteEmail(opts: {
  to: string;
  name: string;
  schoolName: string;
  link: string;
  days: number;
  childName?: string;
  instructor?: boolean;
}): MailMessage {
  const name = escapeHtml(opts.name);
  const school = escapeHtml(opts.schoolName);
  const child = opts.childName ? escapeHtml(opts.childName) : null;
  const subject = `${opts.schoolName} te invitó a Dojirapp`;
  const as = child
    ? `apoderado/a de ${child}`
    : opts.instructor
      ? 'instructor/a'
      : 'alumno';
  const footer = `Recibes este correo porque ${school} te agregó como ${as}. Si no corresponde, ignóralo: sin crear la contraseña la cuenta no se puede usar.`;
  return {
    to: opts.to,
    subject,
    html: layout({
      title: `Hola, ${name}`,
      paragraphs: [
        child
          ? `<strong>${school}</strong> te agregó a Dojirapp como apoderado/a de <strong>${child}</strong>. Ahí verás su asistencia, su grado, los avisos de examen y podrás responder sus autorizaciones.`
          : opts.instructor
            ? `<strong>${school}</strong> te agregó a Dojirapp como instructor/a. Podrás pasar lista, agregar alumnos, llamar a examen y publicar material y eventos de la escuela.`
            : `<strong>${school}</strong> te agregó a Dojirapp. Ahí verás tu asistencia, el material de tu grado y los avisos de examen.`,
        `Crea tu contraseña para entrar. El enlace vale ${opts.days} días y sirve una sola vez.`,
      ],
      cta: 'Crear mi contraseña',
      link: opts.link,
      footer,
    }),
    text: [
      `Hola, ${opts.name}`,
      '',
      `${opts.schoolName} te agregó a Dojirapp${opts.instructor ? ' como instructor/a' : ''}. Crea tu contraseña para entrar (el enlace vale ${opts.days} días y sirve una sola vez):`,
      opts.link,
      '',
      `Si no corresponde, ignora este correo.`,
    ].join('\n'),
  };
}

export function resetEmail(opts: {
  to: string;
  name: string;
  link: string;
  validFor: string;
}): MailMessage {
  const name = escapeHtml(opts.name);
  return {
    to: opts.to,
    subject: 'Restablece tu contraseña de Dojirapp',
    html: layout({
      title: `Hola, ${name}`,
      paragraphs: [
        'Recibimos una solicitud para restablecer la contraseña de tu cuenta.',
        `El enlace vale ${opts.validFor} y sirve una sola vez. Al cambiarla se cierran las sesiones abiertas.`,
      ],
      cta: 'Elegir nueva contraseña',
      link: opts.link,
      footer:
        'Si no lo pediste, ignora este correo: tu contraseña actual sigue funcionando.',
    }),
    text: [
      `Hola, ${opts.name}`,
      '',
      `Para restablecer tu contraseña de Dojirapp abre este enlace (vale ${opts.validFor}, un solo uso):`,
      opts.link,
      '',
      'Si no lo pediste, ignora este correo.',
    ].join('\n'),
  };
}

/** With `confirm`, the link confirms the email; otherwise it just opens the school. */
export function welcomeSchoolEmail(opts: {
  to: string;
  name: string;
  schoolName: string;
  link: string;
  confirm?: boolean;
}): MailMessage {
  const name = escapeHtml(opts.name);
  const school = escapeHtml(opts.schoolName);
  const intro = opts.confirm
    ? 'Confirma tu correo para poder invitar a tu equipo, alumnos y apoderados.'
    : 'Entra con este correo y la contraseña que elegiste.';
  return {
    to: opts.to,
    subject: opts.confirm
      ? `Confirma tu correo: ${opts.schoolName} ya está en Dojirapp`
      : `${opts.schoolName} ya está en Dojirapp`,
    html: layout({
      title: `Bienvenido/a, ${name}`,
      paragraphs: [
        `Creaste la cuenta de <strong>${school}</strong>. ${intro}`,
        'En tu panel tienes la puesta en marcha: horario, mensualidad, primeros alumnos y la página de la escuela. Son unos minutos.',
      ],
      cta: opts.confirm ? 'Confirmar mi correo' : 'Ir a mi escuela',
      link: opts.link,
      footer:
        'Si no creaste esta cuenta, escríbenos a contacto@dojirapp.cl. Puedes entrar con "Olvidé mi contraseña" para tomar el control del correo.',
    }),
    text: [
      `Bienvenido/a, ${opts.name}`,
      '',
      `Creaste la cuenta de ${opts.schoolName} en Dojirapp. ${intro}`,
      opts.link,
      '',
      'Si no creaste esta cuenta, escríbenos a contacto@dojirapp.cl.',
    ].join('\n'),
  };
}

export function verifyEmailMessage(opts: {
  to: string;
  name: string;
  link: string;
  days: number;
}): MailMessage {
  const name = escapeHtml(opts.name);
  return {
    to: opts.to,
    subject: 'Confirma tu correo en Dojirapp',
    html: layout({
      title: `Hola, ${name}`,
      paragraphs: [
        'Confirma que este correo es tuyo para poder invitar a tu equipo, alumnos y apoderados.',
        `El enlace vale ${opts.days} días.`,
      ],
      cta: 'Confirmar mi correo',
      link: opts.link,
      footer: 'Si no lo pediste, ignora este correo.',
    }),
    text: [
      `Hola, ${opts.name}`,
      '',
      `Confirma tu correo en Dojirapp (el enlace vale ${opts.days} días):`,
      opts.link,
      '',
      'Si no lo pediste, ignora este correo.',
    ].join('\n'),
  };
}

/** Goes to the previous address, the only one the real owner may still control. */
export function emailChangedEmail(opts: {
  to: string;
  name: string;
  newEmail: string;
}): MailMessage {
  const name = escapeHtml(opts.name);
  const newEmail = escapeHtml(opts.newEmail);
  return {
    to: opts.to,
    subject: 'Cambiaste tu correo en Dojirapp',
    html: layout({
      title: `Hola, ${name}`,
      paragraphs: [
        `El correo de tu cuenta de Dojirapp ahora es <strong>${newEmail}</strong>. Desde ahora entras con ese correo.`,
        'Si no fuiste tú, escríbenos de inmediato respondiendo este correo para recuperar tu cuenta.',
      ],
      cta: 'Escribir a Dojirapp',
      link: 'mailto:contacto@dojirapp.cl',
      footer: 'Te avisamos porque este era el correo de tu cuenta.',
    }),
    text: [
      `Hola, ${opts.name}`,
      '',
      `El correo de tu cuenta de Dojirapp ahora es ${opts.newEmail}.`,
      'Si no fuiste tú, escríbenos de inmediato a contacto@dojirapp.cl para recuperar tu cuenta.',
    ].join('\n'),
  };
}

export function paymentAccountEmail(opts: {
  to: string;
  name: string;
  schoolName: string;
  byName: string;
  nickname: string | null;
  action: 'connected' | 'changed' | 'disconnected';
  link: string;
}): MailMessage {
  const school = escapeHtml(opts.schoolName);
  const describe = (
    by: string,
    schoolName: string,
    nickname: string | null,
  ) => {
    const account = nickname ? ` (${nickname})` : '';
    return {
      connected: `${by} conectó una cuenta de Mercado Pago${account} a ${schoolName}. Desde ahora las mensualidades pagadas en línea llegan a esa cuenta.`,
      changed: `${by} cambió la cuenta de Mercado Pago de ${schoolName}${account ? ` por otra${account}` : ''}. Desde ahora las mensualidades pagadas en línea llegan a la cuenta nueva.`,
      disconnected: `${by} desconectó Mercado Pago de ${schoolName}. Las familias ya no pueden pagar en línea.`,
    }[opts.action];
  };
  const what = describe(
    escapeHtml(opts.byName),
    `<strong>${school}</strong>`,
    opts.nickname ? escapeHtml(opts.nickname) : null,
  );
  const subject = {
    connected: `${opts.schoolName}: se conectó una cuenta de cobro`,
    changed: `${opts.schoolName}: cambió la cuenta que recibe las mensualidades`,
    disconnected: `${opts.schoolName}: se desconectó el cobro en línea`,
  }[opts.action];
  return {
    to: opts.to,
    subject,
    html: layout({
      title: `Hola, ${escapeHtml(opts.name)}`,
      paragraphs: [
        what,
        'Si no reconoces este cambio, revísalo en Mensualidades y escríbenos de inmediato a contacto@dojirapp.cl.',
      ],
      cta: 'Revisar Mensualidades',
      link: opts.link,
      footer: `Recibes este correo porque eres profesor de ${school}. Avisamos cada cambio en la cuenta de cobro.`,
    }),
    text: [
      `Hola, ${opts.name}`,
      '',
      describe(opts.byName, opts.schoolName, opts.nickname),
      '',
      `Si no reconoces este cambio, revísalo en ${opts.link} y escríbenos a contacto@dojirapp.cl.`,
    ].join('\n'),
  };
}

export function adminAlertEmail(opts: {
  subject: string;
  lines: string[];
}): MailMessage {
  const to = process.env.ADMIN_ALERT_EMAIL?.trim() || 'contacto@dojirapp.cl';
  return {
    to,
    subject: `[Dojirapp] ${opts.subject}`,
    html: `<!doctype html><html lang="es"><body style="font-family:Arial,Helvetica,sans-serif">${opts.lines
      .map((line) => `<p>${escapeHtml(line)}</p>`)
      .join('')}</body></html>`,
    text: opts.lines.join('\n'),
  };
}

export function trialRequestEmail(opts: {
  to: string;
  name: string;
  schoolName: string;
  link: string;
  request: {
    name: string;
    forChild: boolean;
    age: number | null;
    slotLabel: string | null;
  };
}): MailMessage {
  const who = opts.request.forChild
    ? `para su hijo o hija${opts.request.age ? ` de ${opts.request.age} años` : ''}`
    : `para entrenar${opts.request.age ? ` (${opts.request.age} años)` : ''}`;
  const slot = opts.request.slotLabel
    ? ` Le acomoda: ${opts.request.slotLabel}.`
    : '';
  const summary = `${opts.request.name} pidió una clase de prueba ${who}.${slot}`;
  return {
    to: opts.to,
    subject: `Nueva solicitud de clase de prueba en ${opts.schoolName}`,
    html: layout({
      title: `Hola, ${escapeHtml(opts.name)}`,
      paragraphs: [
        `${escapeHtml(summary)}`,
        'Su correo o teléfono está en la página pública de tu escuela, en Dojirapp. Respóndele desde ahí.',
      ],
      cta: 'Ver la solicitud',
      link: opts.link,
      footer: `Recibes este correo porque eres profesor de ${escapeHtml(opts.schoolName)} y su página pública recibe solicitudes. Puedes cerrarlas en la misma página.`,
    }),
    text: [
      `Hola, ${opts.name}`,
      '',
      summary,
      '',
      `Ver la solicitud: ${opts.link}`,
    ].join('\n'),
  };
}

export function oikkaAffiliationEmail(opts: {
  to: string;
  request: {
    instructorName: string;
    email: string;
    phone?: string;
    schoolName: string;
    city: string;
    region: string;
    martialArt: string;
    style: string;
    rank: string;
    teachingExperience?: string;
    currentOrganization?: string;
    publicLink?: string;
    motivation?: string;
  };
}): MailMessage {
  const r = opts.request;
  const fields: [string, string][] = [
    ['Instructor/a', r.instructorName],
    ['Escuela', r.schoolName],
    ['Correo', r.email],
    ['Teléfono', r.phone || 'No informado'],
    ['Ciudad y región', `${r.city}, ${r.region}`],
    ['Arte marcial', r.martialArt],
    ['Estilo', r.style],
    ['Grado', r.rank],
    ['Experiencia docente', r.teachingExperience || 'No informada'],
    ['Organización actual', r.currentOrganization || 'No informada'],
    ['Enlace público', r.publicLink || 'No informado'],
    ['Motivación', r.motivation || 'No informada'],
  ];
  const html = fields
    .map(
      ([label, value]) =>
        `<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>`,
    )
    .join('');
  const text = fields.map(([label, value]) => `${label}: ${value}`).join('\n');
  const safeSchoolName = r.schoolName.replace(/[\r\n\t]+/g, ' ').slice(0, 140);
  return {
    to: opts.to,
    replyTo: r.email,
    subject: `Solicitud de afiliación OIKKA Chile · ${safeSchoolName}`,
    html: `<!doctype html><html lang="es"><body style="font-family:Arial,Helvetica,sans-serif;color:#211d18"><h1>Solicitud de afiliación a OIKKA Chile</h1>${html}<p>La solicitud se derivó desde el Mantenedor de Dojirapp para su evaluación.</p></body></html>`,
    text: `Nueva solicitud de afiliación a OIKKA Chile\n\n${text}\n\nDerivada desde el Mantenedor de Dojirapp.`,
  };
}

export function addedToTeamEmail(opts: {
  to: string;
  name: string;
  schoolName: string;
  link: string;
}): MailMessage {
  const name = escapeHtml(opts.name);
  const school = escapeHtml(opts.schoolName);
  return {
    to: opts.to,
    subject: `${opts.schoolName} te sumó como instructor/a`,
    html: layout({
      title: `Hola, ${name}`,
      paragraphs: [
        `<strong>${school}</strong> te sumó a su equipo en Dojirapp. Entra con tu cuenta de siempre: la escuela ya aparece en tu panel.`,
      ],
      cta: 'Ir a la escuela',
      link: opts.link,
      footer: `Recibes este correo porque ${school} te agregó como instructor/a. Si no corresponde, pídele a la escuela que te quite o escríbenos.`,
    }),
    text: [
      `Hola, ${opts.name}`,
      '',
      `${opts.schoolName} te sumó a su equipo en Dojirapp. Entra con tu cuenta de siempre:`,
      opts.link,
      '',
      'Si no corresponde, pídele a la escuela que te quite o escríbenos a contacto@dojirapp.cl.',
    ].join('\n'),
  };
}

export function enrollmentEmail(opts: {
  to: string;
  schoolName: string;
  childName: string;
  link: string;
}): MailMessage {
  return {
    to: opts.to,
    subject: `Confirma la inscripción en ${opts.schoolName}`,
    html: layout({
      title: 'Confirma tu solicitud',
      paragraphs: [
        `Recibimos una solicitud de inscripción de <strong>${escapeHtml(opts.childName)}</strong> en <strong>${escapeHtml(opts.schoolName)}</strong>.`,
        'Revisa los datos y las autorizaciones antes de confirmar. El enlace vence en 48 horas. La escuela revisará la solicitud después de tu confirmación.',
      ],
      cta: 'Revisar y confirmar',
      link: opts.link,
      footer:
        'Si no solicitaste esta inscripción, ignora este correo. No se activará una matrícula sin confirmación y aprobación de la escuela.',
    }),
    text: `Solicitud de inscripción de ${opts.childName} en ${opts.schoolName}. Revisa y confirma las autorizaciones: ${opts.link}\nEl enlace vence en 48 horas. Si no corresponde, ignora este correo.`,
  };
}
export function enrollmentReviewedEmail(opts: {
  to: string;
  schoolName: string;
  text: string;
  link: string;
}): MailMessage {
  return {
    to: opts.to,
    subject: `Inscripción · ${opts.schoolName}`,
    html: layout({
      title: escapeHtml(opts.schoolName),
      paragraphs: [escapeHtml(opts.text)],
      cta: 'Ir a Dojirapp',
      link: opts.link,
      footer: 'Aviso de inscripción de la escuela.',
    }),
    text: `${opts.schoolName}\n${opts.text}\n${opts.link}`,
  };
}
