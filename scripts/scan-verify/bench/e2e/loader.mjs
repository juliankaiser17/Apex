// ESM resolve hook for the e2e harness: @supabase/supabase-js resolves to the bench stub. Nothing else changes.
const STUB = new URL('./supabase-stub.mjs', import.meta.url).href;

export async function resolve(specifier, context, next) {
  if (specifier === '@supabase/supabase-js') return { url: STUB, shortCircuit: true };
  return next(specifier, context);
}
