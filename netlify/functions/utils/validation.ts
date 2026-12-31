import { hasValue } from "../../../lib/checks/checks.js";
import { type ClubType, type WorkListSystemType } from "../../../lib/types/generated/db.js";
import ClubRepository from "../repositories/ClubRepository";
import ListRepository from "../repositories/ListRepository";
import { notFound } from "./responses";
import { type MiddlewareCallback, type Request } from "./router";

export type ClubRequest<T extends Request = Request> = T & {
  clubId: string;
  clubSlug: string;
  clubType: ClubType;
  /** Whether the club is one member's diary. */
  clubPersonal: boolean;
};

export type ListRequest<T extends ClubRequest = ClubRequest> = T & {
  listId: string;
  /** Absent for a list a member made. */
  listSystemType?: WorkListSystemType;
};

/**
 * Middleware that validates club slug and adds club data to request context
 */
export const validClubSlug: MiddlewareCallback<Request, ClubRequest> = async (req, res) => {
  const slug = req.params.clubSlug;

  if (!hasValue(slug)) {
    return res(notFound());
  }

  const club = await ClubRepository.getBySlug(slug);

  if (!club) {
    return res(notFound("Club not found"));
  }

  const clubId = club.id;
  const clubSlug = club.slug;

  return {
    ...req,
    clubId,
    clubSlug,
    clubType: club.type,
    clubPersonal: club.personal,
  };
};

/**
 * Middleware that resolves a `:listId` path param, asserts the list belongs
 * to the resolved club, and exposes the list's `system_type` so handlers can
 * gate operations on system lists (e.g. preventing rename/delete of `reviews`).
 */
export const validListId: MiddlewareCallback<ClubRequest, ListRequest> = async (req, res) => {
  const { listId } = req.params;
  if (!hasValue(listId)) {
    return res(notFound("List not found"));
  }
  const list = await ListRepository.getListById(listId, req.clubId);
  if (!list) {
    return res(notFound("List not found"));
  }
  return {
    ...req,
    listId: list.id,
    listSystemType: list.system_type ?? undefined,
  };
};
