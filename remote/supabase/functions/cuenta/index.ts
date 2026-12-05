// Edge Function `cuenta`. verify_jwt = false: la verificación (y el rechazo de tokens OAuth) se hace aquí.

import { bearer, verifyCaller } from "../_shared/auth.ts";
import { LIMITS, webUrl } from "../_shared/config.ts";
import { keyringFromEnv } from "../_shared/crypto.ts";
import { AlreadyLinkedElsewhere, deleteAccount, deleteLink, getLinkInfo, rateHit, saveLink } from "../_shared/db.ts";
import { createCuentaHandler, type IdentityCheck } from "../_shared/cuenta_handler.ts";

const ring = keyringFromEnv();
const identity = (Deno.env.get("EGELA_IDENTITY_CHECK") ?? "estricto") as IdentityCheck;

const handler = createCuentaHandler({
  verify: (req) => verifyCaller(bearer(req), "web"),
  allowLink: (userId) => rateHit(`u:${userId}:link`, "1 hour", LIMITS.linkPerHour),
  getLink: (userId) => getLinkInfo(userId),
  saveLink: (userId, token, moodleUserid, fullname) => saveLink(ring, userId, token, moodleUserid, fullname),
  deleteLink: (userId) => deleteLink(userId),
  deleteAccount: (userId) => deleteAccount(userId),
  isAlreadyLinked: (err) => err instanceof AlreadyLinkedElsewhere,
  webOrigin: new URL(webUrl()).origin,
  identityCheck: identity === "desactivado" ? "desactivado" : "estricto",
});

Deno.serve(handler);
