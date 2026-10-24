# Acreditación de profesores e instructores

## Registro del grado

En **Mi cuenta → Antecedentes profesionales**, profesores e instructores pueden declarar su grado, arte marcial o estilo y entidad que lo otorga. Primero se guardan esos datos y luego se adjunta un certificado o imagen en PDF, JPG o PNG, de hasta 3 MB.

Adjuntar un archivo deja el registro **Pendiente de revisión**. No acredita automáticamente el grado ni modifica los permisos de la cuenta o los grados de los alumnos. Los comprobantes son privados: únicamente su titular y los administradores de Dojirapp pueden descargarlos. La descarga exige una sesión vigente y no genera un enlace público.

## Revisión administrativa

En **Administración → Acreditaciones de profesores**, el administrador filtra los registros, consulta sus antecedentes y descarga el comprobante. Puede **Verificar grado** o **Solicitar corrección**, siempre con una observación de al menos 3 caracteres después de normalizar espacios. El titular no puede revisar su propia acreditación.

Los estados son:

- **Sin comprobante** (`DECLARED`): grado declarado sin archivo; la revisión aún no está habilitada.
- **Pendiente de revisión** (`PENDING`): archivo adjunto y pendiente de revisión administrativa.
- **Grado verificado** (`VERIFIED`): revisión registrada por otro administrador.
- **Requiere corrección** (`REUPLOAD`): el profesor debe consultar las observaciones y corregir sus antecedentes.

Cambiar el grado, estilo o entidad otorgante, o reemplazar el comprobante, inicia una nueva revisión y elimina la decisión anterior del registro vigente. Retirar el comprobante devuelve el estado a **Sin comprobante**. El historial interno conserva los eventos de registro, carga, retiro y revisión. Las operaciones comprueban la versión vigente para evitar sobrescribir cambios realizados desde otra sesión.

## Instalación y privacidad

La migración aditiva `20261103120000_instructor_credentials` crea el registro de acreditación y su historial. No modifica acreditaciones ni datos previos de alumnos. El archivo se almacena en la base de datos y se excluye de consultas generales y exportaciones JSON; la exportación de los datos del titular incluye sus metadatos y la última revisión, y el archivo se descarga desde su cuenta.

Las cuentas de demostración mantienen el modo de solo lectura. La acreditación no habilita acceso adicional a las funciones de profesores, instructores o administradores.
