import { describe, expect, it } from "vitest";
import { parseEnumValues } from "../../src/introspect/mysql.js";

describe("parseEnumValues", () => {
  it("reads the values of an enum column type", () => {
    expect(parseEnumValues("enum('free','pro')")).toEqual(["free", "pro"]);
  });
  it("handles commas, parentheses and doubled quotes inside values", () => {
    expect(parseEnumValues("enum('a,b','it''s','(x)')")).toEqual(["a,b", "it's", "(x)"]);
  });
  it("ignores other types", () => {
    expect(parseEnumValues("varchar(20)")).toBeUndefined();
    expect(parseEnumValues("set('a','b')")).toBeUndefined();
  });
});
