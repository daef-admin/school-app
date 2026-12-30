import { createClient } from "@supabase/supabase-js";

// Esta clave es pública por diseño: por sí sola no da acceso a ningún dato.
// La clave secreta (secret / service_role) nunca debe aparecer aquí.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const clave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabase = url && clave ? createClient(url, clave) : null;
