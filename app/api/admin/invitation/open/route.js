import { openInvitation } from "@/modules/staff/invitationPage";

export const dynamic = "force-dynamic";

export const GET = (req) => openInvitation(req, "/admin/invitation");
