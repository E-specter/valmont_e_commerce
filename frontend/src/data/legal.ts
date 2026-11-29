// Textos legales de DEMOSTRACIÓN (D-041, D-024). No son un texto legal definitivo:
// un abogado debe revisarlos y sustituirlos antes de producción.
export interface LegalSection {
  id: string;
  title: string;
  paragraphs: string[];
}
export interface LegalDoc {
  title: string;
  description: string;
  updated: string; // ISO yyyy-mm-dd
  sections: LegalSection[];
}

export const demoNotice =
  'Texto de demostración: no constituye un documento legal definitivo y será revisado por un abogado antes de la publicación.';

export const privacy: LegalDoc = {
  title: 'Política de privacidad',
  description: 'Cómo Valmont trata tus datos personales conforme a la Ley 29733 (texto de demostración).',
  updated: '2026-11-29',
  sections: [
    {
      id: 'responsable',
      title: 'Responsable del tratamiento',
      paragraphs: [
        'Valmont es responsable del banco de datos donde se almacenan tus datos personales, conforme a la Ley N.º 29733, Ley de Protección de Datos Personales, y su reglamento.',
        'Puedes escribirnos al correo de contacto indicado en la página de Nosotros para cualquier consulta sobre esta política.',
      ],
    },
    {
      id: 'datos',
      title: 'Datos que tratamos y su finalidad',
      paragraphs: [
        'Nombre completo y correo electrónico: crear y gestionar tu cuenta, e identificarte en tus compras.',
        'Fecha de nacimiento: verificar que eres mayor de edad para comprar. No se usa con fines comerciales.',
        'Dirección y datos de entrega: preparar y enviar tus pedidos.',
        'Pagos: el pago es simulado. Solo se trata el nombre del titular y los últimos 4 dígitos de la tarjeta; nunca guardamos el número completo ni el código de seguridad.',
      ],
    },
    {
      id: 'cookies',
      title: 'Cookies',
      paragraphs: [
        'Usamos únicamente cookies de sesión, de tipo httpOnly, necesarias para mantener tu sesión iniciada. No usamos cookies de publicidad.',
      ],
    },
    {
      id: 'asistente-ia',
      title: 'Asistente de IA',
      paragraphs: [
        'Responsable y finalidad: el responsable es el indicado en «Responsable del tratamiento». El asistente, opcional y solo con sesión iniciada, responde tus preguntas sobre nuestros relojes y tus pedidos y te recomienda relojes según tus gustos. Tus gustos no se usan para publicidad ni se venden.',
        'Base legal: tu consentimiento, que nos das al pulsar «Entendido» antes de tu primer mensaje. Sin él no podrás usar el asistente, pero el catálogo, el carrito y el pago funcionan igual. Puedes revocarlo cuando quieras (ver «Tus derechos»).',
        'Encargado y transferencia internacional: para redactar las respuestas usamos OpenRouter, con servidores en Estados Unidos, que dirige cada consulta a modelos de Anthropic alojados por Google Cloud (Vertex AI) o Amazon (Bedrock). Esto es un flujo transfronterizo de tus datos fuera del Perú. Exigimos «cero retención de datos»: solo se usan proveedores que no guardan consultas ni respuestas tras procesarlas y que no las usan para entrenar modelos.',
        'Qué enviamos al modelo y qué no: tus últimos mensajes (hasta 10), tus gustos, el reloj que estás viendo y lo que el asistente consulta en nuestra base de datos: catálogo, tu lista de deseos y, si preguntas por ellos, tus pedidos (número, estado, productos, importes, fechas y, si los hay, distrito, provincia y departamento de entrega, transportista y código de seguimiento). Nunca enviamos tu nombre, correo, teléfono, dirección, fecha de nacimiento, datos de pago, identificadores internos ni tu IP. Lo que escribes sí se envía: no pongas en el chat datos personales, de salud ni de pago.',
        'Qué guardamos y por cuánto tiempo: tus gustos (presupuesto, estilo, uso, materiales, movimiento y diámetro de caja): los que confirmas o rechazas, hasta que los borres o elimines tu cuenta; los que el asistente deduce y no confirmas, 180 días. Tu último chat (hasta 20 mensajes) se guarda 24 horas desde tu último mensaje, luego se elimina automáticamente y no entra en las copias de seguridad. El historial completo (hasta 200 mensajes) vive solo en tu navegador y se borra al cerrar sesión o con «Borrar conversación»; en un equipo compartido, cierra sesión. La constancia de que aceptaste este aviso (versión y fecha) se borra junto con tu cuenta. Tus gustos y esa constancia sí entran en nuestras copias de seguridad. Nuestros registros técnicos no guardan el contenido de tus mensajes.',
        'Qué conserva OpenRouter: según su documentación, OpenRouter guarda metadatos de cada consulta (como tokens y tiempo de respuesta), no su contenido, y clasifica de forma anónima una pequeña muestra de consultas sin asociarla a ninguna cuenta. Además examina todas las consultas, incluidas las de cero retención, para detectar material de abuso sexual infantil: lo señalado puede conservarse para revisión humana, denuncia y cuando la ley lo exija.',
        'Perfil de gustos y decisiones: con tus gustos el asistente elabora un perfil que solo sirve para elegir y explicar qué relojes te sugiere. No decide precios, stock, disponibilidad ni el estado de tus pedidos, que salen siempre de nuestra base de datos, ni puede comprar, cancelar o modificar nada. No deduce datos sensibles (salud, religión, origen, orientación, opinión política, edad, género o estado civil) ni datos de otras personas.',
        'Tus derechos sobre el asistente: en «Mis gustos» puedes ver, confirmar, corregir, quitar, borrar y exportar tus gustos, y puedes borrar la conversación cuando quieras. Para ejercer gratis tus derechos de información, acceso, portabilidad, rectificación, cancelación, oposición y tratamiento objetivo, o revocar tu consentimiento, escribe al correo de contacto indicado en la página de Nosotros. Respondemos en un máximo de días hábiles desde el día siguiente a tu solicitud: 8 para información, 20 para acceso y portabilidad, 10 para rectificación, cancelación u oposición; salvo el de información, podemos ampliarlos una vez por igual plazo si lo justificamos. Si no respondemos o la respuesta no te satisface, puedes acudir a la Autoridad Nacional de Protección de Datos Personales.',
        'Versión: aviso del asistente, versión 2, del 29 de noviembre de 2026. Si cambia, te pediremos aceptarlo de nuevo antes de usar el asistente.',
      ],
    },
    {
      id: 'derechos',
      title: 'Tus derechos',
      paragraphs: [
        'Puedes ejercer tus derechos de acceso, rectificación, cancelación y oposición (ARCO) en cualquier momento, escribiendo a nuestro correo de contacto. Responderemos dentro de los plazos que fija la ley.',
      ],
    },
    {
      id: 'plazo',
      title: 'Plazo de conservación',
      paragraphs: [
        'Conservamos tus datos mientras mantengas tu cuenta y, después, durante el tiempo que exijan las obligaciones legales aplicables. Luego se eliminan o se anonimizan.',
      ],
    },
  ],
};

