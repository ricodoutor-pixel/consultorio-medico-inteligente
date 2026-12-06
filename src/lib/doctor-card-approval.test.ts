import { describe, expect, it } from "vitest";
import { doctorCardAwaitingApproval } from "./doctor-card-approval";

describe("liberação de novo card médico", () => {
  it("não libera atendimento com aprovação pendente", () => {
    expect(doctorCardAwaitingApproval(true, false)).toBe(true);
    expect(doctorCardAwaitingApproval(true, undefined)).toBe(true);
  });
  it("libera o card após aprovação confirmada no servidor", () => {
    expect(doctorCardAwaitingApproval(true, true)).toBe(false);
  });
});