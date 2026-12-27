import { describe, expect, it } from "vitest";
import { refusal } from "../../src/lib/assistant";
import { asksWhatWaits, ownQuestion } from "../../src/lib/assistant-own";

describe("questions the platform answers itself", () => {
  it("knows greetings and questions about their classes", () => {
    for (const q of ["Hi", "hello!", "Good morning Grandpa"]) expect(ownQuestion(q)).toBe("hello");
    for (const q of ["What class I'm teaching", "What class I\u2019m teaching?", "Which classes am I teaching", "what courses do I teach?", "My classes", "show me my classes"]) expect(ownQuestion(q)).toBe("classes");
  });
  it("leaves everything else to Grandpa AI", () => {
    for (const q of ["Hi, write a message to my class", "What should I teach my class tomorrow?", "What class needs a lecturer?", "Tell my class to bring notebooks", "How do I open my classes?"]) expect(ownQuestion(q)).toBeNull();
    expect(asksWhatWaits("What is waiting for me?")).toBe(true);
    expect(asksWhatWaits("Write a fee reminder")).toBe(false);
  });
  it("tells a short rush from an account that needs attention", () => {
    expect(refusal(429, "rate_limit_exceeded")).toBe("busy");
    expect(refusal(429, "credit_used_up")).toBe("account");
    expect(refusal(429, "daily_rate_limit")).toBe("account");
    expect(refusal(429, "")).toBe("account");
    expect(refusal(401, "invalid_api_key")).toBe("account");
    expect(refusal(500, "")).toBe("unavailable");
  });
});
