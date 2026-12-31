import { type Handler, type HandlerContext, type HandlerEvent } from "@netlify/functions";

import { isDefined } from "../../lib/checks/checks.js";
import ImageRepository from "./repositories/ImageRepository";
import UserRepository from "./repositories/UserRepository";
import { badRequest, ok } from "./utils/responses";
import { Router } from "./utils/router";
import { loggedIn } from "./utils/session";

const router = new Router("/api/member/avatar");

async function extractUploadedFile(event: HandlerEvent): Promise<Buffer | undefined> {
  if (!isDefined(event.body)) return undefined;

  const contentType = Object.entries(event.headers).find(
    ([key]) => key.toLowerCase() === "content-type",
  )?.[1];
  if (!isDefined(contentType)) return undefined;

  const body = event.isBase64Encoded
    ? new Uint8Array(Buffer.from(event.body, "base64"))
    : event.body;

  const request = new Request("http://localhost", {
    method: "POST",
    headers: { "content-type": contentType },
    body,
  });

  // A body that isn't the multipart form its header claims is the client's mistake.
  const formData = await request.formData().catch(() => undefined);
  if (!isDefined(formData)) return undefined;

  const files: File[] = [];
  formData.forEach((value) => {
    if (value instanceof File) files.push(value);
  });

  const [avatarFile] = files;
  if (!isDefined(avatarFile)) return undefined;

  return Buffer.from(await avatarFile.arrayBuffer());
}

router.post("/", loggedIn, async (req, res) => {
  const avatarFile = await extractUploadedFile(req.event);
  if (!isDefined(avatarFile)) return res(badRequest("No file uploaded"));

  const user = await UserRepository.getUserById(req.userId);
  const { url, id } = await ImageRepository.upload(avatarFile);

  if (isDefined(user.image_id)) {
    await ImageRepository.destroy(user.image_id);
  }

  await UserRepository.updateImage(req.userId, url, id);

  return res(ok());
});

router.delete("/", loggedIn, async (req, res) => {
  const user = await UserRepository.getUserById(req.userId);

  if (isDefined(user.image_id)) {
    await ImageRepository.destroy(user.image_id);
  }

  await UserRepository.clearImage(req.userId);

  return res(ok());
});

const handler: Handler = (event: HandlerEvent, context: HandlerContext) =>
  router.route({ event, context, params: {} });

export { handler, router };
