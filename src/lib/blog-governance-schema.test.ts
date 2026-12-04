import { describe, expect, it } from "vitest";
import { isBlogGovernanceSchemaMissing } from "./blog-governance-schema";

describe("isBlogGovernanceSchemaMissing", () => {
  it("recognizes missing governance columns from Postgres and PostgREST", () => {
    expect(isBlogGovernanceSchemaMissing({ code: "42703" })).toBe(true);
    expect(isBlogGovernanceSchemaMissing({ code: "PGRST204" })).toBe(true);
    expect(
      isBlogGovernanceSchemaMissing({
        message: "Could not find the 'reviewer_name' column of 'blog_posts' in the schema cache",
      }),
    ).toBe(true);
  });

  it("does not hide unrelated database errors", () => {
    expect(isBlogGovernanceSchemaMissing({ code: "42501", message: "permission denied" })).toBe(false);
    expect(isBlogGovernanceSchemaMissing(null)).toBe(false);
  });
});
