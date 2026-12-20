export const AUDIENCE = { diner: "diner", staff: "staff", platform: "platform" };

export function audienceForRole(role) {
  if (role === "superadmin") return AUDIENCE.platform;
  if (["owner", "manager", "cashier", "admin", "staff"].includes(role)) return AUDIENCE.staff;
  return AUDIENCE.diner;
}

export function sessionClaims(user) {
  return {
    uid: user.id,
    role: user.role,
    tenantId: user.tenantId ?? null,
    epoch: user.sessionEpoch ?? 0,
    signedInAt: Date.now(),
    audience: audienceForRole(user.role),
  };
}

export function applyToken(token, user) {
  const claims = sessionClaims(user);
  token.uid = claims.uid;
  token.role = claims.role;
  token.tenantId = claims.tenantId;
  token.epoch = claims.epoch;
  token.signedInAt = claims.signedInAt;
  token.audience = claims.audience;
  return token;
}

export function applySession(session, token) {
  if (!session.user) return session;
  if (token?.uid) session.user.id = token.uid;
  session.user.role = token.role || "customer";
  session.user.tenantId = token.tenantId ?? null;
  session.user.epoch = token.epoch ?? 0;
  session.user.signedInAt = token.signedInAt || 0;
  session.user.audience = token.audience || audienceForRole(token.role);
  return session;
}
