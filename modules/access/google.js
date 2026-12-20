// Signing in with Google is for guests only. Staff, owners and the platform team use their
// password, so that whoever controls a matching Google address can't walk into an admin
// account. `refused` says why not; the sign-in page has the words for it.
export async function googleGuest({ db, cafe, email, name, verified }) {
  const address = String(email || "").trim().toLowerCase();
  if (!address || verified !== true) return { refused: "unverified" };
  if (!cafe || cafe.status === "suspended") return { refused: "cafe" };
  const find = () => db.user.findFirst({ where: { tenantId: cafe.id, email: address } });

  let user = await find();
  if (!user) {
    try {
      return { user: await db.user.create({
        data: { tenantId: cafe.id, email: address, name: name || null, password: "", role: "customer", guest: false, points: 0, emailVerifiedAt: new Date() },
      }) };
    } catch (e) {
      if (e?.code !== "P2002") throw e;
      user = await find(); // two taps at the same moment
    }
  }
  if (user.role !== "customer") return { refused: "staff" };
  if (user.emailVerifiedAt) return { user };

  // Anyone could have registered this address with a password of their own before its real
  // owner came along. Google vouches for the owner now, so that password stops working and
  // whoever used it is signed out.
  return { user: await db.user.update({
    where: { id: user.id },
    data: { emailVerifiedAt: new Date(), guest: false, ...(user.password ? { password: "", sessionEpoch: { increment: 1 } } : {}) },
  }) };
}
