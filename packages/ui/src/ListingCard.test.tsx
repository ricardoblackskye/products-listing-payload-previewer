import { render, screen } from "@testing-library/react";
import type { ConditionGrade } from "@salvage/types";
import { describe, expect, it } from "vitest";
import { ListingCard, type ListingCardProps } from "./ListingCard.js";

function makeListing(
  overrides: Partial<ListingCardProps["listing"]> = {},
): ListingCardProps["listing"] {
  return {
    sku: "ARC-1890-DOOR",
    title: "Victorian Quarter-Sawn Oak Pocket Door",
    price: 1250,
    currency: "USD",
    periodEra: "Victorian c. 1890",
    dimensions: {
      width: 36,
      height: 84,
      depth: 2,
      unit: "IN",
      weightKg: 42,
    },
    conditionGrade: "VERY_GOOD",
    mediaUrls: ["https://cdn.example.com/listings/arc-1890-door-main.jpg"],
    ...overrides,
  };
}

describe("<ListingCard />", () => {
  it("renders title, formatted USD price, SKU, era, dimensions with weight, primary image, and condition badge", () => {
    const listing = makeListing();
    render(<ListingCard listing={listing} />);

    const card = screen.getByTestId("listing-card");
    expect(card).toHaveAttribute("data-sku", "ARC-1890-DOOR");
    expect(card).toHaveAttribute("data-condition", "VERY_GOOD");

    expect(
      screen.getByRole("heading", { level: 3, name: "Victorian Quarter-Sawn Oak Pocket Door" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("listing-price")).toHaveTextContent("$1,250.00");
    expect(screen.getByTestId("listing-sku")).toHaveTextContent("ARC-1890-DOOR");
    expect(screen.getByTestId("listing-era")).toHaveTextContent("Victorian c. 1890");
    expect(screen.getByTestId("listing-dimensions")).toHaveTextContent("36 × 84 × 2 IN · 42 kg");

    const img = screen.getByRole("img", { name: "Victorian Quarter-Sawn Oak Pocket Door" });
    expect(img.tagName).toBe("IMG");
    expect(img).toHaveAttribute("src", "https://cdn.example.com/listings/arc-1890-door-main.jpg");

    const badge = screen.getByTestId("condition-badge");
    expect(badge).toHaveTextContent("Very Good");
    expect(badge).toHaveAttribute("data-condition", "VERY_GOOD");
  });

  it("formats dimensions cleanly without weightKg and falls back on non-standard currency codes", () => {
    const listing = makeListing({
      price: 450,
      currency: "NOT_ISO",
      dimensions: {
        width: 24,
        height: 18,
        depth: 12,
        unit: "CM",
      },
    });
    render(<ListingCard listing={listing} />);

    expect(screen.getByTestId("listing-dimensions")).toHaveTextContent("24 × 18 × 12 CM");
    expect(screen.getByTestId("listing-dimensions")).not.toHaveTextContent("kg");
    expect(screen.getByTestId("listing-price")).toHaveTextContent("NOT_ISO 450.00");
  });

  it.each<{ grade: ConditionGrade; label: string }>([
    { grade: "EXCELLENT", label: "Excellent" },
    { grade: "VERY_GOOD", label: "Very Good" },
    { grade: "GOOD", label: "Good" },
    { grade: "FAIR", label: "Fair" },
    { grade: "RESTORATION_REQUIRED", label: "Restoration Required" },
  ])("renders condition variant $grade as '$label'", ({ grade, label }) => {
    render(<ListingCard listing={makeListing({ conditionGrade: grade })} />);

    expect(screen.getByTestId("listing-card")).toHaveAttribute("data-condition", grade);
    const badge = screen.getByTestId("condition-badge");
    expect(badge).toHaveAttribute("data-condition", grade);
    expect(badge).toHaveTextContent(label);
  });

  it("renders an accessible placeholder and no img tag when mediaUrls is empty", () => {
    const { container } = render(<ListingCard listing={makeListing({ mediaUrls: [] })} />);

    expect(container.querySelector("img")).toBeNull();
    const placeholder = screen.getByRole("img", { name: "No image available" });
    expect(placeholder).toBeInTheDocument();
    expect(placeholder).toHaveTextContent("No image available");
  });

  it("renders optional footer slot and merges custom className onto the article root", () => {
    render(
      <ListingCard
        listing={makeListing()}
        className="custom-preview-card"
        footer={<button type="button">Inspect Payload</button>}
      />,
    );

    const card = screen.getByTestId("listing-card");
    expect(card.tagName).toBe("ARTICLE");
    expect(card).toHaveClass("salvage-listing-card", "custom-preview-card");

    const footer = screen.getByTestId("listing-card-footer");
    expect(footer).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Inspect Payload" })).toBeInTheDocument();
  });
});
