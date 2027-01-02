import { llamar } from "@/lib/asistencia";

// El handbook: capítulos en el orden de las tarjetas, temas en el orden de las pastillas, y tareas paso a paso.
// Las marcas de cada persona se guardan por "tarea/número": el id de una tarea no cambia aunque cambie su título.
export type Tarea = { id: string; titulo: string; pasos?: string[]; puntos?: string[]; tabla?: string[][]; nota?: string };
export type Tema = { id: string; nombre: string; intro: string; vista?: string; tareas: Tarea[] };
export type Capitulo = { nombre: string; temas: Tema[] };

export const verMarcas = () => llamar<string[]>("handbook_marks");
export const marcarPasos = (pasos: string[] | null, hecho: boolean) => llamar<void>("mark_handbook", { p_steps: pasos, p_done: hecho });
export const pasosDe = (t: Tarea) => (t.pasos ?? []).map((_, i) => `${t.id}/${i + 1}`);

// El tema que explica cada pantalla.
const TEMAS: Record<string, string> = { Inicio: "antes-de-empezar", "Mis estudiantes": "maestros", "Progreso curricular": "progreso-curricular" };
export const temaDe = (pantalla: string) => TEMAS[pantalla] ?? pantalla.toLowerCase();

export const CAPITULOS: Capitulo[] = [
  { nombre: "Antes de empezar", temas: [
    { id: "antes-de-empezar", nombre: "Antes de empezar", vista: "inicio", intro: "Cada tarea está aquí en pocos pasos. Si te interrumpen, vuelves y sabes dónde quedaste.", tareas: [
      { id: "antes-de-empezar/usar", titulo: "Usar este handbook",
        puntos: [
          "Abre la tarea que necesitas y haz los pasos en orden. Toca cada uno cuando lo termines.",
          "Para repetir la tarea otro día, presiona **Empezar de nuevo** y queda en blanco.",
          "Tus marcas son solo tuyas. Se guardan en tu cuenta, tus compañeros no las ven y te siguen a otra computadora o a tu celular.",
        ] },
      { id: "antes-de-empezar/entrar-al-sistema", titulo: "Entrar al sistema",
        pasos: [
          "Abre **app.daeducationfund.org** en la computadora o en el celular.",
          "Escribe tu **correo** y tu **contraseña**.",
          "Presiona **Entrar**. Al terminar, presiona **Salir**, sobre todo si otra persona usa el mismo equipo.",
        ] },
      { id: "antes-de-empezar/moverte-por-el-sistema", titulo: "Moverte por el sistema",
        puntos: [
          "**Inicio** muestra las tarjetas: Estudiantes, Pedagogía, Recursos Humanos y Administración.",
          "Cada tarjeta tiene sus pastillas. Toca una y se abre esa pantalla.",
          "El menú de arriba te lleva a los mismos lugares desde cualquier pantalla.",
        ] },
      { id: "antes-de-empezar/lo-que-dicen-los-colores", titulo: "Lo que dicen los colores",
        tabla: [
          ["Color", "Qué significa"],
          ["Amarillo", "Hay algo pendiente. Tócalo y te lleva directo."],
          ["Verde", "Está hecho, o es lo que estás señalando con el cursor."],
          ["Azul oscuro", "Es lo que tienes abierto o escogido."],
        ] },
      { id: "antes-de-empezar/quien-ve-que", titulo: "Quién ve qué",
        tabla: [
          ["Persona", "Lo que ve"],
          ["Administración", "Las cuatro tarjetas completas de su escuela"],
          ["Maestros", "Asistencia, Progreso curricular, Mis estudiantes, Reportes y Calendario, solo de sus clases"],
          ["Entrevistadores de DAEF", "Las personas que les refirieron para una segunda entrevista"],
        ] },
      { id: "antes-de-empezar/tres-reglas-para-todos", titulo: "Tres reglas para todos",
        puntos: [
          "Tu cuenta es solo tuya. No compartas tu contraseña ni la escribas en mensajes.",
          "Lo que ves de un estudiante es privado. No lo publiques ni le tomes fotos a la pantalla.",
          "Si te equivocas, corrígelo en el sistema. Los pagos y las faltas se anulan con su motivo, nunca se borran.",
        ] },
    ] },
  ] },
  { nombre: "Estudiantes", temas: [
    { id: "expedientes", nombre: "Expedientes", vista: "expedientes", intro: "Todo sobre un estudiante, en un solo lugar: sus clases, pagos, asistencia, familia, notas, conducta e historial.", tareas: [
      { id: "expedientes/encontrar-a-un-estudiante", titulo: "Encontrar a un estudiante",
        pasos: [
          "Entra a **Estudiantes**, **Expedientes**.",
          "Escribe su nombre o su código, por ejemplo POP-012.",
          "Presiona **Ver expediente**.",
        ],
        nota: "La pestaña **Piden atención** reúne a quienes deben dos meses o más, o están suspendidos por pago." },
      { id: "expedientes/corregir-sus-datos", titulo: "Corregir sus datos",
        pasos: [
          "En su expediente, presiona **Corregir datos**.",
          "Cambia solo lo necesario y guarda.",
        ] },
      { id: "expedientes/agregar-una-nota-o-un-acuerdo", titulo: "Agregar una nota o un acuerdo",
        pasos: [
          "En **Notas y acuerdos**, presiona **Agregar nota**.",
          "Escoge de qué es y quién la ve: solo la administración, o también sus maestros.",
          "Escribe la nota y presiona **Guardar nota**.",
        ] },
      { id: "expedientes/prepararte-para-hablar-con-la-familia", titulo: "Prepararte para hablar con la familia",
        pasos: [
          "Presiona **Hoja para reuniones**.",
          "Presiona **Imprimir o guardar PDF**.",
        ] },
      { id: "expedientes/registrar-una-falta-de-conducta", titulo: "Registrar una falta de conducta",
        pasos: [
          "En **Conducta**, presiona **Registrar falta**.",
          "Escoge la gravedad: leve, grave o gravísima.",
          "Pon la fecha, la norma que incumplió y los hechos, sin opiniones.",
          "Escribe lo que dice el estudiante. Es obligatorio para las medidas más serias.",
          "Escoge la medida y presiona **Guardar falta**.",
        ],
        nota: "Si hay sospecha de abuso o peligro para un menor, primero se protege a la persona y se denuncia ante las autoridades. Este registro no reemplaza la denuncia." },
      { id: "expedientes/suspender-por-retraso-en-pago", titulo: "Suspender por retraso en pago",
        pasos: [
          "Habla primero con la familia. El botón solo aparece cuando debe tres meses completos.",
          "En **Pagos**, presiona **Suspender clases**.",
          "Escribe lo que se habló y confirma con **Suspender clases**.",
        ],
        nota: "Mientras dura, no se le suman meses. Cuando se pone al día, vuelve solo." },
      { id: "expedientes/registrar-que-dejo-la-academia", titulo: "Registrar que dejó la academia",
        pasos: [
          "Presiona **Dejó la academia**.",
          "Escoge si lo decidió la familia o si es una desvinculación por conducta.",
          "Pon la fecha de salida, el último mes que debe pagar y el motivo.",
          "Presiona **Registrar salida y ver constancia**, e imprímela.",
        ],
        nota: "Conserva su código y su historial. La constancia nunca menciona deudas." },
    ] },
    { id: "admisiones", nombre: "Admisiones", vista: "admisiones", intro: "De la solicitud que llena la familia hasta el estudiante con su código.", tareas: [
      { id: "admisiones/recibir-solicitudes", titulo: "Recibir solicitudes",
        pasos: [
          "Entra a **Estudiantes**, **Admisiones**.",
          "Al final de la pantalla, revisa que el formulario diga **abierto**. Si no, presiona **Abrir formulario**.",
          "Presiona **Copiar enlace** y envíaselo a la familia.",
        ] },
      { id: "admisiones/invitar-a-la-familia", titulo: "Invitar a la familia",
        pasos: [
          "En **Nuevas**, presiona **Ver solicitud** y revisa los datos.",
          "Pon la fecha y la hora de la visita, y presiona **Guardar visita**.",
          "Presiona **Copiar invitación** y envíala por WhatsApp.",
        ] },
      { id: "admisiones/inscribirlo-el-dia-de-la-visita", titulo: "Inscribirlo el día de la visita",
        pasos: [
          "Abre su solicitud en **Por visitarnos**.",
          "Si es nuevo, presiona **Crear estudiante**. Si ya estudió aquí, presiona **Solicitar reingreso** para que conserve su código.",
          "Presiona **Cobrar inscripción**.",
          "Vuelve a su solicitud, en **Inscritos**, y toca el círculo para ponerle su foto.",
          "Presiona **Ir a Clases** y ponlo en su clase.",
        ] },
      { id: "admisiones/si-no-puede-entrar-ahora", titulo: "Si no puede entrar ahora",
        pasos: [
          "Presiona **Dejar en espera** o **No admitir**.",
          "Comunícaselo a la familia.",
          "Escoge cómo se lo dijiste y presiona **Ya se lo comuniqué**.",
        ] },
    ] },
  ] },
  { nombre: "Pedagogía", temas: [
    { id: "clases", nombre: "Clases", vista: "clases", intro: "Los salones de cada tanda, con su maestro y sus estudiantes.", tareas: [
      { id: "clases/crear-una-clase", titulo: "Crear una clase",
        pasos: [
          "Entra a **Pedagogía**, **Clases**, y escoge la tanda.",
          "Toca un salón que diga **Libre**, o presiona **Crear clase**.",
          "Escoge el nivel, el maestro, el salón y la fecha de inicio. Lo que ya está ocupado a esa hora no se puede escoger.",
          "Presiona **Crear y escoger estudiantes**. El código de la clase se arma solo.",
          "Marca a los estudiantes y presiona **Añadir**.",
        ] },
      { id: "clases/anadir-estudiantes-despues", titulo: "Añadir estudiantes después",
        pasos: [
          "Toca la clase y presiona **Añadir estudiantes**.",
          "Marca a quienes entran. Los más recientes salen primero.",
          "Presiona **Añadir**.",
        ],
        nota: "Si la clase está llena, presiona **Lista de espera**. Cuando se libere un puesto, presiona **Darle el puesto**." },
      { id: "clases/cambiar-a-un-estudiante-de-clase-o-sacarlo", titulo: "Cambiar a un estudiante de clase, o sacarlo",
        pasos: [
          "Abre la clase y, junto a su nombre, presiona **Mover o retirar**.",
          "Para cambiarlo, escoge la otra clase y presiona **Mover**.",
          "Para sacarlo de esta clase, escoge el motivo y presiona **Retirar**.",
        ],
        nota: "Retirar lo saca solo de esa clase. Si deja la academia, regístralo en **Expedientes**." },
      { id: "clases/cerrar-una-clase-que-termino", titulo: "Cerrar una clase que terminó",
        pasos: [
          "Abre la clase y presiona **Cerrar clase**.",
          "Confirma con **Sí, cerrar clase**. No se vuelve a abrir, pero su asistencia se conserva en **Reportes**.",
        ] },
    ] },
    { id: "asistencia", nombre: "Asistencia", vista: "asistencia", intro: "La lista de cada día, en menos de un minuto.", tareas: [
      { id: "asistencia/pasar-lista", titulo: "Pasar lista",
        pasos: [
          "Entra a **Asistencia** y revisa que la clase y la fecha sean las correctas.",
          "Presiona **Marcar todos Presentes**.",
          "Cambia solo a los que no: **Tardanza**, **Aus. Justificada** o **Aus. Injustificada**.",
          "Si quieres, escribe el motivo de la tardanza o de la ausencia justificada.",
          "Presiona **Guardar asistencia**. Está lista cuando sale el ✓ verde.",
        ] },
      { id: "asistencia/corregir-una-lista-guardada", titulo: "Corregir una lista guardada",
        pasos: [
          "Escoge la clase y la fecha.",
          "Cambia lo que haga falta y presiona **Guardar asistencia** otra vez.",
        ] },
      { id: "asistencia/cuando-no-hubo-clase", titulo: "Cuando no hubo clase",
        pasos: [
          "Presiona **Hoy no hubo clase**.",
          "Escoge el motivo y presiona **Guardar cancelación**. Ese día no afecta el porcentaje de nadie.",
        ],
        nota: "Si un estudiante dice **En pausa: que pase por la administración**, pídeselo con discreción." },
    ] },
    { id: "progreso-curricular", nombre: "Progreso curricular", vista: "progreso", intro: "Por dónde va cada clase en su nivel: 36 lecciones y 6 evaluaciones.", tareas: [
      { id: "progreso-curricular/marcar-una-leccion", titulo: "Marcar una lección",
        pasos: [
          "Entra a **Progreso curricular** y abre tu clase.",
          "En la tarjeta **Lo que sigue** o **Van por aquí**, escoge el día en que se dio.",
          "Toca cada fase que diste, de las 7. Si las diste todas, presiona **Marcar la lección completa**.",
        ],
        nota: "Si marcaste una fase por error, tócala de nuevo y confirma." },
      { id: "progreso-curricular/marcar-una-evaluacion", titulo: "Marcar una evaluación",
        pasos: [
          "Cuando salga el aviso amarillo **Toca evaluar**, aplica la evaluación a tu clase.",
          "Pon el día en que se aplicó.",
          "Presiona **Marcar como aplicada**. Queda en verde.",
        ],
        nota: "Hay dos por módulo: la primera cubre sus primeras 6 lecciones, y la segunda, el módulo completo." },
      { id: "progreso-curricular/imprimir-el-avance", titulo: "Imprimir el avance",
        pasos: [
          "Abre la clase y presiona **Hoja de progreso**.",
          "Presiona **Imprimir o guardar PDF**.",
        ] },
    ] },
    { id: "reportes", nombre: "Reportes", vista: "reportes", intro: "La asistencia de una clase, lista para leer, imprimir o presentar.", tareas: [
      { id: "reportes/sacar-un-reporte", titulo: "Sacar un reporte",
        pasos: [
          "Entra a **Reportes** y escoge la clase.",
          "Escoge el periodo: **Un día**, **Esta semana**, **Este mes** o **Elegir fechas**.",
          "Presiona **Imprimir o guardar PDF**. Para una presentación, usa **Imagen para presentación**, que no lleva nombres de estudiantes.",
        ],
        nota: "La tardanza cuenta como asistencia." },
    ] },
  ] },
  { nombre: "Recursos Humanos", temas: [
    { id: "empleados", nombre: "Empleados", vista: "empleados", intro: "La ficha de cada persona del equipo: puesto, datos, preparación, evidencias y notas.", tareas: [
      { id: "empleados/ver-o-corregir-una-ficha", titulo: "Ver o corregir una ficha",
        pasos: [
          "Entra a **Recursos Humanos**, **Empleados**.",
          "Busca por nombre, cargo o código, y presiona **Ver ficha**.",
          "Presiona **Editar**, cambia lo necesario y presiona **Guardar cambios**.",
        ] },
      { id: "empleados/anadir-a-alguien-que-no-envio-solicitud", titulo: "Añadir a alguien que no envió solicitud",
        pasos: [
          "Presiona **Añadir empleado**.",
          "Completa su puesto y marca si da clases.",
          "Escoge su acceso: **Sin cuenta**, **Maestro** o **Administración**.",
          "Presiona **Guardar empleado**.",
          "Toca el círculo para ponerle su foto.",
        ] },
      { id: "empleados/darle-entrada-al-sistema", titulo: "Darle entrada al sistema",
        pasos: [
          "En su ficha, confirma que tenga su correo institucional y su acceso.",
          "Cuando su cuenta esté creada, presiona **Unir su cuenta**.",
        ] },
      { id: "empleados/dar-de-baja", titulo: "Dar de baja",
        pasos: [
          "En su ficha, presiona **Dar de baja**.",
          "Pon el último día y el motivo, y confirma con **Sí, dar de baja**.",
          "Si tenía clases, asígnales otro maestro en **Clases**, con **Editar**.",
        ],
        nota: "Nada se borra. Si regresa, presiona **Reactivar** y conserva su código." },
    ] },
    { id: "solicitudes", nombre: "Solicitudes", vista: "solicitudes", intro: "El camino de quien quiere trabajar con nosotros, desde su solicitud hasta su ficha de empleado.", tareas: [
      { id: "solicitudes/recibir-solicitudes", titulo: "Recibir solicitudes",
        pasos: [
          "Entra a **Recursos Humanos**, **Solicitudes**.",
          "Al final de la pantalla, revisa que el formulario público diga **abierto**.",
          "Presiona **Copiar enlace** y compártelo.",
        ] },
      { id: "solicitudes/del-interes-a-la-contratacion", titulo: "Del interés a la contratación",
        pasos: [
          "En **Por atender**, presiona **Ver solicitud** y lee sus datos y evidencias.",
          "Si te interesa, presiona **Procesar solicitud** y llama a la persona.",
          "Pon la fecha y la hora, y presiona **Guardar cita**.",
          "Después de entrevistarla, escribe cómo te fue y presiona **Guardar nota**.",
          "Escoge a quién se la refieres y presiona **Referir a segunda entrevista**.",
          "Cuando llegue la opinión, decide: **Contratar**, **Dejar en espera** o **No seleccionar**.",
          "Copia el mensaje, envíaselo y presiona **Ya se lo comuniqué**.",
          "Si la contratas, completa su puesto y presiona **Crear empleado**. Sus datos pasan solos.",
        ],
        nota: "El salario se escribe en el contrato laboral, no en el sistema." },
    ] },
    { id: "entrevistas", nombre: "Entrevistas", intro: "Solo la ve quien hace la segunda entrevista.", tareas: [
      { id: "entrevistas/dar-tu-opinion", titulo: "Dar tu opinión",
        pasos: [
          "Entra a **Entrevistas** y presiona **Ver**.",
          "Lee el comentario de la administración y las evidencias.",
          "Pon la fecha, la hora de República Dominicana y el enlace de la videollamada, y presiona **Guardar cita**.",
          "Después de hablar, marca **Ya hice la entrevista**.",
          "Escoge **Sí, contratar** o **No contratar**, escribe por qué y presiona **Enviar mi opinión**.",
        ],
        nota: "La decisión final la comunica la administración de la escuela." },
    ] },
  ] },
  { nombre: "Administración", temas: [
    { id: "cobros", nombre: "Cobros", vista: "cobros", intro: "Pagos, recibos y caja. En Puerto Plata, la inscripción y la mensualidad cuestan RD$300 cada una. Se paga del 1 al 17, y desde el 18 se suman RD$50 de mora.", tareas: [
      { id: "cobros/cobrar-en-efectivo", titulo: "Cobrar en efectivo",
        pasos: [
          "Entra a **Administración**, **Cobros**.",
          "Busca al estudiante y presiona **Cobrar**.",
          "Revisa lo que va a pagar. Si quiere adelantar, presiona **Adelantar** y el mes.",
          "Escoge **Efectivo** y presiona **Cobrar**.",
          "Presiona **Imprimir o guardar PDF** y entrega el recibo.",
        ] },
      { id: "cobros/cobrar-una-transferencia-o-un-deposito", titulo: "Cobrar una transferencia o un depósito",
        pasos: [
          "Confirma en el banco que el dinero entró.",
          "En la cuenta del estudiante, escoge **Transferencia** o **Depósito**.",
          "Pon la fecha del banco. De ella depende la mora.",
          "Presiona **Subir comprobante** y escoge la imagen o el PDF que mandó la familia.",
          "Marca que confirmaste el dinero y presiona **Cobrar**.",
        ] },
      { id: "cobros/anular-un-pago-equivocado", titulo: "Anular un pago equivocado",
        pasos: [
          "En la cuenta del estudiante, presiona **Ver recibo**.",
          "Presiona **Anular este pago**, escribe el motivo y confirma con **Anular pago**.",
        ] },
      { id: "cobros/cuadrar-la-caja-cada-dia", titulo: "Cuadrar la caja cada día",
        pasos: [
          "Abre la pestaña **Cuadre del día**.",
          "Cuenta el efectivo y escribe el total.",
          "Si no cuadra, explica la diferencia.",
          "Presiona **Guardar cuadre**.",
        ] },
      { id: "cobros/entregar-el-dinero", titulo: "Entregar el dinero",
        pasos: [
          "Abre la pestaña **Cierre por fechas** y escoge desde y hasta.",
          "Escribe el efectivo que se entrega y escoge quién lo recibe.",
          "Presiona **Guardar cierre**.",
          "Imprime la hoja, y firman quien entrega y quien recibe.",
        ] },
      { id: "cobros/dar-seguimiento-a-los-atrasados", titulo: "Dar seguimiento a los atrasados",
        tabla: [
          ["Meses completos sin pagar", "Qué se hace"],
          ["1", "Se tolera"],
          ["2", "Se llama a la familia para buscar un acuerdo"],
          ["3", "La administración puede suspender, después de hablar con la familia"],
        ],
        nota: "La pestaña **Atrasados** muestra la lista y el total. Ninguna suspensión es automática." },
    ] },
    { id: "calendario", nombre: "Calendario", vista: "calendario", intro: "Los días sin clases, para que nadie tenga que marcar nada.", tareas: [
      { id: "calendario/anadir-vacaciones-o-un-feriado", titulo: "Añadir vacaciones o un feriado",
        pasos: [
          "Entra a **Administración**, **Calendario**.",
          "Escribe el nombre, por ejemplo Semana Santa.",
          "Pon desde y hasta. Para un solo día, usa la misma fecha en los dos.",
          "Presiona **Añadir al calendario**.",
        ],
        nota: "Si un maestro da clase en esos días, en **Asistencia** presiona **Sí di clase este día, pasar lista**." },
    ] },
  ] },
  { nombre: "Maestros", temas: [
    { id: "maestros", nombre: "Maestros", vista: "maestros", intro: "Tu rutina de cada clase son dos cosas: pasar lista y marcar lo que diste.", tareas: [
      { id: "maestros/en-cada-clase", titulo: "En cada clase",
        pasos: [
          "Entra y abre **Asistencia**. Pasa lista y presiona **Guardar asistencia**.",
          "Al terminar, abre **Progreso curricular** y marca las fases que diste.",
          "Si sale el aviso amarillo, toca evaluar.",
        ] },
      { id: "maestros/ver-como-va-un-estudiante", titulo: "Ver cómo va un estudiante",
        pasos: [
          "Entra a **Mis estudiantes** y presiona **Ver** junto a su nombre.",
          "Ahí están su asistencia en tu clase, sus notas y su contacto de emergencia.",
        ] },
      { id: "maestros/escribir-una-nota", titulo: "Escribir una nota",
        pasos: [
          "En su tarjeta, escribe lo que observaste.",
          "Escoge **Desempeño** o **Conducta** y presiona **Guardar nota**. La ven la administración y sus demás maestros.",
        ] },
      { id: "maestros/en-una-emergencia", titulo: "En una emergencia",
        pasos: [
          "En **Mis estudiantes**, abre al estudiante.",
          "Toca el teléfono que sale en **En caso de emergencia** y se marca desde tu celular.",
        ],
        nota: "Si dice **No autoriza fotos**, no debe salir en ninguna foto ni video." },
    ] },
  ] },
];
