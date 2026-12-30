# Liahona Academy: sistema escolar

Aplicación web de Liahona Academy (DAEF). Primera pantalla: **Toma de Asistencia**.

| Carpeta | Qué contiene |
|---|---|
| `app/` | La página, el formato general y los estilos |
| `components/` | Las piezas de la pantalla: ingreso, asistencia y aviso de "Guardando" |
| `lib/` | La comunicación con la base de datos |
| `public/` | Imágenes |
| `supabase/migrations/` | Las instrucciones que construyen la base de datos, en orden |

## Reglas
- Nunca se guardan contraseñas ni claves aquí. Los nombres están en `.env.example`; los valores, en Vercel.
- Ningún dato real de estudiantes entra en este repositorio.
- La base de datos decide qué puede ver y cambiar cada persona. La pantalla no sustituye esas reglas.
