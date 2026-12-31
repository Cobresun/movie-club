/**
 * Integration tests for `netlify/functions/member-avatar.ts` — uploading and
 * removing the signed-in user's avatar.
 *
 * The routes run the real image-upload stack — multipart parsing and the SDK's
 * own requests — against an MSW-intercepted host. Where the file ends up is an
 * implementation detail; what the tests check is the round trip, read back off
 * the club members endpoint, which is where a client sees it.
 */
import { http, HttpResponse } from "msw";

import { handler } from "../member-avatar";
import { signIn } from "./helpers/auth";
import { createClub, multipartAvatar, profileIn, uploadAvatar } from "./helpers/factories";
import { makeEvent, requester } from "./helpers/http";
import { CLOUDINARY_DESTROY, CLOUDINARY_UPLOAD, failOnRequest, server } from "./setup/externalApis";

const api = requester(handler);

const AVATAR_URL = "https://res.cloudinary.com/test-cloud/image/upload/avatar.jpg";
const REPLACEMENT_AVATAR_URL = "https://res.cloudinary.com/test-cloud/image/upload/second.jpg";

describe("POST /api/member/avatar", () => {
  it("stores the uploaded file and shows it on the profile", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await uploadAvatar(alice);

    expect(res.statusCode).toBe(200);
    await expect(profileIn(club, alice)).resolves.toMatchObject({ image: AVATAR_URL });
  });

  it("replaces an existing avatar with the newly uploaded one", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await uploadAvatar(alice);

    server.use(
      http.post(CLOUDINARY_UPLOAD, () =>
        HttpResponse.json({ secure_url: REPLACEMENT_AVATAR_URL, public_id: "second-public-id" }),
      ),
    );

    const res = await uploadAvatar(alice);

    expect(res.statusCode).toBe(200);
    await expect(profileIn(club, alice)).resolves.toMatchObject({ image: REPLACEMENT_AVATAR_URL });
  });

  it("stores a base64-encoded upload and shows it on the profile", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    const { boundary, body } = multipartAvatar();

    const res = await api.send({
      ...makeEvent({
        path: "/api/member/avatar",
        httpMethod: "POST",
        body: Buffer.from(body).toString("base64"),
        as: alice,
        headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` },
      }),
      isBase64Encoded: true,
    });

    expect(res.statusCode).toBe(200);
    await expect(profileIn(club, alice)).resolves.toMatchObject({ image: AVATAR_URL });
  });

  it("keeps the current avatar when the upload fails", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await uploadAvatar(alice);

    server.use(
      http.post(CLOUDINARY_UPLOAD, () =>
        HttpResponse.json({ error: { message: "Upload failed" } }, { status: 500 }),
      ),
    );
    failOnRequest("post", CLOUDINARY_DESTROY);

    const res = await uploadAvatar(alice);

    expect(res.statusCode).toBe(500);
    await expect(profileIn(club, alice)).resolves.toMatchObject({ image: AVATAR_URL });
  });

  it("returns 400 when the body is not the form its header claims", async () => {
    const alice = await signIn("alice");

    const res = await api.send(
      makeEvent({
        path: "/api/member/avatar",
        httpMethod: "POST",
        body: "not a form",
        as: alice,
        headers: { "Content-Type": "multipart/form-data; boundary=missing" },
      }),
    );

    expect(res.statusCode).toBe(400);
  });

  it("returns 400 when the request carries no file", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);

    const res = await uploadAvatar(alice, { note: "no file here" });

    expect(res.statusCode).toBe(400);
    await expect(profileIn(club, alice)).resolves.not.toHaveProperty("image");
  });
});

describe("DELETE /api/member/avatar", () => {
  it("clears the avatar off the profile", async () => {
    const alice = await signIn("alice");
    const club = await createClub(alice);
    await uploadAvatar(alice);

    const res = await api.delete("/api/member/avatar", { as: alice });

    expect(res.statusCode).toBe(200);
    await expect(profileIn(club, alice)).resolves.not.toHaveProperty("image");
  });

  it("succeeds when the user has no stored avatar", async () => {
    const alice = await signIn("alice");
    // Nothing was ever uploaded, so there is nothing to delete remotely.
    failOnRequest("post", CLOUDINARY_DESTROY);

    const res = await api.delete("/api/member/avatar", { as: alice });

    expect(res.statusCode).toBe(200);
  });

  it("returns 401 without a session", async () => {
    const res = await api.delete("/api/member/avatar");

    expect(res.statusCode).toBe(401);
  });
});
