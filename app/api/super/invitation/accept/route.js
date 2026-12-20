import { api } from "@/modules/shared/http";
import { finishInvitation } from "@/modules/staff/invitationPage";

export const dynamic = "force-dynamic";

export const POST = api((req) => finishInvitation(req, { page: "/super/invitation", signIn: "/super/login", tenantId: null }));
