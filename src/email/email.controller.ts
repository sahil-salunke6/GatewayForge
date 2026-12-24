import type { FastifyReply, FastifyRequest } from "fastify";
import type { EmailRequest } from "./email.schema.js";
import { sendEmail } from "./email.service.js";

/** Relays Cordial's status, content type and body. No other Cordial header is copied (FR-005). */
export async function sendEmailController(
  request: FastifyRequest<{ Body: EmailRequest }>,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { status, contentType, body } = await sendEmail(request.body, request.log);

  reply.status(status);
  if (contentType !== null) reply.header("content-type", contentType);
  return reply.send(body);
}
