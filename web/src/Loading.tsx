import { LoaderCircle } from "lucide-react";

export function Loading() {
  return (
    <p className="loading" role="status">
      <LoaderCircle className="spin" size={26} aria-hidden="true" />
      <span className="sr">Loading</span>
    </p>
  );
}