export const terms: LegalDoc = {
  title: 'Términos y condiciones',
  description: 'Condiciones de uso de la tienda en línea de Valmont (texto de demostración).',
  updated: '2026-10-01',
  sections: [
    {
      id: 'uso',
      title: 'Uso del sitio',
      paragraphs: [
        'Al crear una cuenta o comprar aceptas estos términos. Debes ser mayor de edad para registrarte y comprar.',
        'Eres responsable de la confidencialidad de tus credenciales y de la actividad de tu cuenta.',
      ],
    },
    {
      id: 'precios',
      title: 'Precios, disponibilidad y pedidos',
      paragraphs: [
        'Los precios y la disponibilidad que ves son los vigentes en el momento de la consulta y los confirma siempre el servidor al realizar el pedido. Si una pieza deja de estar disponible, te lo indicaremos antes de cobrar.',
      ],
    },
    {
      id: 'pagos',
      title: 'Pagos simulados',
      paragraphs: [
        'Esta tienda es una demostración: los pagos son simulados y no se realiza ningún cargo real. Solo se conservan los últimos 4 dígitos de la tarjeta.',
      ],
    },
    {
      id: 'cambios',
      title: 'Cambios en estos términos',
      paragraphs: ['Podemos actualizar estos términos; la fecha de la última versión figura al inicio de la página.'],
    },
  ],
};
