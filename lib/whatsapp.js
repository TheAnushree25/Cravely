import { prisma } from "./db";
import { deliverWhatsApp } from "./whatsapp-delivery.mjs";

export { waMode } from "./whatsapp-delivery.mjs";
export const sendWhatsApp = options => deliverWhatsApp(prisma, options);
