import { mapFileUrl } from "@codual/constellation-server/routes";

/** Width over height of a phone screenshot, close enough for every current phone. */
export const PHONE_ASPECT_RATIO = 9 / 19.5;

interface PhoneProps {
  /** The image's path in the map, such as `images/<sha-256>.webp`. */
  image: string;
  /** Empty when a nearby label already names the screen. */
  alt: string;
  isSelected?: boolean;
}

/** A screenshot in a phone's shape, with corners that round the same at any size. */
export function Phone({ image, alt, isSelected = false }: PhoneProps) {
  return (
    <img
      src={mapFileUrl(image)}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      style={{ aspectRatio: PHONE_ASPECT_RATIO }}
      className={`block w-full rounded-[14%/6.5%] border bg-muted object-cover object-top ${
        isSelected ? "border-foreground ring-2 ring-foreground/15" : "border-border"
      }`}
    />
  );
}
