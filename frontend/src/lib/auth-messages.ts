// Mensajes compartidos entre el servidor y los componentes de autenticación (módulo neutro, sin lib/server).
export const SERVICE_UNAVAILABLE_MESSAGE = 'No pudimos conectar con el servicio de acceso. Inténtalo de nuevo.';

// Recuperación de contraseña (T-221, SPEC identity §14).
export const MSG_RECOVERY_SENT =
  'Si el correo corresponde a una cuenta Valmont, te enviamos un enlace para elegir una nueva contraseña. Revisa tu bandeja de entrada y la de spam.';
export const MSG_RECOVERY_LINK_INVALID =
  'El enlace no es válido o ya caducó. Pide uno nuevo y ábrelo en el mismo navegador donde lo pediste.';
export const MSG_SAME_PASSWORD =
  'Elige una contraseña distinta de la anterior';
export const MSG_PASSWORD_UPDATED = 'Tu contraseña se actualizó. Cerramos tus otras sesiones abiertas.';
