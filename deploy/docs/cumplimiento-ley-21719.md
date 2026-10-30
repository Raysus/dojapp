# Cumplimiento Ley 21.719 — Dozai / Dojirapp / sitios

Documento operativo (Registro de Actividades de Tratamiento y checklist).
No sustituye asesoría legal. Actualizado: 2026-10-04.

## Responsables

| Tratamiento | Responsable | Contacto privacidad |
|---|---|---|
| Plataforma Dojirapp (cuentas, planes, pedidos, ARCO) | Raúl Antonio Gutiérrez Elgueta (persona natural), RUT **18.194.675-K** | `privacidad@dojirapp.cl` (o `VITE_PRIVACY_EMAIL`) |
| Datos de alumnos/asistencia/caja en un dojo | El dojo / sensei usuario | El correo del dojo; operador actúa como **encargado** |
| Sitio Isshin Akira Temuco | Dojo Isshin Akira | `senseialvear@gmail.com` |
| Sitio OIKKA Chile | OIKKA Chile | `senseialvear@gmail.com` |

Responsable de plataforma: **Raúl Antonio Gutiérrez Elgueta**, persona natural, RUT **18.194.675-K**. Domicilio: completar cuando se formalice.

## Registro de actividades (RAT) — resumen

| # | Actividad | Categorías | Titulares | Finalidad | Base | Conservación | Destinatarios |
|---|---|---|---|---|---|---|---|
| 1 | Cuentas Dojirapp | Identificación, credenciales; si el sensei creó su escuela en `/crear-escuela`: fecha y versión de los términos aceptados (`termsAcceptedAt`, `termsVersion`) y del acuerdo con la escuela | Usuarios | Prestación del servicio; acreditar la aceptación de términos y del acuerdo de encargo | Contrato | Vida útil + 24 meses | Hosting VPS; Resend (correo de bienvenida) |
| 2 | Asistencia / grados / examen | Identificación, progreso | Alumnos (posible menores) | Gestión del dojo | Contrato + autorización tutor | Mientras el dojo use el servicio + 24 meses | Hosting; staff del dojo |
| 2b | RUT del alumno | Identificación (RUT, único por cuenta) | Alumnos (posible menores) | Identificar a la persona sin duplicar cuentas; inscripciones a examen, torneo o federación; cobros del dojo | Contrato + autorización tutor | Vida útil de la cuenta + 24 meses | Hosting; staff de los dojos donde está inscrito; titular |
| 3 | Caja (ledger) | Datos económicos del dojo | Sensei / referencias en notas | Contabilidad interna | Contrato / interés legítimo | Según necesidad del dojo + 24 meses | Hosting; staff autorizado |
| 4 | Leads de planes | Nombre, email, dojo | Prospectos | Contacto comercial | Consentimiento | 24 meses (purge `POST /privacy/retention/purge`) | Operador |
| 5 | Solicitudes ARCO | Nombre, email, detalle | Titulares | Atender derechos | Obligación legal / consentimiento | Resueltas: 24 meses; abiertas: hasta resolver | Operador / Agencia si aplica |
| 6 | CMS OIKKA/Isshin | Email admin | Operadores | Publicar noticias | Contrato | Mientras haya cuenta | Hosting |
| 7 | Consultas WhatsApp/mail | Contacto | Interesados | Responder consultas | Consentimiento / precontrato | Hasta 24 meses | Canal de mensajería |
| 7b | Afiliación de escuelas a OIKKA Chile | Nombre y contacto del instructor; escuela, ciudad/región, arte, estilo, grado y antecedentes entregados | Instructores postulantes | Revisar y responder una solicitud de afiliación | Solicitud del titular + consentimiento informado | 180 días; eliminación automática | Administradores OIKKA; representante elegido (Sensei Carlos Alvear o Sensei Chase) por correo vía Resend |
| 8 | Analítica web (si se acepta) | Navegación | Visitantes | Mejora del sitio | Consentimiento | Según proveedor / local | Google (si GA activo) |
| 9 | Sesiones (refresh tokens) | Identificador de sesión | Usuarios | Autenticación | Contrato | Hasta expiración / revocación (purge limpia vencidos) | Hosting |
| 9b | Invitaciones y enlaces de contraseña | Nombre, email, token de un solo uso (solo hash en BD) | Usuarios | Activar cuenta / recuperar acceso | Contrato | Tokens: vencen en 1 h–7 días; purge borra usados/vencidos tras 7 días | Resend (EE.UU., envío transaccional) |
| 10 | Portabilidad / export | Copia de datos del titular | Usuario autenticado | Ejercicio de derechos | Obligación legal | Entrega puntual al titular | Titular (JSON) |
| 11 | Autorizaciones del alumno (imagen, video, avisos, torneos, riesgos) | Decisión sí/no, fecha, versión, nombre del tutor/a | Alumnos (posible menores) y tutores | Acreditar consentimiento del dojo | Consentimiento (dojo responsable) | Mientras exista la membresía + 24 meses (prueba) | Staff del dojo; hosting |
| 12 | Registro de accesos web (Caddy) | IP, fecha, URL (sin tokens ni Referer), navegador, país | Visitantes de los 3 sitios | Seguridad, detección de abusos, diagnóstico | Interés legítimo | 30 días (rotación automática) | Hosting; Cloudflare (proxy) |
| 13 | Respaldo cifrado de la BD | Copia de todos los datos de Dojirapp (cifrada AES-256) | Todos los titulares de Dojirapp | Continuidad y recuperación ante incidentes | Interés legítimo / obligación de seguridad | Servidor: 60 días; correo del responsable: hasta 12 meses | Hosting; Google (Gmail, solo archivo cifrado); Resend (envío) |
| 14 | Visitas a la demo (`DemoLead`) | Nombre, email, escuela (opcional), rol elegido, n.º de visitas, fecha | Prospectos | Saber quién visita la demo; contacto comercial solo con casilla aparte (`contactOk`) | Consentimiento (casilla obligatoria para entrar; correos comerciales: casilla opcional) | 12 meses desde la última visita (purge automático) | Operador |
| 15 | Pago del plan (`BillingCheckout`, `BillingCharge`, `DojoSubscription`) | Correo de la cuenta de Mercado Pago, plan, monto, fecha y estado de cada cobro (sin datos de tarjeta) | Sensei / profesor que paga | Cobrar el plan de Dojirapp y activar o bajar el plan | Contrato | Mientras la escuela use el servicio + 24 meses | Hosting; Mercado Pago (procesa el cobro como responsable de los datos de pago) |
| 16 | Mensualidades pagadas en línea (`FeeCheckout`, `DojoPaymentAccount`) | Mensualidad pagada, quién inició el pago, monto y resultado (sin datos de tarjeta); token de la cuenta de Mercado Pago de la escuela, cifrado AES-256-GCM | Alumnos (posible menores), apoderados y escuela | Que la familia pague la mensualidad y quede pagada en la Caja | Contrato (Dojirapp como encargado de la escuela) | Pagos: mientras exista la mensualidad; token: hasta que la escuela desconecte | Hosting; Mercado Pago (procesa el pago por cuenta de la escuela; recibe correo de quien paga, nombre del alumno, mes y monto) |

