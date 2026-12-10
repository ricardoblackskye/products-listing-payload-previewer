import { render, screen, within } from "@testing-library/react";
import { validateForWixSync, type ValidationFieldError } from "@salvage/types";
import { describe, expect, it } from "vitest";
import { ValidationAlertList } from "./ValidationAlertList.js";

describe("<ValidationAlertList />", () => {
  it("returns empty DOM when errors array is empty", () => {
    const { container } = render(<ValidationAlertList errors={[]} />);

    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("renders role='alert', default heading, issue count, and field/message/code list items", () => {
    const errors: ValidationFieldError[] = [
      {
        field: "title",
        message: "Title must be at least 3 characters for Wix publishing",
        code: "too_small",
      },
      {
        field: "mediaUrls",
        message: "At least one media URL is required for Wix publishing",
        code: "too_small",
      },
    ];

    render(<ValidationAlertList errors={errors} />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Validation issues");
    expect(alert).toHaveTextContent("2 issues");

    const items = within(alert).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("title");
    expect(items[0]).toHaveTextContent("Title must be at least 3 characters for Wix publishing");
    expect(items[0]).toHaveTextContent("(too_small)");
    expect(items[1]).toHaveTextContent("mediaUrls");
    expect(items[1]).toHaveTextContent("At least one media URL is required for Wix publishing");
    expect(items[1]).toHaveTextContent("(too_small)");
  });

  it("supports custom title, custom className, and singular vs plural issue counts", () => {
    const singleError: ValidationFieldError[] = [
      {
        field: "sku",
        message: "SKU is invalid",
        code: "custom",
      },
    ];

    const { rerender } = render(
      <ValidationAlertList
        errors={singleError}
        title="Preflight check failed"
        className="custom-alert-box"
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveClass("salvage-validation-alert-list", "custom-alert-box");
    expect(within(alert).getByText("Preflight check failed")).toBeInTheDocument();
    expect(within(alert).getByText("1 issue")).toBeInTheDocument();
    expect(within(alert).queryByText("1 issues")).toBeNull();

    rerender(
      <ValidationAlertList
        errors={[
          ...singleError,
          { field: "description", message: "Description too short", code: "too_small" },
        ]}
      />,
    );
    expect(within(screen.getByRole("alert")).getByText("2 issues")).toBeInTheDocument();
  });

  it("renders all Zod field errors returned by validateForWixSync for an invalid draft listing", () => {
    const result = validateForWixSync({
      id: "11111111-1111-4111-8111-111111111111",
      sku: "ARC-1890-DOOR",
      title: "AB",
      description: "Too short",
      price: 1250,
      currency: "USD",
      dimensions: {
        width: 36,
        height: 84,
        depth: 2,
        unit: "IN",
      },
      conditionGrade: "VERY_GOOD",
      periodEra: "Victorian c. 1890",
      mediaUrls: [],
      syncStatus: "DRAFT",
      wixProductId: null,
      lastSyncedAt: null,
    });

    expect(result.valid).toBe(false);
    if (result.valid) {
      throw new Error("Expected validateForWixSync to fail for invalid draft listing");
    }

    render(<ValidationAlertList errors={result.errors} />);

    const alert = screen.getByRole("alert");
    const items = within(alert).getAllByRole("listitem");
    expect(items).toHaveLength(result.errors.length);

    for (const err of result.errors) {
      expect(alert).toHaveTextContent(err.field);
      expect(alert).toHaveTextContent(err.message);
      expect(alert).toHaveTextContent(`(${err.code})`);
    }

    const fields = result.errors.map((err) => err.field);
    expect(fields).toEqual(expect.arrayContaining(["title", "description", "mediaUrls"]));
  });
});
