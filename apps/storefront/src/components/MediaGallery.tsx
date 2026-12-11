"use client";

import { useState, type ReactElement } from "react";

export interface MediaGalleryProps {
  readonly mediaUrls: readonly string[];
  readonly title: string;
}

export function MediaGallery({ mediaUrls, title }: MediaGalleryProps): ReactElement {
  const [activeIndex, setActiveIndex] = useState(0);

  if (mediaUrls.length === 0) {
    return (
      <div
        role="img"
        aria-label="No image available"
        data-testid="detail-media-placeholder"
        className="sf-gallery-placeholder"
      >
        No photography available
      </div>
    );
  }

  const safeIndex = activeIndex < mediaUrls.length ? activeIndex : 0;
  const activeUrl = mediaUrls[safeIndex] ?? mediaUrls[0];

  if (!activeUrl) {
    return (
      <div
        role="img"
        aria-label="No image available"
        data-testid="detail-media-placeholder"
        className="sf-gallery-placeholder"
      >
        No photography available
      </div>
    );
  }

  return (
    <div className="sf-gallery">
      <div className="sf-gallery-stage">
        <img
          src={activeUrl}
          alt={`${title} — photo ${safeIndex + 1}`}
          data-testid="detail-primary-image"
          className="sf-gallery-image"
        />
      </div>

      {mediaUrls.length > 1 ? (
        <div
          role="group"
          aria-label="Additional listing photos"
          data-testid="detail-media-thumbnails"
          className="sf-gallery-thumbs"
        >
          {mediaUrls.map((url, index) => (
            <button
              key={`${url}-${index}`}
              type="button"
              aria-label={`View photo ${index + 1} of ${mediaUrls.length} for ${title}`}
              aria-pressed={index === safeIndex}
              onClick={() => setActiveIndex(index)}
              className="sf-gallery-thumb"
            >
              <img src={url} alt="" className="sf-gallery-thumb-img" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
