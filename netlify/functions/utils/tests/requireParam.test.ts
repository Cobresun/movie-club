import { requireParam } from "../requireParam";
import { createRouterResponse, isRouterResponse } from "../router";
import { parseErrorBody } from "./parseErrorBody";

describe("requireParam", () => {
  const res = createRouterResponse;

  it("returns the param value when present", () => {
    const result = requireParam({ workId: "abc123" }, "workId", res);
    expect(result).toBe("abc123");
  });

  it("returns a 400 RouterResponse when the param is missing", () => {
    const result = requireParam({}, "workId", res);
    assert(isRouterResponse(result));
    expect(result.response.statusCode).toBe(400);
    expect(parseErrorBody(result.response.body).error).toBe("No workId provided");
  });

  it("returns a 400 RouterResponse when the param is an empty string", () => {
    const result = requireParam({ workId: "" }, "workId", res);
    assert(isRouterResponse(result));
    expect(result.response.statusCode).toBe(400);
  });

  it("names the missing param in the error message", () => {
    const result = requireParam({}, "commentId", res);
    assert(isRouterResponse(result));
    expect(parseErrorBody(result.response.body).error).toBe("No commentId provided");
  });
});
