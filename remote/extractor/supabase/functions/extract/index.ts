import { createExtractHandler } from "./handler.ts";

const secret = Deno.env.get("EXTRACTOR_SECRET") ?? "";
if (secret.length < 32) throw new Error("EXTRACTOR_SECRET debe tener al menos 32 caracteres");

Deno.serve(createExtractHandler(secret));
