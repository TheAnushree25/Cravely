// Turns a fresh invitation into the address to send, on the host the sender is using.
export function inviteLink(req, { token, ...rest }, path = "/api/admin/invitation/open") {
  const host = req.headers.get("host") || "";
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:|$)|\.localhost(:|$)/.test(host);
  return { ...rest, link: `${local || process.env.NODE_ENV !== "production" ? "http" : "https"}://${host}${path}?token=${token}` };
}