## Canales ARCO

- Dojirapp: formulario en `/privacy#derechos` → `POST /privacy/requests` (admin lista en API).
- Portabilidad en cuenta: `GET /users/me/export` + botón en **Mi cuenta**.
- Correo: contacto de privacidad arriba.
- Plazo interno objetivo: **30 días corridos**.

## Retención automatizable

- Admin: `POST /privacy/retention/purge` (borra leads >24m, visitas a la demo sin volver >12m, ARCO resueltas >24m, tokens vencidos/revocados).
- Automática: 5 min después de arrancar la API y luego cada 7 días (`PRIVACY_RETENTION_INTERVAL_HOURS`, 0 = apagada).
- Cuentas activas y ARCO abiertas **no** se borran automáticamente (requieren ARCO o baja manual).

## Checklist despliegue / proceso

### Hecho en software / infra

- [x] Migración `PrivacyRequest` (código + deploy).
- [x] Políticas `/privacy`, `/terminos`, `/cookies` + canal ARCO.
- [x] Export / portabilidad (`/users/me/export` + UI cuenta).
- [x] Purge de retención (API + opcional boot).
- [x] Aviso/confirmación tutor al alta de alumno (UI sensei).
- [x] HTTPS Dojirapp en `dojirapp.cl` (Cloudflare Full/strict + Origin CA).
- [x] Banner de cookies / gate GA en OIKKA e Isshin.
- [x] Plantillas: brecha, acuerdo dojo, encargado hosting, protocolo menores (esta carpeta).
- [x] Aceptación electrónica sensei/admin: `/acuerdo-dojo` + gate en app (versión `2026-09-30`, incluye Resend y Google como custodio de respaldos cifrados).
- [x] RUT del responsable de plataforma en políticas/docs: 18.194.675-K.
- [x] Nombre civil del responsable: Raúl Antonio Gutiérrez Elgueta.
- [x] Registro de accesos con retención de 30 días y tokens de enlaces redactados.
- [x] Respaldo semanal cifrado de la BD.
- [x] Límite de intentos de login (API Dojirapp y admin OIKKA/Isshin).
- [x] Verificación en dos pasos (TOTP) opcional en Dojirapp: secreto cifrado AES-256-GCM, códigos de recuperación solo como hash.
- [x] Demo con registro previo: consentimiento obligatorio para entrar y casilla aparte para correos comerciales.

### Pendiente humano / legal (no automatizable aquí)

- [ ] Domicilio legal en políticas (cuando lo tengas formalizado).
- [ ] Firmar DPA / contrato de encargado con hosting y backups.
- [ ] Capacitación breve a senseis (protocolo menores); el acuerdo en app ya se exige al entrar.
- [ ] Designar DPD solo si la ley o el volumen lo exige (ver nota abajo).
- [ ] Revisión por abogado/a chilena antes de dic 2026.

## ¿Qué es un DPD?

**DPD** = **Delegado de Protección de Datos** (en Europa, DPO). Es una persona u organismo que asesora y supervisa el cumplimiento en protección de datos, y puede ser el canal con la Agencia.

En Chile (Ley 21.719) **no todo responsable debe nombrar uno**. Suele exigirse o recomendarse cuando el tratamiento es a gran escala, incluye datos sensibles de forma habitual, o lo determine la Agencia / tu abogado. Para un SaaS chico de dojos operado por persona natural, **lo habitual es no necesitar DPD ahora**; el contacto de privacidad (`privacidad@dojirapp.cl`) cubre el canal ARCO. Confírmalo con asesoría antes de 2026 si creces o tratas datos sensibles.

## Documentos en esta carpeta

| Archivo | Uso |
|---|---|
| `cumplimiento-ley-21719.md` | RAT + checklist (este archivo) |
| `procedimiento-brecha.md` | Incidente de seguridad |
| `acuerdo-dojo-encargado.md` | Dojo responsable / Dojirapp encargado |
| `contrato-encargado-hosting.md` | Cláusulas con VPS/backup |
| `protocolo-menores.md` | Guía sensei |

## Incidente de seguridad (mínimo)

Ver detalle en `procedimiento-brecha.md`. Resumen: detectar → contener → evaluar → notificar → post-mortem.
