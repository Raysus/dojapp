# Historial y conciliación bancaria

## Importación histórica

En **Importar historial**, el profesor responsable carga Excel `.xlsx` o CSV,
con un máximo de 500 filas y 5 MB. Se descarga una plantilla distinta para
asistencia o pagos ya recibidos. La identificación se realiza por RUT, correo o
ID del alumno actualmente matriculado en esa escuela; cuando se incluyen varios
identificadores deben corresponder al mismo alumno. No se crean cuentas ni se
matricula a alguien a través de esta importación.

La asistencia necesita una fecha válida no futura y un estado explícito. El ID
de clase es opcional: vacío indica lista del día. Las clases indicadas deben ser
de la escuela y corresponder al día semanal; no se admiten sesiones suspendidas.
Una asistencia distinta ya guardada se informa para revisión y nunca se sobrescribe.

Los pagos históricos necesitan fecha no futura, referencia única, concepto y monto
entero positivo en CLP. Las mensualidades incluyen período YYYY-MM. Una deuda o un
pago semejante se revisa antes de importar; la importación no liquida una deuda
existente. Puede vincular un registro existente cuando coincide exactamente.
No crea checkouts, no consulta proveedores y no aplica una comisión a estos pagos.

La vista previa no escribe datos. El profesor revisa todas las filas y confirma
explícitamente. El servidor vuelve a validar los permisos, datos y calendario
antes de guardar; un conflicto revierte el lote completo. Una fila ya importada
no vuelve a crear asistencia ni ingresos. Una referencia repetida con contenido
distinto se rechaza para evitar sustituir el historial.

## Cartolas y conciliación

En **Conciliación bancaria**, se utiliza una cartola adaptada a las columnas
Fecha, Referencia y Abono, con Cargo o Tipo cuando corresponde. Se reconocen solo
abonos positivos enteros en CLP; los cargos se omiten. Las fechas numéricas de
Excel se reconocen según el calendario 1900/1904 del archivo. En CSV deben usar texto YYYY-MM-DD o DD/MM/YYYY. Las referencias deben
conservarse como texto. No se acepta una columna Monto que no distinga abonos y
cargos.

La vista previa muestra hasta 500 cobros pendientes de la escuela. El importe
coincidente es una sugerencia: no se selecciona ni concilia automáticamente.
El profesor elige un cobro por cada abono, verifica la correspondencia y confirma.
Cada abono liquida un único cobro del mismo importe; no combina varios abonos ni
distribuye un abono entre hermanos. Esas operaciones conservan su flujo de
Pagos por familia.

La confirmación bloquea la escuela y los movimientos seleccionados, verifica
importe, moneda, versión y estado, y conserva los controles financieros existentes:
rechaza cargos con abonos/descuentos familiares, partes de otro cobro, mandatos
automáticos activos o pendientes y pagos en línea aprobados o por conciliar.
No concilia contra otra escuela ni vuelve a utilizar una referencia ya registrada.
Un fallo revierte todo el lote. No conecta una cuenta bancaria, mueve fondos ni
afirma haber verificado el origen real de la transferencia.

## Acceso e historial

Solo el profesor responsable puede previsualizar o confirmar archivos. Las
funciones vigentes de auditor o coordinador pueden consultar el historial de
lotes de sus escuelas mediante el permiso de reportes; esa consulta no incluye
los archivos ni las filas originales. El historial muestra los últimos 50 lotes,
su tipo, fecha y cantidad de registros.

Las vistas previas están firmadas, duran 15 minutos y se vinculan a la cuenta,
escuela, operación y contenido exacto. Cambiar el archivo exige otra revisión.
Se conserva el lote, las huellas criptográficas de identidad/contenido, el ID de
los registros afectados y la auditoría de quién confirmó. No se almacena la
cartola original. La pérdida de conexión deshabilita la confirmación y conserva
la selección solo mientras siga abierta la página.
